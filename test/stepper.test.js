import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_DT, FixedStepLoop } from '../src/stepper.js';
import { SimulationEngine } from '../src/physics.js';

function createThreeBodyEngine() {
  const engine = new SimulationEngine({ G: 2.0, softening: 4.0 });
  engine.addBody({ id: 'star', type: 'star', mass: 8000, radius: 10, position: { x: 0, y: 0 } });
  engine.addBody({ id: 'inner', mass: 5, radius: 3, position: { x: 90, y: 0 }, velocity: { x: 0, y: 11 } });
  engine.addBody({ id: 'outer', mass: 40, radius: 5, position: { x: -160, y: 0 }, velocity: { x: 1, y: -9 } });
  return engine;
}

function statesFor(frameTimes) {
  const engine = createThreeBodyEngine();
  const states = [];
  const record = () => states.push(engine.getBodies().map((b) => [b.position.x, b.position.y, b.velocity.x, b.velocity.y]));
  const loop = new FixedStepLoop({ engine, onStep: record });
  for (const elapsed of frameTimes) loop.advance(elapsed);
  return states;
}

describe('FixedStepLoop - Frame-Rate Independent Physics', () => {
  it('should pass through identical states at 60 Hz, 144 Hz and an uneven frame rate', () => {
    const at60 = statesFor(Array(300).fill(1 / 60));
    const at144 = statesFor(Array(720).fill(1 / 144));
    const uneven = statesFor(Array.from({ length: 250 }, (_, i) => (i % 5 === 0 ? 0.06 : 0.01)));

    for (const other of [at144, uneven]) {
      // Rounding in the accumulator can leave the last step pending.
      assert.ok(Math.abs(at60.length - other.length) <= 1, `${at60.length} vs ${other.length} steps`);
      const shared = Math.min(at60.length, other.length);
      assert.deepEqual(other.slice(0, shared), at60.slice(0, shared));
    }
  });

  it('should split a dropped frame into constant steps instead of one big step', () => {
    const stepSizes = [];
    const engine = { getBodies: () => [], step: (dt) => stepSizes.push(dt) };
    const steps = new FixedStepLoop({ engine }).advance(0.1);

    assert.ok(steps >= 11 && steps <= 12, `took ${steps} steps`);
    assert.deepEqual(new Set(stepSizes), new Set([FIXED_DT]));
  });

  it('should drop the backlog when a frame needs more than the step limit', () => {
    const loop = new FixedStepLoop({ engine: createThreeBodyEngine(), maxSteps: 4 });
    assert.equal(loop.advance(1), 4);
    assert.equal(loop.advance(FIXED_DT / 2), 0);
  });

  it('should ignore elapsed times that are not positive numbers', () => {
    const loop = new FixedStepLoop({ engine: createThreeBodyEngine() });
    for (const elapsed of [0, -1, NaN, Infinity, undefined]) assert.equal(loop.advance(elapsed), 0);
    assert.equal(loop.advance(FIXED_DT), 1);
  });

  it('should reject an invalid step size or step limit', () => {
    const engine = createThreeBodyEngine();
    for (const dt of [0, -1, NaN]) assert.throws(() => new FixedStepLoop({ engine, dt }), RangeError);
    for (const maxSteps of [0, 1.5]) assert.throws(() => new FixedStepLoop({ engine, maxSteps }), RangeError);
  });

  it('should replay identical states after scrubbing back', () => {
    const engine = createThreeBodyEngine();
    const loop = new FixedStepLoop({ engine });
    const snapshot = () => engine.getBodies().map((b) => [b.id, b.position.x, b.position.y, b.velocity.x, b.velocity.y]);
    const step = (count) => { for (let i = 0; i < count; i++) loop.advance(FIXED_DT); };

    step(60);
    const expected = snapshot();
    engine.scrubTo(20); // state before step 21
    loop.reset();
    step(40);
    assert.deepEqual(snapshot(), expected);
  });
});

describe('FixedStepLoop - Interpolated Drawing', () => {
  function createDrifter() {
    const engine = new SimulationEngine();
    const body = engine.addBody({ mass: 1, position: { x: 0, y: 0 }, velocity: { x: 10, y: -20 } });
    return { engine, body, loop: new FixedStepLoop({ engine, dt: 1 }) };
  }

  it('should draw between the last two states and restore the simulated position', () => {
    const { body, loop } = createDrifter();
    loop.advance(2.25);
    let drawn = null;
    loop.drawInterpolated(() => { drawn = { x: body.position.x, y: body.position.y }; });

    assert.deepEqual(drawn, { x: 12.5, y: -25 });
    assert.deepEqual({ x: body.position.x, y: body.position.y }, { x: 20, y: -40 });
  });

  it('should restore positions when drawing throws', () => {
    const { body, loop } = createDrifter();
    loop.advance(1.5);
    assert.throws(() => loop.drawInterpolated(() => { throw new Error('canvas lost'); }), /canvas lost/);
    assert.equal(body.position.x, 10);
  });

  it('should draw the simulated position after a reset and for bodies added since the last step', () => {
    const { engine, body, loop } = createDrifter();
    loop.advance(1.5);
    const added = engine.addBody({ mass: 1, position: { x: 500, y: 0 } });
    loop.drawInterpolated(() => assert.equal(added.position.x, 500));

    loop.reset();
    loop.drawInterpolated(() => assert.equal(body.position.x, 10));
  });
});
