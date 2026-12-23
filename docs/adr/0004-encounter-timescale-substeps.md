# 0004: Step Size from the Tightest Encounter

With a fixed step (ADR 0003), a close encounter can turn faster than one step resolves. Velocity Verlet then injects energy, and only a large softening length hides it.

We decided that `SimulationEngine.step(dt)` splits itself when it has to. Every force evaluation also finds the encounter timescale, the shortest min(r/|v|, sqrt(r/|a|)) over all pairs, with softened r and relative v and a. No integration step may cover more than 1% of it. The step size follows from the physical state alone, so runs stay reproducible.

We measured the largest relative energy error over 6000 steps of 1/120 s for two bodies of mass 16000, G = 2, semi-major axis 100, no softening:

| Eccentricity | Fixed step | Fraction 0.05 | Fraction 0.02 | Fraction 0.01 |
| --- | --- | --- | --- | --- |
| 0.5 | 1.2e-5 | 1.2e-5 | 1.2e-5 | 1.2e-5 |
| 0.9 | 1.0e-2 | 3.6e-3 | 4.8e-4 | 2.0e-4 |
| 0.99 | 93 | 1.1e-1 | 1.7e-2 | 4.3e-3 |

At 0.01 the last case needs 2.3 force evaluations per step on average, against 2.0 with a fixed step.

## Consequences

- Wide orbits still take one integration step per `step(dt)`, with the same number of force evaluations. Each evaluation does slightly more work per pair to find the timescale.
- A step takes at most about 256 sub-steps. Beyond that, a near-singular encounter without softening is still inaccurate.
- Verlet is only strictly symplectic with a constant step. While an encounter is being resolved, energy error can accumulate slowly instead of staying bounded.
- We did not add an IAS15-style high-order integrator. It would reach round-off accuracy, but at the cost of a second integrator that also has to handle merging and disruption during a step.
