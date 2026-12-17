// Balance simulator: a bot plays Stack Tycoon in fast-forward and reports when
// each prestige and system unlock happens.  Usage:
//   node tools/sim.js [days=30] [preset=new|old] [verbose]
const vm = require('vm'), fs = require('fs'), path = require('path');
const days = +(process.argv[2] || 30), preset = process.argv[3] || 'new', verbose = process.argv.includes('verbose');

const ctx = { console };
vm.createContext(ctx);
// playerBuy: how the bot buys by hand (the cheapest milestone, else single units), before auto-buy is researched
const PLAYER_BUY = `
function playerBuy() {
  let bought = 0, res = 0;
  // unit contracts come first, and their cost is kept aside until it can be paid
  for (const c of S.active) if (c.k === 'units' && !c.re && S.owned[c.i] < c.target) {
    const k = c.target - S.owned[c.i], m = cost(c.i, k);
    if (m <= S.cash - res) { buyN(c.i, k, true); bought++; } else res += m;
  }
  for (let n = 0; n < 60; n++, bought++) {
    let best = -1, bc = Infinity, bk = 0;
    for (let i = 0; i < N; i++) {
      const o = S.owned[i], nx = MS.find(t => t > o), k = nx ? nx - o : 1, c = cost(i, k);
      if (c < bc) { bc = c; best = i; bk = k; }
    }
    if (best < 0 || bc > S.cash - res) {
      // can't reach the next milestone anywhere: buy the cheapest single unit instead
      let b1 = -1, c1 = Infinity;
      for (let i = 0; i < N; i++) { const c = cost(i, 1); if (c < c1) { c1 = c; b1 = i; } }
      if (b1 < 0 || c1 > (S.cash - res) * .5) break;
      buyN(b1, 1, true);
    } else buyN(best, bk, true);
  }
  if (bought) recalc();
}
`;
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'core.js'), 'utf8') + PLAYER_BUY + `
globalThis.G = { get S() { return S; }, get PCT() { return PCT; }, T, setNow: f => { NOW = f; }, setRand: f => { RAND = f; },
  reset: () => { S = DEF(); sync(); }, buildPU, sync, recalc, step, tick, autoBuy, playerBuy, buyAllUp, hire, buyPU, PU, RD, buyRD, rdAvail,
  claim, held, sell, buyN, cost, ipo, fileIpo, singularity, sharesFor, ips, OPEN, MD, ml, startTrain, accept, cSlots, buyRack, rackCost, setAlloc,
  freeCores, WL, SU, buySU, sl, pb, rpRate, num, dur, tSlots, sigmaFor, pay, cyc, B, NAT, DM, buyAcq, acqCost, ACQ, QA, buyQ, ql, branch, tlFor, tlNext, singReady, qbRate, sigMul, setMkt: v => { MKT_ON = v; }, updMarket, get curPhase() { return curPhase; }, MARKET };`, ctx);
const G = ctx.G;
// CAL=path: play with market phases off and write the natural gap table for core.js
const CAL = process.env.CAL; if (CAL && process.env.CALOFF) G.setMkt(false);
const calB = [];

if (process.env.IPO) G.T.ipoNeed = +process.env.IPO;
if (preset === 'old') { // the 1.0.0 patent rules, for comparison
  Object.assign(G.T, { pBase: 1e12, pK: 100, pExp: .5, pBonus: 1, puAll: 20, puAllStep: 1.5, puBiz: 5, puBizStep: 1.8 });
  G.buildPU();
}
let seed = +process.env.SEED || 12345;
G.setRand(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
let t = 0;
G.setNow(() => t * 1000);
G.reset();

const fmt = s => G.dur(s);
const log = [], first = {};
let runStart = 0, lastClick = 0, sales = 0;
// LEAD=1: which business earns the most per second, how long each one leads,
// and the order of leaders within early, middle and late runs
const LEAD = !!process.env.LEAD, leadT = Array(10).fill(0), leadLog = [];
let curLead = -1, leadSince = 0; let designedLead = 0; const byP = {}, byL = [], relN = Array(5).fill(0), relNear = Array(5).fill(0);
const SNAP = [3 * 3600, 6 * 3600, 86400, 7 * 86400, 20 * 86400], snapDone = {};
function trackLead(dt) {
  let best = -1, bv = 0;
  for (let i = 0; i < 10; i++) if (G.S.owned[i]) { const v = G.pay(i) / G.cyc(i); if (v > bv) { bv = v; best = i; } }
  if (best < 0) return;
  leadT[best] += dt;
  if (G.S.life > 1e12) { let n = 0, near = 0; for (let i = 0; i < 10; i++) if (i !== best && G.S.owned[i]) { const r = G.pay(i) / G.cyc(i) / bv; if (r >= .4) n++;  if (r >= .4 && r <= .85) near++; } relN[Math.min(4, n)] += dt; { const k = G.curPhase, P = byP[k] || (byP[k] = { t: 0, miss: 0, lead: Array(10).fill(0), rel: Array(10).fill(0) }); P.t += dt; if (n === 0) P.miss += dt; P.lead[best] += dt; if (k >= 0 && best === G.MARKET[k].lead) designedLead += dt; for (let i = 0; i < 10; i++) if (G.S.owned[i]) P.rel[i] += dt * Math.log10(G.pay(i) / G.cyc(i) / bv); } relNear[Math.min(4, near)] += dt; }
  // income relative to the leader, by stage of the run (log10 of this run's earnings, in steps of 10)
  const L = Math.floor(Math.log10(Math.max(1, G.S.life)) / 10);
  const b = byL[L] || (byL[L] = { t: 0, rel: Array(10).fill(0), own: Array(10).fill(0), w: Array(10).fill(0) });
  b.t += dt;
  for (let i = 0; i < 10; i++) if (G.S.owned[i]) { b.rel[i] += dt * Math.log10(G.pay(i) / G.cyc(i) / bv); b.w[i] += dt; b.own[i] += dt * G.S.owned[i]; }
  for (const m of SNAP) if (!snapDone[m] && t >= m && G.S.runs > 0 && t - runStart > 0) {
    snapDone[m] = true;
    const v = G.B.map((_, i) => G.S.owned[i] ? G.pay(i) / G.cyc(i) : 0), tot = v.reduce((a, b) => a + b, 0);
    console.log('share of income at ' + fmt(t).trim() + ' (run ' + G.S.runs + ', ' + fmt(t - runStart).trim() + ' in): ' + v.map((x, i) => G.B[i].n.split(' ')[0] + ' ' + (x / tot * 100).toPrecision(2) + '%').join(', '));
  }
  if (best !== curLead) { leadLog.push([t, best, G.S.runs]); curLead = best; leadSince = t; }
}
// CON=1: how contracts end (done or missed) and how much of their time they took
const CON = !!process.env.CON, conSeen = new Map(), conRes = [];
let conDone = 0;
function trackCon() {
  const S = G.S, now = new Set(S.active);
  for (const c of S.active) if (!conSeen.has(c)) conSeen.set(c, { t, k: c.k });
  for (const [c, v] of conSeen) if (!now.has(c)) { const ok = S.cDone > conDone; if (ok) conDone++; conRes.push({ day: v.t / 86400, k: v.k, ok, f: (t - v.t) / c.dur }); conSeen.delete(c); }
  conDone = S.cDone;
}
const end = days * 86400;
while (t < end) {
  const S = G.S, runT = t - runStart;
  if (CON) trackCon();
  const dt = Math.min(30, Math.max(2, runT / 60));
  // player actions
  if (t - lastClick >= 2) { lastClick = t; for (let i = 0; i < 10; i++) if (S.owned[i] && !S.mgr[i]) S.run[i] = true; }
  for (let i = 0; i < 10; i++) if (S.owned[i]) G.hire(i);
  G.buyAllUp();
  if (G.S.rd.includes('a2') && G.S.autoBuy) G.autoBuy(); else G.playerBuy();
  const h = G.held();
  for (const p of G.PU) {
    if (G.S.pu.includes(p.id)) continue;
    const share = p.type === 'all' || p.type === 'speed' ? .4 : .15;
    if (p.cost <= G.held() * share) G.buyPU(p);
  }
  for (const r of G.RD.filter(G.rdAvail).sort((a, b) => a.cost - b.cost)) if (!G.buyRD(r)) break;
  while (G.accept(0));
  if (G.OPEN.clu()) {
    while (G.rackCost() <= S.cash * .2) G.buyRack();
    const order = ['p', 'r', 'l', 's', 't'];
    let k = 0; while (G.freeCores() > 0) G.setAlloc(order[k++ % 5], 1);
  }
  if (G.OPEN.ai()) {
    while (S.train.length < G.tSlots()) {
      const m = G.MD.filter(m => !S.train.some(x => x.id === m.id)).sort((a, b) => G.ml(a.id) - G.ml(b.id))[0];
      G.startTrain(m.id);
    }
  }
  for (const u of G.SU) G.buySU(u);
  if (G.OPEN.acq()) while (G.buyAcq()) log.push([t, 'acquisition #' + G.S.acq]);
  if (G.OPEN.qc()) for (let n = 0; n < 50; n++) { const q = G.QA.filter(q => G.ql(q.id) < q.max).sort((a, b) => a.cost(G.ql(a.id)) - b.cost(G.ql(b.id)))[0]; if (!q || !G.buyQ(q)) break; }

  G.step(dt); t += dt; G.tick();
  if (LEAD) trackLead(dt);
  if (CAL) {
    // natural income = income without the market multiplier, measured along the real (market on) playthrough
    const nat = i => G.pay(i) / G.cyc(i) / G.DM[i];
    let bv = 0; for (let i = 0; i < 10; i++) if (S.owned[i]) bv = Math.max(bv, nat(i));
    const k = Math.floor(Math.log10(Math.max(1, S.life)) / 5), c = calB[k] || (calB[k] = { s: Array(10).fill(0), w: Array(10).fill(0) });
    for (let i = 0; i < 10; i++) if (S.owned[i] && bv > 0) { c.s[i] += dt * Math.log10(nat(i) / bv); c.w[i] += dt; }
  }

  for (const k in G.OPEN) if (!first[k] && G.OPEN[k]()) { first[k] = t; log.push([t, 'unlock ' + k]); }
  const marks = { rd8: S.rd.length >= 8, rd16: S.rd.length >= 16, rdAll: S.rd.length >= G.RD.length, rep1k: S.rep >= 1e3, rep1M: S.rep >= 1e6,
    rack5: S.racks >= 5, rack10: S.racks >= 10, ai10: Object.values(S.ml).reduce((a, b) => a + b, 0) >= 10, ai40: Object.values(S.ml).reduce((a, b) => a + b, 0) >= 40,
    cash1e50: S.best >= 1e50, cash1e75: S.best >= 1e75, cash1e100: S.best >= 1e100, cash1e125: S.best >= 1e125, cash1e150: S.best >= 1e150, cash1e200: S.best >= 1e200, cash1e300: S.best >= 1e300 };
  for (const k in marks) if (marks[k] && !first[k]) { first[k] = t; log.push([t, 'reached ' + k]); }
  // decisions
  const c = G.claim(), H = G.held(), pct = G.PCT, oldM = G.pb(), newM = 1 + pct * (H + c) ** G.T.pBonus;
  if (c > 0 && (newM >= 2 * oldM || (runT > 4 * 3600 && newM >= 1.3 * oldM))) {
    sales++;
    const income = G.ips();
    G.sell();
    log.push([t, `sale #${sales} after ${fmt(runT)}: +${G.num(c)} patents (held ${G.num(G.held())}), income was ${G.num(income)}/s`]);
    runStart = t;
  }
  if (G.sharesFor(G.S.patents) >= 1) G.fileIpo(); // files once the first share is ready
  const g = G.sharesFor(G.S.patents);
  if (g >= Math.max(1, G.S.shares)) {
    const rpBefore = G.rpRate();
    G.ipo();
    log.push([t, `IPO #${G.S.ipos}: +${G.num(g)} shares (held ${G.num(G.S.shares)}), research ${G.num(rpBefore)}/s, AI levels ${Object.values(G.S.ml).reduce((a, b) => a + b, 0)}, racks ${G.S.racks}`]);
    runStart = t;
  }
  // by hand: only when it doubles the points; with the autopilot, also when the run's points have stalled
  if (G.ql('pilot') ? G.singReady() : G.sigmaFor() >= Math.max(1, G.S.sigmaTot)) {
    const s = G.singularity();
    log.push([t, `SINGULARITY #${G.S.sing}: +${s} points (total ${G.num(G.S.sigmaTot)}), acquisitions ${G.S.acq}, quantum ${JSON.stringify(G.S.qa)}, qubits/s ${G.num(G.qbRate())}`]);
    runStart = t;
  }
  if (G.OPEN.mv() && G.tlFor() >= 1) {
    const g = G.branch();
    log.push([t, `BRANCH #${G.S.mv}: +${g} timelines (held ${G.S.tl})`]);
    runStart = t;
  }
}
const S = G.S;
for (const [tt, m] of log) if (verbose || !m.startsWith('sale') || /sale #(1|2|3|4|5|10|20|50|100|200|500)\b/.test(m)) console.log(fmt(tt).padStart(9), ' ', m);
if (CON) for (const [lo, hi] of [[0, 1], [1, 3], [3, 10], [10, 31]]) for (const k of ['units', 'earn']) {
  const r = conRes.filter(x => x.k === k && x.day >= lo && x.day < hi), ok = r.filter(x => x.ok), fs = ok.map(x => x.f).sort((a, b) => a - b);
  const q = p => fs.length ? (fs[Math.floor(p * (fs.length - 1))] * 100).toFixed(0) + '%' : '-';
  console.log(`contracts day ${lo}-${hi} ${k.padEnd(5)}: ${r.length} taken, ${r.length ? (ok.length / r.length * 100).toFixed(0) : '-'}% delivered; time used: 10th ${q(.1)}, median ${q(.5)}, 90th ${q(.9)}, under 10% of the time: ${fs.length ? (fs.filter(f => f < .1).length / fs.length * 100).toFixed(0) : '-'}%`);
}
if (CON) console.log('reputation earned in total: ' + G.num(G.S.repTot) + ', delivered ' + G.S.cDone + ', missed ' + G.S.cFail);
console.log(`--- after ${days} days: sales ${sales}, IPOs ${S.ipos}, singularities ${S.sing}, timelines ${S.tl}, acquisitions ${S.acq}, shares ${G.num(S.shares)}, rep ${G.num(S.rep)}, racks ${S.racks}, RD ${S.rd.length}/${G.RD.length}, ach ${S.ach.length}, cash ${G.num(S.cash)}, total ${G.num(S.total)}`);
if (CAL) {
  // gap to the leader, negated, per bracket; unseen businesses copy their neighbour, unseen brackets copy the last
  const rows = []; let prev = Array(10).fill(0);
  for (let k = 0; k < calB.length; k++) {
    const c = calB[k], row = prev.slice();
    if (c) for (let i = 0; i < 10; i++) if (c.w[i] > 0) row[i] = Math.round(-c.s[i] / c.w[i] * 100) / 100;
    for (let i = 1; i < 10; i++) if (!c || !c.w[i]) row[i] = Math.max(row[i], row[i - 1]);
    rows.push(row); prev = row;
  }
  fs.writeFileSync(CAL, JSON.stringify(rows));
  console.log('calibration rows:', rows.length);
}
if (LEAD) {
  const tot = leadT.reduce((a, b) => a + b, 0);
  console.log('\nTime each business is the top earner per second:');
  leadT.forEach((v, i) => console.log('  ' + G.B[i].n.padEnd(15), (v / tot * 100).toFixed(1).padStart(5) + '%', fmt(v).padStart(9)));
  const rt = relN.reduce((a, b) => a + b, 0);
  console.log('\nOther businesses at 40%+ of the leader (time share, past $1e12 in a run): ' + relN.map((v, k) => k + (k === 4 ? '+' : '') + ': ' + (v / rt * 100).toFixed(0) + '%').join('  '));
  console.log('…of which between 40% and 85%: ' + relNear.map((v, k) => k + (k === 4 ? '+' : '') + ': ' + (v / rt * 100).toFixed(0) + '%').join('  '));
  console.log('The phase\'s own leader is on top ' + (designedLead / rt * 100).toFixed(0) + '% of the time');
  console.log('\nBy market phase: time, time with nobody near, who actually led, income vs leader (10^x)');
  for (const k of Object.keys(byP).sort((a, b) => a - b)) { const P = byP[k], nm = k < 0 ? 'none' : G.MARKET[k].n, ld = P.lead.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).filter(x => x[0] > 0).slice(0, 2).map(x => G.B[x[1]].n.split(' ')[0] + ' ' + (x[0] / P.t * 100).toFixed(0) + '%').join(', ');
    console.log('  ' + nm.padEnd(16) + fmt(P.t).padStart(9) + '  miss ' + (P.miss / P.t * 100).toFixed(0).padStart(3) + '%  led by ' + ld.padEnd(26) + P.rel.map(x => (x / P.t).toFixed(1).padStart(6)).join('')); }
  console.log('\nIncome vs the leader (10^x), by run earnings; time spent in brackets');
  console.log('  run earned   time      ' + G.B.map(b => b.n.slice(0, 6).padStart(7)).join(''));
  byL.forEach((b, L) => { if (b) console.log('  1e' + String(L * 10).padEnd(4) + '–   ' + fmt(b.t).padStart(8) + '  ' + b.rel.map((x, i) => (b.w[i] ? (x / b.w[i]).toFixed(1) : '·').padStart(7)).join('')); });
  console.log('  average units owned:');
  byL.forEach((b, L) => { if (b) console.log('  1e' + String(L * 10).padEnd(4) + '             ' + b.own.map((x, i) => (b.w[i] ? Math.round(x / b.w[i]) : '·').toString().padStart(7)).join('')); });
  const runsOf = r => leadLog.filter(x => x[2] === r).map(x => fmt(x[0]).trim() + ' ' + G.B[x[1]].n).join(' → ');
  const mx = G.S.runs;
  for (const r of [0, 1, 2, 5, 20, 100, 300, 600, 1000, 1400].filter(r => r <= mx)) console.log('  run ' + r + ': ' + (runsOf(r) || '(no change)'));
}
if (process.env.DUMP) { G.S.last = Date.now(); G.S.start = Date.now() - 3600e3; G.S.first = Date.now() - days * 86400e3; fs.writeFileSync(process.env.DUMP, JSON.stringify(G.S)); }
