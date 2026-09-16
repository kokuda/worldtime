# Conservative background tone review

## Baseline and method

The restored image measured in commit `e1768c5` is preserved byte-for-byte as
[`background-pre-tone-e1768c5.png`](../../reference/background-pre-tone-e1768c5.png).
Its SHA-256 is
`9d980a0f66226c16868787084f9ecfba25dbb7a12a44becf8b12ca6e11957191`.
The earlier `background-final-J3.png` and original photo are untouched.

[`lighten-background.js`](../../tools/lighten-background.js) applies:

```text
m = max(R,G,B) / 255
gain = 1 + 0.45 * m * (1 - m)
(R',G',B') = round((R,G,B) * gain)
alpha' = alpha
```

This is a per-pixel, black-preserving curve with a soft toe and shoulder, not
a gamma change, solid white fill, or a region-based recoloring. The common
multiplier preserves hue/channel ratios before 8-bit rounding; gain is at most
1.1125. The maximum channel is monotonic and never exceeds 255. There is no
blur, sharpening, dilation, resampling, or new geometric boundary.

Native and 2x nearest-neighbor comparisons of baseline, strength 0.30 and 0.45
were inspected before simulator testing. The 0.45 candidate gives a visible
but restrained panel lift, retaining silver texture, orange labels, lettering
counters, map land/grid and all edge shadows. It was chosen over the subtler
0.30 version; neither resembles the rejected blown-out solid lettering.

![Baseline left, selected 0.45 curve right, native size](tone-comparison.png)

Final image SHA-256:
`3af90005264cf72d8722ad3bcde93c432bd146bd911f37a57f8a920377a81ce7`.

## Measurements and preservation

Brightness is **mean encoded RGB luma**,
`0.2126 R + 0.7152 G + 0.0722 B`, on a 0–255 scale; it is not linear-light
luminance or a physical display brightness claim. The identical reviewed
scanlines select each region in both images. All 26 before/after rows are in
[`tone.json`](tone.json).

| Region | Before | After | Increase |
|---|---:|---:|---:|
| P1 date/weather | 136.155 | 151.094 | 10.97% |
| P2 analog LCD | 143.994 | 159.873 | 11.03% |
| P3 entire map | 98.462 | 108.614 | 10.31% |
| P4 lower LCD | 144.644 | 160.565 | 11.01% |
| T01 CASIO | 121.710 | 133.383 | 9.59% |
| T02 5 ALARMS | 53.887 | 59.416 | 10.26% |
| T03 ILLUMINATOR | 73.980 | 81.077 | 9.59% |
| T07 10 YEAR BATTERY | 49.277 | 54.206 | 10.00% |
| T08 WR100M | 90.829 | 100.060 | 10.16% |

Every printed label/mark, including all twelve analog numerals, increases
between **8.68% and 10.26%**. Within P3, original dark pixels with maximum
channel <=60 (3,685 pixels) increase only **37.328 → 39.590**; original light
pixels with maximum channel >=100 (8,242 pixels) increase **134.684 → 149.463**.
Thus map land/grid remain dark against the brighter light areas.

- Both images are **466x466**, with **zero alpha changes**.
- All **2 exact RGB-black pixels** remain exactly `(0,0,0)`.
  Most of the visually black bezel is actually nonzero near-black in the
  source, not exact zero: all **111,914 pixels with max(R,G,B) <=16** are
  byte-identical too.
- **105,188 pixels** change; **zero RGB channels darken** and **zero previously
  unclipped channels reach 255** in this image.
- The dominant flat LCD color changes `#93998d → #a3aa9c`. The centralized
  `COLOR_LCD_LIT` follows it; `COLOR_GHOST` receives the same curve
  (`#8b9084 → #9aa093`) to remain faint instead of becoming a distracting dark
  layer. Live ink, divider colors, layout and hand assets are unchanged.

## Geometry re-review

The final image and regenerated enlarged overview/contact sheet were reviewed,
including the upper-left wedge against `5 ALARMS`, the analog circumference
against its twelve labels, the lower LCD top fringe, and map frame/grid.
Seeds, label ROIs/polygon and expected panel boxes still match.

The curve maps original channel maximum **24 → 25** and **23 → 24**.
The atlas threshold is therefore now **25**: this is an exact monotonic
threshold correspondence, verified over all 256 possible channel maxima.
At the old threshold 24, four extra faint lower-panel pixels would be measured;
these are tonal threshold crossings, not geometric additions.

All four footprint runs, all protected runs, and all 22 foreground runs
were regenerated and compared with the pre-edit atlas: **identical**.
The mask JSON and binary mask PNGs consequently need no content change.
Panel areas remain 11,760 / 15,960 / 15,529 / 49,183; boxes, analog center
(326,152), live pivot (316,148), all widget geometry and six unassigned residue
pixels remain unchanged. Diagnostic sensitivity at 12/40/60 is re-measured on
the new pixels, not copied from the old image.

## Reproduction and checks

```powershell
node tools\lighten-background.js _investigate\candidate.png
node --test tools\lighten-background.test.js tools\measure-background.test.js
node tools\measure-background.js --check
```

The image test compares every committed RGBA pixel with the deterministic
baseline transform and checks every region's restrained brightness increase,
black/near-black preservation, alpha, clipping, threshold and panel geometry.
The atlas check verifies JSON, coordinate tables and binary masks.

The focused Node suites pass **14/14**. VS Code's test runner did not discover
these Node tests, so they were executed with the existing `node --test` runner.
The portable Zeus installation builds the exact runtime sources successfully
from `_investigate\tone-review\runtime` (all assets, app files, page, setting,
utils and package files copied and byte-compared to the source).
Running `zeus build` directly at this repository root currently fails when
Zeus attempts to bundle the host-only `tools\measure-background.test.js`
(`Could not resolve "./measure-background"`). No application source was changed
to work around that packaging behavior; shared guidance is in `zeppagent`.

The final runtime was loaded with `zeus dev -t "Amazfit T-Rex 3 Pro (44mm)"`
and captured through the simulator bridge. The **466x466** framebuffer was
inspected: live dark digits/hands remain readable, ghosts remain faint, the
static artwork is restrained, and no panel/text edge is newly filled or moved.
The simulator stand-in is not a physical Active 3 Premium; no real-watch
brightness or centering verification was available. The existing whole-face
nudge/clipping was not retuned from this simulator image.

![Final simulator screenshot, not a hardware capture](tone-simulator.png)

Persistent validation artifacts:

- Native baseline/final comparison: `docs\background-regions\tone-comparison.png`.
- Enlarged geometry and lettering: `overview.png` and `labels.png` in this folder.
- Final simulator framebuffer: `docs\background-regions\tone-simulator.png`.
- Production package: `dist\1123983-worldtime-1.0.0-20260916134121.zab`.
- Build/dev/bridge logs: `_investigate\tone-review` (local, not committed).
