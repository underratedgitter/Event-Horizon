import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from '../src/physics.js';
import { FIXED_DT } from '../src/stepper.js';

const MASS = 16000;
const G = 2.0;

/** Two equal masses starting at apoapsis, without softening to hide the encounter. */
function createEccentricBinary(eccentricity) {
  const engine = new SimulationEngine({ G, softening: 0, collisionsEnabled: false, rocheLimitEnabled: false });
  const semiMajorAxis = 100;
  const separation = semiMajorAxis * (1 + eccentricity);
  const speed = Math.sqrt(((G * 2 * MASS) / semiMajorAxis) * ((1 - eccentricity) / (1 + eccentricity)));
  engine.addBody({ mass: MASS, position: { x: -separation / 2, y: 0 }, velocity: { x: 0, y: -speed / 2 } });
  engine.addBody({ mass: MASS, position: { x: separation / 2, y: 0 }, velocity: { x: 0, y: speed / 2 } });
  return engine;
}

function totalEnergy(engine) {
  const [a, b] = engine.getBodies();
  const separation = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y);
  return 0.5 * a.mass * a.velocity.magSq() + 0.5 * b.mass * b.velocity.magSq() - (G * a.mass * b.mass) / separation;
}

describe('Close Encounters - Step Size from the Encounter Timescale', () => {
  it('should conserve energy through repeated near-collisions without softening', () => {
    const engine = createEccentricBinary(0.99);
    const initial = totalEnergy(engine);
    let worst = 0;
    for (let i = 0; i < 6000; i++) {
      engine.step(FIXED_DT);
      worst = Math.max(worst, Math.abs(totalEnergy(engine) / initial - 1));
    }
    assert.ok(worst < 0.01, `Relative energy error reached ${worst}`);
  });

  it('should advance every body by exactly dt and record one history entry per step', () => {
    const engine = createEccentricBinary(0);
    const [a, b] = engine.getBodies();
    a.position.set(-0.05, 0);
    b.position.set(0.05, 0);
    const drifter = engine.addBody({ mass: 0, position: { x: 1e9, y: 0 }, velocity: { x: 0, y: 12 } });

    engine.step(0.5);
    assert.ok(Math.abs(drifter.position.y - 6) < 1e-9, `Drifter moved ${drifter.position.y}`);
    assert.equal(engine.getHistoryLength(), 1);
  });

  it('should bound the work of a step that starts at a near-singular encounter', () => {
    const engine = createEccentricBinary(0);
    const [a, b] = engine.getBodies();
    a.position.set(0, 0);
    b.position.set(0.001, 0);
    let evaluations = 0;
    const compute = engine.computeAccelerations.bind(engine);
    engine.computeAccelerations = () => { evaluations++; return compute(); };

    engine.step(FIXED_DT);
    assert.ok(evaluations > 2 && evaluations <= 260, `${evaluations} force evaluations`);
  });
});
