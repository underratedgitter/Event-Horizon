import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from '../src/physics.js';
import { Presets } from '../src/presets.js';
import { FIXED_DT } from '../src/stepper.js';

const STEPS = 10000;
const SAMPLE_EVERY = 20;
const MAX_ANGULAR_MOMENTUM_DRIFT = 1e-11;

// Largest accepted relative energy error with the correction off. Presets whose debris
// passes through the softened core of a heavy body have the loosest limits.
const MAX_ENERGY_DRIFT = {
  solarSystem: 1e-8,
  binaryStars: 1e-7,
  blackHoleFeasting: 1e-2,
  galaxyCollision: 2e-3,
  trojanAsteroids: 1e-8,
  pulsarSystem: 1e-8,
};

/** Loads a preset with repeatable debris and without the interactions that dissipate energy. */
function loadPreset(t, name, relativisticCorrection) {
  let seed = 1;
  t.mock.method(Math, 'random', () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  const engine = new SimulationEngine();
  Presets[name](engine);
  engine.collisionsEnabled = false;
  engine.rocheLimitEnabled = false;
  engine.relativisticCorrection = relativisticCorrection;
  return engine;
}

function measureInvariants(engine) {
  const bodies = engine.getBodies();
  let energy = 0;
  let angularMomentum = 0;
  bodies.forEach((a, i) => {
    energy += 0.5 * a.mass * a.velocity.magSq();
    angularMomentum += a.mass * (a.position.x * a.velocity.y - a.position.y * a.velocity.x);
    for (const b of bodies.slice(i + 1)) {
      const dx = a.position.x - b.position.x;
      const dy = a.position.y - b.position.y;
      energy -= (engine.G * a.mass * b.mass) / Math.sqrt(dx * dx + dy * dy + engine.softening ** 2);
    }
  });
  return { energy, angularMomentum };
}

function measureDrift(engine) {
  const initial = measureInvariants(engine);
  const worst = { energy: 0, angularMomentum: 0 };
  for (let step = 1; step <= STEPS; step++) {
    engine.step(FIXED_DT);
    if (step % SAMPLE_EVERY !== 0) continue;
    const current = measureInvariants(engine);
    for (const key of Object.keys(worst)) {
      worst[key] = Math.max(worst[key], Math.abs(current[key] / initial[key] - 1));
    }
  }
  return worst;
}

describe(`Conservation Drift over ${STEPS} Steps`, () => {
  for (const name of Object.keys(Presets)) {
    for (const correction of [false, true]) {
      const mode = correction ? 'with the relativistic correction' : 'with Newtonian gravity';
      it(`should conserve what the force law allows in ${name} ${mode}`, (t) => {
        const drift = measureDrift(loadPreset(t, name, correction));
        t.diagnostic(
          `${name} ${mode}: energy ${drift.energy.toExponential(1)}, angular momentum ${drift.angularMomentum.toExponential(1)}`
        );

        assert.ok(drift.angularMomentum < MAX_ANGULAR_MOMENTUM_DRIFT, `Angular momentum drifted by ${drift.angularMomentum}`);
        // The velocity-dependent correction does not conserve Newtonian energy, so that figure is only reported.
        if (!correction) {
          assert.ok(drift.energy < MAX_ENERGY_DRIFT[name], `Energy drifted by ${drift.energy}`);
        }
      });
    }
  }
});
