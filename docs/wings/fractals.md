# Fractals wing (upper gallery, east)

Ten working exhibits, no static models. Each one passes `P.test` with every control on WebGPU and on WebGL 2 (`--gl`). All were looked at in screenshots on WebGPU; only some of them were looked at both by day and by night, and not every preset. Pictures, one per exhibit: `docs/screenshots/fractals`.

The mathematics lives in `src/science` (`deepZoom`, `fractalSolids`, `gasket`, `lsystem`, `selfSimilar`) with tests in `tests/unit/fractals.test.ts` (22 tests). Reference orbits for the deep zoom are computed in `src/workers/fractals.worker.ts`.

| id | Title | Category | What is interactive | Model used | Known limits | Status |
| --- | --- | --- | --- | --- | --- | --- |
| mandelbulb | The Mandelbulb | exact | turn it by hand, fly close (V); power, slow change of the power, iterations, section plane and its tilt, spin, colours | distance estimate, ray marching, colour by orbit trap | 32-bit numbers: the flight stops at about a ten-thousandth of the size | done |
| mandelbox | The Mandelbox | exact | turn the cage, fly inside (V); scale, both folding parameters, iterations, section, spin, colours | box and ball folds with a distance estimate | the flight stops at about one forty-thousandth of the box; scales from -1.3 to 1.6 are skipped because the figure dissolves | done |
| menger | The Menger sponge | exact | walk through the pavilion, fly inside (V); depth, oblique section with the six-pointed stars, tint, growth; counters of volume and surface | signed distance field of the sponge, ray marching | at most eight generations; in the pavilion three are built, the finer holes are carved by the shader | done |
| mandelbrot | The Mandelbrot set | exact | wheel, drag, hand wheel, click to choose the point for Julia; places, speed, detail, colours, bands, relief, dive | perturbation around one orbit with 60 digits, iterated on the GPU in portions | stops at a magnification of about 10^30, where the differences leave the range of 32-bit numbers | done |
| julia | The Julia mirror | exact | linked with the panel beside it; wheel, drag, point on the small map, animated path of c, colours | direct iteration, smooth colouring | 32-bit numbers: stops at a magnification of 20,000 | done |
| sierpinski | The Sierpinski pyramid | exact | depth, turning to the square shadow, chaos game dot by dot with corners, jump and rate | recursion; chaos game with a seeded generator | seven levels; the shadow is computed for parallel light from above | done |
| koch | The Koch snowflake | exact | wheel, drag; depth, angle of the teeth, sides, direction (also a random coast), step of the dividers, growth | recursion only where it is visible; dividers walk the curve; slope of the chart gives the dimension | zoom to 10^11; the dividers use six levels, so the shortest steps underestimate a little | done |
| ifs | The herbarium of chaos | exact | every map is a frame with draggable pins; eight plants and curves, random system, ink, part colours, wind | chaos game in the vertex shader, dots summed on the GPU | stops after 9 million dots; frames are kept contracting; the dimension ignores overlaps and is only an estimate | done |
| apollonian | The table of Apollonius | exact | wheel, drag, click on a circle for Descartes' formula with its neighbours; four starts, colouring, digits, dive, cut through the globe of balls | Descartes and Soddy relations, whole-number curvatures | zoom to 5 * 10^10 (64-bit numbers); the globe shows balls down to a hundredth of its radius | done |
| fractal-tree | The tree that grew from a word | exact | rules edited sign by sign on the desk; seven grammars, angle, ratio, steps, chance, wind, season, passing year, growth | L-system with a turtle in space; limb thickness by Leonardo's rule | at most 9000 pieces, the desk says when steps are left out; always scaled to fit | done |

Cost: 10 to 19 draw calls and 5k to 150k triangles per exhibit. The heaviest is the table of Apollonius (about 147k, mostly the globe).

Placement: the way between the north passage and the south windows (x = 23.6 to 26.4) and the crossing from the bridge (z = 10 to 13) are free. Panels hang on the north wall, solids stand along the east windows, the tree, the table and the pyramid stand on the atrium side.

Notes for later work:

- A `Screen` looks grey under the skylight. The panels here set `clearcoat` and `specularIntensity` of its material to 0.
- A render target read with `load()` needs the row order reversed on both backends when it is written into a `Field2D`.
- Four page loads with the atrium in view in one `shot.mjs` call sometimes ended in "Target crashed". The same scenes pass one or two at a time, and the JavaScript heap stays flat at about 240 MB.

Left out: quaternion Julia sets, limit sets of Kleinian groups, the Newton fractal, Romanesco.
