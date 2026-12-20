# How to build an exhibit

The Paradox Room is one continuous first-person 3D museum in the browser (three.js r187, WebGPU with WebGL 2
fallback, TSL shaders, TypeScript). The goal is wonder: the visitor should think "how is this even possible?", and
every exhibit must reward ten minutes of playing. It is not a game: no points, quests, levels.

Read first, in this order: `src/exhibits/topology/moebius.ts` (the reference exhibit), `src/experiments/experiment.ts`
(base class), `src/geometry/kit.ts` (modelling), `src/visual/*.ts` (shared visual tools), `src/core/types.ts`.

## Your files

- Exhibits: `src/exhibits/<wing>/<name>.ts`, one class per file, listed in `src/exhibits/<wing>/index.ts` with
  `place(Class, x, y, z, rotDeg)` (0 faces south/+z, 90 east/+x, 180 north, -90 west; local +z always faces the visitor).
- Pure science (no three.js, no DOM): `src/science/<topic>.ts`, with unit tests in `tests/unit/<topic>.test.ts`
  (`npx vitest run tests/unit/<topic>.test.ts`). Test the physics or maths against known results.
- Heavy CPU work: `src/workers/<wing>.worker.ts` with `serve()`, called through `WorkerClient` (`src/workers/call.ts`).
- Helpers used only by your wing stay in your wing folder. Do NOT edit shared files (`src/core`, `src/rendering`,
  `src/geometry`, `src/visual`, `src/experiments`, `src/interaction`, other wings, `docs/EXHIBIT_GUIDE.md`,
  `package.json`): other people work there at the same time. If a shared file has a bug or lacks something essential,
  work around it and describe it in your final report.
- `docs/wings/<wing>.md`: a table of your exhibits (id, title, category, what is interactive, model used, known limits,
  status). Never call something done that is only a static model.
- No git commands, no new npm packages, no network at run time, no external assets. Everything is procedural.

## Looking at your work

The dev server already runs on http://localhost:5417 (never start or stop servers, never kill processes you did not
start). Always take screenshots with the tool below; it uses its own headless Chrome. Never open windows on the desktop.

    timeout 118 node tools/shot.mjs "name|wing=<wing>&solo=<id>&lang=ru|js" "name2|..."     > shots/name.png

- At most 4 shots per call (about 7 s each, plus your waits). Prefix names with your wing (`optics-a1`).
- Query: `wing=<wing>` (loads only your wing), `solo=<id>[,<id2>]`, `t=16.4` (hour: try day 14 and night 21.5),
  `lang=ru|en`, `cam=x,y,z,tx,ty,tz` (world), `q=performance|balanced|high|ultra`.
- js runs before the shot, `P` = `window.paradox`: `P.view(id, x,y,z, tx,ty,tz)` (camera in exhibit coordinates),
  `P.set(id, param, value)`, `P.get`, `P.trigger(id, action)`, `await P.frames(n)` (about 170 frames per second, so 170 = 1 s),
  `await P.test(id)` turns every knob and returns null or an error, `P.app.entry(id).exp` is the instance, `P.teleport(id)`.
- Flags: `--wait=ms`, `--gl` (WebGL 2 fallback), `--size=WxH`, `--jpg --out=dir`.
- Then open the PNG with the Read tool and judge it like an art director. Iterate until it is beautiful.
- `npx tsc --noEmit | grep src/exhibits/<wing>` must be clean (ignore errors in other people's folders).

## Quality bar

1. **Form.** Each installation is a distinct, believable object: an antique instrument, an observatory machine, a lab
   rig, a museum vitrine. Use the kit: plinths, cabinets, tables, bevels, screws, knobs, gauges, engraved scales and
   labels, cables, brass rails, glass domes. No bare primitives, no floating panels. Vary silhouettes inside a wing: not
   everything on a plinth; use wall pieces, tables, floor-standing frames, hanging things.
2. **Scale.** Eye height is 1.66 m. Things to look at sit between 0.9 and 1.9 m; big things are wonderful, the ground
   halls are 5.6 m high and galleries 6.4 m.
3. **Light.** Materials from `lib` react to the hall. Things that glow must use `GLOW` (`src/rendering/adapt.ts`) or the
   ready classes, so they keep their colour by day and night. Colours: deep, rich, few per exhibit. Not a neon rainbow,
   not washed-out white. At most two `this.glow()` lights per exhibit.
4. **Depth of interaction.** Real simulation driven by parameters, plus something to touch directly whenever sensible:
   `handle()` (drag things), `turnable()` (cranks, dials), `touch()` (buttons, wheels), `prop()` (loose objects). Aim for
   4 to 9 parameters, where each visibly matters, with defaults that look great without touching anything.
5. **Honest science.** Categories: `exact` (mathematically correct), `simplified` (physical simulation with stated
   simplifications), `artistic` (analogy). Say in `limits` what is wrong or simplified. Never repeat popular
   misconceptions (consciousness collapses wave functions, entanglement sends signals, the quantum eraser changes the
   past, a rubber sheet explains gravity).
6. **Texts** in Russian and English via `L(ru, en)`, for curious people without a degree. Short, concrete, warm, no
   lecture tone, no filler. `summary` up to 2 sentences; `change`, `observe`, `limits` 1 to 3 sentences. `math` uses
   plain unicode and line breaks of at most 44 characters. Never use arrow characters (no unicode arrows anywhere in
   texts, code comments or docs), no em dashes: use commas, colons, full stops. Russian must read like it was written by
   a native museum editor, not translated. Parameter labels: at most 14 characters, enum option labels at most 12.
7. **Robust.** No exceptions for any parameter value, pause, step, reset, save and restore (`getState/setState` for
   simulation state that matters), `dispose` frees what `root.traverse` does not reach (render targets, workers:
   use `this.defer(() => ...)`). `await P.test(id)` must return null. No console errors or warnings.
8. **Works without WebGPU.** Use `Field2D`, instancing and vertex shaders, which work on both. If you use compute or
   storage buffers, provide another path when `this.ctx.backend === 'webgl2'`, and check with `--gl`.
9. **Cheap.** Per exhibit: at most about 25 draw calls, 150k triangles, 1 ms CPU per frame, and about 1 ms GPU when seen
   from its viewing point. Scale grids and particles by `this.ctx.quality.simScale`, ray marching by `.raySteps`. Skip
   detail when `info.tier` is `far` or `info.distance > 10`. The scheduler already stops hidden exhibits.
   Look at the result in the developer menu (F3, "detailed"): it lists the most expensive exhibits.
10. **Sleeps well.** `info.level` is the activity level: 0 in use, 1 nearby, 2 distant, 3 in view but still, 4 out of
   sight. Levels 3 and 4 get no updates and keep their state. By default an exhibit simply goes on from where it
   stopped. If time must go on (a pendulum, an orbit with an exact solution), implement `skip(seconds)`: advance the
   state analytically and return true. Never catch up by running the missed steps.
11. **Says when it changes.** An exhibit that moves is redrawn in full after each `update`. Whatever you change outside
   of `tick`, `frame` and parameters (a callback, a worker message) needs `this.drawStamp++`, or the old picture stays.
   Uniforms with `onObjectUpdate` that read the camera must be wrapped in `perView(...)` from `rendering/fastpath`.

## API in brief

`new Experiment(def)`: fill `def` as in moebius.ts. Important fields: `size` (w, d, h of the whole thing, used for
visibility tests), `console: {x, z, rot}` (the control lectern is generated from `params`; put it at the front right,
`rot` about -0.3 so it faces the visitor, or front left with +0.3; `false` for none), `view: {x, z, look}` (where the
teleport puts the visitor, pick it so the exhibit fills the view and the console does not hide it), `spot` (gallery
spotlight 0..1.5, use 0 to 0.3 for glowing things), `sound`.

Hooks: `build()`, `tick(dt, info)` (simulated time, dt at most 0.1; sub-step stiff systems yourself), `frame(dt, info)`
(every visible frame, also when paused), `onParam(key, value)`, `onAction(key)`, `onReset()`, `getState()/setState(s)`,
`onQuality(q)`, `insideView = {label, fov, update(camera, dt)}` (V key: a camera inside the installation).
`this.num('key')`, `this.params.bool/str/set`. `this.time` is simulated time. `this.voice?.setLevel(0..1)`,
`this.ctx.audio.blip(worldPos, {freq, dur, gain, noise, type, slide})` for event sounds.

`ModelKit` (`const k = this.kit(); ... this.addKit(k)`): everything is merged per material, so details are cheap. `k.at(x,y,z,rx,ry,rz)`
gives a sub-kit. Solid things need colliders: plinth, cabinet and table add their own, otherwise
`k.collider('box'|'cylinder', center, size)`. Moving parts: build a separate kit and add `k2.build('name')` to your own
group. Materials by name: see `MatName` in `src/materials/library.ts` (walnut, walnutGloss, brass, brassDark, copper, gold, steel, chrome,
steelDark, iron, marbleBlack/Green/White, concrete(Dark), glass, glassDark, glassFrosted, enamelBlack/Cream/Red/Green/Blue, ivory, leather(Red),
velvet, rubber, black, mirror, paper, screenOff ...), `lib.glow(hex, intensity)` for small lamps, or your own NodeMaterial.

Visual tools (`src/visual`):
- `lines.ts`: `Lines` (dynamic glowing polylines), `Trails` (many fading trails, one draw call), `Rods`, `Balls`, `Arrows` (lit
  instanced solids), `Sparks` (glowing dots). Set, then `flush()`; set `count`.
- `field2d.ts`: `Field2D`, GPU grid simulation by ping-pong passes; show it with `f.sample(uv())` in a material.
- `raymarch.ts`: `RaySolid` (signed distance fields with correct depth), `RayVolume` (glowing volumes; call `track(camera)` in
  `frame`), `studio()` lighting. Ray-marched boxes cost fill rate: keep them small, reduce steps with distance.
- `surface.ts`: `ParamSurface`, parametric surface in the vertex shader with two sides, grid lines, film mode.
- `screen.ts`: `Screen` (canvas instrument display with `draw(dt, fn, near)`), `Plot` (axes, curves), `screenCase()` housing.
- `color.ts`: `wavelengthColor(nm)`, `spectrumTSL`, `blackbody(T)`, `ramp`/`rampTSL` gradients, `phaseTSL`.
- `figure4.ts`: four-dimensional figures.
TSL is imported as `import { TSL, type N } from '../../rendering/tsl'` (untyped on purpose).

Pitfalls: in TSL use `.toVar()` for values reused or assigned; `If/Loop` only inside `Fn`; swizzles are read-only; do not
share a material between exhibits unless it comes from `lib`; changing `material.side`, `transparent`, geometry layouts or
adding shadow lights at run time recompiles shaders (hitch). `uniform()` values are updated through `.value`. GPU passes
(`Field2D.run`) belong in `tick`/`frame`, never in materials. Objects placed in world space (props) must be created
through `prop()`. Portals: `this.ctx.portals` (see `src/rendering/portals.ts`).

## The building

World axes: x west(-) to east(+), z north(-) to south(+), y up. Keep 0.4 m from walls and 1.4 m wide paths between
exhibits; keep doorways and the straight paths between them free.

| Wing | Floor y | x | z | Doors and obstacles |
| --- | --- | --- | --- | --- |
| optics | 0 | -36..-14 | 8..24 | door in the east wall at z=10 (3 m), in the north wall at x=-25 (4.2 m). No windows, dim |
| topology | 0 | -36..-14 | -8..8 | three arches in the east wall at z=-5, 0, 5; doors at x=-25 in the north and south walls; windows west |
| quantum | 0 | -36..-14 | -24..-8 | door in the east wall at z=-16.5 (3.4 m), in the south wall at x=-25. No windows, dim, cool light |
| illusions | 0 | 14..36 | 8..24 | door in the west wall at z=10 (3 m), in the north wall at x=25; windows south (x=19, 25, 31) and east |
| chaos | 0 | 14..36 | -8..8 | arches in the west wall at z=-5, 0, 5; doors at x=25 north and south; windows east |
| waves | 0 | 14..36 | -24..-8 | door in the west wall at z=-16.5, in the south wall at x=25. No windows, cool light |
| mathart | 6 | -36..-14 | -8..24 | open to the atrium along x=-14 (railing, slim columns at x=-14.45, z=-5.2, 0, 5.2, 14.6, 19); bridges arrive at z=-8.5 and z=11.5; stairs arrive at z=23; passage north at x=-25; tall windows west and south, skylight along the middle |
| fourd | 6 | -36..-14 | -24..-8 | passage south at x=-25 (4.6 m); one window west; solid east wall; dim, cool |
| fractals | 6 | 14..36 | -8..24 | mirror image of mathart |
| noneuclid | 6 | 14..36 | -24..-8 | mirror image of fourd |
| cosmos | 0 | -14..14 | -24..-10 | 16 m high, dark; great arch to the atrium at z=-10, x=-4.5..4.5; doors in the side walls at z=-16.5 (3.4 m) |
| lounge | 0 | -14..14 | 12..24 | stairs at x=11..13.5 and -13.5..-11 from z=12.4 to 22.6; columns at x=8.2 and -8.2, z=13.2; glass wall south |

Ceilings: ground halls 5.6 m with beams, galleries 12.4 (6.4 m above their floor), cosmos and lounge 16 m.

## Finish

1. `await P.test(id)` is null for every exhibit, also with `--gl`.
2. Overview shots of the hall from its doors look composed, nothing overlaps, consoles face free floor.
3. One approved picture per exhibit: `node tools/shot.mjs --jpg --out=docs/screenshots/<wing> "<id>|wing=<wing>&solo=<id>&t=...|..."`.
4. `docs/wings/<wing>.md` written. 5. Delete your temporary shots from `shots/`.
6. Final report (short): list of exhibits with honest status, problems in shared code, ideas left out.

## Traps found while building (read before debugging)

- Do not replace a texture object while the exhibit is still being precompiled: wait until it has been drawn for a few frames, or write into the existing texture.
- Never call `compileAsync` inside an exhibit, and never name a field `def`, `root`, `params` or `voice`: they belong to `Experiment`.
- TSL functions with `setLayout` must receive uniforms as arguments, otherwise they break when a portal, a booth or the photo mode builds the material for a second camera.
- A surface shaped by `positionNode` with clearcoat also needs `clearcoatNormalNode`.
- With a locked pointer `handle()` and `touch()` move a virtual hand (`interaction.aim`), so rays work. Use the cursor `'drag'` only when the view itself should turn during the drag.
- White porcelain, cream enamel and laser colours wash out at the high exposure of dark halls: use albedo below 0.2 and `GLOW`.

## Added after the first wings were built

- **Views of your own.** Anything that draws the museum a second time (mirror, hole, porthole) must ask `viewReady(renderer, scene, camera, target)` from `src/rendering/views.ts` first and skip the drawing while it says no. Without it the first picture compiles every material of the hall at once and stops the museum for seconds.
- **Long warm-ups** in `build()` (hundreds of simulation steps) must let frames pass: `await breath()` every few milliseconds.
- **Small parts disappear at a distance** (`src/rendering/detail.ts`): less than about two pixels across is not drawn, less than about seven is left out of the floor reflection. Meshes with `frustumCulled = false`, instances and vertex shaders are exempt. Layers 1 (exhibits) and 6 (not reflected) belong to this system, layer 5 to the plane mirrors.
- **Furniture** fills free wall by itself (`src/environment/furnishing.ts`) and keeps clear of `def.size`, the console and `def.view`. Make `size` honest, or a bookcase will stand in your exhibit.
- `material.userData.noRoomEnv = true` keeps a material away from the reflection probes of the halls.
- `tools/shot.mjs` splits its argument at every `|`, so the script part must not contain `||`.
- `P.test` turns every parameter and presses every button, but it never drags anything. Check drags through the touch handlers or by hand.
- `node tools/test-all.mjs [--gl] [--only=id,id]` runs `P.test` for the whole museum, a fresh page per exhibit.
