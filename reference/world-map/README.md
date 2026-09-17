# Map geography provenance

The map was generated from the Natural Earth 1:110m physical land dataset,
upstream revision `693f11422f4e08d2da4566b854dda53eb7c39fb3` ("v4.1.0 geojsons").
It contains geographic longitude/latitude polygons, not third-party artwork.

- [Pinned source](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/693f11422f4e08d2da4566b854dda53eb7c39fb3/geojson/ne_110m_land.geojson)
- [Dataset description](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/)
- [Official terms](https://www.naturalearthdata.com/about/terms-of-use/), verified
  September 16, 2026: all Natural Earth raster/vector versions are **public
  domain**, may be modified and used for personal, educational or commercial
  purposes; permission and attribution are not required.
- SHA-256:
  `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`.

Made with Natural Earth. Authors include Tom Patterson and Nathaniel Vaughn
Kelso. The data is supplied without accuracy or fitness warranties.

The raw GeoJSON is not committed. Normal builds and tests use the generated
background and recorded projection; no download is required.
To regenerate the map, download the immutable upstream revision into ignored
working storage:

```powershell
New-Item -ItemType Directory -Force _investigate\source-data
curl.exe --fail --location https://raw.githubusercontent.com/nvkelso/natural-earth-vector/693f11422f4e08d2da4566b854dda53eb7c39fb3/geojson/ne_110m_land.geojson --output _investigate\source-data\ne_110m_land.geojson
node tools\remove-map-grid.js _investigate\map-preview.png _investigate\map-preview.json
```

The default source path is `_investigate\source-data\ne_110m_land.geojson`;
use `--source <geojson>` to read another local path.
The background generator verifies its hash, projects its polygons and
rasterizes them without installing packages or downloading automatically.
The pinned URL can reproduce the original geography as long as upstream
retains that revision.
The original watch's distorted map is used for palette/shadow sampling only.
All original photographic reference files remain untouched.
