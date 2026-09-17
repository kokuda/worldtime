# Grid-free world map

The current map removes every baked horizontal/vertical interior grid line,
including the broad western highlight. It reconstructs only the map interior
using the supplied watch's palette/shadows and public-domain geographic
outlines. The source watch map has distorted geography and cannot accurately
position a geographic city meridian; its land is therefore replaced with
**Natural Earth 1:110m land** under the explicit projection below.
No third-party artwork, font or new software dependency is involved.
[Dataset provenance, public-domain terms and pinned hash](../../reference/world-map/README.md).

[Exact edit scanlines, projection and pixel report](map-grid.json) are retained
for reproduction and future edits; visual comparison images are not.

## Reproduction

The generated background is committed; normal builds and tests do not need
the raw geographic dataset. Before regenerating, follow the
[Natural Earth download instructions](../../reference/world-map/README.md).

```powershell
node tools\remove-map-grid.js assets\common.r\background.png docs\background-regions\map-grid.json
node --test tools\remove-map-grid.test.js tools\lighten-background.test.js
```

The generator starts from the fingerprinted, untouched
`reference\background-pre-tone-e1768c5.png`, applies the existing **0.45**
tone curve once, then reconstructs P3. It never uses its previous output as
input. `lighten-background.js` remains the historical **tone-only** generator;
its report and historical SHA-256 in [tone.md](tone.md) are not
the current map output. No additional brightness curve is introduced.

`tools\map-grid.spec.json` records the reviewed interior polygon, original
grid/highlight bands, source-traced land exclusion guides, and sampled dark land
colour `#242b1f`. The traced source guides are used only to exclude land from
ocean-colour samples, never to position the new geographic outlines.
The downloaded, hash-checked GeoJSON is rasterized at 4× with an even-odd polygon scanline
fill preserving holes. A small antialiasing filter matches the source's soft
LCD land style.
Ocean shades and side falloff are sampled from unobstructed original ocean,
then smoothed to remove line residuals rather than substitute a brighter LCD.

The map retains the original orientation, olive LCD style and general
continent arrangement, but corrects distorted coastlines (especially the
source's excessively western South America). Ocean texture is smoother.
Interior shadow gradients are
reconstructed from the original samples; the exterior frame/shadow pixels
outside the edit mask are byte-identical.

## Exact boundary guarantees

- Source P3 footprint remains **[53,144,170,95]**, area **15,529**.
- The edit mask is the polygon intersected with the measured P3 footprint
  **inset by one four-connected pixel**. It is not the bounding rectangle.
- Interior bbox: **[56,146,164,91]**, area **14,620**. Clipped corners are
  excluded; use the inclusive scanline runs in `map-grid.json`, not this box.
- **14,531** pixels change. **Zero** pixels outside that interior change,
  including all **909** other P3 pixels and absolutely all other panels,
  labels and bezel pixels. **Zero** alpha values change.
- All four atlas footprints/protection masks and all 22 label masks remain
  valid without changing their thresholds or bounds.
- Current background SHA-256:
  `0e7c5c79d69f277cd4b0c7df73eef2dfce42f17c508e497cc036651b001beff6`.

Offline tests pin the finished image's fingerprint, the exact changed
count and boundary, the unchanged atlas footprints and labels, continent
probes, grid-free ocean transects across former meridians/parallels, calibrated
longitude/latitude landmarks and geographic land/ocean probes. Synthetic
polygons exercise rasterization and holes without retaining the raw dataset.
Exact source-to-image regeneration is an explicit check after downloading
the pinned geography, not a normal test dependency.

## Calibrated geographic projection

Both original and replacement are **Atlantic/Greenwich-centered in orientation**, not
Pacific-centered: the Americas are left, Europe/Africa near the middle,
Eurasia/Australia right. The original had no georeferencing or labelled
graticule, and its stylized coastlines did not support a defensible projection.
The replacement uses an explicit **equirectangular projection with independently
scaled axes**. Longitude maps linearly to x; latitude maps linearly to y.

The source-coordinate content rectangle is **[61,155,150,76]**, representing
longitude −180°..180° and latitude −60°..85°. Antarctica is cropped. These are
projection/content bounds, distinct from P3 and its edit-mask bounds:

Measured nonzero land coverage before the final one-pixel softening has bbox
**[61,155,150,74]**, **4,060** partially/fully covered pixels. Majority-covered
land has bbox **[61,156,150,73]**, **3,398** pixels. These are raster measurements,
not new projection extents; do not rescale longitude to the narrower visible
coastline.

```text
longitude -180° .. +180° -> x 61 .. 211
Greenwich (0°)          -> x = 136
x = 136 + longitude * 150 / 360
latitude +85° .. -60°  -> y 155 .. 231
y = 155 + (85 - latitude) * 76 / 145
equator (0°)          -> y = 199.55172413793105
```

| Geographic meridian | Source x |
|---|---:|
| Americas, 120°W | 86 |
| South America, 60°W | 111 |
| Greenwich, 0° | 136 |
| Asia, 60°E | 161 |
| East Asia, 120°E | 186 |

Use the city's **geographic longitude**, never UTC offset or DST, in this
transform. The mapping is exact for the generated artwork; generalized
1:110m outlines, antialiasing and the tiny LCD constrain visual precision.
Use interior scanlines to clip a live line and the atlas's
packaged-background transform to place it on screen. The previous approximate
map interpretation has been superseded, not silently treated as accurate.

After live-layout edits finish, regenerate the numeric atlas:

```powershell
node tools\measure-background.js
node --test tools\measure-background.test.js
```

Optional working previews can be generated by supplying a third argument such
as `_investigate\map-grid`. Do not commit those crops or mask images. Final
meridian alignment is checked in the simulator and on the watch, separately
from these source-coordinate measurements.
