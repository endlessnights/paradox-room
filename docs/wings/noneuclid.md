# Non-Euclidean hall (first floor, north-east)

Two kinds of exhibits live here, and their plaques say which is which. Portal tricks (booth, doors, shaft, wardrobe) join pieces of ordinary flat space and are not models of curvature. The tables and the window compute real spherical and hyperbolic geometry.

| id | Title | Category | What the visitor does | Model | Known limits |
| --- | --- | --- | --- | --- | --- |
| right-corners | A corridor of right angles | exact (cone space) | walks round a corridor that closes after 3, 4, 5 or 6 right turns | six straight tiles sewn together by portals | the pillar hides the point where the curvature sits |
| two-doors | Two doors | artistic | moves and turns two doorways, walks through, puts them face to face | rigid motion between two frames | recursion is drawn three levels deep, then fog |
| endless-fall | The endless fall | simplified | drops balls into a floor sewn to the ceiling; gravity, air | fall with quadratic drag | energy from nothing is explained on the plaque |
| gravity-drum | The drum | simplified | walks round the inside of a drum, over the ceiling; weight from floor, spinning or Earth | rotating frame with Coriolis force for the ball | the visitor does not feel Coriolis |
| wardrobe | The wardrobe that is bigger inside | artistic | walks through a wardrobe into a domed library by the sea and leaves through a painting | two portals into a hidden room | not a model of curvature |
| hyperbolic-table | A whole plane on one table | exact | drags an infinite tiling, ten tilings on three surfaces, four maps, holonomy | Möbius motions of curvature +1, 0, -1; reflections in the shader; rebased to the central tile | tiles below a pixel blend into an average |
| three-triangles | How many degrees in a triangle | exact | drags pins on a globe, a board and a hyperbolic disc | Gauss-Bonnet, exact geodesics | - |
| geodesics | Straight lines on a bent world | exact | moves the start, the fan and the surface | RK4 along an implicit surface, Gaussian curvature as colour | step 6 mm |
| curved-space | A window into curved space | exact | steers a ship through eight honeycombs of H³, E³ and S³ | ray marching along geodesics with Coxeter reflections | lamps and fog invented, slightly wide-angle |

Tests: `mobius.test.ts`, `coxeter.test.ts`, `geodesics.test.ts`. Pictures: `docs/screenshots/noneuclid`.
