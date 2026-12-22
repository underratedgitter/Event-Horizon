# 0003: Fixed Physics Step with an Accumulator

The main loop used to pass the measured frame time, divided into 1 to 8 sub-steps, to the integrator. The step size therefore depended on the display and on load: the same scenario evolved differently at 60 Hz and 144 Hz, and a dropped frame became one large, inaccurate step.

We decided to advance physics only in constant slices of 1/120 s (`FIXED_DT` in `src/stepper.js`). Frame time, scaled by the time warp, collects in an accumulator that is spent in whole steps; time warp changes how many steps run, not their size. 1/120 s is the size the old loop used at 60 Hz and 1x.

## Consequences

- A scenario passes through identical states on any display, and stepping on from a scrubbed state repeats the same states. Presets that place debris with `Math.random` still differ from load to load, and share links still round positions and velocities.
- Bodies are drawn between their last two states, so the picture stays smooth when the refresh rate is not a multiple of 120 Hz. It trails the simulation by at most one step (8.3 ms).
- One frame takes at most 20 steps. A device that needs more runs the simulation slower than real time instead of taking larger steps. The low-performance mode no longer reduces physics accuracy; it only reduces visual effects.
