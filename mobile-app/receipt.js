// Turns the text lines an on-device OCR engine read from a receipt into a draft expense.
// Pure functions, no packages: the photo and the full text never leave the phone.
//
// OCR output is messy (labels and values can come out as separate lines, text can be
// rotated, handwriting is unreliable), so every field is a best guess that the user
// confirms on screen before anything is saved.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Lines whose numbers are never money (tax ids, phone numbers, times, dates, serials).
const NOT_MONEY_LINE = /\b0\d{2,3}\s*[-\s]\s*\d{5,}|\+?260\s*\d|tpin|tel\b|cell|phone|p\.?o\.?\s*box|plot|nrc|sdc|mrc|cis\s|serial|signature|invoice\s*n|invoice number|\bno\.?\s*:|\d{1,2}:\d{2}|date|time|zra/i;
// "Total" lines that are NOT the amount to pay.
const SUBTOTAL_LINE = /excl|tax|vat|sub\s?-?total|taxable|before|units|qty|change/i;
const STRONG_TOTAL = /total\s*amount|sale\s*total|grand\s*total|amount\s*due|total\s*due|^\W*total\b|\btotal\b/i;
const PAID_LINE = /paid\s*amount|amount\s*paid|^\W*cash\b|\bcash\s*[:\d]|tendered/i;

const COMPANY_WORD = /(limited|\bltd\b|enterprises?|investments?|hardware|wholesale|construction|engineering|trading|supermarket|pharmacy|\bmarket\b|\bstores?\b|\bshop\b|services|suppliers|motors|energy|\bmart\b|bakery|restaurant|\bcafe\b|hotel|lodge|clinic|hospital|school|college|university|distributors?|\bagro\b|mining|logistics)/i;
const SKIP_NAME_LINE = /\btime\b|tax\s*invoice|receipt|invoice|^\W*date|tpin|\btel\b|cell|email|cashier|customer|goods\s*issued|cash\s*sale|copy|welcome|thank|www\.|@|^\W*no\b|^\W*ms\b/i;

function round2(n) {
  return Math.round(n * 100) / 100;
}

// All money-looking numbers on a line: "K5,500", "2,100.00", "4,741.379", "450".
function moneyIn(line) {
  if (NOT_MONEY_LINE.test(line)) return [];
  const out = [];
  const re = /(?:ZMW|ZK|K)?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,4}))?(?!\d)/gi;
  let m;
  while ((m = re.exec(line)) !== null) {
    const whole = m[1].replace(/,/g, '');
    if (whole.length > 8) continue; // phone numbers, tax ids
    const dec = m[2] || '';
    const value = parseFloat(`${whole}.${dec || '0'}`);
    const hadPrefix = /^(ZMW|ZK|K)/i.test(m[0].trim());
    const plain = !hadPrefix && !dec && m[1].indexOf(',') < 0;
    // Plain small integers are quantities or day numbers; plain long ones are receipt numbers or phone fragments.
    if (plain && (value < 50 || whole.length > 4 || whole[0] === '0')) continue;
    if (value <= 0) continue;
    out.push({ value: round2(value), prefixed: hadPrefix });
  }
  return out;
}

export function findAmount(lines) {
  const all = []; // every money number with where it came from
  lines.forEach((line, i) => {
    moneyIn(line).forEach((n) => all.push({ ...n, line: i }));
  });
  if (!all.length) return { amount: null, confidence: 0 };

  const counts = {};
  all.forEach((n) => {
    counts[n.value] = (counts[n.value] || 0) + 1;
  });
  const distinct = Object.keys(counts).map(Number);

  const strong = new Set(); // values on the same line as a "total" label
  const near = new Set(); // values on the line after a label (order is unreliable)
  const paid = new Set();
  lines.forEach((line, i) => {
    const isTotal = STRONG_TOTAL.test(line) && !SUBTOTAL_LINE.test(line);
    const isPaid = PAID_LINE.test(line);
    if (!isTotal && !isPaid) return;
    const here = moneyIn(line);
    if (here.length) here.forEach((n) => (isTotal ? strong : paid).add(n.value));
    else moneyIn(lines[i + 1] || '').slice(0, 1).forEach((n) => (isTotal ? near : paid).add(n.value)); // label and value on separate lines
  });

  const max = Math.max(...distinct);
  // Two equal items count twice (3,000 + 3,000 = 6,000).
  const pool = [];
  distinct.forEach((v) => {
    for (let k = 0; k < Math.min(counts[v], 3); k++) pool.push(v);
  });
  const sumOfTwo = (c) =>
    pool.some((a, ai) => pool.some((b, bi) => bi > ai && a !== c && b !== c && Math.abs(a + b - c) < 0.01));

  let best = null;
  distinct.forEach((c) => {
    let score = 0;
    if (strong.has(c)) score += 3;
    else if (near.has(c)) score += 1;
    if (paid.has(c)) score += 1;
    if (counts[c] >= 2) score += 2;
    if (sumOfTwo(c)) score += 2; // total = subtotal + VAT, or item + item
    if (c === max) score += 1;
    if (!best || score > best.score || (score === best.score && c > best.value)) best = { value: c, score };
  });
  // 6+ is a clear total (label plus agreement); under 3 is a guess.
  const confidence = best.score >= 6 ? 0.9 : best.score >= 3 ? 0.65 : 0.35;
  return { amount: best.value, confidence };
}

export function findDate(lines, now = new Date()) {
  const text = lines.join(' ');
  const latest = new Date(now.getTime() + 36 * 3600 * 1000);
  const ok = (d, m, y) => {
    if (y < 100) y += 2000;
    if (y < 2015 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, m - 1, d);
    if (dt.getMonth() !== m - 1 || dt > latest) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  let m;
  // 2026-11-20
  const iso = /(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})/g;
  while ((m = iso.exec(text)) !== null) {
    const r = ok(+m[3], +m[2], +m[1]);
    if (r) return r;
  }
  // 20 Nov 2026 / 20 Nov, 2026
  const named = new RegExp(`(\\d{1,2})\\s*(${MONTHS.join('|')})[a-z]*\\.?,?\\s*(\\d{2,4})`, 'gi');
  while ((m = named.exec(text)) !== null) {
    const r = ok(+m[1], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[3]);
    if (r) return r;
  }
  // 20-11-2026, 20/11/26, "20-11 -2026" (year split onto the next OCR line)
  const dmy = /(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4}|\d{2})(?!\d)/g;
  while ((m = dmy.exec(text)) !== null) {
    const r = ok(+m[1], +m[2], +m[3]);
    if (r) return r;
  }
  // "Date 20 Nov," ... "2026" or "Date,20-11" ... "-2026 Time": year on another line, order unknown.
  const years = [];
  lines.forEach((l) => {
    const ym = /(?:^|[^\d])(20[2-3]\d)(?!\d)/.exec(l);
    if (ym && !/tpin|tel|sdc|invoice\s*n/i.test(l)) years.push(+ym[1]);
  });
  const y = years.length ? years[0] : latest.getFullYear();
  const dn = new RegExp(`(\\d{1,2})\\s*(${MONTHS.join('|')})[a-z]*`, 'i').exec(text);
  if (dn && years.length) {
    const r = ok(+dn[1], MONTHS.indexOf(dn[2].toLowerCase()) + 1, y);
    if (r) return r;
  }
  const dm = /date\W{0,3}(\d{1,2})\s*[-/.]\s*(\d{1,2})(?![\d/.-]*\d{2})/i.exec(text);
  if (dm && years.length) {
    const r = ok(+dm[1], +dm[2], y);
    if (r) return r;
  }
  return null;
}

export function findMerchant(lines) {
  const letters = (l) => (l.match(/[A-Za-z]/g) || []).length;
  const tidy = (l) => l.replace(/^[^A-Za-z0-9&]+/, '').replace(/&(?=\S)/g, '& ').replace(/\s+/g, ' ').trim();
  const cands = lines
    .map((l, i) => ({ l: l.trim(), i }))
    .filter(({ l }) => {
      const up = (l.match(/[A-Z]/g) || []).length;
      return (
        COMPANY_WORD.test(l) && !SKIP_NAME_LINE.test(l) && !/,/.test(l) &&
        letters(l) >= 6 && letters(l) / l.length >= 0.6 && up / letters(l) >= 0.6 &&
        (/\s/.test(l.trim()) || letters(l) >= 10) // a lone "LIMITED" is a fragment, not a name
      );
    });
  if (!cands.length) return '';
  cands.sort((x, y) => letters(y.l) - letters(x.l) || x.i - y.i);
  const best = cands[0];
  let name = tidy(best.l);
  // Names often wrap onto a second line ("... & ENG" / "INEERING LIMITED", "& HARDWARE SALES").
  const next = (lines[best.i + 1] || '').trim();
  if (
    next && !/(limited|ltd)\s*$/i.test(name) && next.length < 35 && !SKIP_NAME_LINE.test(next) && !/\d{3}/.test(next) &&
    (/^&/.test(next) || COMPANY_WORD.test(next))
  ) {
    name = `${name} ${tidy(next)}`;
  }
  return name.slice(0, 160);
}

export function findReference(lines) {
  for (const l of lines) {
    const m =
      /Invoice\s*No\.?[ \t]*:?[ \t]*([A-Za-z0-9/]{3,})/i.exec(l) ||
      /Receipt\s*No\.?[ \t]*:?[ \t]*([A-Za-z0-9/]{3,})/i.exec(l);
    if (m && /\d/.test(m[1])) return m[1].slice(0, 40);
  }
  return '';
}

export function findPaymentType(lines) {
  const text = lines.join(' ');
  const m = /payment\s*type\s*:?\s*(cash|card|mobile\s*money|momo|airtel|mtn|bank|cheque)/i.exec(text);
  if (m) return m[1].toLowerCase().replace(/\s+/g, '_');
  if (/\bcash\b/i.test(text)) return 'cash';
  return '';
}

// How receipt-like a set of lines is: used to pick the best of several photo rotations.
export function receiptScore(lines) {
  let s = 0;
  lines.forEach((l) => {
    if (/total|tpin|invoice|receipt|cash|date|vat|amount|qty|description|customer/i.test(l)) s += 3;
    if (/\d/.test(l)) s += 1;
    if (/[A-Za-z]{4,}/.test(l)) s += 1;
  });
  return s;
}

export function parseReceipt(lines, now = new Date()) {
  const clean = (lines || []).map((l) => String(l || '').trim()).filter(Boolean);
  const { amount, confidence } = findAmount(clean);
  const date = findDate(clean, now);
  const merchant = findMerchant(clean);
  const warnings = [];
  if (amount === null) warnings.push("Couldn't find a total: type the amount.");
  else if (confidence < 0.6) warnings.push('The total is a guess: please check the amount.');
  if (!date) warnings.push("Couldn't find the date on the receipt: check the date.");
  if (!merchant) warnings.push("Couldn't read the shop name.");
  return {
    amount,
    amountConfidence: confidence,
    date,
    merchant,
    reference: findReference(clean),
    paymentType: findPaymentType(clean),
    lineCount: clean.length,
    warnings,
  };
}
