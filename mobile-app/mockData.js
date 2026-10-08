// Mock data for Track B screens.
//
// These numbers are NOT randomly invented — they are taken from the
// actual outputs of Track A (Notebooks 1, 2 and 3) for user U03
// ("Family breadwinner", base income ZMW 14,000), so the app already
// tells a story consistent with the real analysis. Once the FastAPI
// backend exists, every value here is replaced by a live API call —
// each block below documents the endpoint it stands in for.

export const userName = 'U03 — Family breadwinner';
export const currency = 'ZMW';

// GET /api/transactions/recent — from clean_transactions.csv, user U03
export const recentTxns = [
  { date: '2026-06-30', merchant: 'Fuel (TOTAL)', category: 'Transport', amount: 38.63 },
  { date: '2026-06-30', merchant: 'Bolt', category: 'Transport', amount: 48.22 },
  { date: '2026-06-29', merchant: 'Puma Energy', category: 'Transport', amount: 53.88 },
  { date: '2026-06-29', merchant: 'Shoprite', category: 'Groceries', amount: 515.66 },
  { date: '2026-06-28', merchant: 'Hair / personal care', category: 'Personal & Other', amount: 47.08 },
  { date: '2026-06-28', merchant: 'Pick n Pay Kitwe', category: 'Groceries', amount: 61.42 },
  { date: '2026-06-27', merchant: 'Airtel Airtime', category: 'Airtime & Data', amount: 123.46 },
  { date: '2026-06-24', merchant: 'ZESCO bill', category: 'Utilities', amount: 640.10, flagged: true },
  { date: '2026-06-20', merchant: 'School fees top-up', category: 'Education', amount: 380.00 },
  { date: '2026-06-15', merchant: 'Landlord', category: 'Rent & Housing', amount: 3194.91 },
];

// GET /api/forecast?user=U03&month=2026-07
// lastMonthSpend from monthly_spend_by_category.csv (June 2026 actual);
// forecastNextMonth = Notebook 2's seasonal-naive winner, carried into
// Notebook 3; budget = Notebook 3's rule-based suggested budget (each
// category's own 6-month average, trimmed by how "trimmable" that
// category is) — Track A step 3 is now built; see budget_recommendations.csv.
export const forecasts = [
  { category: 'Rent & Housing', lastMonthSpend: 3194.91, forecastNextMonth: 2771.56, budget: 3618.14 },
  { category: 'Groceries', lastMonthSpend: 2853.83, forecastNextMonth: 2711.67, budget: 2963.13 },
  { category: 'Transport', lastMonthSpend: 2159.02, forecastNextMonth: 1503.73, budget: 1472.99 },
  { category: 'Savings & Family Support', lastMonthSpend: 1355.20, forecastNextMonth: 1194.10, budget: 1218.44 },
  { category: 'Education', lastMonthSpend: 1314.47, forecastNextMonth: 1081.25, budget: 3037.53 },
  { category: 'Utilities', lastMonthSpend: 1086.65, forecastNextMonth: 837.21, budget: 794.36 },
  { category: 'Entertainment & Eating Out', lastMonthSpend: 631.91, forecastNextMonth: 492.24, budget: 491.61 },
  { category: 'Airtime & Data', lastMonthSpend: 501.87, forecastNextMonth: 411.25, budget: 523.89 },
  { category: 'Personal & Other', lastMonthSpend: 431.08, forecastNextMonth: 491.44, budget: 363.26 },
  { category: 'Health', lastMonthSpend: 0.00, forecastNextMonth: 0.00, budget: 263.10 },
].map((f) => ({
  ...f,
  variance: f.forecastNextMonth - f.budget,
  variancePct: f.budget === 0 ? 0 : ((f.forecastNextMonth - f.budget) / f.budget) * 100,
  isOverBudget: f.forecastNextMonth - f.budget > 0,
}));

// GET /api/spend/monthly-total?user=U03&months=6 — for the Home mini-chart
// Real monthly totals from monthly_spend_by_category.csv, user U03.
export const monthlyTotals = [
  { label: 'Jan', value: 19704.29 },
  { label: 'Feb', value: 12351.62 },
  { label: 'Mar', value: 12131.55 },
  { label: 'Apr', value: 18447.06 },
  { label: 'May', value: 15120.53 },
  { label: 'Jun', value: 13528.94 },
];

export const totalForecastNextMonth = forecasts.reduce((s, f) => s + f.forecastNextMonth, 0);
export const totalBudget = forecasts.reduce((s, f) => s + f.budget, 0);
export const overBudgetCategories = forecasts
  .filter((f) => f.isOverBudget)
  .sort((a, b) => b.variance - a.variance);
