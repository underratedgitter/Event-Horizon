import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BarnesHutTree } from '../src/barnes-hut.js';
import { SimulationEngine } from '../src/physics.js';
import { FIXED_DT } from '../src/stepper.js';

const G = 2.0;
const SOFTENING = 4.0;

/** A star with a disc of small bodies on circular orbits, the same on every run. */
function createDisc(count) {
  let seed = 1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const engine = new SimulationEngine({ G, softening: SOFTENING });
  engine.addBody({ type: 'star', mass: 16000, radius: 12, position: { x: 0, y: 0 } });
  for (let i = 1; i < count; i++) {
    const r = 80 + 920 * Math.sqrt(random());
    const angle = random() * 2 * Math.PI;
    const speed = Math.sqrt((G * 16000) / r);
    engine.addBody({
      mass: 0.1 + random(),
      radius: 0.5,
      position: { x: r * Math.cos(angle), y: r * Math.sin(angle) },
      velocity: { x: -speed * Math.sin(angle), y: speed * Math.cos(angle) },
    });
  }
  return engine;
}

/** Relative force error of every body against a direct sum over all others, in ascending order. */
function forceErrors(bodies, accelerations) {
  return bodies.map((a, i) => {
    let ax = 0;
    let ay = 0;
    for (const b of bodies) {
      if (b === a) continue;
      const dx = b.position.x - a.position.x;
      const dy = b.position.y - a.position.y;
      const factor = (G * b.mass) / (dx * dx + dy * dy + SOFTENING ** 2) ** 1.5;
      ax += dx * factor;
      ay += dy * factor;
    }
    return Math.hypot(accelerations[i].x - ax, accelerations[i].y - ay) / Math.hypot(ax, ay);
  }).sort((p, q) => p - q);
}

function treeAccelerations(bodies, openingAngle) {
  const tree = new BarnesHutTree(openingAngle);
  tree.build(bodies);
  tree.computeAccelerations(G, SOFTENING ** 2);
  return bodies.map((_, i) => ({ x: tree.ax[i], y: tree.ay[i] }));
}

describe('Barnes-Hut Gravity', () => {
  it('should equal direct summation when the opening angle is 0', () => {
    const bodies = createDisc(300).getBodies();
    assert.ok(forceErrors(bodies, treeAccelerations(bodies, 0)).at(-1) < 1e-12);
  });

  it('should handle coincident, massless and few bodies', () => {
    const at = (x, y, mass) => ({ position: { x, y }, velocity: { x: 0, y: 0 }, mass });
    const cluster = [...Array.from({ length: 20 }, () => at(5, 5, 1)), at(-50, 0, 10), at(40, -30, 0)];
    assert.ok(forceErrors(cluster, treeAccelerations(cluster, 0.5)).at(-1) < 1e-12);

    assert.deepEqual(treeAccelerations([], 0.5), []);
    assert.deepEqual(treeAccelerations([at(3, 4, 7)], 0.5), [{ x: 0, y: 0 }]);
  });

  it('should reject opening angles that could let a cell act on its own bodies', () => {
    for (const angle of [-0.1, 0.8, NaN]) assert.throws(() => new BarnesHutTree(angle), RangeError);
  });
});

describe('SimulationEngine - Large Body Counts', () => {
  it('should keep force errors small with 512 bodies', () => {
    const engine = createDisc(512);
    const errors = forceErrors(engine.getBodies(), engine.computeAccelerations());
    assert.ok(errors.at(-1) > 1e-12, 'Expected the approximation, got the direct sum');
    assert.ok(errors[256] < 1e-3, `Median error ${errors[256]}`);
    assert.ok(errors.at(-1) < 0.05, `Worst error ${errors.at(-1)}`);
  });

  it('should sum pairs exactly for small scenes and with the relativistic correction', () => {
    const small = createDisc(255);
    assert.ok(forceErrors(small.getBodies(), small.computeAccelerations()).at(-1) < 1e-12);

    const relativistic = createDisc(512);
    relativistic.relativisticCorrection = true;
    relativistic.c = 1e12; // makes the extra term vanish
    assert.ok(forceErrors(relativistic.getBodies(), relativistic.computeAccelerations()).at(-1) < 1e-12);
  });

  it('should keep fixed bodies in place and still find close encounters', () => {
    const engine = createDisc(400);
    engine.collisionsEnabled = false;
    const star = engine.getBodies()[0];
    star.fixed = true;
    engine.softening = 0;
    engine.addBody({ mass: 1, position: { x: 0.5, y: 0 } });
    engine.computeAccelerations();
    // The free-fall timescale 0.5 away from a mass of 16000 is sqrt(0.5^3 / 32000) = 0.002 s.
    assert.ok(engine.encounterTime < 0.01, `Encounter time ${engine.encounterTime}`);

    engine.step(FIXED_DT);
    assert.deepEqual({ x: star.position.x, y: star.position.y }, { x: 0, y: 0 });
  });
});
