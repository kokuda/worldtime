# Watchface artwork generation

The static face image [`assets/common.r/background.png`](../assets/common.r/background.png)
(466×466) began as a generated image and has since been refined. This folder
holds the base recipe so it can be re-framed or zoomed after the fact.
**The pipeline is not a byte-for-byte reproduction of the current asset**:
subsequent cleanup, LCD recoloring and inner shadows must not be lost.

The face is a photo of the Casio **AE-1200WH "World Time"** watch, cropped from a
reference render, with its three *dynamic* LCD panels blanked to a solid lit
colour. The current asset also includes later LCD recoloring and edge shadows.
Live widgets are created in [`page/index.js`](../page/index.js), with geometry
in [`page/index.layout.common.js`](../page/index.layout.common.js).

## Source of truth

- **Current artwork:** [`assets/common.r/background.png`](../assets/common.r/background.png).
- **Current region geometry:** [background coordinate atlas](../docs/background-regions/README.md).
  Read it before localized edits. It records the current PNG hash, traced panel
  outlines, protected masks, every printed label/mark and the separate live
  widget coordinates. Generator defaults and old comments are not authoritative
  measurements of the current artwork.

- **Reference render:** [`reference/casio-reference-original.png`](../reference/casio-reference-original.png)
  — 782×652, the full watch on a blue background; input to the historical base
  recipe. Keep it and the approved historical `reference/background-final-J3.png`.
- **Tone baseline:** [`reference/background-pre-tone-e1768c5.png`](../reference/background-pre-tone-e1768c5.png)
  — preserved input for the current tone processing, not an output to overwrite.

## Offline city coordinates

The map's geographic meridian uses the committed compact offline lookup
derived from GeoNames. Raw downloads are not stored in the repository. See
[source attribution, coverage and regeneration instructions](../reference/world-city-locations/README.md).
The data is CC BY 4.0; preserve its attribution when redistributing the face.
Its 164,799-byte runtime table resolves 7,442 unambiguous name keys representing
6,275 cities, plus verified code/name aliases for YVR, SFO, KTM, NYC, LON and TYO.
Unknown or ambiguous identities return no location; do not infer coordinates
from time-zone offsets or arbitrary airport codes.

```powershell
node --test tools\world-city-location.test.js tools\world-clock.test.js
```

The packed-string lookup avoids constructing thousands of city objects.
The face caches the result until the selected city's name or code changes.
Runtime networking and manual longitude settings are not used.
Normal tests validate the reviewed generated table and exercise the generator
with small synthetic city records. Download source data only for explicit
regeneration or source comparison; the provenance guide documents the ignored
cache path, `--source` override and review required for newer GeoNames data.

## Watchface icon

[`assets/common.r/icon.png`](../assets/common.r/icon.png) is a 248x248 thumbnail
of [`reference/watchface-icon-source.png`](../reference/watchface-icon-source.png).
It shows the current colours, larger city lettering, smaller inner ring and
ochre seconds marker, rather than the historical reference rendering.
After replacing that capture with an approved current display, regenerate with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\generate-icon.ps1
```

The generator preserves the whole frame and black corners, using high-quality
downsampling. The manifest continues to reference `icon.png`.

## Curved city-name glyphs

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\generate-city-glyphs.ps1
node --test tools\world-clock.test.js
```

The generator uses the bundled DSEG14 font through System.Drawing, with the
character set, font size, rotation-safe canvas and ink colour from
`utils/config/constants.js`. It supersamples the font outlines, retains alpha,
and writes one PNG per character code under `assets/common.r/city-glyphs/`.
These are generic letter assets, not hardcoded city names. No new dependency
or font installation is required. Regenerate after changing font/size/colour.
The current DSEG font size is **16**, on **32px** square source canvases
packaged at **31px** for the 466px target. The 13-widget pool still displays
`SAN FRANCISCO` without scrolling.

Runtime images rotate and reposition on the lower analog track; the renderer
reuses a bounded widget pool and scrolls long names one character at a time.
Geometry tests account for packaged background/glyph scaling, then rotate
every supported glyph at every supported label length. They require ink to
stay inside rendered P2 and outside the live inner ring, and require the glyph
pivots to follow one circle concentric with the displayed LCD.
The existing system-font label remains a fallback for unsupported characters.

## Seconds marker

```powershell
node tools\generate-second-marker.js
node --test tools\world-clock.test.js
```

The generator writes `assets/common.r/second.png` using the shared PNG codec,
without third-party dependencies. It reads `SECOND_MARKER_*` and
`COLOR_SECOND_MARKER` from `utils/config/constants.js`. The reference-inspired
marker is a slim annular sector with source radii **49..70**, spanning **5.4°**
(roughly **5–7px** wide), on a transparent **150px** canvas. Its solid ochre
ink is **`0x704f28`**, sampled from the reference; supersampling preserves
antialiased edge coverage. Regenerate after changing the shape or colour.

At the 466px target the canvas is packaged at **145px** and uses image-space
pivot **(72,72)**. The layout keeps the existing live hand centre. These
readability changes do not regenerate the hour/minute hands or background.
See the [atlas guide](../docs/background-regions/README.md) for current geometry;
the revised dial was verified on the Active 3 Premium and approved by the user.
The approved hardware rendering
shows the larger London label, smaller inner ring and ochre marker.

## Pipeline (three steps)

Run the base recipe to a preview file, not over the committed artwork:

```powershell
powershell -File tools\generate-background.ps1 -Out _investigate\generated-base.png
```

Internally that runs:

| # | Step | Script | What it does |
|---|------|--------|--------------|
| 1 | Crop + scale | `crop-face.ps1` | Crop a **square** centred at **(384, 324)** with **radius 262** from the 782×652 reference and scale to **466×466** (System.Drawing `HighQualityBicubic`). Still contains the reference's baked readouts. |
| 2 | Blank panels | `blank-panels.js` (Node) | Auto-detect the three dynamic LCD panels — top-left **date/weather**, right **analog dial**, bottom **digital** — and flood-fill each with a solid lit LCD colour sampled from it. The **world-map** panel is deliberately left intact. |
| 3 | Round mask | `generate-background.ps1` | Black out everything outside the round display (**radius 233** about the 466 centre) so the corners match the physical round screen. |

Steps 1 and 3 need **PowerShell + System.Drawing**; step 2 needs **Node.js**.
No third-party packages (the PNG codec in `blank-panels.js` is hand-rolled).

### Running the stages individually

```powershell
# Stage 1 only -> a raw crop that still has the baked LCD text
powershell -File tools\crop-face.ps1 -Out _investigate\_raw.png

# Stage 2 only -> blank the panels on an existing 466 crop (in place or to a new file)
node tools\blank-panels.js _investigate\_raw.png _investigate\_blanked.png --debug
#   --debug also writes <out>.overlay.png (detected panel outlines) and
#   <out>.regions.json (bbox / centroid / fill colour / polygon per panel)
```

## Zooming / re-framing

`Radius` is the crop half-side in **source** pixels, so it controls zoom:

- **larger radius** → more of the watch in frame → smaller face, bigger black border
- **smaller radius** → tighter crop → bigger face, smaller black border

Resolution note: radius **262** crops a 524 px square down to 466 (oversampled →
sharp). Native 1:1 is radius **233** (a 466 px crop). So you can **zoom in from
262 down toward ~233 with no blur** (still downscaling). Below ~233 the crop is
upscaled and softens — pass `-Sharpen 0.6` (an unsharp mask) to compensate.

```powershell
# Preview a tighter framing in the project directory (does not touch the asset):
powershell -File tools\generate-background.ps1 -Radius 245 -Out _investigate\preview.png
```

> **⚠ Keep the widgets in sync.** The live widget positions in
> `page/index.layout.common.js` are measured in the same 466-space against this
> background. If you change the crop framing (radius/centre), the panels move and
> scale, so the DATE/WEATHER/DIAL/TIME/BATTERY/etc. widgets must be re-measured to
> match. Matching the crop defaults alone does not reproduce later panel-edge
> refinements. Compare against the measured atlas before replacing any asset.

## How the parameters were derived

The crop params were recovered by matching the header/footer bands (**CASIO** top,
**10 YEAR BATTERY** bottom) between the reference and the committed
`background.png`, then refined by a brute-force search over centre/radius that
minimised the pixel difference on the *intact* regions (bezel, headers, map).
At that historical stage, regenerating with those values reproduced the asset to a mean
per-channel difference of **~2.8/255** (the residual is sub-pixel bicubic
resampling noise on the fine ticks and text). That historical comparison does
not cover the subsequently recolored/shadowed current PNG.

The round-mask radius (233) is the inscribed circle of the 466 display; the
reference's silver bezel/blue background falls outside it and is blacked out.

## Measure the current artwork (read-only)

```powershell
node tools\measure-background.js --check
node --test tools\measure-background.test.js

# Rebuild the reference data, not the artwork:
node tools\measure-background.js

# Optional disposable previews go to ignored _investigate\background-regions:
node tools\measure-background.js --visuals
powershell -NoProfile -ExecutionPolicy Bypass -File tools\render-background-regions.ps1
```

`background-regions.spec.json` pins the input hash and reviewed region seeds,
ROIs and thresholds. Normal generation writes numeric JSON/coordinate tables
to `docs/background-regions/` and fails on an unreviewed source change.
Optional visuals are not required by the build or integrity checks and must
not be committed. `blank-panels.js` exports its existing PNG codec
for this analysis; importing it does not run the panel-blanking CLI.

## Grid-free map

For regeneration, first obtain the Natural Earth input using the
[source download instructions](../reference/world-map/README.md). Normal
builds and tests use the committed background without that download.

```powershell
node tools\remove-map-grid.js assets\common.r\background.png docs\background-regions\map-grid.json
node --test tools\remove-map-grid.test.js
```

This is the complete current background pipeline: preserved baseline, tone
curve, then a geographically calibrated map replacement. See the
[map recipe and projection](../docs/background-regions/map-grid.md).
An optional third argument may write disposable previews to
`_investigate\map-grid`; tests require the measured JSON, not image evidence.
`--source <geojson>` overrides the ignored download path. Offline tests check
the finished image, protected pixels and projection, and exercise polygon
rasterization with synthetic geography. Exact full regeneration uses the
downloaded upstream data.

## Conservative lightening (intermediate stage)

`lighten-background.js` applies a smooth, common RGB multiplier directly to
every original pixel of the hash-pinned
`reference\background-pre-tone-e1768c5.png`. It never reruns the historical
blanking pipeline, changes geometry, or uses spatial masks. Strength **0.45**
was chosen after native/enlarged comparisons; the multiplier peaks at 1.1125.
Black and near-black pixels are unchanged, and alpha is copied verbatim.

```powershell
node tools\lighten-background.js _investigate\candidate.png
node --test tools\lighten-background.test.js tools\measure-background.test.js
```

The command writes a PNG and adjacent `.tone.json` measurements using the
current atlas runs (measurement only, not processing masks). It always starts
from the preserved baseline, so repeat runs cannot compound the adjustment.
After reviewing a deliberate asset update, regenerate/review the atlas and
move the final tone report to `docs\background-regions\tone.json`.
See [tone review](../docs/background-regions/tone.md) for the exact curve,
threshold mapping and all-region measurements. Apply the map generator above
to reproduce the final background; the tone-only output is an intermediate.
