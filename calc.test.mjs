import test from 'node:test';
import assert from 'node:assert/strict';
import './calc.js';
const { compute, tax } = globalThis.ABN;
const near = (a, b, d = 1) => assert.ok(Math.abs(a - b) <= d, `${a} vs ${b}`);

test('tax at $100,000 matches the ATO table by hand', () => near(tax(100000), 4020 + 55000 * 0.3 + 2000));
test('before tax, matches the novated lease site: $95,693 with the loan, $83,403 cash', () => {
  near(compute().logbook.gross, 95693); near(compute({ pay: 'cash' }).logbook.gross, 83403);
});
test('no business use saves nothing and selling owes nothing', () => {
  const r = compute({ business: 0 });
  near(r.logbook.net, r.logbook.gross, 0.01); near(r.sale.tax + r.sale.gst, 0, 0.01);
});
test('car GST credit: share of 1/11, capped at the car limit', () => {
  near(compute().logbook.carCredit, 57000 / 11 * 0.6, 0.01);
  near(compute({ price: 90000, business: 100 }).logbook.carCredit, 6353);
  assert.equal(compute({ gst: false }).logbook.gstBack, 0);
});
test('pool by hand: 15%, 30%, then written off under $20,000', () => {
  const b = (60000 - 900 - 57000 / 11 * 0.6) * 0.6, d = compute().logbook.rows.map((r) => r.dep);
  // 33,595 -> 28,556 -> 19,989, which is under the line in year 3
  near(d[0], b * 0.15); near(d[1], b * 0.85 * 0.3); near(d[2], b * 0.85 * 0.7); assert.equal(d[3], 0);
});
test('depreciation never passes the business share of the cost, or the car limit', () => {
  for (const dep of ['pool', 'dv']) for (const business of [30, 100]) {
    const r = compute({ dep, business, price: 90000 }).logbook;
    assert.ok(r.dep <= 69883 * business / 100 + 0.01);
  }
});
test('a cheap used car is written off in year 1', () => near(compute({ price: 19000, onRoad: 900, business: 100, gst: false }).logbook.rows[0].dep, 18100));
test('selling: total depreciation less the amount added back equals the real loss in value, both methods', () => {
  for (const dep of ['pool', 'dv']) {
    const i = { dep, business: 100, gst: false, other: 0 };
    const r = compute(i);
    // 100% business, no GST: cost 59,100, sold for 24,000, so 35,100 deductible in all
    const kept = r.logbook.dep, soldTax = r.sale.tax;
    const expected = (kept - 35100) * 0.32;
    near(soldTax, expected, 60);
  }
});
test('GST on sale is the business share', () => near(compute().sale.gst, 24000 / 11 * 0.6, 0.01));
test('loan with a balloon clears to the balloon; more interest', () => {
  const a = compute().logbook.loan, b = compute({ balloon: 30 }).logbook.loan;
  near(a.pay * 60 - 60000, a.total, 0.01); near(b.pay * 60 + 18000 - 60000, b.total, 0.01); assert.ok(b.total > a.total);
  near(compute({ rate: 0 }).logbook.loan.pay, 1000, 0.01);
});
test('cents per km stops at 5,000 km', () => near(compute().km.rows[0].running, 4550, 0.01));
test('a small business cannot push a loss onto wages', () => {
  const r = compute({ profit: 5000, other: 95000 }).logbook;
  assert.ok(r.taxSaved <= 5000 * 5 * 0.32 + 1); assert.ok(r.carried > 0);
});
test('kept past the loan: no more interest, yearly costs go on', () => {
  const a = compute().logbook, b = compute({ years: 10 }).logbook;
  near(a.loan.total, b.loan.total, 0.01); assert.equal(b.loan.interest[5], 0); near(b.loan.pay, a.loan.pay, 0.001);
  near(b.gross - a.gross, 5 * (820.5 + 2440 + 700 + 900), 0.01); assert.equal(b.rows.length, 10);
});
test('sold before the loan ends: what was paid plus what is owed equals the price plus interest', () => {
  const l = compute({ years: 3, term: 7 }).logbook.loan;
  near(l.pay * 36 + l.left, 60000 + l.total, 0.01);
});
test('resale guess', () => { const g = globalThis.ABN.resaleGuess; assert.deepEqual([g(5), g(10)], [40, 16]); });

// A side business next to a job.
const side = { price: 65000, onRoad: 2400, rego: 850, business: 50, profit: 25000, other: 90000 };
test('small business offset: by hand at $30,000 profit and $100,000 wages', () => {
  const { due } = globalThis.ABN;
  near(tax(130000) - due(30000, 100000), 1000, 0.01); // 16% of 29,520 x 30/130 is 1,090, so the cap
  near(tax(110000) - due(10000, 100000), 0.16 * (4020 + 65000 * 0.3) * 10 / 110, 0.01);
  assert.equal(due(0, 100000), tax(100000));
});
test('claims cost some of the offset, never more than the $1,000 a year there is to lose', () => {
  const r = compute(side).logbook;
  const plain = r.rows.reduce((a, x, y) => a + tax(115000, y) - tax(115000 - x.claim, y), 0);
  assert.ok(r.taxSaved < plain && plain - r.taxSaved <= 5000, `${r.taxSaved} vs ${plain}`);
});
test('payments and refunds add up to the total cost', () => {
  for (const x of [{}, { pay: 'cash' }, { balloon: 30 }, { years: 3, term: 7, balloon: 20 }, { years: 10, term: 7, deposit: 9000 }, { onRoad: 500 }]) {
    const r = compute({ ...side, ...x });
    near(globalThis.ABN.abnFlows(r.input, r.best).reduce((a, [, v]) => a + v, 0), r.best.net, 0.01);
  }
});
test('money earning nothing costs nothing; paying cash gives up the most', () => {
  assert.ok(compute({ ...side, offset: 0 }).ways.every((w) => Math.abs(w.lost) < 0.001));
  const [loan, cash, lease] = compute(side).ways;
  assert.ok(cash.lost > loan.lost && cash.lost > lease.lost);
});
test('one payment today at 6% for a year, by hand', () => {
  const a = compute({ ...side, offset: 6, years: 1, business: 0, pay: 'cash', km: 0, insurance: 0, service: 0, rego: 0 }).ways[1];
  near(a.lost, 65000 * (1.005 ** 12 - 1), 0.01);
});
test('no lease without the wages for it, or over the luxury threshold', () => {
  assert.equal(compute({ other: 0 }).ways[2].why, 'wages'); assert.equal(compute({ other: 200000, price: 100000 }).ways[2].why, 'price');
});
