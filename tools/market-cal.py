#!/usr/bin/env python3
"""Rewrite the NAT balancing table in core.js from a calibration run.

    CAL=/tmp/nat.json node tools/sim.js 70 new     # play 70 days, record natural gaps
    python3 tools/market-cal.py /tmp/nat.json      # write them into core.js

Repeat both steps once or twice after changing businesses, upgrades or market phases.
"""
import json, sys, pathlib
rows = json.load(open(sys.argv[1]))
sm = [r[:] for r in rows]
for k in range(4, len(rows) - 1):   # smooth the noisy upper rows; keep the first ones exact
    sm[k] = [round((rows[k - 1][i] + rows[k][i] + rows[k + 1][i]) / 3, 2) for i in range(10)]
core = pathlib.Path(__file__).resolve().parent.parent / 'core.js'
s = core.read_text()
a = s.index('const NAT = [\n'); b = s.index('];\n', a) + 3
body = ',\n  '.join('[' + ','.join('%g' % x for x in r) + ']' for r in sm)
core.write_text(s[:a] + 'const NAT = [\n  ' + body + ',\n];\n' + s[b:])
print('NAT rows:', len(sm))
