# Chaos wing (ground floor, east)

Fourteen working simulations, no static models. Each one passes `P.test` with every control on WebGPU and on WebGL 2 (`--gl`) and was looked at in screenshots by day and by night with WebGPU. WebGL 2 pictures were looked at only for the aquarium. Pictures, one per exhibit: `docs/screenshots/chaos`.

The mathematics lives in `src/science` (`pendulumChain`, `attractors`, `threeBody`, `automata`, `logistic`, `coupled`, `cradle`, `pinball`, `boids`, `magnetPendulum`, `grayScott`), each with unit tests. Heavy sums for the bifurcation sheet and the forecast curve run in `src/workers/chaos.worker.ts`.

| id | Title | Category | What is interactive | Model used | Known limits | Status |
| --- | --- | --- | --- | --- | --- | --- |
| double-pendulum | The double pendulum | simplified | both bobs can be taken and thrown; ghosts and their initial gap, arm, weight, gravity, friction, trail, precise or crude method | Lagrange equations, Runge-Kutta 4, step 1/960 s | weightless arms, point bobs; after some ten seconds one possible motion, not a forecast | done |
| triple-pendulum | The triple pendulum that writes | simplified | bobs can be thrown; number of arms, taper, gravity, friction, ink, link on the display, push, new sheet | general chain of links, mass matrix solved each step, Runge-Kutta 4 | bobs pass through each other, the pen has no friction | done |
| newton-cradle | Newton's cradle | simplified | balls can be pulled aside; number, pull, masses, elasticity, air drag, gravity, release from one or both ends | successive pair collisions, exact pendulum equation between them | real balls squeeze and touch at the same time, so a real middle moves a little | done |
| magnetic-pendulum | The magnetic pendulum | simplified | the bob and every magnet can be moved, the map is recomputed; magnets, friction, strength, gravity, height, twin, ring | damped motion in a plane, map of basins computed on the GPU, 2600 steps per point | inverse square pull, real magnets fall off faster | done |
| lorenz | The Lorenz attractor | exact | turn it by hand, ride a trajectory (V); three coefficients, number of trajectories, initial gap, start from one point | Lorenz equations, Runge-Kutta 4 | not a model of the real atmosphere | done |
| rossler | The column of strange attractors | exact | turn it by hand; choice of attractor, three coefficients, particles, pace, thread, start from one point | Rossler and other published systems, Runge-Kutta 4 | figures are scaled to fit; most of the systems describe nothing in nature | done |
| three-body | The three-body problem | simplified | stars can be taken and thrown; known orbits, third mass, launch speed, softening, gap of the twin system, velocities, random start | Newton's law in a plane, Dormand-Prince 5 with adaptive step | no collisions, plane only | done |
| coupled-pendulums | Coupled pendulums and Huygens' clocks | simplified | pendulums and metronomes can be pushed; number, springs, friction, beats, free or fixed board, its weight, disagreement | pendulum chain with springs; van der Pol metronomes on a rolling board | smooth friction instead of an escapement | done |
| cellular-automata | The loom that weaves rules | exact | eight switches set the rule bit by bit; famous rules, first row, speed, yarn, new cloth, slip | Wolfram's elementary automata, 161 cells | the row is a ring | done |
| game-of-life | The Game of Life | exact | draw cells on the glass; rule, pattern, speed, depth of history, add, clear | B3/S23, HighLife, Day and Night on 104 x 104 cells, past generations shown below as a tower | the field is a torus | done |
| reaction-diffusion | The vase that paints itself | simplified | add a drop of seed on the vase or the plate; pattern, feed, decay, speed, relief, glaze, wheel | Gray-Scott on the GPU; the vase uses the Laplacian of its own curved surface | not the chemistry of a real glaze | done |
| boids | The shoal without a leader | simplified | touch the glass to attract or scare, knock, look through a fish's eyes (V); three rules, eyesight, speed, number, predator | Reynolds' rules with at most 24 neighbours | no water flow, no fatigue | done |
| bifurcation | The period-doubling machine | exact | roll the carriage, zoom with the wheel; r, start value, speed, sound of the orbit, contrast, next doubling | logistic map; Feigenbaum ratios are computed, not typed in | depth of the zoom is limited by 16 digits | done |
| butterfly | The butterfly effect | simplified | move the ball; number of known digits, posts, slope, speed, angle, pace | two equal pinball tables, hits computed exactly in time, elastic | no friction or spin; difference only in the start | done |

Cost: 17k to 141k triangles per exhibit. Coupled pendulums (41 meshes) and the loom (40) are above the guideline of about 25 draw calls.

Placement: the axis z = 0 is free and ends at the Lorenz attractor; the round and tall pieces stand near it, the flat ones hang on the north wall and the tall cabinets stand along the south wall.

Note for later work: a surface shaped by `positionNode` from a flat grid needs `clearcoatNormalNode` as well as `normalNode`, otherwise the varnish mirrors with the normals of the flat grid.
