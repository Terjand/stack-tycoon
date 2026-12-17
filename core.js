// Stack Tycoon game rules and state. No page code here: index.html and the
// balance simulator (tools/sim.js) both load this file.
const VERSION = '1.6.0'; // keep equal to package.json; the release build checks this
let NOW = () => Date.now();
let RAND = Math.random;
const HOOK = { toast() {}, snd() {}, reset() {}, leet() {} };
const CAP = 1e300; // cash ceiling, keeps numbers inside floating-point range
const SING_NEED = 1e115; // cash in one run that opens the Singularity

// ---------- businesses ----------
// name, base cost, cost growth, cycle seconds, revenue per unit per cycle, icon, sysadmin cost, sysadmin name
const B = [
  ['Help desk', 5, 1.07, 1, 1, 'desk', 1e3, 'Riley, night-shift tech'],
  ['Web agency', 72, 1.15, 3, 54, 'web', 15e3, 'Sam, front-end lead'],
  ['App studio', 900, 1.14, 6, 600, 'app', 1e5, 'Jo, mobile architect'],
  ['Web hosting', 11e3, 1.13, 12, 4800, 'host', 5e5, 'Alex, network engineer'],
  ['Cloud platform', 13e4, 1.12, 30, 55e3, 'cloud', 12e6, 'Kim, platform SRE'],
  ['Security firm', 16e5, 1.11, 90, 66e4, 'shield', 1e8, 'Morgan, security chief'],
  ['Data center', 2e7, 1.10, 300, 8e6, 'dc', 11e8, 'Taylor, facilities lead'],
  ['AI lab', 25e7, 1.09, 1200, 1e8, 'ai', 11e9, 'Quinn, research director'],
  ['Quantum lab', 32e8, 1.08, 4800, 12e8, 'quantum', 25e10, 'Avery, lab physicist'],
  ['Satellite net', 4e10, 1.07, 21600, 32e9, 'sat', 4e12, 'Casey, mission control'],
].map(a => ({ n: a[0], b: a[1], g: a[2], t: a[3], r: a[4], ic: a[5], mc: a[6], mn: a[7] }));
const N = B.length;

const range = (a, b, s) => { const r = []; for (let x = a; x <= b; x += s) r.push(x); return r; };
const SPD = [25, 50, 100, 200, 300, 400];
const P3 = range(500, 1500, 100), P5 = range(1750, 5000, 250), P7 = range(5500, 10000, 500);
const LEET = 1337; // a small extra milestone: profit ×1.337
const MS = [...SPD, ...P3, LEET, ...P5, ...P7].sort((a, b) => a - b);
const ALLMS = [25, 50, 100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 6500, 8000, 10000];

function roman(n) {
  let s = '';
  for (const [a, b] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']])
    while (n >= a) { s += b; n -= a; }
  return s;
}
const rn = n => n > 1 ? ' ' + roman(n) : '';

// ---------- cash upgrades (reset on sale) ----------
const UPN = [
  ['Ticket macros', 'Remote desktop', 'Knowledge base', 'Chatbot triage', 'Self-service portal', 'Follow-the-sun shifts'],
  ['Component library', 'CDN caching', 'Static site builds', 'Design tokens', 'A/B testing', 'Headless CMS'],
  ['Hot reload', 'Crash analytics', 'Cross-platform SDK', 'Push campaigns', 'Beta channel', 'Store optimisation'],
  ['NVMe arrays', 'Auto-renewals', 'One-click installs', 'Edge caching', 'DDoS scrubbing', 'IPv6 rollout'],
  ['Autoscaling', 'Spot instances', 'Container orchestration', 'Serverless functions', 'Multi-region', 'Reserved capacity'],
  ['Zero trust', 'Penetration testing', 'SOC automation', 'Bug bounty program', 'Threat intel feeds', 'Red team'],
  ['Liquid cooling', 'Hot aisle containment', 'Solar roof', 'Fiber backbone', 'Modular pods', 'Heat reuse'],
  ['GPU clusters', 'Mixed precision', 'Synthetic data', 'Model distillation', 'Eval harness', 'Custom silicon'],
  ['Error correction', 'Dilution fridge', 'Qubit stacking', 'Cryo-CMOS', 'Photon links', 'Logical qubits'],
  ['Laser links', 'Reusable launches', 'Phased arrays', 'Ground stations', 'Orbit shells', 'Debris tracking']];
const ALLN = ['Agile standups', 'Continuous integration', 'Infrastructure as code', 'Observability stack', 'Platform team', 'Chaos engineering', 'Internal dev portal', 'Remote-first office'];
const UP_EXP = .8, UP_DIV = 20; // upgrade prices follow the business price (and the ladder starts lower)
const UP = [];
for (let r = 0; ; r++) {
  const base = 2.5e5 * 10 ** (r * 4);
  if (base > CAP) break;
  B.forEach((b, i) => {
    // scales with the business's own price, so a late business's upgrades are never cheaper than the business itself
    const c = base / UP_DIV * (b.b / B[0].b) ** UP_EXP;
    if (c <= CAP) UP.push({ id: 'u' + r + '_' + i, b: i, m: 3, cost: c, name: UPN[i][r % 6] + rn(Math.floor(r / 6) + 1), d: b.n + ' profit ×3' });
  });
  const ca = base * 10 ** 3.6;
  if (ca <= CAP) UP.push({ id: 'a' + r, b: -1, m: 3, cost: ca, name: ALLN[r % 8] + rn(Math.floor(r / 8) + 1), d: 'All profit ×3' });
  const cq = base * 10 ** 2.2;
  if (r % 3 === 1 && cq <= CAP) UP.push({ id: 'q' + r, b: -2, v: .02, cost: cq, name: 'Patent attorney' + rn(Math.floor(r / 3) + 1), d: 'Patent bonus 15% stronger' });
}
UP.sort((a, b) => a.cost - b.cost);
const UPI = Object.fromEntries(UP.map(u => [u.id, u]));

// ---------- tuning knobs (the simulator overrides these to compare) ----------
const T = {
  pBase: 1.7e11, pK: 50, pExp: 1 / 3, // patents = pK * (eraEarnings / pBase) ^ pExp * multipliers
  pBonus: .5,                      // profit bonus = 1 + strength * patents ^ pBonus
  puAll: 400, puAllStep: 1.6,      // patent upgrade "all profit ×3" costs
  puBiz: 80, puBizStep: 1.8,       // per-business patent upgrade costs
  rpK: .008,                       // research per second scale
  ipoNeed: 1e20, shExp: .3,         // shares = (era patents / ipoNeed) ^ shExp
  ipoFirst: 1e18,                   // the first IPO of the game gives 1 share from here, so the last stretch before it is shorter
  ipoFile: 1e16,                    // patents to file for an IPO (opens the IPO menu)
};

// ---------- patent upgrades (cost patents; reset on IPO) ----------
const PU = [];
function buildPU() {
  PU.length = 0;
  ['Open-source foundation', 'Standards committee', 'Industry consortium', 'Global license pool', 'Tech giant merger', 'Planetary grid deal', 'Orbital charter', 'Interplanetary net', 'Galactic registry', 'Universal standard', 'Cosmic consortium', 'Final standard']
    .forEach((n, k) => PU.push({ id: 'pa' + k, type: 'all', m: 3, cost: Math.round(T.puAll * 10 ** (k * T.puAllStep)), name: n, d: 'All profit ×3' }));
  for (let r = 0; r < 8; r++) B.forEach((b, i) => PU.push({ id: 'pb' + r + '_' + i, type: 'biz', b: i, m: 3, cost: Math.round(T.puBiz * 10 ** (r * T.puBizStep + i * .12)), name: b.n + ' patent ' + roman(r + 1), d: b.n + ' profit ×3' }));
  [3e3, 3e6, 3e9, 3e12, 3e15, 3e18].forEach((c, k) => PU.push({ id: 'ps' + k, type: 'speed', m: 1.5, cost: c, name: 'Faster CPUs ' + roman(k + 1), d: 'Every business runs 1.5× faster' }));
  [1500, 1.5e5, 1.5e7, 1.5e9, 1.5e11, 1.5e13].forEach((c, k) => PU.push({ id: 'pp' + k, type: 'pct', v: .02, cost: c, name: 'Patent portfolio ' + roman(k + 1), d: 'Patent bonus 15% stronger' }));
  PU.sort((a, b) => a.cost - b.cost);
  for (const k in PUI) delete PUI[k];
  for (const p of PU) PUI[p.id] = p;
}
const PUI = {};
buildPU();

// ---------- R&D lab (research points; reset on IPO) ----------
const RD = [
  ['o1', 'Operations', 'Lean processes', 'All profit ×2', 40, null],
  ['o2', 'Operations', 'Telemetry', 'All profit ×3', 600, 'o1'],
  ['o3', 'Operations', 'Capacity planning', 'All profit ×5', 9e3, 'o2'],
  ['o4', 'Operations', 'Self-healing systems', 'All profit ×10', 15e4, 'o3'],
  ['o5', 'Operations', 'Global edge network', 'All profit ×25', 3e6, 'o4'],
  ['o6', 'Operations', 'Planet-scale operations', 'All profit ×100', 6e7, 'o5'],
  ['s1', 'Performance', 'Faster builds', 'Every business runs 1.5× faster', 100, null],
  ['s2', 'Performance', 'Smarter caching', 'Speed milestones give ×2.5 instead of ×2', 2500, 's1'],
  ['s3', 'Performance', 'Parallel pipelines', 'Every business runs 2× faster', 4e4, 's2'],
  ['s4', 'Performance', 'Economies of scale', 'Profit milestones give one more multiple (×3 becomes ×4)', 8e5, 's3'],
  ['l1', 'Legal', 'Patent clerk', 'Patents gained ×1.5', 200, null],
  ['l2', 'Legal', 'IP strategy', 'Patent bonus 15% stronger', 3e3, 'l1'],
  ['l3', 'Legal', 'Prior art search', 'Patents gained ×2', 5e4, 'l2'],
  ['l4', 'Legal', 'Licensing desk', 'Patent bonus 30% stronger', 1e6, 'l3'],
  ['a1', 'Automation', 'Hiring pipeline', 'Sysadmins are hired automatically', 150, null],
  ['a2', 'Automation', 'Purchase scripts', 'Businesses are bought automatically', 1500, 'a1'],
  ['a3', 'Automation', 'Upgrade bot', 'Upgrades are bought automatically', 2e4, 'a2'],
  ['a4', 'Automation', 'Exit planner', 'Sells the company automatically at a patent target you set', 3e5, 'a3'],
  ['a5', 'Automation', 'Patent agent', 'Patent upgrades under 1% of your patents are bought automatically', 5e6, 'a4'],
  ['r1', 'Research', 'Lab assistants', 'Research ×2', 80, null],
  ['r2', 'Research', 'Peer review', 'Research ×3', 2e3, 'r1'],
  ['r3', 'Research', 'Research grants', 'Research ×5', 3e4, 'r2'],
  ['r4', 'Research', 'Field sales team', 'Reputation from contracts ×2', 5e5, 'r3'],
  ['r5', 'Research', 'Moonshot division', 'Research ×10', 1e7, 'r4'],
  ['x1', 'Frontier', 'Quantum compilers', 'All profit ×1,000', 1e9, 'o6'],
  ['x2', 'Frontier', 'Neuromorphic chips', 'Every business runs 3× faster', 1e10, 's4'],
  ['x3', 'Frontier', 'Global patent office', 'Patents gained ×5', 1e11, 'l4'],
  ['x4', 'Frontier', 'Autonomous labs', 'Research ×100', 1e12, 'r5'],
  ['x5', 'Frontier', 'Training accelerators', 'AI training 3× faster', 1e13, 'x4'],
  ['x6', 'Frontier', 'Exocortex', 'All profit ×1.00 M', 1e15, 'x1'],
  ['x7', 'Frontier', 'Dyson data center', 'All profit ×1.00 B', 1e19, 'x6'],
].map(a => ({ id: a[0], br: a[1], n: a[2], d: a[3], cost: a[4], req: a[5] }));
const RDI = Object.fromEntries(RD.map(r => [r.id, r]));

// ---------- shareholder perks (by shares held; never spent) ----------
const PERK = [
  [3, 'Seed capital', 'Start every run with $1.00 M cash'],
  [5, 'Account manager', 'Contracts can be picked automatically (toggle on the Contracts page)'],
  [15, 'Research director', 'R&D research can be bought automatically, cheapest first (toggle on the R&D page)'],
  [10, 'Turnkey ops', 'Start every run with sysadmins for your first three businesses'],
  [20, 'Bug triage bot', 'Bug reports show up twice as often'],
  [35, 'Lab endowment', 'Automation research survives an IPO'],
  [50, 'Franchise kit', 'Start every run with 25 of each of the first five businesses'],
  [80, 'Hype machine', 'Market events last 50% longer'],
  [120, 'Full staff', 'Start every run with every sysadmin hired'],
  [200, 'Angel network', 'Patents gained ×2'],
  [400, 'Market analyst', 'Auto-buy businesses goes for in-demand businesses first'],
  [700, 'Lab charter', 'The R&D lab is left untouched by an IPO: research and research points are kept'],
  [1000, 'Rolodex', 'One more contract slot'],
  [2500, 'Patent vault', 'Keep 1% of your patents through an IPO'],
  [5000, 'Founders’ circle', 'Start every run with $1.00 Sp cash'],
  [1e4, 'Institutional backing', 'Research ×10'],
  [1e5, 'Blue chip', 'All profit ×1.00 M'],
];
// Institutional memory (Singularity upgrade) keeps the automation perks after shares reset
const MEMORY_PERKS = [5, 15, 35];
const perk = n => S.shares >= n || (MEMORY_PERKS.includes(n) && sl('memory') > 0);

// ---------- cluster (racks bought with cash; kept until the Singularity) ----------
const WL = [
  ['p', 'Profit', 'All profit ×(1 + cores)²'],
  ['r', 'Research', 'Research ×(1 + cores)'],
  ['l', 'Legal', 'Patents gained ×(1 + cores ÷ 4)'],
  ['s', 'Sales', 'Reputation gained ×(1 + cores ÷ 4)'],
  ['t', 'Training', 'AI training ×(1 + cores ÷ 2)'],
];

// ---------- AI models (levels are permanent) ----------
const MD = [
  ['sup', 'Ops copilot', 'All profit ×1.5 per level'],
  ['code', 'Code assistant', 'Research ×1.5 per level'],
  ['deal', 'Deal negotiator', 'Reputation ×1.3 per level; level 3 adds a contract slot'],
  ['draft', 'Patent drafter', 'Patents gained ×1.25 per level'],
  ['trend', 'Trend forecaster', 'Market events last 10% longer and arrive 10% sooner per level (up to double)'],
  ['auto', 'Ops autopilot', 'Every business 1.15× faster per level'],
  ['infra', 'Infra planner', 'Racks cost ÷10 per level; level 5 unlocks the rack autobuyer'],
].map(a => ({ id: a[0], n: a[1], d: a[2] }));

// ---------- Singularity upgrades (cost singularity points) ----------
const SU = [
  ['time', 'Time dilation', 'The whole game runs 50% faster per level', l => 2 * 2 ** l, 20],
  ['profit', 'Recursive improvement', 'All profit ×1,000 per level', l => 1 + l, 100],
  ['patent', 'Patent singularity', 'Patents gained ×10 per level', l => 2 * 2 ** l, 20],
  ['shares', 'Infinite float', 'Shares gained ×2 per level', l => 3 * 2 ** l, 20],
  ['start', 'Instant infrastructure', 'Every run starts with all sysadmins and 100 of each business', () => 2, 1],
  ['keeprd', 'Eternal research', 'R&D and research points survive an IPO', () => 3, 1],
  ['slot2', 'Second accelerator', 'Train two AI models at once', () => 4, 1],
  ['autoipo', 'Autonomous board', 'Lets you go public automatically when it would double your shares', () => 5, 1],
  ['memory', 'Institutional memory', 'Automation research and the Account manager, Research director and Lab endowment perks survive a Singularity', () => 4, 1],
  ['sched', 'Model scheduler', 'Lets AI training move on to your lowest-level model each time a model levels up', () => 3, 1],
].map(a => ({ id: a[0], n: a[1], d: a[2], cost: a[3], max: a[4] }));

// ---------- Acquisitions (after the Singularity; kept through it) ----------
// Each rival bought: all profit ×10 and Singularity points ×1.05.
const ACQ = ['Bytewise Labs', 'Nimbus Hosting', 'Kernel & Sons', 'Packetforge', 'Lattice Data', 'Halcyon Systems', 'Ironclad Security', 'Quillstack',
  'Obsidian Cloud', 'Parsec Networks', 'Bitbarn', 'Tessellate AI', 'Monolith Compute', 'Helix Storage', 'Cedarline Analytics', 'Zephyr Telecom',
  'Orbital Relay', 'Strata Robotics', 'Meridian Quantum', 'Omnicorp Holdings'];
const acqCost = k => 1e120 * 1e8 ** k / 10 ** ql('anneal');
function buyAcq() { if (S.acq >= ACQ.length) return false; const c = acqCost(S.acq); if (c > S.cash) return false; S.cash -= c; S.acq++; recalc(); return true; }

// ---------- Quantum lab (qubits accrue in real time; kept through the Singularity) ----------
const QA = [
  ['shor', "Shor's algorithm", 'Singularity points ×1.15 per level', l => 10 * 3 ** l, 30],
  ['grover', "Grover's search", 'The whole game runs 5% faster per level', l => 25 * 4 ** l, 20],
  ['anneal', 'Quantum annealing', 'Acquisitions cost ÷10 per level', l => 50 * 8 ** l, 10],
  ['qec', 'Error correction', 'Qubits ×1.3 per level', l => 100 * 8 ** l, 20],
  ['desk', 'Acquisition desk', 'Lets acquisitions be bought automatically', () => 200, 1],
  ['pilot', 'Singularity autopilot', 'Lets the Singularity trigger itself when it would at least double your points or your points stop growing, and buys Singularity upgrades', () => 2000, 1],
].map(a => ({ id: a[0], n: a[1], d: a[2], cost: a[3], max: a[4] }));
const ql = id => (S.qa && S.qa[id]) || 0;
// qubits per real second (game speed does not change it)
const qbRate = () => OPEN.qc() ? .015 * (1 + S.sigmaTot) ** .3 * 1.3 ** ql('qec') * Math.sqrt(1 + S.tl) * (tperk(8) ? 3 : 1) : 0;
function buyQ(q) { const l = ql(q.id), c = q.cost(l); if (l >= q.max || c > S.qb) return false; S.qb -= c; S.qa = { ...S.qa, [q.id]: l + 1 }; recalc(); return true; }

// ---------- Multiverse (branch the timeline: the top reset) ----------
// Timelines: Singularity points ×(1 + timelines) and qubits ×√(1 + timelines), plus perks by timelines held.
// Your n-th timeline needs MV_NEED × 3^(n-1) Singularity points earned in one timeline; branching tops you up to that.
const MV_NEED = 1000, MV_STEP = 3;
const tlTarget = () => S.sigmaTot >= MV_NEED ? Math.floor(Math.log(S.sigmaTot / MV_NEED) / Math.log(MV_STEP) + 1e-9) + 1 : 0;
const tlFor = () => Math.max(0, tlTarget() - S.tl);
const tlNext = () => MV_NEED * MV_STEP ** S.tl; // points this timeline for one more timeline
const tperk = n => S.tl >= n;
const TPERK = [
  [1, 'Déjà vu', 'Every timeline starts with Institutional memory, Autonomous board and Model scheduler'],
  [2, 'Quantum continuity', 'Acquisition desk and Singularity autopilot survive branching'],
  [3, 'Quantum scheduler', 'Quantum algorithms can be bought automatically (toggle on the Quantum lab page)'],
  [5, 'Old friends', 'Every timeline starts with your first 5 acquisitions'],
  [8, 'Entanglement', 'Qubits ×3'],
  [12, 'Ancestral memory', 'Singularity points ×3'],
  [20, 'Omniscience', 'All profit ×10 B'],
];
function branch() {
  const g = tlFor(); if (g < 1 || !OPEN.mv()) return 0;
  const k = pick(KEEP_ALL), tl = S.tl + g;
  for (const x of ['sing', 'sigma', 'sigmaTot', 'su', 'acq', 'qb', 'qa', 'peak']) delete k[x];
  // Quantum continuity (2 timelines) keeps the two quantum automations
  const qa = tl >= 2 ? Object.fromEntries(['desk', 'pilot'].filter(id => ql(id)).map(id => [id, 1])) : {};
  newRun({ ...k, tl, mv: S.mv + 1, qa });
  if (tperk(1)) S.su = { memory: 1, autoipo: 1, sched: 1 };
  if (tperk(5)) S.acq = 5;
  recalc();
  return g;
}

// ---------- market events (kinds) ----------
// kind: biz = one business ×2, all = all profit +25%, rp = research ×3,
// rep = contract reputation ×2, cost = businesses 10% cheaper, rack = racks half price
const EV = [
  ['biz', 0, 'Printer apocalypse', 'Every office printer jammed at once. Help desk profit ×2'],
  ['biz', 1, 'Rebrand season', 'Everyone wants a new website. Web agency profit ×2'],
  ['biz', 2, 'Viral app', 'Your client hit #1 on the charts. App studio profit ×2'],
  ['biz', 3, 'Holiday traffic spike', 'Shops scale up for the sales rush. Web hosting profit ×2'],
  ['biz', 4, 'Rival cloud outage', 'Customers are migrating to you. Cloud platform profit ×2'],
  ['biz', 5, 'Zero-day panic', 'A big vulnerability made the news. Security firm profit ×2'],
  ['biz', 6, 'Heat wave contracts', 'Competitors overheated. Data center profit ×2'],
  ['biz', 7, 'Hype cycle', 'Investors can\'t stop talking about AI. AI lab profit ×2'],
  ['biz', 8, 'Breakthrough paper', 'Your qubits made the cover. Quantum lab profit ×2'],
  ['biz', 9, 'Launch window', 'Clear skies over the pad. Satellite net profit ×2'],
  ['all', -1, 'Tech conference week', 'Deals everywhere. All profit +25%'],
  ['rp', -1, 'Research grant', 'A foundation is funding your lab. Research ×3'],
  ['rep', -1, 'Referral wave', 'Happy clients are talking. Reputation from contracts ×2'],
  ['cost', -1, 'Hardware clearance', 'Suppliers are clearing stock. Businesses 10% cheaper'],
  ['rack', -1, 'Rack auction', 'A rival sold off its data hall. Racks half price'],
].map(a => ({ kind: a[0], b: a[1], n: a[2], d: a[3] }));
const EV_OK = { biz: e => S.owned[e.b] > 0, all: () => true, rp: () => OPEN.rd(), rep: () => OPEN.con(), cost: () => true, rack: () => OPEN.clu() };

// ---------- state ----------
const DEF = () => ({
  v: 2, cash: 0, owned: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], prog: Array(N).fill(0), run: Array(N).fill(false), mgr: Array(N).fill(false),
  up: [], pu: [], patents: 0, spent: 0, life: 0, total: 0, best: 0, runs: 0, clicks: 0, bugs: 0,
  start: NOW(), first: NOW(), last: NOW(), mode: '1', notation: 'short', boostUntil: 0, boostM: 1, nextBug: NOW() + 150e3,
  cyc: 0, shares: 0, ipos: 0, ach: [], events: 0, ev: { b: -1, m: 1, until: 0, k: 0 }, nextEv: NOW() + 300e3, sound: true, vol: .5,
  rp: 0, rd: [], autoBuy: true, autoUp: false, autoMgr: false, autoSell: false, autoSellX: 1,
  rep: 0, repTot: 0, cDone: 0, cFail: 0, offers: [], active: [], nextOffer: 0,
  racks: 0, alloc: { p: 0, r: 0, l: 0, s: 0, t: 0 },
  ml: {}, train: [], sing: 0, sigma: 0, sigmaTot: 0, su: {}, autoIpo: false, autoCon: false, autoPU: false, autoRD: false, autoRack: false, autoTrain: false,
  acq: 0, qb: 0, qa: {}, tl: 0, mv: 0, autoAcq: false, autoSing: false, autoQ: false, capped: false, peak: 0, seen: [], fresh: [], perSec: false,
  msT: {}, achT: {}, // when milestones (this run) and achievements were reached
  ipoFiled: false, // filed for an IPO (spent patents to open the IPO menu)
  lol: 0, // times the light-mode button was pressed
  clk: 0, // 1 once the game clock has been checked against a server
});
let S = DEF();

// fast lookups, rebuilt by sync()
let UPS = new Set(), PUS = new Set(), RDS = new Set(), ACHS = new Set();
let UPPER = Array(N).fill(1), UPALL = 1, UPPCT = 0;
function sync() {
  UPS = new Set(S.up); PUS = new Set(S.pu); RDS = new Set(S.rd); ACHS = new Set(S.ach);
  UPPER = Array(N).fill(1); UPALL = 1; UPPCT = 0;
  for (const id of S.up) if (UPI[id]) applyUp(UPI[id]);
  recalc();
}
function applyUp(u) { if (u.b >= 0) UPPER[u.b] *= u.m; else if (u.b === -1) UPALL *= u.m; else UPPCT += u.v; }

const rd = id => RDS.has(id);
const ml = id => S.ml[id] || 0;
const sl = id => S.su[id] || 0;
const lg = x => Math.log10(1 + x);

// ---------- systems and when they open ----------
const OPEN = {
  pat: () => S.runs > 0 || S.patents > 0 || S.ipos > 0 || S.sing > 0 || claim() >= 10,
  rd: () => S.runs > 0 || S.ipos > 0 || S.sing > 0,
  con: () => S.runs >= 5 || S.ipos > 0 || S.sing > 0,
  ipo: () => S.ipoFiled || S.ipos > 0 || S.sing > 0, // bought on the Patents tab
  clu: () => S.ipos > 0 || S.sing > 0,
  ai: () => S.ipos >= 3 || S.sing > 0,
  sing: () => S.ipos >= 5 || S.sing > 0,
  acq: () => S.sing >= 1 || S.mv > 0,
  qc: () => S.sing >= 3 || S.mv > 0,
  mv: () => S.sigmaTot >= MV_NEED || S.mv > 0,
};
const UNLOCKS = [
  ['pat', 'Patents', () => 'Earn ' + money(T.pBase * (10 / T.pK) ** (1 / T.pExp)) + ' in one era'],
  ['rd', 'R&D lab', () => 'Sell the company once'],
  ['con', 'Contracts', () => 'Sell the company 5 times (' + Math.min(S.runs, 5) + ' of 5)'],
  ['ipo', 'IPO', () => 'File for an IPO on the Patents tab (' + num(T.ipoFile) + ' patents)'],
  ['clu', 'Cluster', () => 'Go public once'],
  ['ai', 'AI training', () => 'Go public 3 times (' + Math.min(S.ipos, 3) + ' of 3)'],
  ['sing', 'Singularity', () => 'Go public 5 times (' + Math.min(S.ipos, 5) + ' of 5)'],
  ['acq', 'Acquisitions', () => 'Reach the Singularity once'],
  ['qc', 'Quantum lab', () => 'Reach the Singularity 3 times (' + Math.min(S.sing, 3) + ' of 3)'],
  ['mv', 'Multiverse', () => 'Earn ' + num(MV_NEED) + ' Singularity points (' + num(Math.min(S.sigmaTot, MV_NEED)) + ' so far)'],
];
const nextUnlock = () => UNLOCKS.find(u => !OPEN[u[0]]());

// ---------- multipliers ----------
let MU = Array(N).fill(1), SP = Array(N).fill(1), PCT = .14;
function recalc() {
  let all = UPALL, spd = 1, pct = .14 + UPPCT;
  const per = UPPER.slice();
  for (const id of S.pu) {
    const p = PUI[id]; if (!p) continue;
    if (p.type === 'all') all *= p.m; else if (p.type === 'biz') per[p.b] *= p.m; else if (p.type === 'speed') spd *= p.m; else pct += p.v;
  }
  const mn = Math.min(...S.owned);
  for (const t of ALLMS) if (mn >= t) all *= 2;
  all *= achBonus() * 10 ** S.acq * (tperk(20) ? 1e10 : 1) * (1 + S.shares) * repProfit() * (1 + S.alloc.p) ** 2 * (perk(1e5) ? 1e6 : 1) * 1000 ** sl('profit');
  for (const [id, m] of [['o1', 2], ['o2', 3], ['o3', 5], ['o4', 10], ['o5', 25], ['o6', 100], ['x1', 1e3], ['x6', 1e6], ['x7', 1e9]]) if (rd(id)) all *= m;
  if (rd('s1')) spd *= 1.5;
  if (rd('s3')) spd *= 2;
  if (rd('x2')) spd *= 3;
  spd *= 1.15 ** ml('auto');
  if (rd('l2')) pct += .02;
  if (rd('l4')) pct += .04;
  const fs = rd('s2') ? 2.5 : 2, f = rd('s4') ? 1 : 0;
  all *= 1.5 ** ml('sup');
  for (let i = 0; i < N; i++) {
    const o = S.owned[i];
    let s = spd, m = per[i] * all;
    for (const t of SPD) if (o >= t) s *= fs;
    for (const t of P3) if (o >= t) m *= 3 + f;
    for (const t of P5) if (o >= t) m *= 5 + f;
    for (const t of P7) if (o >= t) m *= 7 + f;
    if (o >= LEET) m *= 1.337;
    SP[i] = s; MU[i] = Math.min(m, 1e290);
  }
  PCT = pct;
}
const held = () => Math.max(0, S.patents - S.spent);
const pb = () => 1 + PCT * held() ** T.pBonus;
const evOn = () => NOW() < S.ev.until && !!EV[S.ev.k];
const evKind = k => evOn() && EV[S.ev.k].kind === k;
const evM = i => evKind('biz') && S.ev.b === i ? 2 : evKind('all') ? 1.25 : 1;
const boost = () => NOW() < S.boostUntil ? S.boostM : 1;
const cyc = i => B[i].t / SP[i];
// ---------- market phases ----------
// As a run earns more, the market moves through themed phases. Each phase has a
// leading business and three runners-up at about 75%, 50% and 35% of the leader. Two parts:
//  NAT: a balancing curve (log10, by run earnings in steps of 1e5) that cancels the
//       natural gap between businesses, measured with tools/sim.js (CAL=…);
//  MARKET: the designed demand per phase, in log10 relative to the leader.
const MKT_OFF = -1.2;                  // businesses outside the phase: about 6% of the leader
const MKT_NORM = -.4;                  // the leader plus three runners-up earn ~2.6× one business; this keeps total income (and pacing) as before
const MARKET = [
  { n: 'Office IT', L: 10, lead: 0, rel: [[2, -.125], [1, -.3], [3, -.456]], d: 'Every small business needs tech support.' },
  { n: 'Dot-com', L: 16, lead: 1, rel: [[3, -.125], [0, -.3], [2, -.456]], d: 'Everyone wants a website.' },
  { n: 'Mobile boom', L: 24, lead: 2, rel: [[4, -.125], [1, -.3], [3, -.456]], d: 'There\'s an app for that.' },
  { n: 'Hosting rush', L: 32, lead: 3, rel: [[6, -.125], [5, -.3], [4, -.456]], d: 'Shops are moving online and need servers.' },
  { n: 'Cloud migration', L: 42, lead: 4, rel: [[3, -.125], [6, -.3], [2, -.456]], d: 'Nobody wants their own servers any more.' },
  { n: 'Breach season', L: 54, lead: 5, rel: [[4, -.125], [0, -.3], [6, -.456]], d: 'Every week brings a new leak.' },
  { n: 'Hyperscale', L: 66, lead: 6, rel: [[4, -.125], [9, -.3], [7, -.456]], d: 'Data centers the size of towns.' },
  { n: 'AI boom', L: 78, lead: 7, rel: [[6, -.125], [8, -.3], [4, -.456]], d: 'Everyone wants a model.' },
  { n: 'Quantum leap', L: 88, lead: 8, rel: [[7, -.125], [5, -.3], [9, -.456]], d: 'Qubits finally behave.' },
  { n: 'Space race', L: 97, lead: 9, rel: [[8, -.125], [6, -.3], [3, -.456]], d: 'Coverage for every corner of the planet.' },
];
const MKT_CYCLE = 4;                   // past the last phase, the phases repeat, one every 4 orders of magnitude…
const MKT_HOURS = 6;                   // …or every 6 hours of the run, whichever comes first (the late game grows slowly)
const NAT = [
  [0.05,0.14,0.18,0.18,0.18,0.18,0.18,0.18,0.18,0.18],
  [1.38,1.23,0.69,0.35,0.13,0.28,0.73,0.73,0.73,0.73],
  [2.52,2.33,1.74,1.35,0.87,0.49,0.38,0.53,0.27,0.27],
  [3.05,3.24,2.6,2.27,1.76,1.42,0.99,0.7,0.54,0],
  [2.87,3.66,3.06,2.68,2.16,1.83,1.35,0.93,0.65,0],
  [2.83,4.08,3.53,3.14,2.55,2.19,1.66,1.17,0.76,0],
  [2.87,4.57,3.98,3.5,2.85,2.48,1.9,1.37,0.8,0],
  [3.03,5.06,4.41,3.9,3.21,2.71,2.13,1.53,0.91,0],
  [3.16,5.59,4.84,4.27,3.58,2.99,2.37,1.7,1,0],
  [3.44,6.09,5.32,4.71,4.03,3.33,2.66,1.89,1.15,0],
  [3.81,6.86,6.04,5.36,4.62,3.83,3.02,2.21,1.31,0],
  [4.08,7.38,6.5,5.74,4.98,4.1,3.17,2.26,1.32,0],
  [4.21,7.72,6.78,5.96,5.12,4.19,3.19,2.2,1.32,0],
  [4.2,7.76,6.77,5.92,5.03,4.08,3.07,2.17,1.25,0],
  [4.12,7.8,6.83,5.91,4.92,3.96,3.12,2.18,1.32,0],
  [4.08,7.91,6.92,5.98,4.93,4.05,3.19,2.39,1.38,0],
  [4.09,8.04,7.03,6.01,5.09,4.23,3.42,2.41,1.47,0],
  [4.13,8.24,7.1,6.21,5.38,4.51,3.59,2.67,1.59,0],
  [4.06,8.34,7.33,6.48,5.64,4.7,3.83,2.74,1.61,0],
  [4.06,8.54,7.63,6.76,5.91,4.84,3.97,2.95,1.74,0],
  [4.1,8.93,7.94,7.07,6.07,5.19,4.17,3.02,1.8,0],
  [4.26,9.21,8.21,7.42,6.34,5.39,4.44,3.29,2.02,0],
  [4.28,9.45,8.45,7.7,6.56,5.66,4.55,3.34,2.09,0],
  [4.31,9.74,8.74,8.01,6.87,5.71,4.66,3.42,2.16,0],
  [4.13,9.95,8.93,7.97,7.1,5.87,4.61,3.35,2.02,0],
  [4.15,10.3,9.12,8.26,7.19,5.98,4.8,3.46,2.05,0],
  [4.06,10.48,9.32,8.41,7.36,6.14,4.91,3.61,2.06,0],
  [4.2,10.79,9.58,8.69,7.58,6.39,5.15,3.73,2.23,0],
  [4.14,11.02,9.74,8.9,7.83,6.6,5.26,3.9,2.2,0],
  [4.25,11.44,10.15,9.1,8.18,6.99,5.58,4.04,2.3,0],
  [4.31,12.19,10.67,9.42,8.64,7.44,5.93,4.22,2.46,0],
];
let MKT_ON = true;
const runL = () => Math.log10(Math.max(1, S.life));
function phaseAt(L) {
  if (L < MARKET[0].L) return -1;
  const last = MARKET[MARKET.length - 1];
  if (L < last.L + MKT_CYCLE) { let k = 0; while (k + 1 < MARKET.length && L >= MARKET[k + 1].L) k++; return k; }
  const hrs = Math.max(0, NOW() - S.start) / 3600e3;
  return (Math.floor((L - last.L - MKT_CYCLE) / MKT_CYCLE) + Math.floor(hrs / MKT_HOURS)) % MARKET.length;
}
function natAt(i, L) {
  const top = NAT.length - 1, x = L / 5;
  if (x >= top) return NAT[top][i] + (NAT[top][i] - NAT[top - 10][i]) / 50 * (L - top * 5); // past the table: follow the trend
  const a = Math.floor(x), f = x - a;
  return NAT[a][i] * (1 - f) + NAT[a + 1][i] * f;
}
const DM = Array(N).fill(1);
let curPhase = -1;
let phaseSince = 0;
function updMarket() {
  const L = runL(), k = MKT_ON ? phaseAt(L) : -1;
  if (k !== curPhase) {
    // announce a shift only when the old phase lasted a while (a fresh run sweeps through early phases in seconds)
    if (k >= 0 && NOW() - phaseSince > 60e3) { HOOK.toast('Market shift: ' + MARKET[k].n + '. ' + MARKET[k].d); HOOK.snd('ev'); }
    phaseSince = NOW();
  }
  curPhase = k;
  if (k < 0) { DM.fill(1); return; }
  // whole orders of magnitude only, so a business's pay holds still between them instead of drifting every tick
  const Lq = Math.floor(L), m = MARKET[k], w = Math.min(1, (Lq - MARKET[0].L) / 2);   // eases in over the first two orders
  for (let i = 0; i < N; i++) {
    const r = i === m.lead ? 0 : (m.rel.find(x => x[0] === i) || [0, MKT_OFF])[1];
    DM[i] = 10 ** (w * (natAt(i, Lq) + r + MKT_NORM));
  }
}
const inDemand = i => curPhase < 0 ? 0 : MARKET[curPhase].lead === i ? 2 : MARKET[curPhase].rel.some(x => x[0] === i) ? 1 : 0;
const pay = i => Math.min(1e300, B[i].r * S.owned[i] * MU[i] * pb() * boost() * evM(i) * DM[i]);
function ips() { let s = 0; for (let i = 0; i < N; i++) if (S.mgr[i] && S.owned[i]) s += pay(i) / cyc(i); return Math.min(s, 1e305); }
const timeMul = () => (1 + .5 * sl('time')) * (1 + .05 * ql('grover'));

const repProfit = () => 1 + S.rep * .05;
const repGain = () => (evKind('rep') ? 2 : 1) * (rd('r4') ? 2 : 1) * (1 + S.alloc.s / 4) * 1.3 ** ml('deal') * (1 + lg(S.shares) / 2);
const pMul = () => (rd('l1') ? 1.5 : 1) * (rd('l3') ? 2 : 1) * (rd('x3') ? 5 : 1) * (perk(200) ? 2 : 1) * (1 + S.alloc.l / 4) * 1.25 ** ml('draft') * (1 + lg(S.rep) / 4) * 10 ** sl('patent');
const patentsFor = e => Math.floor(T.pK * (e / T.pBase) ** T.pExp * pMul());
const claim = () => Math.max(0, patentsFor(S.cyc) - S.patents);
const sharesFor = p => Math.max(firstIpo() && p >= T.ipoFirst ? 1 : 0, Math.floor((p / T.ipoNeed) ** T.shExp * 2 ** sl('shares')));
const firstIpo = () => S.ipos === 0 && S.sing === 0;
// patents this era needed for g shares
const sharesAt = g => g < 1 ? 0 : g === 1 && firstIpo() ? Math.min(T.ipoFirst, T.ipoNeed / 2 ** (sl('shares') / T.shExp)) : T.ipoNeed * (g / 2 ** sl('shares')) ** (1 / T.shExp);
const rpMul = () => (rd('r1') ? 2 : 1) * (rd('r2') ? 3 : 1) * (rd('r3') ? 5 : 1) * (rd('r5') ? 10 : 1) * (rd('x4') ? 100 : 1) * (1 + Math.sqrt(S.rep) / 10) * (1 + S.alloc.r) * 1.5 ** ml('code') * (perk(1e4) ? 10 : 1) * (1 + lg(S.shares));
const rpRate = () => OPEN.rd() ? (evKind('rp') ? 3 : 1) * T.rpK * (1 + lg(held())) * (1 + lg(ips()) / 8) * rpMul() : 0;
const cores = () => S.racks;
const freeCores = () => S.racks - Object.values(S.alloc).reduce((a, b) => a + b, 0);
const rackCost = () => 1e30 * 1e4 ** S.racks / 10 ** ml('infra') * (evKind('rack') ? .5 : 1);
const trainMul = () => (1 + S.alloc.t / 2) * (rd('x5') ? 3 : 1);
const trainTime = l => 600 * 1.55 ** l;
const tSlots = () => 1 + (sl('slot2') ? 1 : 0);
const cSlots = () => 1 + (perk(1000) ? 1 : 0) + (ml('deal') >= 3 ? 1 : 0);
const canSing = () => S.peak >= SING_NEED;
// Singularity points: from the run's peak cash, times acquisitions, Shor's algorithm and timelines
const sigMul = () => (1 + lg(S.sing)) * 1.05 ** S.acq * 1.15 ** ql('shor') * (1 + S.tl) * (tperk(12) ? 3 : 1);
const sigmaFor = () => canSing() ? Math.floor(10 ** ((Math.log10(S.peak) - 115) / 50) * sigMul()) : 0;
// the autopilot's rule: the Singularity would at least double your points, or this run's points have stopped growing for 15 minutes
let sigSeen = 0, sigSince = 0;
function singReady() {
  const g = sigmaFor(); if (g < 1) return false;
  if (g !== sigSeen) { sigSeen = g; sigSince = NOW(); }
  return g >= S.sigmaTot || NOW() - sigSince >= 900e3;
}
const sigmaAt = g => 10 ** (115 + 50 * Math.log10(g / sigMul())); // peak cash that gives g points

// ---------- numbers ----------
const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'UDc', 'DDc', 'TDc', 'QaDc', 'QiDc', 'SxDc', 'SpDc', 'OcDc', 'NoDc', 'Vg', 'UVg', 'DVg', 'TVg', 'QaVg', 'QiVg', 'SxVg', 'SpVg', 'OcVg', 'NoVg', 'Tg', 'UTg', 'DTg', 'TTg', 'QaTg', 'QiTg', 'SxTg', 'SpTg', 'OcTg', 'NoTg', 'Qd'];
function num(n) {
  if (!isFinite(n)) return '∞';
  if (n < 1e3) return n < 100 && n % 1 ? n.toFixed(n < 10 ? 2 : 1) : Math.floor(n).toString();
  if (n < 1e6) return Math.floor(n).toLocaleString('en-US'); // whole numbers below a million, in both number formats
  const e = Math.floor(Math.log10(n) / 3);
  if (S.notation === 'sci' || e >= SUF.length) { const x = n.toExponential(2).split('e'); return x[0] + 'e' + (+x[1]); }
  return (n / 10 ** (e * 3)).toFixed(2) + ' ' + SUF[e];
}
const money = n => '$' + num(n);
const intf = n => Math.floor(n).toLocaleString('en-US');
function dur(s) {
  if (s < 60) return s.toFixed(s < 10 ? 1 : 0) + 's';
  s = Math.floor(s); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  if (d) return d + 'd ' + h + 'h';
  if (h) return h + 'h ' + m + 'm';
  return m + 'm ' + String(x).padStart(2, '0') + 's';
}

// ---------- achievements: each adds +2% to all profit, hidden ones more ----------
const A = [];
const ad = (id, n, d, f) => A.push({ id, n, d, f, b: .02 });
B.forEach((b, i) => [1, 100, 500, 1000, 2500, 5000].forEach(t => ad('o' + i + '_' + t, t === 1 ? b.n + ' opened' : b.n + ' ×' + intf(t), t === 1 ? 'Open your ' + b.n : 'Own ' + intf(t) + ' at once', () => S.owned[i] >= t)));
[[1e3, 'First invoice'], [1e6, 'Seven figures'], [1e9, 'Unicorn valuation'], [1e12, 'Trillion-dollar stack'], [1e15, 'Quadrillion club'], [1e18, 'Planet-scale'], [1e24, 'Septillion server farm'], [1e30, 'Dyson data center'], [1e45, 'Galactic backbone'], [1e60, 'Vigintillionaire'], [1e80, 'More than atoms'], [1e100, 'Googol'], [1e115, 'Event horizon'], [1e150, 'Beyond the googol'], [1e200, 'Numbers stop meaning things'], [1e250, 'Heat death budget'], [1e300, 'Edge of the number line']].forEach(([x, n], k) => ad('e' + k, n, () => 'Earn ' + money(x) + ' in total', () => S.total >= x));
[[100, 'Hands-on'], [500, 'Click ops'], [1000, 'Repetitive strain']].forEach(([x, n], k) => ad('c' + k, n, 'Run ' + intf(x) + ' jobs by hand', () => S.clicks >= x));
[[1, 'First patch'], [10, 'Hotfix habit'], [50, 'Bug hunter'], [250, 'Zero open issues']].forEach(([x, n], k) => ad('g' + k, n, 'Patch ' + intf(x) + ' bug report' + (x > 1 ? 's' : ''), () => S.bugs >= x));
ad('mall', 'Fully staffed', 'Hire all ten sysadmins in one run', () => S.mgr.every(Boolean));
[[10, 'Tinkerer'], [50, 'Optimiser'], [100, 'Architect'], [200, 'Over-engineered'], [400, 'Gold-plated'], [700, 'Every last knob']].forEach(([x, n], k) => ad('u' + k, n, 'Own ' + x + ' upgrades in one run', () => S.up.length >= x));
[[1, 'Exit strategy'], [5, 'Serial founder'], [25, 'Startup factory'], [100, 'Exit machine'], [500, 'Exit velocity']].forEach(([x, n], k) => ad('s' + k, n, 'Sell the company ' + (x > 1 ? x + ' times' : 'once'), () => S.runs >= x));
[[1, 'Ring the bell'], [3, 'Market darling'], [10, 'Index fund'], [50, 'Market maker']].forEach(([x, n], k) => ad('i' + k, n, 'Go public ' + (x > 1 ? x + ' times' : 'once'), () => S.ipos >= x));
[[1, 'Right place, right time'], [10, 'Trend rider'], [50, 'Market whisperer'], [250, 'Seen it all']].forEach(([x, n], k) => ad('v' + k, n, 'Catch ' + x + ' market event' + (x > 1 ? 's' : ''), () => S.events >= x));
[[1e3, 'Patent pending'], [1e6, 'Patent troll'], [1e12, 'Owns the alphabet']].forEach(([x, n], k) => ad('p' + k, n, 'Hold ' + num(x) + ' patents', () => held() >= x));
[[1, 'First experiment'], [8, 'Lab coat'], [16, 'Principal investigator'], [RD.length, 'Nobel committee']].forEach(([x, n], k) => ad('r' + k, n, x === RD.length ? 'Finish every R&D project' : 'Finish ' + x + ' R&D project' + (x > 1 ? 's' : ''), () => S.rd.length >= x));
[[1, 'Signed and delivered'], [10, 'Reliable vendor'], [100, 'Preferred supplier'], [1000, 'Too big to fail']].forEach(([x, n], k) => ad('k' + k, n, 'Complete ' + intf(x) + ' contract' + (x > 1 ? 's' : ''), () => S.cDone >= x));
[[10, 'Word of mouth'], [1e3, 'Household name'], [1e6, 'Industry legend']].forEach(([x, n], k) => ad('w' + k, n, 'Hold ' + num(x) + ' reputation', () => S.rep >= x));
[[1, 'First rack'], [5, 'Server room'], [10, 'Hyperscaler'], [20, 'Matrioshka cluster']].forEach(([x, n], k) => ad('x' + k, n, 'Own ' + x + ' rack' + (x > 1 ? 's' : ''), () => S.racks >= x));
[[1, 'Hello, world'], [10, 'Fine-tuned'], [40, 'Foundation model'], [100, 'Superintelligence']].forEach(([x, n], k) => ad('m' + k, n, 'Reach ' + x + ' total AI model level' + (x > 1 ? 's' : ''), () => Object.values(S.ml).reduce((a, b) => a + b, 0) >= x));
[[1, 'Singularity'], [5, 'Recurring singularity'], [10, 'Event horizon'], [25, 'Time is a flat circle']].forEach(([x, n], k) => ad('z' + k, n, 'Reach the Singularity ' + (x > 1 ? x + ' times' : 'once'), () => S.sing >= x));
[[1, 'Hostile takeover'], [5, 'Roll-up strategy'], [10, 'Conglomerate'], [20, 'Last company standing']].forEach(([x, n], k) => ad('q' + k, n, 'Own ' + x + ' acquisition' + (x > 1 ? 's' : ''), () => S.acq >= x));
[[1, 'Superposition'], [10, 'Coherent'], [50, 'Quantum supremacy']].forEach(([x, n], k) => ad('y' + k, n, 'Reach ' + x + ' total quantum algorithm level' + (x > 1 ? 's' : ''), () => Object.values(S.qa).reduce((a, b) => a + b, 0) >= x));
[[1, 'Branching out'], [3, 'Many worlds'], [10, 'Multiverse tycoon'], [20, 'Every possible company']].forEach(([x, n], k) => ad('t' + k, n, 'Hold ' + x + ' timeline' + (x > 1 ? 's' : ''), () => S.tl >= x));
// hidden achievements: shown as ??? until unlocked
A.push({ id: 'h_light', n: 'Flashbang', d: 'Tried to turn on light mode', f: () => S.lol > 0, hidden: true, b: .1 });
A.push({ id: 'h_leet', n: 'l33t h4x0r', d: 'Own 1,337 of a business', f: () => S.owned.some(o => o >= LEET), hidden: true, b: .1337, fx: 'leet' });
const AI_ = Object.fromEntries(A.map(a => [a.id, a]));
const achBonus = () => 1 + S.ach.reduce((t, id) => t + (AI_[id] ? AI_[id].b : 0), 0);
const pctOf = b => +(b * 100).toFixed(2) + '%';

// ---------- earning and time ----------
function earn(x) {
  x = Math.min(x, 1e302);
  S.cash = Math.min(CAP, S.cash + x);
  if (S.cash >= CAP) S.capped = true;
  S.life = Math.min(1e305, S.life + x); S.total = Math.min(1e305, S.total + x); S.cyc = Math.min(1e305, S.cyc + x);
  for (const c of S.active) if (c.k === 'earn') c.got += x;
}
function step(dt) {
  updMarket();
  S.qb += qbRate() * dt;
  dt *= timeMul();
  for (let i = 0; i < N; i++) {
    if (!S.owned[i] || !(S.mgr[i] || S.run[i])) continue;
    const t = cyc(i); S.prog[i] += dt;
    if (S.prog[i] >= t) {
      if (S.mgr[i]) { const c = Math.floor(S.prog[i] / t); earn(pay(i) * c); S.prog[i] -= c * t; }
      else { earn(pay(i)); S.prog[i] = 0; S.run[i] = false; if (dt < 1) HOOK.snd('done'); }
    }
  }
  S.rp += rpRate() * dt;
  if (OPEN.ai()) for (const tr of S.train) {
    tr.p += dt * trainMul();
    let need = trainTime(ml(tr.id)), lv = 0;
    while (tr.p >= need && lv < 50) { tr.p -= need; S.ml[tr.id] = ml(tr.id) + 1; lv++; need = trainTime(ml(tr.id)); }
    if (lv) {
      recalc(); HOOK.toast(MD.find(m => m.id === tr.id).n + ' reached level ' + ml(tr.id)); HOOK.snd('up');
      // Model scheduler: move on to the lowest-level model that is not already training
      if (sl('sched') && S.autoTrain) {
        const low = MD.filter(m => !S.train.some(x => x.id === m.id)).sort((a, b) => ml(a.id) - ml(b.id))[0];
        if (low && ml(low.id) < ml(tr.id)) { tr.id = low.id; tr.p = 0; }
      }
    }
  }
  if (S.cash > S.best) S.best = S.cash;
  if (S.cash > S.peak) S.peak = S.cash;
}

// ---------- buying ----------
const costF = () => evKind('cost') ? .9 : 1;
function cost(i, k) { const b = B[i], r = b.g; return b.b * r ** S.owned[i] * (r ** k - 1) / (r - 1) * costF(); }
function maxBuy(i) { const b = B[i], r = b.g; return Math.max(0, Math.floor(Math.log(S.cash / costF() * (r - 1) / (b.b * r ** S.owned[i]) + 1) / Math.log(r))); }
// bug report: skip every business's timer 5 minutes ahead. Automated businesses
// finish every job that fits; a job started by hand finishes if it had under 5
// minutes left. Idle manual businesses gain nothing. With apply=false it only
// returns what the skip would pay.
const BUG_SKIP = 300;
function bugSkip(apply, secs = BUG_SKIP) {
  const dt = secs * timeMul(); let g = 0;
  for (let i = 0; i < N; i++) {
    if (!S.owned[i] || !(S.mgr[i] || S.run[i])) continue;
    const t = cyc(i), p = S.prog[i] + dt;
    if (S.mgr[i]) { const c = Math.floor(p / t); g += pay(i) * c; if (apply) S.prog[i] = p - c * t; }
    else if (p >= t) { g += pay(i); if (apply) { S.prog[i] = 0; S.run[i] = false; } }
    else if (apply) S.prog[i] = p;
  }
  g = Math.min(1e300, g);
  if (apply) earn(g);
  return g;
}
const msReward = t => t === LEET ? 'profit ×1.337' : SPD.includes(t) ? 'speed ×' + (rd('s2') ? 2.5 : 2) : 'profit ×' + ((P3.includes(t) ? 3 : P5.includes(t) ? 5 : 7) + (rd('s4') ? 1 : 0));
function buyN(i, k, quiet) {
  const c = cost(i, k);
  if (k < 1 || c > S.cash) return false;
  const before = S.owned[i], mnBefore = Math.min(...S.owned);
  S.cash -= c; S.owned[i] += k;
  // when each milestone was reached this run, for the Reached list
  for (const t of MS) if (before < t && S.owned[i] >= t) S.msT[i + ':' + t] = NOW();
  { const mn = Math.min(...S.owned); for (const t of ALLMS) if (mnBefore < t && mn >= t) S.msT['all:' + t] = NOW(); }
  if (quiet) return true;
  recalc();
  {
    for (const t of MS) if (before < t && S.owned[i] >= t) HOOK.toast(B[i].n + ' reached ' + intf(t) + ': ' + msReward(t));
    const mn = Math.min(...S.owned);
    for (const t of ALLMS) if (mnBefore < t && mn >= t) HOOK.toast('Every business at ' + intf(t) + ': all profit ×2');
    if (before === 0) HOOK.toast(B[i].n + ' is open for business');
  }
  return true;
}
function buyUp(u, batch) { if (!u || UPS.has(u.id) || u.cost > S.cash) return false; S.cash -= u.cost; S.up.push(u.id); UPS.add(u.id); applyUp(u); if (!batch) recalc(); return true; }
function buyAllUp() { let n = 0; for (const u of UP) { if (u.cost > S.cash) break; if (buyUp(u, true)) n++; } if (n) recalc(); return n; }
function hire(i) { if (S.mgr[i] || B[i].mc > S.cash) return false; S.cash -= B[i].mc; S.mgr[i] = true; return true; }
function buyPU(p) { if (!p || PUS.has(p.id) || p.cost > held()) return false; S.spent += p.cost; S.pu.push(p.id); PUS.add(p.id); recalc(); return true; }
const rdAvail = r => !rd(r.id) && (!r.req || rd(r.req));
function buyRD(r) { if (!r || !rdAvail(r) || r.cost > S.rp) return false; S.rp -= r.cost; S.rd.push(r.id); RDS.add(r.id); recalc(); return true; }
const cheapPU = () => { const lim = held() * .01; return PU.filter(p => !PUS.has(p.id) && p.cost < lim).sort((a, b) => a.cost - b.cost); };
const rackAuto = () => ml('infra') >= 5;
// rack autobuyer: buys racks when affordable; new cores follow the current split (left free if nothing is assigned)
function autoRacks() {
  const tot = Object.values(S.alloc).reduce((a, b) => a + b, 0), share = { ...S.alloc };
  let n = 0; while (n < 20 && buyRack()) n++;
  if (!n || !tot) return;
  for (let c = 0; c < n; c++) {
    const all = S.racks - freeCores() + 1;
    let best = null, gap = -Infinity;
    for (const k in share) { const g = share[k] / tot * all - S.alloc[k]; if (g > gap) { gap = g; best = k; } }
    S.alloc[best]++;
  }
  recalc();
}
function autoResearch() { for (let n = 0; n < 50; n++) { const r = RD.filter(r => rdAvail(r) && r.cost <= S.rp).sort((a, b) => a.cost - b.cost)[0]; if (!r || !buyRD(r)) break; } }
function buyRack() { const c = rackCost(); if (c > S.cash) return false; S.cash -= c; S.racks++; return true; }
function setAlloc(k, d) { d = d > 0 ? Math.min(d, freeCores()) : -Math.min(-d, S.alloc[k]); if (!d) return; S.alloc[k] += d; recalc(); }
// every free core, spread as evenly as possible (leftovers go top of the list down)
function spreadCores() { const f = freeCores(); if (f < 1) return; const ks = WL.map(w => w[0]); ks.forEach((k, j) => { S.alloc[k] += Math.floor(f / ks.length) + (j < f % ks.length ? 1 : 0); }); recalc(); }
function clearCores() { for (const k in S.alloc) S.alloc[k] = 0; recalc(); }
function buySU(u) { const l = sl(u.id), c = u.cost(l); if (l >= u.max || c > S.sigma) return false; S.sigma -= c; S.su[u.id] = l + 1; recalc(); return true; }
function startTrain(id) {
  const i = S.train.findIndex(t => t.id === id);
  if (i >= 0) { S.train.splice(i, 1); return; }
  if (S.train.length >= tSlots()) S.train.shift();
  S.train.push({ id, p: 0 });
}

// automatic buying, used by research automation and by the simulator
function autoBuy() {
  let bought = 0, res = 0;
  // unit contracts come first, and their cost is kept aside until it can be paid
  for (const c of S.active) if (c.k === 'units' && !c.re && S.owned[c.i] < c.target) {
    const k = c.target - S.owned[c.i], m = cost(c.i, k);
    if (m <= S.cash - res) { buyN(c.i, k, true); bought++; } else res += m;
  }
  // only whole steps: opening a business (its first unit) or buying up to its next milestone.
  // Cheapest step first; with the Market analyst perk, in-demand businesses go first when affordable.
  const rank = perk(400) ? i => inDemand(i) : () => 0;
  for (let n = 0; n < 60; n++, bought++) {
    let best = -1, bc = Infinity, bk = 0, br = -1;
    for (let i = 0; i < N; i++) {
      const o = S.owned[i], nx = MS.find(t => t > o), k = o === 0 ? 1 : nx ? nx - o : 1, c = cost(i, k), r = c <= S.cash - res ? rank(i) : -1;
      if (r > br || (r === br && c < bc)) { br = r; bc = c; best = i; bk = k; }
    }
    if (best < 0 || bc > S.cash - res) break;
    buyN(best, bk, true);
  }
  if (bought) recalc();
}

// ---------- contracts ----------
// Targets come from your income: an offer's target is refreshed every 15 seconds
// until you accept it, and a contract in progress gets a new one after a sale or IPO.
const C_HARD = { units: [.3, .9], earn: [.6, 1.25] }; // share of income × time
const C_PAY = .2; // reward scale, keeps total reputation where it was before 1.5.0
function genOffer() {
  const own = B.map((b, i) => i).filter(i => S.owned[i] > 0);
  const i = own.length ? own[Math.floor(RAND() * own.length)] : 0;
  const dur = Math.round(8 + RAND() * 22) * 60, d = RAND();
  const tier = (1 + i * .3) * (1 + lg(S.patents + S.shares * 1e3) / 2);
  const k = RAND() < .5 ? 'units' : 'earn', [lo, hi] = C_HARD[k];
  const o = { k, i: k === 'units' ? i : -1, dur, hard: lo + d * (hi - lo), reward: Math.max(1, Math.round(C_PAY * tier * (k === 'units' ? 2.4 + 3 * d : 1.4 + 2 * d))) };
  return Object.assign(o, cTarget(o, dur));
}
let offT = 0; // when the offers' targets were last refreshed
// right after a sale or IPO income says little about the new company: offers wait a minute
const cSettling = () => S.runs + S.ipos + S.sing > 0 && NOW() - S.start < 60e3;
// units of business i that `money` buys right now
function unitsFor(i, money) {
  const r = B[i].g, c1 = cost(i, 1);
  return money > 0 && c1 > 0 ? Math.floor(Math.log(1 + money * (r - 1) / c1) / Math.log(r)) : 0;
}
// the goal for `secs` seconds of work at difficulty c.hard, from the income right now
function cTarget(c, secs) {
  const budget = ips() * secs * c.hard;
  if (c.k === 'units') return { base: S.owned[c.i], target: S.owned[c.i] + Math.max(1, unitsFor(c.i, budget)) };
  return { target: +Math.max(1e4, budget).toPrecision(2) };
}
const cProg = c => c.re ? c.p : c.k === 'units' ? (S.owned[c.i] - c.base) / Math.max(1, c.target - c.base) : c.got / c.target;
function accept(idx) {
  if (S.active.length >= cSlots() || !S.offers[idx] || cSettling()) return false;
  const o = S.offers.splice(idx, 1)[0], t = o.k === 'units' && o.target <= S.owned[o.i] ? cTarget(o, o.dur) : { target: o.target };
  S.active.push({ ...o, ...t, base: S.owned[o.i], until: NOW() + o.dur * 1000, got: 0 });
  return true;
}
// after a sale or IPO the old targets no longer fit: wait a minute, then set new ones for the time left
function cRescale() { offT = 0; for (const c of S.active) if (!c.re) { c.p = Math.max(0, Math.min(.95, cProg(c))); c.re = 1; } }
function contracts() {
  if (!OPEN.con()) return;
  S.offers = S.offers.filter(o => o.hard); // offers from before 1.5.0
  if (NOW() - offT > 15e3 || NOW() < offT || (offT < S.start + 60e3 && !cSettling())) { offT = NOW(); for (const o of S.offers) Object.assign(o, cTarget(o, o.dur)); }
  for (const c of S.active) if (!c.hard) { c.hard = C_HARD[c.k][0]; c.base = 0; c.p = Math.max(0, Math.min(.95, cProg(c))); c.re = 1; }
  while (S.offers.length < 3 && NOW() >= S.nextOffer) { S.offers.push(genOffer()); S.nextOffer = S.offers.length < 3 ? NOW() + 90e3 : NOW(); if (S.offers.length === 3) break; }
  for (let j = S.active.length - 1; j >= 0; j--) {
    const c = S.active[j];
    if (c.re && NOW() - S.start > 60e3 && ips() > 0) {
      const left = Math.max(60, (c.until - NOW()) / 1e3), t = cTarget(c, left);
      // what is left is what the time left warrants; the progress bar stays where it was
      if (c.k === 'units') { const k = t.target - t.base; c.target = t.target; c.base = t.base - Math.round(k * c.p / (1 - c.p)); }
      else { c.target = t.target / (1 - c.p); c.got = c.p * c.target; }
      delete c.re; delete c.p;
    }
    const done = !c.re && cProg(c) >= 1;
    if (done) {
      const g = Math.round(c.reward * repGain());
      S.rep += g; S.repTot += g; S.cDone++; S.active.splice(j, 1); recalc();
      HOOK.toast('Contract delivered: +' + num(g) + ' reputation'); HOOK.snd('up');
    } else if (NOW() > c.until) { S.active.splice(j, 1); S.cFail++; HOOK.toast('Contract missed its deadline'); }
  }
}

// ---------- market events ----------
function events() {
  const n = NOW();
  if (S.ev.until && n > S.ev.until) { S.ev = { b: -1, m: 1, until: 0, k: 0 }; }
  if (!evOn() && n > S.nextEv && S.life > 1e4) {
    const pool = EV.map((e, k) => k).filter(k => EV_OK[EV[k].kind](EV[k]));
    const k = pool[Math.floor(RAND() * pool.length)], e = EV[k], tr = Math.min(2, 1 + .1 * ml('trend'));
    S.ev = { b: e.b, m: e.kind === 'biz' ? 2 : 1, until: n + 180e3 * (perk(80) ? 1.5 : 1) * tr, k }; S.events++;
    S.nextEv = S.ev.until + (420 + RAND() * 360) * 1e3 / tr;
    HOOK.toast('Market event: ' + e.n); HOOK.snd('ev');
  }
}

// ---------- achievements ----------
function checkAch() {
  let n = 0;
  for (const a of A) if (!ACHS.has(a.id) && a.f()) { ACHS.add(a.id); S.ach.push(a.id); S.achT[a.id] = NOW(); n++; HOOK.toast('Achievement: ' + a.n + ' (+' + pctOf(a.b) + ' profit)'); if (a.fx) HOOK.leet(); }
  if (n) { recalc(); HOOK.snd('ach'); }
}

// ---------- automation, run a few times a second ----------
function tick() {
  if (rd('a1') && S.autoMgr) for (let i = 0; i < N; i++) if (S.owned[i]) hire(i);
  if (rd('a2') && S.autoBuy) autoBuy();
  if (rd('a3') && S.autoUp) buyAllUp();
  if (rd('a4') && S.autoSell && claim() >= Math.max(10, held() * S.autoSellX)) sell();
  if (rd('a5') && S.autoPU) for (const p of cheapPU()) buyPU(p);
  if (perk(15) && S.autoRD && OPEN.rd()) autoResearch();
  if (rackAuto() && S.autoRack && OPEN.clu()) autoRacks();
  if (ql('desk') && S.autoAcq) while (buyAcq());
  if (tperk(3) && S.autoQ) for (let n = 0; n < 50; n++) { const q = QA.filter(q => ql(q.id) < q.max).sort((a, b) => a.cost(ql(a.id)) - b.cost(ql(b.id)))[0]; if (!q || !buyQ(q)) break; }
  if (ql('pilot') && S.autoSing) {
    for (let n = 0; n < 50; n++) { const u = SU.filter(u => sl(u.id) < u.max).sort((a, b) => a.cost(sl(a.id)) - b.cost(sl(b.id)))[0]; if (!u || !buySU(u)) break; }
    if (singReady()) singularity();
  }
  if (sl('autoipo') && S.autoIpo && sharesFor(S.patents) >= Math.max(1, S.shares)) ipo();
  contracts(); if (perk(5) && S.autoCon) autoAccept(); events(); checkAch();
}
// Account manager: fills free contract slots with the offer that pays the most reputation for how hard it is
function autoAccept() {
  while (S.active.length < cSlots() && S.offers.length && !cSettling()) {
    let best = 0; S.offers.forEach((o, j) => { const b = S.offers[best]; if (o.reward / o.hard > b.reward / b.hard) best = j; });
    if (!accept(best)) break;
  }
}

// ---------- resets ----------
const KEEP_ALL = ['total', 'best', 'clicks', 'bugs', 'first', 'mode', 'notation', 'ach', 'events', 'sound', 'vol', 'ml', 'train', 'sing', 'sigma', 'sigmaTot', 'su', 'cDone', 'cFail', 'repTot', 'runs', 'ipos', 'nextBug', 'nextEv', 'autoCon', 'autoPU', 'autoRD', 'autoRack', 'autoTrain', 'acq', 'qb', 'qa', 'tl', 'mv', 'autoAcq', 'autoSing', 'autoQ', 'autoBuy', 'autoUp', 'autoMgr', 'autoSell', 'autoSellX', 'autoIpo', 'seen', 'fresh', 'perSec', 'clk', 'achT', 'lol', 'ipoFiled'];
const KEEP_IPO = [...KEEP_ALL, 'shares', 'rep', 'racks', 'alloc', 'offers', 'nextOffer'];
const KEEP_SELL = [...KEEP_IPO, 'patents', 'spent', 'pu', 'cyc', 'rp', 'rd', 'active'];
const pick = keys => { const o = {}; for (const k of keys) o[k] = S[k]; return o; };
function newRun(keep) {
  cRescale(); // reads the old run's numbers, so before the reset
  S = Object.assign(DEF(), keep);
  if (perk(5000)) S.cash = 1e24; else if (perk(3)) S.cash = 1e6;
  if (sl('start')) { S.owned.fill(100); S.mgr.fill(true); }
  if (perk(50)) for (let i = 0; i < 5; i++) S.owned[i] = Math.max(S.owned[i], 25);
  if (perk(120)) S.mgr.fill(true); else if (perk(10)) for (let i = 0; i < 3; i++) S.mgr[i] = true;
  sync(); HOOK.reset();
}
function sell() {
  const c = claim(); if (c < 1) return 0;
  newRun({ ...pick(KEEP_SELL), patents: S.patents + c, runs: S.runs + 1 });
  return c;
}
// filing for an IPO: spend patents once to open the IPO menu for good
function fileIpo() { if (OPEN.ipo() || held() < T.ipoFile) return false; S.spent += T.ipoFile; S.ipoFiled = true; recalc(); return true; }
function ipo() {
  const g = sharesFor(S.patents); if (g < 1 || !OPEN.ipo()) return 0;
  const k = pick(KEEP_IPO);
  if (sl('keeprd') || perk(700)) { k.rd = S.rd; k.rp = S.rp; }
  else if (perk(35)) k.rd = S.rd.filter(id => id[0] === 'a'); // Lab endowment (also kept by Institutional memory)
  if (perk(2500)) k.patents = Math.floor(held() * .01);
  newRun({ ...k, shares: S.shares + g, ipos: S.ipos + 1 });
  return g;
}
function singularity() {
  const g = sigmaFor();
  if (g < 1) return 0;
  const k = pick(KEEP_ALL);
  if (sl('memory')) k.rd = S.rd.filter(id => id[0] === 'a'); // Institutional memory keeps the Automation research
  newRun({ ...k, sigma: S.sigma + g, sigmaTot: S.sigmaTot + g, sing: S.sing + 1 });
  return g;
}

// ---------- saves ----------
function merge(d) {
  const s = DEF();
  for (const k in s) {
    const v = d[k];
    if (v === undefined || v === null) continue;
    if (Array.isArray(s[k])) {
      if (!Array.isArray(v)) continue;
      s[k] = s[k].length ? s[k].map((x, i) => typeof v[i] === typeof x ? v[i] : x) : v.filter(x => x !== null && x !== undefined);
    } else if (typeof v === typeof s[k]) s[k] = typeof v === 'object' ? { ...s[k], ...v } : v;
  }
  if (d.cyc === undefined) s.cyc = s.total; // saves from before IPOs existed
  return s;
}
function adopt(d) { S = merge(d); sync(); }
