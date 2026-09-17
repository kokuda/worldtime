# World Time

A [Zepp OS](https://docs.zepp.com/) watchface for the **Amazfit Active 3 Premium**
(466×466 round AMOLED), styled after the **Casio AE-1200WH "World Time"**
digital watch.

## Design

The layout mirrors the AE-1200WH's LCD as closely as a round display allows.
Nearly all of the face — the dark case bezel, the "CASIO / 5 ALARMS" header, the
world map, the outer tick ring and fixed curved labels around the sub-dial,
and the "10 YEAR BATTERY / WR100M" footer — is baked into a single static
background image. The live readouts, inner analog ring and lower LCD cell
dividers are widgets drawn on top:

- **Analog sub-dial** (right) — live hour and minute hands with a small centre
  cap and a slim, elongated ochre seconds marker inspired by the reference.
  A smaller inner ring leaves more room for larger curved LCD city lettering.
  Shows a configured World Clock city's time; tap the middle of the dial to
  cycle cities. The hour/minute hands, centre cap and static background are
  unchanged by these readability adjustments.
- **Date + weather** (top-left panel) — `MON DD` with a weather icon and today's
  high temperature.
- **World map** (left) — grid-free land/ocean artwork with one vertical
  meridian for the analog clock's selected city. The line follows geographic
  longitude, not the city's UTC offset or daylight-saving adjustment.
- **Main digital time** (bottom panel) — large `HH:MM` with the 3-letter
  day-of-week to its left and a `12H`/`24H` marker plus running seconds to its
  right.
  A faint "ghost" segment layer sits behind the digits for the authentic
  unlit-LCD look.
- **Battery** (bottom-left cell) — a battery pictograph and percentage.
- **Steps** (bottom-right cell) — the day's step total with a footprints icon.

The map artwork is static; its selected-city meridian is a live widget. Colours
and the DSEG LCD fonts are centralized in `utils/config/constants.js` if you want
to tweak the look (e.g. an inverted/dark palette that's kinder to AMOLED battery
life).

The background uses a restrained, black-preserving tone curve: LCD regions
are about 10–11% brighter and printed lettering about 9–10% brighter in mean
encoded luma. Shadows, orange/silver hues and soft edges remain intact; the
ghost segments track the lighter LCD while live ink stays dark. See the
[measured tone review](docs/background-regions/tone.md) for the reproducible
recipe and preserved baseline. The map interior is subsequently replaced with
grid-free [Natural Earth geography](reference/world-map/README.md), retaining
the panel's olive palette and frame.

## Configuration

Open **Zepp app → Profile → (your watch) → Watchfaces → World Time
→ Settings**:

- **Show local weather** — toggle the date panel's weather icon and temperature
  on or off. Weather comes from the on-device Weather sensor, synced by the Zepp
  app for your phone's location — no API keys, network calls, or other setup.
- **Use 24-hour clock** — switch the main local digital time between 24-hour
  (`00:00`–`23:59`) and 12-hour (`12:00`–`11:59`) display. It defaults to
  12-hour time. The analog World Clock dial, date, seconds, and other readouts
  are unchanged.

Configure and sync cities using the watch's **World Clock** feature. The analog
dial sorts that list west-to-east by geographic longitude; there is no separate
city/UTC-offset setting in this face. Tap the middle of the analog LCD to select
the next city to the right, wrapping after the last. Unknown or ambiguous
locations remain selectable at the end. Equal-longitude cities and unknowns
retain their configured order. The main digital time and date stay local.

Only configured cities participate in cycling. With no cities, the analog dial
shows local time and `LOCAL`. Selection lasts for the current watchface instance;
reopening the face starts at the westernmost known city (or first configured
city if none have coordinates). Reordering preserves the selected city while
running; removing it selects the first remaining city in geographic order.

The map uses a bundled offline city-coordinate lookup, with no network or
location permission. Its ochre indicator is 5 pixels wide at 466px, centered
on the city's longitude and clamped within the map. Unknown or ambiguous cities show no meridian and log a
map diagnostic; their analog clock continues normally. The line is also hidden
for `LOCAL` or `CLOCK ERROR`, since neither identifies a configured city.
The lookup uses [GeoNames city data](reference/world-city-locations/README.md),
licensed CC BY 4.0. It covers 6,275 cities through unambiguous names, plus
verified code/name aliases; it is not a complete list of every watch city.
The map was checked with western, Greenwich and eastern simulator cities,
unknown-city hiding, and a real-watch Vancouver selection.

## Project structure

| Path | Purpose |
| --- | --- |
| `app.js` / `app.json` | App entry point and build/target config, including the device permissions the face needs (e.g. step data). |
| `page/index.js` | Watchface behaviour: creates the widgets, then updates the time/date/day/seconds and analog hands every second, refreshing battery, steps, and weather on their own cadences. |
| `page/index.layout.common.js` | Proportional widget geometry (position/size), shared across the round targets. |
| `page/index.r.layout.js` | Round-target layout entry point (re-exports the common layout). |
| `utils/world-clock.js` | Handles the firmware's World Clock method mismatch, validates city data, tracks/cycles the selected city, and selects scrolling LCD frames. |
| `utils/world-city-location.js` | Resolves configured cities to geographic longitude using bundled offline data; rejects unknown or ambiguous matches. |
| `setting/index.js` | Zepp-app settings page (weather and clock-format toggles). |
| `utils/time-format.js` | Normalizes stored clock-format values and formats the main local digital time. |
| `utils/config/constants.js` | Colours, fonts, weather/day labels, and settings keys/defaults. |
| `utils/config/device.js` | Device width/height helpers used by the layout. |
| `assets/common.r/` | Baked `background.png`, hand/step/weather images, generated `city-glyphs/`, transparent city touch image, `icon.png`, and DSEG `fonts/`. |
| `tools/` | Historical background recipe, conservative tone processing, coordinate measurement/validation, and city-glyph/seconds-marker generators. |
| `docs/background-regions/` | Measured source-image panel/text coordinates, scanline masks, generation recipes, and live-widget geometry. |
| `AGENTS.md` | Guide for AI agents changing the face (construction model, invariants, workflow). |

## Building

Install dependencies and build the distributable package with the
[Zeus CLI](https://docs.zepp.com/docs/guides/tools/cli/):

```powershell
npm install
zeus build        # produces a .zab package in dist\
```

If Zeus tries to compile the host-only scripts under `tools`, build from a
runtime-only staging copy instead; see the [tone validation notes](docs/background-regions/tone.md)
and the sibling `zeppagent` deployment guide. Do not remove the measured atlas
or image tools to make a build pass.

Before you build for real, **register your own app** in the
[Zepp Developer Console](https://console.zepp.com/) and replace the
project's `app.appId` in `app.json` with the one it assigns you.

Side-load onto a watch in developer mode with `zeus dev`, or `zeus preview`
for a QR-code install via the Zepp app. See
[Distribute your app](https://docs.zepp.com/docs/distribute/) for the review
process if you want to publish it.

## Notes / limitations

- The map line is a city meridian, not a political time-zone boundary. Cities
  at different longitudes may share a time zone; daylight-saving changes
  alter their clocks but do not move their geographic positions. At this map
  size, nearby cities can share the same rendered pixel column. The map is
  not a separate touch target; tap the analog dial to change both displays.
- City names use uppercase DSEG LCD glyphs curved between the inner ring and
  outer LCD edge, following a circle concentric with the rendered background.
  The DSEG font size is 16; up to 13 characters appear at once, so
  `SAN FRANCISCO` fits without scrolling. Longer names advance one character
  every two seconds, including a short gap before repeating. This
  preserves readable lettering without squeezing the full name into the arc.
  Selecting a city restarts its name from the beginning.
- Names containing characters outside the LCD glyph set retain the full,
  original system-font label at 16px with native horizontal scrolling. This fallback
  shares the hands' lower sweep area; supported LCD names do not.
  The touch target is a square inside the LCD, not its entire circular perimeter.
- If the World Clock sensor fails or returns invalid data, the analog hands
  use local time with an explicit `CLOCK ERROR` label and a diagnostic log.
  No hardcoded cities or guessed timezone offsets are substituted. Seconds follow
  the watch's local seconds; city hours/minutes come directly from World Clock.
- A compatibility read handles the World Clock method mismatch observed on
  Active 3 Premium firmware. Hardware verification confirmed access to the six
  configured cities, tap-to-cycle, matching World Clock times, and advancing
  seconds. Timezone/DST transitions still need separate verification. The
  current simulator cannot construct its World Clock sensor, so isolated
  simulated-city tests only validate UI behavior.
- Weather uses `@zos/sensor`'s `Weather` class, which reads data the Zepp app
  already syncs to the watch from your phone's location — no extra setup. The
  step count uses the on-device step sensor (declared in `app.json`
  permissions).

## Developing / for AI agents

Start with [`AGENTS.md`](AGENTS.md) — how this face is built and how to change it
safely. Before editing the background, consult the
[background coordinate atlas](docs/background-regions/README.md); its traced
panel outlines and individual text regions replace guessed rectangles/circles.
Shared Zepp OS and `zeus` bridge automation guidance lives in the sibling
`zeppagent` repo, which is the single source of truth for platform knowledge;
record new Zepp findings there.

## License

Released under the [MIT License](LICENSE).
