# Agent guide — World Time watchface

Orientation for an AI agent asked to change this watchface. It describes **how
the face is built** and **how to make a change safely**, in terms of the *roles
of the files* and the *invariants that hold them together*. Widget coordinates
live in code; measured background regions live in the
[background coordinate atlas](docs/background-regions/README.md).

> **Zepp OS knowledge lives elsewhere.** For anything about the Zepp OS / Zeus
> platform itself — widget APIs, sensors, fonts, device quirks, `zeus` build &
> on-device (bridge) automation, deploy/screenshot workflow — consult the
> sibling **`zeppagent`** repo. It is the single source of truth. When you learn
> something new about Zepp OS, **record it there**, not here. Keep this file
> about *this* watchface only.

## What it is

A [Zepp OS](https://docs.zepp.com/) watchface styled after the Casio AE-1200WH
"World Time" LCD watch, targeting the **Amazfit Active 3 Premium** (466×466
round). `app.json` declares `appType: "watchface"`, round-only targets, and the
device permissions the face needs (e.g. step data). The watchface entry point is
`page/index` (per the manifest's `module.watchface.path`).

## Construction — the mental model

The face is built from **two layers**, and almost every change touches exactly one:

1. **A baked static background** — `assets/common.r/background.png` (466×466).
   *All* the non-changing art (case bezel, tick ring, panel outlines, fixed
   labels and world map) is painted into this one image. The
   areas that must show live data have a "lit LCD" fill with baked edge shadows so
   widgets layered on top read cleanly with nothing bleeding through.
   - The image is **generated from a reference photo**, not hand-drawn; the
     historical base recipe and scripts are in [`tools/`](tools/README.md)
     (`generate-background.ps1` and friends). They do not reproduce the current
     PNG's later cleanup, recoloring and shadows. Preview their output separately;
     preserve the current asset and pinned pre-tone baseline.

2. **Widgets drawn on top** — created in `page/index.js`. These include the
   readouts that change (time, seconds, date, day, analog
   hands + centre cap, world city, selected-city map meridian, battery, steps,
   weather). A transparent button
   over the middle of the analog LCD cycles cities. The inner analog seconds ring
   and lower LCD cell dividers are also widgets, not background pixels.

### Files and their roles

| Path | Role — what to edit it for |
| --- | --- |
| `app.json` | Manifest: app id, targets, **permissions**, entry paths. Edit when adding a capability that needs a permission, or changing targets/metadata. |
| `page/index.js` | **Behaviour**: creates the widgets once, then a 1 s timer updates them. Edit to change *what a readout shows* or *how often it refreshes*, or to add/remove a widget. |
| `page/index.layout.common.js` | **Geometry**: every widget's position/size, plus the coordinate helpers. Edit to *move or resize* a readout. |
| `page/index.r.layout.js` | Per-target (round) layout entry; just re-exports the common layout. Rarely edited. |
| `utils/world-clock.js` | Handles the firmware's World Clock method mismatch, validates configured cities, preserves/cycles selection, and computes timed LCD-name frames. Tested with the host Node runner and mocked sensors. |
| `utils/world-city-location.js` | Offline geographic longitude lookup for the selected city. Unknown or ambiguous matches must not invent a map location. |
| `utils/config/constants.js` | **Single source of truth** for colours, fonts, weather text/glyph maps, day labels, and settings keys. Edit to restyle or relabel. |
| `utils/config/device.js` | Device width/height (from `getDeviceInfo()`), used to scale the layout. |
| `setting/index.js` | The **Zepp phone-app settings page**. Edit to add/remove a user-configurable option. |
| `assets/common.r/` | The baked `background.png`, widget images (hands, icons), app `icon.png`, and the DSEG `fonts/`. |
| `tools/` | Background recipe, tone processing, region measurement/atlas tools, and DSEG city-glyph/seconds-marker generation. |
| `docs/background-regions/` | Hash-pinned measurements of the current background: panel scanlines, protected areas, individual text masks, widget inventory and generation recipes. Read before any localized image edit. |
| `reference/` | The source reference image(s). Do not delete — they're the only input to the background pipeline. |

### Invariants — do not break these

- **Keep disposable visuals out of documentation.** Retain scripts, methods,
  numeric measurements, source assets and licensing. Screenshots, comparison
  sheets, enlarged crops and rendered masks belong in ignored `_investigate/`
  or session storage, not `docs/`. The approved capture in
  `reference/watchface-icon-source.png` is a build input for the icon, not an
  evidence gallery.
- **Do not commit raw external geography downloads.** Keep attribution, source
  URLs, transformation scripts and generated runtime assets. Fetch source data
  into ignored `_investigate/source-data/` only for explicit regeneration;
  normal tests and builds must remain offline. Review checksum changes,
  generated output and provenance together when refreshing upstream data.

- **Measure the current PNG, not a guessed region.** Consult
  [`docs/background-regions/README.md`](docs/background-regions/README.md)
  and run `node tools\measure-background.js --check` before a background edit.
  Source-space boxes are not edit masks; use the traced outlines and protect
  every LCD/map panel during localized text edits. An explicitly global tonal
  change instead uses the baseline-pinned `lighten-background.js` curve without
  spatial masks; verify black/alpha and re-measure every region (see atlas tone
  review). The baked analog center differs from the live hand pivot.
  Never use a blanket header rectangle or analog disk to recolor text. Preserve
  glyph edge coverage; a binary foreground candidate is not a solid-fill mask.
  Update/review the hash-pinned atlas whenever the background pixels or layout
  changes.

- **Positions vs. sizes.** The layout works in a fixed **466-base coordinate
  space** and scales to the real device. It exposes *two* helper pairs:
  **position** helpers (which also apply a whole-face centring nudge) and
  **size** helpers (scale only, no nudge). Use the *position* helpers for
  `x`/`y` and the *size* helpers for `w`/`h`/radii. Mixing them up shifts a
  widget off the face.
- **Background and widgets move in lockstep.** The centring nudge is applied to
  the background image *and* every widget alike (the background is drawn at the
  nudged origin, not `0,0`). If you re-tune the nudge, everything stays aligned
  automatically — but never nudge one without the other.
- **Widgets are measured against the background framing.** The widget
  coordinates assume a specific crop/zoom of `background.png`. If you re-frame
  the background (change the crop centre/radius in `tools/`), the panels move and
  the widgets must be **re-measured** to match. Reproducing the current framing
  keeps them aligned. Source PNG coordinates are not automatically rendered
  coordinates: consult the atlas's packaged-background transform before placing
  new overlays.
- **Config is centralized.** Colours, fonts, and labels come from
  `utils/config/constants.js`. Don't hard-code hex/strings in the layout or
  logic — add or reuse a constant.
- **World time drives the analog dial and map selection.** Use reported World Clock hours/minutes, not
  calculated UTC offsets. Cycle configured cities west-to-east by longitude,
  then unknowns; preserve sensor order for ties. Show `LOCAL` when empty
  and `CLOCK ERROR` on failure. Keep sensor/selection/error/label in the shared
  `worldClockState` object so callback receivers share updates. Destroy its sensor
  in `onDestroy` and stop the shared `tickTimer.id` so later ticks cannot recreate
  it after cleanup. Do not reset the scrolling label on every tick. Selection is
  in-memory; the main digital clock/date remain local.
- **The map line is geographic, not a UTC-offset calculation.** Retain the
  sensor's city code separately from the selection identity. Resolve the
  configured cities once per code/name pair, caching only current entries in
  `WorldClockSelection`. Sorting and the single vertical widget share that
  result. Hide it for unknown/ambiguous cities, empty lists and sensor errors;
  log lookup failures without breaking the analog clock. DST must not move
  the line. Map artwork and longitude projection must use the same source
  bounds and packaged-background transform.
- **Curved city lettering is dynamic imagery.** `WORLD_CITY_GLYPHS` is a fixed
  pool of square, rotation-safe images, positioned by `worldCityGlyphLayout`.
  Its fixed-radius curve is concentric with the **rendered** outer LCD.
  `ASSET_DESIGN_WIDTH` must match the manifest's effective asset design width;
  the geometry accounts for packaged background/glyph sizes before positioning
  the letters, fallback label and tap target. Test actual rotated ink against
  transformed P2 and the live inner ring, not unscaled PNG coordinates or
  transparent canvas boxes. Long names scroll at a fixed size; unsupported characters retain the
  original system-font fallback. Regenerate `assets/common.r/city-glyphs/`
  with `tools/generate-city-glyphs.ps1` after changing the LCD font, glyph size
  or ink colour. Do not bake configured city names into the background.
- **Seconds-marker art is generated.** `tools/generate-second-marker.js` writes
  `assets/common.r/second.png` from the centralized `SECOND_MARKER_*` constants
  and `COLOR_SECOND_MARKER`. Regenerate after changing its shape or colour.
  The layout derives its canvas and rotation pivot from the packaged size;
  preserve the shared live hand centre rather than moving the marker's origin
  independently.

## Making a change — decision guide

1. **Classify the request**, then edit the matching file:
   - *Restyle* (colour, font, label text) → `utils/config/constants.js`.
   - *Move / resize* an existing readout → `page/index.layout.common.js`.
   - *Change what a readout shows / its update cadence* → `page/index.js`.
   - *Add a new readout* → add its geometry to the layout file, create + update
     it in `page/index.js`, and (if it needs a sensor) add the **permission** in
     `app.json`.
   - *Change the static art* (bezel, labels, panel shapes, map) → regenerate or
     edit `assets/common.r/background.png` via `tools/`, then re-check widget
     alignment.
   - *Add a user option* → `setting/index.js` (UI) + a shared key in
     `constants.js` + a read in `page/index.js`.
2. **Respect the invariants above** (position vs. size helpers; background↔widget
   lockstep; re-measure if you re-frame).
3. **Build and verify on the real device.** Build with `zeus`, install to a
   connected watch, and confirm the result with an **on-device screenshot** —
   the simulator is not authoritative for final look, and anything spatial
   (centring, cropping, alignment) must be judged from a real device capture,
   not the source image. The `zeus`/bridge deploy-and-screenshot workflow is
   documented in **`zeppagent`**.
4. **Keep the docs current — in the same change.** If your change alters the
   face's structure, behaviour, or options, update the docs alongside the code so
   the next agent isn't misled:
   - `README.md` — the user-facing Design / Configuration / Project-structure /
     limitations sections.
   - this `AGENTS.md` — whenever a file's role, an invariant, or the workflow
     changes (not for routine tweaks).
   - New *Zepp OS platform* findings go to **`zeppagent`**, never here.
5. **Commit** one logical change per commit, with a clear message and the
   project's `Co-authored-by` trailer.

## Gotchas specific to this face

- **On-device face offset.** The device renders the framebuffer shifted slightly
  up-and-left, which is why the layout applies a small whole-face nudge. Judge
  centring from a real screenshot and adjust the nudge, not individual widgets.
- **Sensor reads can fail quietly.** Guard sensor values (e.g. `>= 0`) and fall
  back gracefully; read a fresh sensor instance where noted in `page/index.js`.
  Sensor-backed readouts also need the matching **permission** in `app.json`.
- **DSEG font glyph coverage is limited.** The 7-segment font is digits + colon
  only (no letters); use the alphanumeric or an image for anything else.

For the platform-level *why* behind any of these, and to add new findings, go to
**`zeppagent`**.
