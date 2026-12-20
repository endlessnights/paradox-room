# Mathematics as art wing (upper floor, west)

Fourteen working exhibits: the twelve required ones and two extras (Galton board, brachistochrone). Each one passes `P.test` with every control on WebGPU and on WebGL 2 (`--gl`). All were looked at in screenshots by day and by night with WebGPU, by night in one mode each. With WebGL 2 pictures were looked at for the gyroid, the mosaic, the minimal surfaces and the harmonics. Pictures, one per exhibit: `docs/screenshots/mathart`.

The mathematics lives in `src/science` (`uniform`, `foam`, `quasitiles`, `roulette`, `epicycles`, `harmonics`, `minimal`, `labyrinth`, `quasicrystal`, `horn`, `hilbert`, `galton`, `descent`), each with unit tests.

| id | Title | Category | What is interactive | Model used | Known limits | Status |
| --- | --- | --- | --- | --- | --- | --- |
| solids | Eighteen solids | exact | turn the glass solid, take the small ones; a triangle between three mirrors morphs truncation, expansion and snub; family, form, dual, glass, edges | Wythoff construction for three symmetry groups, live count of V - E + F | no prisms and antiprisms | done |
| voronoi | Whose territory is this | exact | move, add pins; four distances, Delaunay net, Lloyd relaxation, drift, 3D block that comes apart and grows | half-plane clipping in 2D and 3D; for other distances a distance field | neighbours for unusual distances come from a 120 × 120 grid; the block always uses the ordinary distance | done |
| penrose-tiling | The pattern that never repeats | exact | drag and zoom; rhombs, kites, spectre, matching lines, colours, ancestors; a window into five dimensions | projection from the five-dimensional lattice, inflation of kites and darts, substitution of the spectre | the spectre is a finite patch of about 30 thousand tiles | done |
| spirograph | Flowers of cogwheels | exact | roll the wheel by hand or with the crank, take other wheels; ring, pen, inside or outside, ink | hypo- and epitrochoids with real gear meshing | ideal line | done |
| harmonograph | The machine that draws harmony | exact | push the pendulums; interval, detuning, phase, damping, rocking paper, sound | damped oscillations | small swings | done |
| epicycles | A cat made of circles | exact | draw any outline by hand; number of wheels, tower depth, spectrum | Fourier coefficients of 512 points | one closed line | done |
| harmonics | The voices of a sphere | exact | choose l and m on the board of 49, strike, mix a second voice, sound, skin or lobes | real spherical harmonics, frequencies √(l(l+1)) | frequencies of a thin skin only; motion exaggerated | done |
| minimal-surfaces | Soap geometry | exact | bend the helicoid into the catenoid, Enneper, Scherk, rings that burst; film thickness, brass | associate family, film colours by thin film interference | weightless film, invented thickness | done |
| gyroid | The wall between two mazes | exact | turn, cut, choose one maze, share, cells; fly inside (V) | ray marching of nodal formulas, area measured on a grid | nodal formulas approximate the true surfaces; the change between walls is a blend, the Bonnet transformation is not shown | done |
| quasicrystal | Forbidden symmetry | exact | drag and zoom; number of waves, phases, atoms, a copy to turn on top; diffraction spots | sum of plane waves, Fourier transform of 256 × 256 points | an atom is a place above a threshold | done |
| gabriel-horn | A bucket of paint for an endless horn | exact | length, paint, pace, thickness of the coat | closed formulas for volume and area | only the first 3.5 m are built | done |
| hilbert-hotel | No vacancies, come in | exact | new guest, a bus, all buses by two schemes, undo | explicit bijections, checked by tests | 46 rooms are built, six buses are shown | done |
| galton-board | A hill made of chance | exact | lean the board, stubborn balls, number, rate | random walk, exact distribution computed beforehand | bounces are drawn, balls do not collide in flight | done |
| brachistochrone | The fastest way down | exact | bend your own track and race the cycloid; drop, planet, equal time mode | time integral along each curve, rolling ball | no air drag, no slipping | done |

Cost: 3k to 206k triangles and 10 to 33 meshes per exhibit. The harmonograph (33) and the hotel (29, 206k triangles) are above the guideline of about 25 draw calls.

Placement: the lane x = −25 and the cross path z = 11.5 are free, and so is the strip along the railing. Flat pieces stand against the west windows, the two long pieces against the north wall.
