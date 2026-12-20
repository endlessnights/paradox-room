# Four-dimensional gallery (first floor, north-west)

All exhibits work with real four-dimensional coordinates: vertices are rotated in 4D and only then projected. Every control was exercised by `P.test`, pictures are in `docs/screenshots/fourd`.

| id | Title | Category | What the visitor does | Model | Known limits |
| --- | --- | --- | --- | --- | --- |
| hopf | The Hopf fibration | exact | turns a glass globe by hand, its points carry rings along; six patterns of points, latitude, 4D turn | fibres of the Hopf map, stereographic projection in the vertex shader | distant parts dissolve |
| six-bodies | The six perfect bodies | exact | grabs any of the six regular polytopes and turns it through XW and YW; simple, double and isoclinic rotation; dual body inside | full incidence data of all six polytopes | edge thickness is artistic |
| slicer | A guest from the fourth dimension | exact | moves one slider that cuts an ordinary solid with a plane and a 4D body with our space; four ways to enter, tumbling, film of nine frames | exact cutting of every cell | colours only tell cells apart |
| netfold | The pattern of a tesseract | exact | cranks a cube and a tesseract open into their nets | rigid turns about common faces, checked by the test | one of 261 nets |
| lantern | The lamp and the shadow | exact | turns both bodies with the same wheels, moves the lamp, replaces it by the sun | central projection from D in 3D and in 4D | the shadow on the table is computed, not cast by the light of the hall |
| clifford | The torus inside out | exact | turns a rigid torus on the 3-sphere until it is inside out; Lawson surfaces | Clifford torus and Lawson surfaces in S³ | cut off at two metres |
| complex-graph | A graph that needs more room | exact | turns the graph of z², z³, eᶻ, 1/z, sin z into the graph of the inverse function | isoclinic rotation that swaps z and w | scales of z and w are chosen to fit |
| untie | The knot that came undone | simplified | opens the fourth direction with a lever, pulls the thread; six knots | charged, stiff thread of constant length with contact, knot determinant computed live | 120 links, strong friction |

Tests: `tests/unit/polytopes.test.ts`, `tests/unit/four.test.ts` (nets stay rigid, Hopf fibres, six knots keep their determinant in 3D and open in 4D without touching themselves).
