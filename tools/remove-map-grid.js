const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { parseArgs } = require("node:util");
const { readPNG, writePNG } = require("./blank-panels");
const { lighten, BASELINE, BASELINE_SHA256, sha256 } = require("./lighten-background");
const { flood, fillRows, scanlines, bounds, inPolygon } = require("./measure-background");

const ROOT = path.resolve(__dirname, "..");
const SPEC = require("./map-grid.spec.json");
const TONE_SHA256 = "3af90005264cf72d8722ad3bcde93c432bd146bd911f37a57f8a920377a81ce7";

function interiorMask(image) {
  const foreground = Uint8Array.from({ length: image.w * image.h }, (_, i) =>
    Number(Math.max(...image.data.subarray(i * 4, i * 4 + 3)) >= 25));
  const footprint = fillRows(flood(foreground, image.w, [140, 220]), image.w);
  const mask = new Uint8Array(footprint.length);
  for (let y = 1; y < image.h - 1; y++) for (let x = 1; x < image.w - 1; x++) {
    const i = y * image.w + x;
    if (footprint[i] && footprint[i - 1] && footprint[i + 1] &&
        footprint[i - image.w] && footprint[i + image.w] &&
        inPolygon(x + 0.5, y + 0.5, SPEC.interiorPolygon)) mask[i] = 1;
  }
  return mask;
}

function project(longitude, latitude) {
  const [x, y, w, h] = SPEC.projection.sourceBounds;
  const [west, east] = SPEC.projection.longitudeDomain;
  const [south, north] = SPEC.projection.latitudeDomain;
  return [x + (longitude - west) * w / (east - west),
    y + (north - latitude) * h / (north - south)];
}

function readGeography(file = path.join(ROOT, ...SPEC.geography.path.split("/"))) {
  if (!fs.existsSync(file)) {
    throw new Error(`Natural Earth source missing: ${file}. Download it as described in reference/world-map/README.md, or pass --source <geojson>.`);
  }
  assert.equal(sha256(file), SPEC.geography.sha256, "Natural Earth source fingerprint mismatch");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function geographicCoverage(w, h, geography = readGeography()) {
  const scale = 4, width = w * scale, coverage = new Float64Array(w * h);
  const raster = new Uint8Array(width * h * scale);
  const [left, top, mapWidth, mapHeight] = SPEC.projection.sourceBounds;
  for (const feature of geography.features) {
    assert(["Polygon", "MultiPolygon"].includes(feature.geometry.type));
    const polygons = feature.geometry.type === "Polygon"
      ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) {
      const rings = polygon.map(ring => ring.map(([longitude, latitude]) =>
        project(longitude, latitude).map(v => v * scale)));
      const allY = rings.flat().map(p => p[1]);
      const y0 = Math.max(top * scale, Math.floor(Math.min(...allY)));
      const y1 = Math.min((top + mapHeight) * scale, Math.ceil(Math.max(...allY)));
      for (let y = y0; y < y1; y++) {
        const intersections = [];
        for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [ax, ay] = ring[j], [bx, by] = ring[i], yy = y + 0.5;
          if ((ay > yy) !== (by > yy)) intersections.push(ax + (yy - ay) * (bx - ax) / (by - ay));
        }
        intersections.sort((a, b) => a - b);
        assert.equal(intersections.length % 2, 0, "Odd polygon scanline crossing count");
        for (let j = 0; j < intersections.length; j += 2) {
          const x0 = Math.max(left * scale, Math.ceil(intersections[j] - 0.5));
          const x1 = Math.min((left + mapWidth) * scale, Math.ceil(intersections[j + 1] - 0.5));
          if (x1 > x0) raster.fill(1, y * width + x0, y * width + x1);
        }
      }
    }
  }
  for (let y = top * scale; y < (top + mapHeight) * scale; y++)
    for (let x = left * scale; x < (left + mapWidth) * scale; x++)
      coverage[Math.floor(y / scale) * w + Math.floor(x / scale)] += raster[y * width + x] / (scale * scale);
  return coverage;
}

function removeMapGrid(image, geography) {
  assert.equal(image.w, 466);
  assert.equal(image.h, 466);
  const mask = interiorMask(image), repair = new Uint8Array(mask.length);
  for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) {
    const i = y * image.w + x;
    repair[i] = Number(mask[i] && (SPEC.verticalBands.some(([a, b]) => x >= a && x <= b) ||
      SPEC.horizontalBands.some(([a, b]) => y >= a && y <= b)));
  }
  const landAt = (x, y) => SPEC.land.some(p => inPolygon(x, y, p)) &&
    !SPEC.water.some(p => inPolygon(x, y, p));
  const data = Buffer.from(image.data), alpha = geographicCoverage(image.w, image.h, geography);
  const rows = [];
  for (let y = 146; y <= 236; y++) {
    if (SPEC.horizontalBands.some(([a, b]) => y >= a && y <= b)) continue;
    const values = [[], [], []];
    for (let x = 92; x <= 204; x++) {
      if (repair[y * image.w + x] ||
          [-3, 0, 3].some(dx => [-3, 0, 3].some(dy => landAt(x + dx, y + dy)))) continue;
      for (let c = 0; c < 3; c++) values[c].push(image.data[(y * image.w + x) * 4 + c]);
    }
    if (values[0].length) rows.push([y, values.map(v => v.sort((a, b) => a - b)[Math.floor(v.length / 2)])]);
  }
  const interpolate = (points, position) => {
    const upper = points.findIndex(([p]) => p >= position);
    if (upper <= 0) return points[upper < 0 ? points.length - 1 : 0][1];
    const [a, av] = points[upper - 1], [b, bv] = points[upper];
    return av.map((v, c) => v + (bv[c] - v) * (position - a) / (b - a));
  };
  // Side falloff is sampled in an unobstructed southern-ocean row, avoiding
  // grid columns. Normalize against the row's ocean, retaining the LCD shadow.
  const sidePoints = [56, 57, 58, 59, 60, 67, 69, 71, 72, 120, 150, 175, 202, 204, 212, 214, 216, 218, 219]
    .map(x => [x, [0, 1, 2].map(c =>
      image.data[(221 * image.w + x) * 4 + c] / interpolate(rows, 221)[c])]);
  const smoothedRows = Array.from({ length: 91 }, (_, j) => {
    const y = 146 + j, rgb = [0, 0, 0];
    let weight = 0;
    for (let dy = -4; dy <= 4; dy++) {
      const w = Math.exp(-dy * dy / 8);
      const sample = interpolate(rows, y + dy);
      weight += w;
      sample.forEach((v, c) => { rgb[c] += v * w; });
    }
    return [y, rgb.map(v => v / weight)];
  });
  const oceanAt = (x, y) => interpolate(smoothedRows, y).map((v, c) =>
    Math.min(255, v * interpolate(sidePoints, x)[c]));
  const ink = SPEC.landRGB;
  const kernel = [1, 2, 1];
  for (let y = 145; y <= 237; y++) for (let x = 55; x <= 220; x++) {
    const i = y * image.w + x;
    if (!mask[i]) continue;
    let coverage = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      coverage += alpha[(y + dy) * image.w + x + dx] * kernel[dy + 1] * kernel[dx + 1] / 16;
    const ocean = oceanAt(x, y);
    for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(ocean[c] * (1 - coverage) + ink[c] * coverage);
  }
  return { image: { w: image.w, h: image.h, data }, interior: mask, repair,
    projectedLand: bounds(Uint8Array.from(alpha, v => Number(v > 0)), image.w) };
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { source: { type: "string" } },
  });
  const [outputArg, reportArg, evidenceArg] = positionals;
  assert(outputArg && positionals.length <= 3,
    "Usage: node tools\\remove-map-grid.js <output.png> [report.json] [preview-directory] [--source <geojson>]");
  const output = path.resolve(outputArg);
  assert(output.endsWith(".png"), "Output must be a PNG");
  assert(!output.toLowerCase().startsWith(path.join(ROOT, "reference").toLowerCase() + path.sep),
    "Never overwrite reference imagery");
  if (reportArg) assert(path.extname(reportArg) === ".json", "Report must be JSON");
  assert.equal(sha256(BASELINE), BASELINE_SHA256, "Historical baseline fingerprint mismatch");
  const before = lighten(readPNG(BASELINE));
  const result = removeMapGrid(before, readGeography(values.source));
  const report = compareMap(before, result);
  writePNG(output, result.image);
  report.outputSha256 = sha256(output);
  if (reportArg) {
    const reportFile = path.resolve(reportArg);
    fs.mkdirSync(path.dirname(reportFile), { recursive: true });
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + "\n");
  }
  if (evidenceArg) {
    const directory = path.resolve(evidenceArg);
    fs.mkdirSync(directory, { recursive: true });
    for (const [name, image] of [["before", before], ["after", result.image]]) {
      writePNG(path.join(directory, `map-grid-${name}.png`), crop(image, 1));
      writePNG(path.join(directory, `map-grid-${name}-4x.png`), crop(image, 4));
    }
    const data = Buffer.alloc(before.data.length);
    result.interior.forEach((v, i) => {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v ? 255 : 0;
      data[i * 4 + 3] = 255;
    });
    writePNG(path.join(directory, "map-grid-interior.png"), { ...before, data });
  }
  console.log(JSON.stringify({ ...report, interiorRuns: undefined }, null, 2));
}

function crop(image, scale) {
  const w = 170 * scale, h = 95 * scale, data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((144 + Math.floor(y / scale)) * image.w + 53 + Math.floor(x / scale)) * 4;
    image.data.copy(data, (y * w + x) * 4, i, i + 4);
  }
  return { w, h, data };
}

function compareMap(before, result) {
  const changed = new Uint8Array(result.interior.length);
  let changedOutsideInterior = 0, changedAlpha = 0;
  changed.forEach((_, i) => {
    changed[i] = Number([0, 1, 2].some(c => before.data[i * 4 + c] !== result.image.data[i * 4 + c]));
    changedOutsideInterior += Number(changed[i] && !result.interior[i]);
    changedAlpha += Number(before.data[i * 4 + 3] !== result.image.data[i * 4 + 3]);
  });
  assert.equal(changedOutsideInterior, 0);
  assert.equal(changedAlpha, 0);
  return { baselineSha256: BASELINE_SHA256, toneOnlySha256: TONE_SHA256,
    dimensions: [before.w, before.h], interior: bounds(result.interior, before.w),
    changed: bounds(changed, before.w), changedOutsideInterior, changedAlpha,
    interiorRuns: scanlines(result.interior, before.w), projection: SPEC.projection,
    geography: SPEC.geography, projectedLandBeforeSoftening: result.projectedLand };
}

module.exports = { removeMapGrid, interiorMask, compareMap, crop, project, geographicCoverage, readGeography, SPEC, TONE_SHA256 };
if (require.main === module) main();
