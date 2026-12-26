// ABN sole trader buying an electric car: the sums. No page code in here.
// Rates are 2026-27 and are held constant for later years unless noted. Checked 26 December 2026.
globalThis.ABN = (() => {
  const CAR_LIMIT = 69883; // ATO, car thresholds from 1 July 2026
  const LCT_LIMIT = 91661; // ATO, luxury car tax threshold, fuel-efficient cars
  const WRITE_OFF = 20000; // ATO, instant asset write-off, permanent from 1 July 2026
  const POOL = { first: 0.15, later: 0.3 }; // ATO, small business pool
  const DV = 0.25; // diminishing value, 200% / 8 years effective life
  const KM = { cap: 5000, first: 0.91, later: 0.89 }; // ATO: 91c in 2026-27 only; 89c base after that
  const OFFSET = { rate: 0.16, most: 1000 }; // ATO, small business income tax offset
  // Smallest lease residual by term, ATO ID 2002/1004. Fees and the two months before the first
  // payment are the ones the novated lease site uses.
  const LEASE = { residual: [0, 0.6563, 0.5625, 0.4688, 0.375, 0.2813], setup: 500, admin: 300, deferred: 2, longest: 5 };
  const BANDS = [[190000, 51370, 0.45], [135000, 31020, 0.37], [45000, 4020, 0.3], [18200, 0, 0.15]];

  const DEFAULTS = {
    price: 60000, onRoad: 3000, rego: 900, profit: 100000, other: 0, business: 60, gst: true, years: 5,
    pay: 'loan', term: 5, rate: 7.59, deposit: 0, balloon: 0, km: 15000, energy: 5.47, insurance: 2440, service: 700,
    dep: 'pool', resale: 40, offset: 6, leaseRate: 9.6,
  };

  function basicTax(x, year) { // before any offset
    const b = BANDS.find(([over]) => x > over);
    const t = b ? b[1] + (x - b[0]) * b[2] : 0;
    return year > 0 ? t - Math.max(0, Math.min(45000, x) - 18200) * 0.01 : t; // 15% band is 14% from 1 July 2027
  }

  function tax(income, year = 0) { // income tax less the low income offset, plus Medicare levy
    const x = Math.max(0, income), t = basicTax(x, year);
    const lito = x <= 37500 ? 700 : x <= 45000 ? 700 - (x - 37500) * 0.05 : Math.max(0, 325 - (x - 45000) * 0.015);
    return Math.max(0, t - lito) + Math.min(x * 0.02, Math.max(0, x - 28011) * 0.1);
  }

  // The same, less the small business offset: 16% of the tax on the business share of income, up to
  // $1,000. A car claim lowers that share, so it can cost some of the offset.
  function due(profit, other, year = 0) {
    const x = profit + other;
    if (x <= 0) return 0;
    const offset = Math.min(OFFSET.most, OFFSET.rate * basicTax(x, year) * profit / x);
    return Math.max(0, tax(x, year) - offset);
  }

  // Resale guess: 40% of the price after 5 years, falling by the same share every year.
  const resaleGuess = (years) => Math.round(100 * 0.4 ** (years / 5));

  // Monthly, in arrears, balloon with the last payment. The car can be kept for longer or shorter
  // than the loan runs; what is still owed at the end is paid off then.
  function loan(i) {
    const months = i.term * 12, r = i.rate / 1200;
    const principal = i.pay === 'loan' ? Math.max(0, i.price - i.deposit) : 0;
    const balloon = principal * i.balloon / 100;
    const pay = r ? (principal - balloon * (1 + r) ** -months) * r / (1 - (1 + r) ** -months) : (principal - balloon) / months;
    const interest = [];
    let owed = principal;
    for (let y = 0; y < i.years; y++) {
      let sum = 0;
      for (let m = 0; m < 12 && y < i.term; m++) { const c = owed * r; sum += c; owed += c - pay; }
      interest.push(sum);
    }
    const left = i.years < i.term ? owed : 0;
    return { principal, balloon, pay, left, interest, total: interest.reduce((a, b) => a + b, 0) };
  }

  // One run: method 'logbook' or 'km', sold at the end or kept.
  function run(i, method, sold) {
    const biz = i.business / 100, L = loan(i);
    // GST: none on rego and stamp duty; the credit stops at 1/11 of the car limit.
    const fullCredit = Math.min(Math.max(0, i.price - i.onRoad), CAR_LIMIT) / 11;
    const carCredit = i.gst ? fullCredit * biz : 0;
    // The first year's rego sits in the drive-away price. It is a yearly cost, not part of the car.
    const regoYear1 = Math.min(i.rego, i.onRoad);
    const cost = i.price - regoYear1 - carCredit;
    const base = Math.min(cost, CAR_LIMIT);
    const taxed = (i.insurance + i.service + i.km * i.energy / 100); // yearly costs with GST in them
    const runCredit = i.gst ? taxed / 11 * biz : 0;
    // Sale: GST is 1/11 of the price, less an adjustment for the private share.
    const price = i.price * i.resale / 100;
    const saleGst = sold && i.gst
      ? price / 11 - Math.min(price / 11 * (1 - biz), fullCredit * (1 - biz)) : 0;
    const proceeds = (price - saleGst) * Math.min(1, CAR_LIMIT / cost); // scaled down when the car limit bit

    const rows = [];
    let pool = 0, value = base, carried = 0;
    for (let y = 0; y < i.years; y++) {
      const last = sold && y === i.years - 1;
      const running = (taxed * biz - runCredit) + i.rego * biz;
      let dep = 0, back = 0, interest = L.interest[y] * biz, runs = running;
      if (method === 'km') {
        dep = interest = 0;
        runs = Math.min(KM.cap, i.km * biz) * (y ? KM.later : KM.first);
      } else if (i.dep === 'pool') {
        const added = y ? 0 : base * biz;
        const closing = pool + added - (last ? proceeds * biz : 0);
        if (closing < 0) { back = -closing; pool = 0; }
        else {
          dep = closing < WRITE_OFF ? closing : pool * POOL.later + added * POOL.first;
          dep = Math.min(dep, closing);
          pool = closing - dep;
        }
      } else {
        const d = value * DV;
        dep = d * biz; value -= d;
        if (last) { const gap = (proceeds - value) * biz; if (gap > 0) back = gap; else dep -= gap; }
      }
      // A loss is carried to a later year of the business, not set against wages.
      const claim = dep + interest + runs, room = Math.max(0, i.profit + back);
      const used = Math.min(claim + carried, room);
      const lost = claim + carried - used;
      const saved = due(i.profit, i.other, y) - due(i.profit + back - used, i.other, y);
      carried = lost;
      rows.push({ dep, interest, running: runs, back, claim, saved, runCredit, carried });
    }
    const add = (k) => rows.reduce((a, r) => a + r[k], 0);
    const taxSaved = add('saved'), claim = add('claim');
    const gstBack = carCredit + add('runCredit');
    const gross = i.price + L.total + taxed * i.years + i.rego * i.years - regoYear1;
    const net = gross - gstBack - taxSaved;
    return { method, rows, loan: L, carCredit, gstBack, runGst: add('runCredit'), taxSaved, claim, gross, net, saleGst, price, carried,
      dep: add('dep'), interest: add('interest'), running: add('running') };
  }

  // What the money could have earned by the end: [month, amount] pairs, at the offset rate.
  const lostOn = (flows, months, rate) => flows.reduce((a, [t, x]) => a + x * ((1 + rate / 1200) ** (months - t) - 1), 0);

  // Payments and refunds for an ABN purchase. Tax comes back at the end of each year.
  function abnFlows(i, r) {
    const L = r.loan, end = i.years * 12, flows = [[0, i.price - L.principal], [3, -r.carCredit]];
    const taxed = i.insurance + i.service + i.km * i.energy / 100;
    for (let m = 1; m <= end; m++) {
      if (m <= i.term * 12) flows.push([m, L.principal ? L.pay : 0]);
      const year = Math.ceil(m / 12) - 1;
      flows.push([m, (taxed + (year ? i.rego : i.rego - Math.min(i.rego, i.onRoad))) / 12]);
    }
    if (i.term <= i.years) flows.push([i.term * 12, L.balloon]); else flows.push([end, L.left]);
    r.rows.forEach((x, y) => flows.push([(y + 1) * 12, -x.saved - x.runCredit]));
    return flows;
  }

  // A novated lease on the same car, paid from wages. Exempt electric cars only. The lease runs for
  // up to five years; after that the car is owned privately and its costs are paid after tax.
  function novated(i) {
    const base = i.price - i.onRoad;
    if (base > LCT_LIMIT) return { why: 'price' };
    const term = Math.min(i.years, LEASE.longest), months = term * 12, r = i.leaseRate / 1200;
    const cost = i.price - Math.min(base, CAR_LIMIT) / 11;
    const residual = cost * LEASE.residual[term];
    let factor = 0;
    for (let k = LEASE.deferred; k < months; k++) factor += (1 + r) ** -k;
    const rentals = (cost + LEASE.setup - residual * (1 + r) ** -months) / factor * (months - LEASE.deferred);
    const energy = i.km * i.energy / 100;
    const pre = rentals / term + energy + i.rego * (term - 1) / term + (i.insurance + i.service) / 1.1 + LEASE.admin;
    if (i.other < pre) return { why: 'wages' };
    const flows = [[months, residual * 1.1]];
    for (let m = 1; m <= i.years * 12; m++) {
      const y = Math.ceil(m / 12) - 1;
      const yearly = y < term ? pre - (due(i.profit, i.other, y) - due(i.profit, i.other - pre, y))
        : energy + i.insurance + i.service + i.rego;
      flows.push([m, yearly / 12]);
    }
    return { flows, pre, term, residual: residual * 1.1, monthly: flows[1][1], net: flows.reduce((a, [, x]) => a + x, 0) };
  }

  // The three ways side by side: money paid, what that money could have earned, and after selling.
  function compare(i) {
    const end = i.years * 12, price = i.price * i.resale / 100;
    const row = (id, net, flows, keep, more) => {
      const lost = lostOn(flows, end, i.offset);
      return { id, net, lost, total: net + lost, sold: net + lost - keep, ...more };
    };
    const abn = (pay) => {
      const c = compute({ ...i, pay }, false);
      return row(pay, c.best.net, abnFlows({ ...i, pay }, c.best), c.sale.keep);
    };
    const n = novated(i);
    return [abn('loan'), abn('cash'), n.why ? { id: 'lease', why: n.why }
      : row('lease', n.net, n.flows, price, { monthly: n.monthly, residual: n.residual, term: n.term })];
  }

  function compute(given = {}, ways = true) {
    const i = { ...DEFAULTS, ...given };
    const logbook = run(i, 'logbook', false), km = run(i, 'km', false);
    const best = logbook.net <= km.net ? logbook : km;
    const sold = run(i, best.method, true);
    const saleTax = best.taxSaved - sold.taxSaved;
    return { input: i, logbook, km, best, ways: ways ? compare(i) : null,
      sale: { price: sold.price, gst: sold.saleGst, tax: saleTax, keep: sold.price - sold.saleGst - saleTax,
        net: best.net - (sold.price - sold.saleGst - saleTax) } };
  }
  return { compute, tax, due, abnFlows, resaleGuess, DEFAULTS, CAR_LIMIT, LCT_LIMIT, KM };
})();
