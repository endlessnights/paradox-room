# South hall (`lounge`)

Entrance hall under the glass wall: a quiet place with three exhibits, two reading corners and longcase clocks that show the time of day chosen in the settings.

| id | Category | What it does | Honest limits |
| --- | --- | --- | --- |
| `foucault` | exact | A 15.2 m pendulum under the roof. The bob knocks over 72 pins as the plane of swing turns; it can be drawn aside by hand. Latitude from pole to pole, rotation of the Earth 1 to 2000 times faster, trace on the floor, a view from under the roof in the frame of the stars (V). | Swings run in real time (period 7.8 s), only the turning of the Earth is sped up, and the card says so. Small-angle motion; the step is the exact solution in the rotating frame (`src/science/foucault.ts`). While the exhibit sleeps nothing stops: on waking the whole state (phase, position, velocity, turn of the plane, damping and the drive) is put forward in closed form by `advance`, and the pins the swing reached on the way are down; a paused exhibit stays as it was. |
| `endless-scale` | exact | Shepard's endless scale: nine octaves under one loudness bell, drawn as beads on a glass spiral. Steps or glide, up or down, pace, width of the bell, tritone paradox. | Needs sound; small speakers lose the low notes. |
| `museum-model` | exact | Model of the building, scale 1 : 38, with a light for every exhibit and a figure that follows the visitor. Pressing a light takes the visitor there. The galleries rise to uncover the ground floor. | Walls are cut low; the jump is a convenience. |

Furniture of all halls is made by `src/environment/furnishing.ts`: it cuts every wall into free stretches between doors, windows, exhibits, consoles and viewing points, and fills them by the taste of the hall. Pieces are in `furniture.ts`; engravings, blackboards and the carpet are computed in `prints.ts`.

Tests: `tests/unit/lounge.test.ts`, `tests/unit/furnishing.test.ts`.
