# Background coordinate atlas

This is the measured reference for the **conservatively lightened**
[`background.png`](../../assets/common.r/background.png). The [tone review](tone.md) records the preserved
`e1768c5` baseline, curve, comparisons and geometry revalidation.
It distinguishes the printed artwork from live
widget geometry. Nothing in this atlas changes how the watchface renders.

## Start here

- [Coordinate tables](coordinates.md): four LCD/map panels, all 22 printed
  labels/marks (including all twelve analog numerals), and the live widget boxes.
- [Annotated overview](overview.png): source-coordinate grid, traced panel
  outlines, text bounding boxes, and the two different analog centers.
- [Label contact sheet](labels.png): original label crops beside their
  individual foreground candidates, enlarged without smoothing.
- [Machine-readable reference](regions.json): boxes, centers, edge samples,
  measurement method, uncertainty, and SHA-256 fingerprints (raw source PNG;
  LF-normalized layout text, so a Windows checkout does not invalidate it).
- [Scanline masks](masks.json): complete per-panel footprints and protection
  masks, plus individual text/mark candidates.
- [Protected panels](protected-panels.png): white means **do not modify** during
  a bezel/text edit. Black does **not** mean "safe to brighten everything."
- [Label candidates](label-candidates.png): combined binary overview of the
  measured text/mark foreground, **not a ready-made recoloring alpha mask**.

![Measured regions](overview.png)

## Coordinates: do not mix these three spaces

1. **Source PNG:** `(0,0)` is its top-left; x increases right and y down.
   Pixel indices are 0..465. All stored boxes are `[x,y,width,height]`, with
   right/bottom **exclusive**. The last pixel of `[170,13,129,24]` is `(298,36)`.
2. **Layout:** uses source-sized geometry with the whole-face nudge applied
   by `X/Y`, not by `px/py`. At 466x466 the current nudge is **(+6,+8)**.
   The widget pivot `(316,148)` appears at `(322,156)`. Do not apply this
   position formula directly to pixels inside a packaged image.
3. **Actual display/screenshot:** includes that placement, circular clipping,
   packaged image scaling and any device-specific framebuffer offset. For the
   current manifest and 466px target, the 466px background is packaged as
   **452px**, so its analog center is approximately **(322.21,155.43)**, not
   `(332,160)`. See `widgets.renderedBackground` in [regions.json](regions.json).
   Do not paste screenshot coordinates directly into a source PNG edit.

For a device of size W x H, the current layout computes:

```text
position x = round((sourceX + 6) * W / 466)
position y = round((sourceY + 8) * H / 466)
size w     = round(sourceWidth * W / 466)
size h     = round(sourceHeight * H / 466)
```

For pixels within the current background at 466px:

```text
rendered x = 6 + sourceX * 452 / 466
rendered y = 8 + sourceY * 452 / 466
```

The city-label curve uses this image transform and a constant radius. Glyph
positions and pivots use the packaged canvas size, not the source canvas size.
Current glyph, ring and hand geometry is recorded in the coordinate tables.
The source-space center difference documented below is **not** an on-screen
center difference after image resizing.

### Current analog-readability geometry

These values describe the finalized layout for the **466x466** target.
The revised visuals were verified on the Active 3 Premium and approved by the
user; the [current hardware capture](world-clock-device.png) shows the larger
London label, smaller inner ring and ochre seconds marker.

| Element | Current geometry |
| --- | --- |
| Inner analog ring | Radius **46px**, reduced from 52px, retaining its live centre. |
| City glyphs | DSEG font size **16**; **32px** source canvases packaged at **31px**. |
| City arc | Source-equivalent radius **59px**, rendered radius approximately **57.23px**, centred on the rendered background LCD; **11.5°** spacing. |
| Visible name | **13** glyphs; `SAN FRANCISCO` remains stationary. |
| Unsupported-character fallback | **16px** system-font label with native scrolling. |
| Seconds-marker ink | Source radii **49..70**, angular span **5.4°**, roughly **5–7px** wide; solid reference-sampled ochre `COLOR_SECOND_MARKER = 0x704f28`. |
| Seconds-marker image | **150px** source canvas packaged at **145px**, image-space pivot **(72,72)**, retaining the existing live hand centre. |

The hour/minute hands, centre dot and static background are unchanged. The
seconds marker replaces the previous dark 9px-wide block (source radii 55..68);
its shape is reproduced by `tools\generate-second-marker.js`.

The hour/minute hand images keep their native canvas and image-space pivots;
the seconds marker derives its canvas and pivot from the packaged size. The
widget inventory is intentionally evaluated at **466x466**, not advertised as
a universal device-coordinate conversion.

The source's nominal circular crop is radius 233 at pixel-index center
`(232.5,232.5)` (geometric pixel-edge center `(233,233)`). The black bezel merges
with the black corners; this crop boundary is a generator convention, not a
visually measurable label or panel edge.

## What the measurements mean

The PNG contains shadows, soft edges, photo halos and a few isolated pixels.
There is no unique subpixel "true edge" in those gradients. The atlas specifies
its measurement rule rather than presenting arbitrary rounded geometry as fact:

- **Foreground threshold:** `max(R,G,B) >= 25` on the pinned source PNG.
  This maps exactly to >=24 before the tone curve; every footprint, protected
  scanline and label candidate remains identical to the reviewed baseline.
- **Panel footprint:** four-connected flood from a reviewed interior seed,
  then fill each row between its first and last selected pixel. These panels
  have horizontally convex silhouettes. This includes dark grid/land pixels
  and enclosed holes in the map, without closing/dilating into neighboring art.
- **Panel protection:** footprint dilated outward by a **2-source-pixel disk**.
  Use this conservative exclusion for text edits, including the map.
- **Text/marks:** manually reviewed individual search ROIs, intersected with
  thresholded foreground and then stripped of every protected-panel pixel.
  `pwr on` has an additional polygon to exclude the adjacent orange `15`.
- **Uncertainty:** threshold sensitivity at 12, 40 and 60 is recorded for
  panels. At 12 the analog flood incorrectly connects to nearby printed art
  and extends to y235; that result is explicitly **not** the selected footprint.
  The upper-left y58 fringe becomes y60/y61 at higher thresholds. The lower
  LCD's y252 fringe becomes y253/y254. Preserve these fringes, not just the flat
  interior.

Scanlines in `masks.json` are `[y,xStart,xEnd]`, with **both x endpoints
inclusive**. Unlike a box or a fitted circle, they follow the measured contour
on every row. Panel masks have `footprintRuns` and `protectedRuns`; label masks
have `foregroundRuns`. The included monochrome PNGs are 466x466, with white=1.

### Important distinctions discovered here

- The analog **background LCD** has bbox `[255,81,142,142]`, geometric center
  **(326,152)** and nominal radius **71**. The existing **live pivot** is
  **(316,148)**, not that background center. This atlas records the difference;
  it does not move the hands or ring.
- Printed analog numbers form a separate, larger ring. Each number has its
  own region. A large disk/annulus around the hands is not a text mask.
- The upper-left LCD is a curved wedge, **not** a rectangle. The lower LCD is
  a wide curved bowl. Their bounding boxes include bezel pixels that are not
  part of the panels.
- The upper-left panel reaches y58; `5 ALARMS` ends at y57. A generously padded
  header rectangle can immediately touch the LCD. The `CASIO` box is only
  `[170,13,129,24]`, not a broad region extending down to the top-left panel.
- The main lower LCD begins at y252. A large "analog region" crossing that
  boundary can produce the unwanted highlight along its top edge.
- `settings` reaches source column 465. It is already clipped at the image
  boundary, and shifted rendering may clip more. Do not fabricate missing
  letters/pixels by expanding beyond the source.
- Date, temperature, weekday, digital time, seconds, `24H`, battery, steps,
  analog hands/ring, world city, transparent city touch target and LCD dividers
  are **widgets**, not static label pixels. The pooled city glyph canvases
  have transparent corners; their rotated ink stays inside P2 and outside the
  inner seconds ring. Short names recenter within the same lower arc, and long
  names scroll. The system-font fallback and touch square are contained in P2;
  only the fallback label shares the hands' sweep area.
  There is no separate `WORLD TIME` inscription visible in this source PNG.

## Safe use for future artwork work

1. Run the integrity check below before relying on any coordinate.
2. Select a specific label ID, not a whole header rectangle or analog circle.
3. Treat `foregroundRuns` as a **candidate** selection, not instructions to fill
   every selected pixel with one bright color. It includes shadow/halo pixels
   at or above 25 and excludes fainter ones. A solid fill would thicken strokes,
   close counters and recreate the blown-out lettering problem.
4. A **localized bezel/text** color/coverage treatment must keep changes out of
   `protected-panels.png`. For each candidate output, compare it against the
   original and assert **zero changed protected pixels**.
5. Preserve the original coverage/edge gradients or develop a separately
   reviewed glyph-specific mask. Do not dilate or blur a text mask across a
   panel. Inspect individual labels at native size and enlarged.
6. Inspect the edited PNG before deployment. Only then verify rendering with
   a simulator/device screenshot, using the correct coordinate conversion.

The current globally applied tone curve is deliberately different from a
localized text edit: LCD/map pixels are meant to brighten too. It uses **no
spatial mask**, preserves original RGB ratios before 8-bit rounding, and leaves
black and near-black pixels unchanged. For this workflow validate the tone
invariants and re-measure all geometry instead of asserting unchanged panels.

Example of reading one label's exact measured candidate pixels:

```js
const masks = require("./docs/background-regions/masks.json");
for (const [y, x0, x1] of masks.T04.foregroundRuns) {
  for (let x = x0; x <= x1; x++) {
    // Inspect original pixel (x,y); this is not permission to fill it white.
  }
}
```

## Reproduce and validate

From the project root, using Node and Windows PowerShell + System.Drawing:

```powershell
node tools\measure-background.js --check
node --test tools\measure-background.test.js
node --test tools\lighten-background.test.js

# Regenerate documentation/masks only; never writes the source asset:
node tools\measure-background.js
powershell -NoProfile -ExecutionPolicy Bypass -File tools\render-background-regions.ps1
```

The measurement tool reuses the PNG codec exported by
[`blank-panels.js`](../../tools/blank-panels.js) **without invoking its
blanking pipeline**. It refuses a changed background hash. Widget bounds are
evaluated from the current layout at 466x466 with mocked non-geometric imports;
changing that source invalidates `--check` until the reference is regenerated.

If the background is deliberately replaced or reframed, visually review new
seeds, text ROIs/polygons and threshold sensitivity in
[`background-regions.spec.json`](../../tools/background-regions.spec.json)
**before** changing its pinned hash/expected panel bounds. Re-measure, inspect
the atlas, update this guide if necessary, and commit the matching data/images.
Do not update the hash simply to silence the stale-reference error.
