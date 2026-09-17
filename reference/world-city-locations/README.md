# Offline geographic city locations

## Attribution and provenance

City names, aliases and **WGS84 geographic longitudes** are derived from
[GeoNames](https://www.geonames.org/), licensed under
[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
Credit: GeoNames and its contributors. No endorsement is implied. GeoNames
provides its data **as is**, without warranty of accuracy or completeness.

- Original download: <https://download.geonames.org/export/dump/cities15000.zip>
- Original format/license notice:
  <https://download.geonames.org/export/dump/readme.txt>.
- Dataset description, WGS84 coordinates and upstream sources:
  <https://www.geonames.org/about.html> and
  <https://www.geonames.org/datasources/>.
  Sources include USGS GNIS, NGA, Ordnance Survey and Canadian GeoBase; GeoNames
  also incorporates community corrections.
- Source used for the bundled table: retrieved 2026-09-17, ZIP member timestamp 2026-09-17.
- ZIP SHA-256:
  `41ab6152eed8d36c4a0ce033bef9a03c97d8edb1f4ee5898e942c2b83059f734`.
- Refresh review: the source grew from 34,144 to 34,145 records. Before adding
  the `DEL`/`LAX` mappings, regeneration was byte-identical to the previous
  derived table: no name/longitude or existing code-alias changes.

The raw ZIP is **not committed**. Normal builds and tests use the bundled
derived table and require no download. Source data is needed only when
regenerating or checking the table against GeoNames.
The upstream URL is updated daily, so the original snapshot may no longer be
available there. The generator checks the recorded hash and refuses a changed
source until its update is deliberately reviewed.
No runtime lookup ever downloads data or sends a configured city to a service.
This directory contains attribution and methods, not runtime imports.

## Derivation and coverage

The source contains 34,145 populated-place records: GeoNames' cities above
15,000 population or capitals. To keep the watch's table small, the generator
selects cities with population **at least 100,000**, national capitals (`PPLC`)
and first-order administrative capitals (`PPLA`). This selects **7,450 cities
across 244 country/territory codes**. The selection is geographic, not a list of
Zepp-supported cities or a claim to cover every configured city.

A smaller picker-specific table requires a verified, version-pinned inventory
of every selectable city and its actual code/name pairs. No complete inventory
has been verified for this face; do not prune this geographic fallback to a
guessed airport or timezone list. Platform catalogue/API research is recorded
in the sibling `zeppagent` repository's `docs/watchface-dev.md`.

Name-only lookup accepts selected cities' canonical names and GeoNames-provided
ASCII names, plus the explicitly verified alternate name `New York` for
GeoNames ID `5128581` (`New York City`). It only folds case and collapses
whitespace; it does not transliterate, strip accents, remove punctuation, use
substrings, infer a country, or prefer the most populous match.

**Every canonical, ASCII and alternate name in all 34,145 source records
participates in collision detection**, including cities below the packaging
cutoff. A name belonging to two different GeoNames IDs is rejected, even if
their longitudes are equal. This omits 1,166 ambiguous candidate names and
leaves **7,442 unique name keys for 6,275 cities**. As with any bounded
gazetteer, places absent from the source cannot participate in collision
detection; "unambiguous" means unambiguous within the source used to generate the table.

Longitude values are copied without rounding from the source's **city**
records. They are not airport coordinates, UTC offsets, standard meridians or
DST-dependent values. Packaging changes consist only of selection,
normalization, collision rejection and a compact sorted-text representation.

## Explicit code aliases

These eight `cityCode` values are recognized (case-insensitive after trim):

| Code | City | GeoNames city ID | Longitude |
| --- | --- | --- | ---: |
| `DEL` | Delhi (including the source alias New Delhi) | [1273294](https://www.geonames.org/1273294/) | 77.23149 |
| `KTM` | Kathmandu | [1283240](https://www.geonames.org/1283240/) | 85.3206 |
| `LAX` | Los Angeles, US | [5368361](https://www.geonames.org/5368361/) | -118.24368 |
| `LON` | London, GB | [2643743](https://www.geonames.org/2643743/) | -0.12574 |
| `NYC` | New York City | [5128581](https://www.geonames.org/5128581/) | -74.00597 |
| `SFO` | San Francisco, US | [5391959](https://www.geonames.org/5391959/) | -122.41942 |
| `TYO` | Tokyo | [1850147](https://www.geonames.org/1850147/) | 139.69171 |
| `YVR` | Vancouver, CA | [6173331](https://www.geonames.org/6173331/) | -123.11934 |

Each code is verified by the generator to occur in the **alternate names of
that city record**, not inferred by treating every three-letter string as an
IATA airport code. In particular, `NYC`, `LON` and `TYO` are metropolitan
identifiers, and `YVR` is the code actually observed on the watch. The other
mappings are source-backed compatibility aliases, not assertions that every
firmware version uses those codes.

A recognized code also requires the supplied city name to match one of that
record's canonical, ASCII or alternate names. **The exact accepted
code-specific alias lists** are the `names` strings in generated
`utils/data/world-city-locations.js`, derived exhaustively from those eight
source records (delimited by `|`, with no additions). Thus
`{city: "東京", cityCode: "TYO"}` is supported, as is
`{city: "Vancouver", cityCode: "YVR"}`. Conflicting pairs such as London/YVR
return `null`, as do unrecognized labels paired with a known code.

No additional alternate names are accepted for name-only lookup. For example,
`東京` without `TYO` is unknown. London, Vancouver, San Francisco, Paris and
Sydney are ambiguous by name alone. The known codes disambiguate the first
three. Unknown codes are ignored and an exact unique name can still resolve
(e.g. New York/JFK resolves **by name**, not by treating JFK as a city).
Airport-only names such as `JFK`, `LHR` and `CDG` are not inferred.

Los Angeles alone collides with Chilean and Spanish places. New Delhi occurs
both as its own national-capital record (`1261481`, longitude 77.2148) and as
an alternate name of Delhi (`1273294`). The source-backed `DEL`/New Delhi pair
uses the latter record's longitude, not an invented code for the former.
Both Delhi coordinates fall in the same rendered map column at 466px.
Without a verified code, both names still fail closed.

## Contract, size and regeneration

`worldCityLongitude({city, cityCode})` returns a finite longitude in
`[-180, 180]` or `null`. Missing/blank/non-string city names, unknown or
ambiguous names, and conflicting known code/name pairs return `null`.
`cityCode` is optional for a unique name. Time fields are neither required nor
read. There is no manual-location setting or runtime networking/dependency.
The caller decides how to log a missing location and hide its marker; the
clock itself must continue running.

The generated JavaScript is **168,080 UTF-8 bytes**. Runtime data comprise a
140,898-character sorted name/longitude string and 6,652 code-alias characters,
about **288 KiB of character payload at two bytes per character**, plus eight
small code objects and engine/string overhead. The name table is binary
searched directly; it is never split into thousands of runtime objects,
arrays or substrings retained in memory. The raw ZIP is not
needed by the watch or normal builds. Actual engine heap and packaged size must be verified
with the Zepp build/device workflow; these figures are not heap measurements.

Normal offline validation, with Node.js (no packages required):

```powershell
node --test tools\world-city-location.test.js
```

These tests check the bundled table's reviewed fingerprint, every packed
lookup and code alias, known coordinates, and malformed/ambiguous cases.
Small synthetic city records test the generator's collision rejection,
selection and explicit-alias validation without downloading GeoNames.

For intentional regeneration, download into ignored working storage:

```powershell
New-Item -ItemType Directory -Force _investigate\source-data
curl.exe --fail --location https://download.geonames.org/export/dump/cities15000.zip --output _investigate\source-data\cities15000.zip
node tools\generate-city-locations.js --check
node tools\generate-city-locations.js
```

The default source is `_investigate\source-data\cities15000.zip`; override it
with `--source <zip>`. The generator does not download files automatically.
It checks the recorded ZIP hash, verifies code/name aliases against the city
records, uses deterministic code-unit sorting and emits no timestamps.
`--check` compares the entire derived table with the downloaded source.

If the daily source has changed, review its provenance, identities and
collisions before updating `SOURCE_SHA256` in the generator. Regenerate, review
the resulting table diff, then update the bundled-output fingerprint test and
coverage/date/hash notes here. Never silently substitute today's source for
the version that produced the current table.
