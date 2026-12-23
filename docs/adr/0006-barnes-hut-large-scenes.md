# 0006: Barnes-Hut Gravity for Large Scenes

Direct summation visits every pair of bodies, so its cost grows with the square of the body count. Share links allow 512 bodies.

We decided that scenes with 256 or more bodies use a Barnes-Hut quadtree (`src/barnes-hut.js`, state in `Float64Array`s) with an opening angle of 0.5. Smaller scenes, which include every preset, keep direct summation: it is as fast there and conserves momentum to rounding error. The relativistic correction always uses direct summation, because it depends on the velocity of each pair.

CPU time of one force evaluation, for a star with a disc of small bodies. The machine was busy, so compare the columns rather than reading them as absolute times:

| Bodies | Direct (ms) | Opening angle 0.3 | 0.5 | 0.7 |
| --- | --- | --- | --- | --- |
| 128 | 0.33 | 0.66 | 0.44 | 0.30 |
| 256 | 1.31 | 1.92 | 1.09 | 0.74 |
| 512 | 5.10 | 5.02 | 2.78 | 1.80 |
| 2048 | 89.4 | 42.4 | 18.8 | 10.3 |

Relative force error with 512 bodies was 1.5e-4 (median) and 9.0e-3 (worst) at 0.5, against 3.8e-4 and 0.45 at 0.7. Without a dominant star, forces nearly cancel and the relative error at 0.5 rises to 5.3e-3 (median) and 0.11 (worst).

## Consequences

- Forces between two bodies are no longer exactly equal and opposite. Over 10,000 steps with 512 bodies, energy changed by up to 3.8e-6 and angular momentum by up to 2.3e-6 (relative), against 9.3e-11 and 1.6e-15 with direct summation.
- A scene that drops below 256 bodies through mergers switches to direct summation.
- The contact and Roche check still visits every pair, but rejects distant pairs without a square root.
- Physics stays on the main thread. The interface, flight controls, missions and history read and change bodies synchronously, so a Web Worker needs an asynchronous protocol for all of them. That is a separate change.
