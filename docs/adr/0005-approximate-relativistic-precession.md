# 0005: Relativistic Precession Is a Labelled Approximation

The optional correction adds one radial term, 3GML²/(c²r⁴), to each pair's gravity. It was presented as general-relativistic post-Newtonian mechanics. It is not: a full first-order model has further terms, and with this one the force depends on velocity, which breaks the symplectic property Velocity Verlet relies on.

We decided to keep the term for the precession it shows and to call it an approximation in the interface and the documentation. The alternative was a full post-Newtonian force with an integrator suited to it, which is more than a visual sandbox needs.

`test/drift.test.js` reports the drift for every preset. Largest relative change over 10,000 steps of 1/120 s, with collisions and Roche disruption off, default c = 100 and one fixed debris seed:

| Preset | Energy, Newtonian | Energy, with correction |
| --- | --- | --- |
| solarSystem | 1.7e-9 | 1.1e-2 |
| binaryStars | 1.7e-8 | 4.2e-2 |
| blackHoleFeasting | 1.8e-3 | 13 |
| galaxyCollision | 3.8e-4 | 2.0 |
| trojanAsteroids | 2.9e-9 | 2.0e-2 |
| pulsarSystem | 2.4e-9 | 2.1e-2 |

"Energy" is the Newtonian total, which the corrected force does not conserve even with exact integration. The right-hand column therefore shows how far the correction departs from Newtonian gravity, not integration error alone. Angular momentum changed by less than 1e-13 in every run, because the correction acts along the line between two bodies.

## Consequences

- The correction is off by default and must not be used for quantitative results.
- It is far outside its range of validity once bodies approach the speed of light. In these runs, debris in blackHoleFeasting reached speeds of over 2,700 with c = 100, and bodies in galaxyCollision reached at least 76.
- The test bounds energy drift only for Newtonian gravity, and angular-momentum drift in both modes.
