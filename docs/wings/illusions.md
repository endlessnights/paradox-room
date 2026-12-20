# Hall of illusions (ground floor, east)

Every illusion works from one marked spot and gives itself away when you walk round it. The marks on the floor are the `view` points of the exhibits. Constructions that depend on the eye are computed from a point 1.66 m above the mark. All exhibits have category `exact`. Pictures: `docs/screenshots/illusions`.

| id | Title | What the visitor does | Model | Known limits |
| --- | --- | --- | --- | --- |
| penrose-triangle | The Penrose triangle | turns it, switches between the open and the bent construction, sends a ball round, shows sight lines | beams placed along the rays of the eye | exact for one eye |
| penrose-stairs | The endless staircase | turns it, sets pace, number and direction of the monks, switches the size trick off | steps slid along the rays so that the loop closes in the picture | monks change size on their way, on purpose |
| impossible-trident | The impossible crate | turns the disc, swaps one or two joints, slides the beams apart along the rays | occlusion order changed by cutting a beam along the sight lines | exact for one eye; the shadow tells the truth |
| ames-room | The Ames room | morphs the room from honest to skewed, swaps the two figures, shows yardsticks, looks out through a figure's eyes (V) | projective map that fixes every ray through the eye | light inside is painted, as on a stage |
| hollow-mask | The hollow mask | turns or stops the mask, moves the lamp, changes material, switches on a laser line and a ball | face from a distance field, the same surface seen from either side | the mask casts no shadows on itself |
| anamorphosis | Anamorphoses | draws on the table with the finger and watches the cylinder, lifts the cylinder, scatters the hanging shards, shows rays | exact reflection in a cylinder; shards projected from the eye | visitors are not reflected |
| forced-perspective | False perspective | changes the real depth of the gallery, walks a figure through it, compares it with his double | projective compression of depth, after Borromini | real shadows and highlights are not corrected |
| infinite-corridor | The infinite corridor | changes the pattern of lamps, tilts the mirror, changes its reflectance and the gap | ray followed between two mirrors, up to 48 round trips | visitors are not reflected inside |
| spinning-silhouette | Which way does the crane turn? | votes A or B, adds cues, looks behind the curtain | parallel shadow of a solid crane | the shadow is computed apart from the light of the hall |
| motion-colour | The wall of deceived eyes | slides a "truth" lever under each of seven pictures, sets the dose | pictures computed in a shader: snakes, lilac chaser, Munker, checker shadow, spiral, café wall, breathing square | strength differs from person to person; "Calm" slows all motion |
| ambiguous-objects | Two-faced objects | turns the table, changes the object, morphs the trick away, shows sight lines | rims that solve two views at once, after Sugihara, with a real mirror view | exact for one eye; visitors are not reflected |
| shadow-sculpture | Three shadows of one body | changes the body, turns it, switches each lamp | visual hull of three pictures, surface nets in a worker | parallel light; the set "МИР" reaches 95 % of its letters, a full trio is impossible |
| stereogram | The stereogram | chooses the body, pattern, period, depth and grain, compares object, depth map and stereogram, trains the eyes, fills the view with the screen (V) | Thimbleby, Inglis and Witten with hidden surface removal, 1600 x 900, in a worker | needs two eyes that work together; a frame takes about 60 to 75 ms, so the body turns at 8 to 14 pictures a second |

## Code

- `src/exhibits/illusions/common.ts`: marks on the floor, eye point, plane mirror, meshes coloured per face.
- `src/science`: `perspective`, `faceSdf`, `catoptric`, `sugihara`, `visualHull`, `stereogram`. Unit tests cover all of them except `faceSdf`.
- `src/workers/illusions.worker.ts`: face, visual hull and stereogram.

## Status

All 13 exhibits are built. `P.test` (every control, then reset) was run for each of them on WebGPU and on WebGL 2. The stereogram is checked by measuring the hidden depth in the finished picture, not by a person fusing it.
