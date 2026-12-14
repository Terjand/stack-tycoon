// Balance simulator: a bot plays Stack Tycoon in fast-forward and reports when
// each prestige and system unlock happens.  Usage:
//   node tools/sim.js [days=30] [preset=new|old] [verbose]
const vm = require('vm'), fs = require('fs'), path = require('path');
const days = +(process.argv[2] || 30), preset = process.argv[3] || 'new', verbose = process.argv.includes('verbose');

const ctx = { console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'core.js'), 'utf8') + `
globalThis.G = { get S() { return S; }, get PCT() { return PCT; }, T, setNow: f => { NOW = f; }, setRand: f => { RAND = f; },
  reset: () => { S = DEF(); sync(); }, buildPU, sync, recalc, step, tick, autoBuy, buyAllUp, hire, buyPU, PU, RD, buyRD, rdAvail,
  claim, held, sell, ipo, singularity, sharesFor, ips, OPEN, MD, ml, startTrain, accept, cSlots, buyRack, rackCost, setAlloc,
  freeCores, WL, SU, buySU, sl, pb, rpRate, num, dur, tSlots, sigmaFor };`, ctx);
const G = ctx.G;

if (process.env.IPO) G.T.ipoNeed = +process.env.IPO;
if (preset === 'old') { // the 1.0.0 patent rules, for comparison
  Object.assign(G.T, { pBase: 1e12, pK: 100, pExp: .5, pBonus: 1, puAll: 20, puAllStep: 1.5, puBiz: 5, puBizStep: 1.8 });
  G.buildPU();
}
let seed = 12345;
G.setRand(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
let t = 0;
G.setNow(() => t * 1000);
G.reset();

const fmt = s => G.dur(s);
const log = [], first = {};
let runStart = 0, lastClick = 0, sales = 0;
const end = days * 86400;
while (t < end) {
  const S = G.S, runT = t - runStart;
  const dt = Math.min(30, Math.max(2, runT / 60));
  // player actions
  if (t - lastClick >= 2) { lastClick = t; for (let i = 0; i < 10; i++) if (S.owned[i] && !S.mgr[i]) S.run[i] = true; }
  for (let i = 0; i < 10; i++) if (S.owned[i]) G.hire(i);
  G.buyAllUp();
  G.autoBuy();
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

  G.step(dt); t += dt; G.tick();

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
  const g = G.sharesFor(G.S.patents);
  if (g >= Math.max(1, G.S.shares)) {
    const rpBefore = G.rpRate();
    G.ipo();
    log.push([t, `IPO #${G.S.ipos}: +${G.num(g)} shares (held ${G.num(G.S.shares)}), research ${G.num(rpBefore)}/s, AI levels ${Object.values(G.S.ml).reduce((a, b) => a + b, 0)}, racks ${G.S.racks}`]);
    runStart = t;
  }
  if (G.sigmaFor() >= Math.max(1, G.S.sigmaTot)) {
    const s = G.singularity();
    log.push([t, `SINGULARITY #${G.S.sing}: +${s} points`]);
    runStart = t;
  }
}
const S = G.S;
for (const [tt, m] of log) if (verbose || !m.startsWith('sale') || /sale #(1|2|3|4|5|10|20|50|100|200|500)\b/.test(m)) console.log(fmt(tt).padStart(9), ' ', m);
console.log(`--- after ${days} days: sales ${sales}, IPOs ${S.ipos}, singularities ${S.sing}, shares ${G.num(S.shares)}, rep ${G.num(S.rep)}, racks ${S.racks}, RD ${S.rd.length}/${G.RD.length}, ach ${S.ach.length}, cash ${G.num(S.cash)}, total ${G.num(S.total)}`);
if (process.env.DUMP) { G.S.last = Date.now(); G.S.start = Date.now() - 3600e3; G.S.first = Date.now() - days * 86400e3; fs.writeFileSync(process.env.DUMP, JSON.stringify(G.S)); }
