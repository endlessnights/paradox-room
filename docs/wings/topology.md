# Topology wing (ground floor, west)

All exhibits were built, tested with every control (`P.test`), and looked at in a real browser by day and night, WebGPU and WebGL 2 (hall view and samples). Pictures: `docs/screenshots/topology`.

| id | Title | Category | What the visitor does | Model | Known limits |
| --- | --- | --- | --- | --- | --- |
| eversion | Turning a sphere inside out | exact | turns the wheel through the whole eversion, opens strips, changes the number of corrugations | Thurston's corrugations, evaluated on the GPU; the test checks that no point is ever creased | surface passes through itself, as it must |
| moebius | Möbius strip | exact | drives the tram, rides in its cab (V), twists, draws a line | developed band with any number of half twists | band thickness is not modelled |
| klein | Klein bottle | exact | compares the bottle, the figure-eight form and the 4D embedding | parametric immersions and an embedding in four dimensions | in 3D the surface must cross itself |
| knots | Knots | simplified | pulls the rope, colours it, changes the knot | position-based rope with contact, invariants computed from the diagram | rope is slightly elastic |
| links | Links | simplified | hangs chains, cuts a ring of the Borromean rings | same rope, linking numbers by the Gauss integral | a cut ring falls without friction |
| boy | Boy's surface | exact | paints bands, changes the film, looks at the triple point | Apéry's immersion | none beyond self-crossing |
| projective | Projective plane | exact | moves a butterfly on the dome and watches the image on the glass | antipodal points identified | the picture is cut off near the horizon |
| torus | Torus | exact | winds geodesics, colours seven countries, cuts Villarceau circles | geodesic equation with Clairaut's constant as a check | none |
| mug | Mug or doughnut? | exact | kneads the mug into a doughnut | smooth family of shapes of genus 1 | the path is one of many |
| hairy-ball | The hairy ball | exact | combs fur on a ball or a doughnut | direction field on a triangulated surface, index of every triangle, sum 2 or 0 | real fur can cheat with a parting |
| horned-sphere | The horned sphere | exact | grows horns, dives into them without end (V) | Alexander's construction, similarity of every branch | nine levels |
| gluing | The gluing workshop | exact | glues a sheet into six surfaces, steers the beetle | edge identifications, the same picture on the map and on the surface | rubber sheet, crossings in 3D |

Tests: `tests/unit/eversion.test.ts`, `surfaces.test.ts`, `knots.test.ts`, `hair.test.ts`.
