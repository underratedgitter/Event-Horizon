/** Simulated seconds advanced by every physics step, whatever the display refresh rate. */
export const FIXED_DT = 1 / 120;

// Enough for 5x time warp at 30 FPS. Slower than that, the simulation runs
// behind the wall clock instead of taking larger, less accurate steps.
const MAX_STEPS_PER_ADVANCE = 20;

/**
 * FixedStepLoop - Decouples the physics step from the frame rate.
 * Elapsed time collects in an accumulator that is spent in constant slices, so a
 * scenario evolves through the same states on a 60 Hz and a 144 Hz display.
 */
export class FixedStepLoop {
  /**
   * @param {Object} params
   * @param {SimulationEngine} params.engine
   * @param {number} [params.dt] - Simulated seconds per step
   * @param {number} [params.maxSteps] - Most steps one advance() may take
   * @param {(dt: number) => void} [params.onStep] - Called after every step
   */
  constructor({ engine, dt = FIXED_DT, maxSteps = MAX_STEPS_PER_ADVANCE, onStep = null }) {
    if (!Number.isFinite(dt) || dt <= 0) throw new RangeError('dt must be a positive number');
    if (!Number.isInteger(maxSteps) || maxSteps < 1) throw new RangeError('maxSteps must be a positive integer');
    this.engine = engine;
    this.dt = dt;
    this.maxSteps = maxSteps;
    this.onStep = onStep;
    this.reset();
  }

  /** Forgets collected time and the previous state, e.g. while paused or scrubbing. */
  reset() {
    this.accumulator = 0;
    this.previous = new Map();
  }

  /**
   * Adds elapsed simulated time and takes every whole step that is due.
   * @param {number} elapsed - Simulated seconds since the last call
   * @returns {number} Steps taken
   */
  advance(elapsed) {
    if (!Number.isFinite(elapsed) || elapsed <= 0) return 0;

    this.accumulator += elapsed;
    const due = Math.floor(this.accumulator / this.dt);
    const steps = Math.min(due, this.maxSteps);
    this.accumulator = due > steps ? 0 : Math.max(0, this.accumulator - due * this.dt);

    for (let i = 0; i < steps; i++) {
      if (i === steps - 1) this.capturePositions();
      this.engine.step(this.dt);
      if (this.onStep) this.onStep(this.dt);
    }
    return steps;
  }

  capturePositions() {
    this.previous = new Map(
      this.engine.getBodies().map((b) => [b, { x: b.position.x, y: b.position.y }])
    );
  }

  /**
   * Runs draw() with bodies placed between their last two states, in proportion to
   * the time left in the accumulator, then restores the exact simulated positions.
   * @param {() => void} draw
   */
  drawInterpolated(draw) {
    const alpha = this.accumulator / this.dt;
    const moved = [];
    for (const { position } of this.engine.getBodies()) moved.push({ position, x: position.x, y: position.y });

    try {
      for (const body of this.engine.getBodies()) {
        const from = this.previous.get(body);
        if (!from) continue;
        body.position.x = from.x + (body.position.x - from.x) * alpha;
        body.position.y = from.y + (body.position.y - from.y) * alpha;
      }
      draw();
    } finally {
      for (const { position, x, y } of moved) {
        position.x = x;
        position.y = y;
      }
    }
  }
}
