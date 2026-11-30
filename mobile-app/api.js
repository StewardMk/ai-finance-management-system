// Talks to the FastAPI backend with fetch + React hooks. The server address is BASE_URL below.
import { useState, useEffect, useCallback, useRef } from 'react';

export const BASE_URL = 'https://ai-finance-management-system-0jyp.onrender.com';

// The free hosting tier sleeps when idle; the first request can take ~50 s.
const TIMEOUT_MS = 75000;

let token = null;
let onUnauthorized = null;

export const setToken = (t) => {
  token = t;
};
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// FastAPI sends {detail: "text"} or, for validation, {detail: [{loc, msg}, ...]}.
function errorText(status, body) {
  if (body && typeof body.detail === 'string') return body.detail;
  if (body && Array.isArray(body.detail) && body.detail.length) {
    return body.detail
      .map((d) => {
        const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : '';
        const bad = field && field !== 'body' && typeof field === 'string';
        return bad ? `${field}: ${d.msg}` : d.msg;
      })
      .join('\n');
  }
  return `Request failed (${status})`;
}

async function request(path, { method = 'GET', body, form, auth = true } = {}) {
  const headers = {};
  let payload;
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    payload = Object.keys(form)
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(form[k])}`)
      .join('&');
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(BASE_URL + path, { method, headers, body: payload, signal: controller.signal });
  } catch (e) {
    throw new ApiError(
      e && e.name === 'AbortError'
        ? 'The server took too long to respond. It may be waking up, so please try again.'
        : "Can't reach the server. Check your connection, or try again in a minute if it has been idle.",
      0
    );
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return null;
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }
  if (!res.ok) {
    // A 401 on an authenticated call means the token expired: sign the user out.
    if (res.status === 401 && auth && token && onUnauthorized) onUnauthorized();
    throw new ApiError(errorText(res.status, data), res.status);
  }
  return data;
}

function query(params) {
  const parts = Object.keys(params || {})
    .filter((k) => params[k] !== undefined && params[k] !== null)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const api = {
  // auth
  async login(email, password) {
    const r = await request('/api/auth/login', {
      method: 'POST',
      form: { username: email.trim(), password },
      auth: false,
    });
    setToken(r.access_token);
    return r;
  },
  register(email, password, fullName) {
    return request('/api/auth/register', {
      method: 'POST',
      body: { email: email.trim(), password, full_name: fullName || '' },
      auth: false,
    });
  },
  me: () => request('/api/auth/me'),

  // transactions
  recent: (limit = 10) => request(`/api/transactions/recent${query({ limit })}`),
  transactions: (params) => request(`/api/transactions${query(params)}`),
  createTransaction: (body) => request('/api/transactions', { method: 'POST', body }),
  patchTransaction: (id, body) => request(`/api/transactions/${id}`, { method: 'PATCH', body }),
  deleteTransaction: (id) => request(`/api/transactions/${id}`, { method: 'DELETE' }),

  // payment messages: returns drafts only, nothing is saved
  parseMessages: (messages) => request('/api/messages/parse', { method: 'POST', body: { messages } }),

  // accounts and transfers
  accounts: () => request('/api/accounts'),
  createAccount: (body) => request('/api/accounts', { method: 'POST', body }),
  deleteAccount: (id) => request(`/api/accounts/${id}`, { method: 'DELETE' }),
  createTransfer: (body) => request('/api/transfers', { method: 'POST', body }),

  // insights
  forecast: () => request('/api/forecast'),
  recommendations: () => request('/api/recommendations'),
  monthlyTotals: (months = 6) => request(`/api/spend/monthly-total${query({ months })}`),

  // budgets
  budgets: () => request('/api/budgets'),
  setBudget: (category, amount) =>
    request(`/api/budgets/${encodeURIComponent(category)}`, { method: 'PUT', body: { amount } }),
  clearBudget: (category) =>
    request(`/api/budgets/${encodeURIComponent(category)}`, { method: 'DELETE' }),
};

// ---- small helpers shared by the screens ----
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthLabel(ym) {
  if (!ym) return '';
  const [y, m] = ym.split('-');
  return `${MONTHS[parseInt(m, 10) - 1]} ${y}`;
}

// 12345.5 -> "12,345.50"
export function money(n) {
  const v = Number(n || 0);
  const [whole, dec] = Math.abs(v).toFixed(2).split('.');
  return `${v < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
}

export function todayISO() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// useApi(() => api.forecast(), [refreshKey]) -> { data, error, loading, reload }
// Keeps the previous data on screen while reloading, so refreshes don't flash.
export function useApi(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ data: s.data, error: null, loading: true }));
    fnRef
      .current()
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((e) => {
        if (!cancelled) setState((s) => ({ data: s.data, error: e.message, loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...(deps || []), tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
