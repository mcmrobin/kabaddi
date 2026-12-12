// Headless balance check: plays computer-vs-computer matches at each difficulty and prints how raids ended.
// Usage: node tools/sim.mjs
import { Match } from '../src/game/match.js';
for (const diff of [0,1,2]) {
  const m = new Match([], { difficulty: diff, halfMinutes: 3 });
  const kinds = {}; let raids=0, steps=0;
  while (m.phase !== 'over' && steps < 60*60*20) {
    m.step(1/60); steps++;
    for (const e of m.events) if (e.k==='result') { raids++; kinds[e.kind]=(kinds[e.kind]||0)+1; if(e.kind==='return') kinds['pts'+e.attPts]=(kinds['pts'+e.attPts]||0)+1; }
    for (const e of m.events) if (e.k==='allout') kinds.allout=(kinds.allout||0)+1;
    m.events.length = 0;
    for (const p of m.players) if (!Number.isFinite(p.x)) throw new Error('nan');
  }
  console.log('diff', diff, 'score', m.score, 'raids', raids, 'mins', (steps/3600).toFixed(1), JSON.stringify(kinds));
}
