// Run: node tests/receipt.test.mjs
// Inputs imitate what OCR returns for the four real receipts (names/numbers as printed,
// including the messy parts: split labels/values, a year broken onto the next line).
import assert from 'node:assert/strict';
import { parseReceipt, findAmount, findDate, receiptScore } from '../receipt.js';

const NOW = new Date(2026, 10, 30);
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };

const JANKI = [
  'JANKI CONSTRUCTION & ENG', 'INEERING LIMITED', '406 110040,Town CENTR, Solwezi, ZAMBIA',
  '240 CHIMPAMWE ROAD, Mansa, ZAMBIA', 'TPIN : 1001855114', '0979203777', 'TAX Invoice',
  'Date 20 Nov, 2026', 'Time 16:30:32', 'Invoice No.: 12952',
  'Smart Invoice Number : INV003000000120/170009', 'Smart Invoice Signature: TWEGVI6DW7UPEFKY',
  'SDC ID: SDC003000120', 'MRC No: WIS0019130', 'Items',
  '173745 FENCE WIRE 6FEET 2MMX30MT (A)  K5,500', '2 Qty 2,750 Each Vat 758.621',
  'Excl Total K4,741.379', 'Tax Total K758.621', 'Sale Total: K5,500', 'Payment Type: Cash',
  'Paid Amount: K5,500', 'Change: K 0', 'Units Bought 2', 'Cashier Name: Vicky', 'Sale No. 99732120',
  'ZRA Invoice: INV003000000120/170009', 'STANDARD RATED (A) @ 16% Tax K 758.6207 Total :4', '741.3793',
];
const AMICO = [
  'Tax Invoice', 'AMICO INVESTMENTS LIMITED', 'TPIN: 1002390699', 'TEL: +260774858857',
  'EMAIL: Amicohardwer@gmail.com', 'CASHIER: CHOKSI SAFVAN', 'Customer TPIN: 097623', 'Customer Name: WALK IN CUSTOMER',
  'Currency', 'ZMW', 'HORSE PIPE 50MTR', '700.0000x3', 'A-16% 2,100.00', 'Taxable Std Rated', 'Subtotal', 'VAT', 'TOTAL AMOUNT',
  '1,810.3448', '1,810.3448', '289.6552', '2,100.00', 'CASH', '2,100.00', 'ITEM NUMBER : 1',
  'SDC INFORMATION', 'Date: 20-11', '-2026 Time: 15:24:32', 'SDC ID : SDC0010002670',
];
const MOONLITE = [
  'MOONLITE GENERAL CONSTRUCTION', '& HARDWARE SALES', 'Motor Rewinding, Auto Electrical Maintenance, Welding and General Suppliers.',
  'P.O.Box 710541', 'Tel: 260-2-821146', 'MANSA', 'Cell: 0977-480983', '0967-132475', 'TPIN #: 1000268322', 'CASH SALE', 'No. 26938',
  'Ms: MANSA', 'Date: 20/11/26', 'Qty', 'Description', '@', 'K', 'Amount', 'n', '03', 'Beer', '150', '450', 'TOTAL K', '450', 'Signature: A.CHIBALE',
];
const RK = [
  'R. K WHOLESALE', 'Dealers in: Fertilizers, Agricultural Seeds, Agro Chemicals, Stock Feeds, Maize,', 'Soya Beans, Mealie Meal, Maize Bran etc',
  'Great North Road', 'Plot No. 26568', 'P.O. Box 37491', 'Lusaka - Zambia', 'Cell: +260 977 889 277', 'TPIN: 1000059444',
  'GOODS ISSUED NOTE', 'No. 181725', 'Date: 20/11/26', 'Qty', 'Description', '03', 'UREA K3,000', '03', 'D-COMPOUND K3,000', 'K6,000',
  'Released by: Esther B', 'Signature:',
];

test('Janki: printed ZRA invoice', () => {
  const r = parseReceipt(JANKI, NOW);
  assert.equal(r.amount, 5500); assert.equal(r.date, '2026-11-20');
  assert.match(r.merchant, /^JANKI CONSTRUCTION & ENG/); assert.match(r.merchant, /LIMITED$/);
  assert.equal(r.reference, '12952'); assert.equal(r.paymentType, 'cash');
  assert.ok(r.amountConfidence >= 0.9 && r.warnings.length === 0, JSON.stringify(r));
});
test('Amico: labels and values on separate lines, year split across lines', () => {
  const r = parseReceipt(AMICO, NOW);
  assert.equal(r.amount, 2100); assert.equal(r.date, '2026-11-20');
  assert.equal(r.merchant, 'AMICO INVESTMENTS LIMITED'); assert.equal(r.paymentType, 'cash');
});
test('Moonlite: handwritten cash sale', () => {
  const r = parseReceipt(MOONLITE, NOW);
  assert.equal(r.amount, 450); assert.equal(r.date, '2026-11-20');
  assert.equal(r.merchant, 'MOONLITE GENERAL CONSTRUCTION & HARDWARE SALES');
});
test('R.K Wholesale: total is the sum of two equal items, not the repeated item', () => {
  const r = parseReceipt(RK, NOW);
  assert.equal(r.amount, 6000); assert.equal(r.date, '2026-11-20'); assert.equal(r.merchant, 'R. K WHOLESALE');
});
test('phone numbers, TPINs and times are never read as money', () => {
  assert.equal(findAmount(['TPIN : 1001855114', 'Tel 0979203777', 'Time 16:30:32', 'Cell: +260 977 889 277']).amount, null);
});
test('dates: formats, future dates and nonsense are handled', () => {
  assert.equal(findDate(['Date 20 Nov, 2026'], NOW), '2026-11-20');
  assert.equal(findDate(['20/11/26'], NOW), '2026-11-20');
  assert.equal(findDate(['2026-11-20 14:00'], NOW), '2026-11-20');
  assert.equal(findDate(['25-12-2030'], NOW), null);       // future
  assert.equal(findDate(['31/02/2026'], NOW), null);       // not a real day
  assert.equal(findDate(['no date here'], NOW), null);
});
test('nothing readable gives warnings, not guesses', () => {
  const r = parseReceipt(['hello', 'world'], NOW);
  assert.equal(r.amount, null); assert.ok(r.warnings.length >= 2);
});
test('rotation scoring prefers the readable orientation', () => {
  assert.ok(receiptScore(JANKI) > receiptScore(['lPJ', 'oo^', '5S', 'ptr', 'q', 'wm']));
});

// ---- patterns seen when a real OCR engine read photos of these receipts ----
test('scrambled line order (labels and values far apart) still finds the total and date', () => {
  const lines = ['741.3793', 'Date 20 Nov,', 'Invoice No.:', 'Time 16:30:32', 'Units Bought 2', 'Sale No.99732120', 'SDC ID:SDC0030000120',
    '2026', '2Qty2,750 EachVat758.621', '12952', 'TPIN :', '406 110040,Town CENTR, Solwezi,', '173745 FENCE WIRE 6FEET 2MMX30MT (A)',
    'Excl Total K4,741.379', 'Paid Amount:K5,500', 'Tax Total K758.621', 'Payment Type: Cash', 'Sale Total: K5,500', 'Change: K 0', 'K5,500'];
  const r = parseReceipt(lines, NOW);
  assert.equal(r.amount, 5500); assert.equal(r.date, '2026-11-20'); assert.equal(r.reference, '');
});
test('receipt numbers and phone fragments are not totals; unreadable handwriting gives no amount', () => {
  const r = parseReceipt(['Cell:0977-480983', '0967-132475', '86692', '181225', '20lu26', 'TOTALKHSO'], NOW);
  assert.equal(r.amount, null);
});
test('a shop tagline is not mistaken for the shop name', () => {
  const r = parseReceipt(['Motor Rewinding, Auto Electrical Maintenance, Welding and General Suppliers.', '\u2605\u2605MOONLITEGENERAL CONSTRUCTION', '&HARDWARE SALES', 'LIMITED'], NOW);
  assert.equal(r.merchant, 'MOONLITEGENERAL CONSTRUCTION & HARDWARE SALES');
});
test('a lone "LIMITED" fragment is not a name', () => {
  assert.equal(parseReceipt(['LIMITED', 'ENG', 'INEERING'], NOW).merchant, '');
});
test('"Invoice No.:" with the number on another line does not grab the next word', () => {
  assert.equal(parseReceipt(['Invoice No.:', 'Time 16:30:32'], NOW).reference, '');
});
console.log(`\n${n} receipt tests passed`);
