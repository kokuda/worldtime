const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readPNG } = require("./blank-panels");
const { lighten, BASELINE, BASELINE_SHA256, sha256 } = require("./lighten-background");
const { removeMapGrid, interiorMask, compareMap, crop, project, geographicCoverage, readGeography, SPEC } = require("./remove-map-grid");
const { expandRuns, fillRows, flood, scanlines } = require("./measure-background");

const root = path.resolve(__dirname, "..");
const before = lighten(readPNG(BASELINE));
const original = Buffer.from(before.data);
const committedPath = path.join(root, "assets", "common.r", "background.png");
const evidence = path.join(root, "docs", "background-regions");
const savedReport = JSON.parse(fs.readFileSync(path.join(evidence, "map-grid.json"), "utf8"));
const result = {
  image: readPNG(committedPath),
  interior: interiorMask(before),
  projectedLand: savedReport.projectedLandBeforeSoftening,
};

test("bundled grid-free image and baseline retain their reviewed fingerprints", () => {
  assert.equal(sha256(BASELINE), BASELINE_SHA256);
  assert.deepEqual(before.data, original);
  assert.equal(sha256(committedPath), require("./background-regions.spec.json").sourceSha256);
  assert.equal(sha256(committedPath), savedReport.outputSha256);
});

test("every changed pixel is inside the traced and inset P3 interior, never its bounding rectangle", () => {
  const report = compareMap(before, result);
  assert.deepEqual(report.interior.bbox, [56, 146, 164, 91]);
  assert.equal(report.interior.area, 14620);
  assert.equal(report.changed.area, 14531);
  assert.equal(report.changedOutsideInterior, 0);
  assert.equal(report.changedAlpha, 0);
  const masks = JSON.parse(fs.readFileSync(path.join(evidence, "masks.json"), "utf8"));
  const footprint = expandRuns(masks.P3.footprintRuns, 466, 466);
  for (let i = 0; i < result.interior.length; i++) {
    if (result.interior[i]) {
      assert(footprint[i] && footprint[i - 1] && footprint[i + 1] &&
        footprint[i - 466] && footprint[i + 466], `Interior crosses frame at pixel ${i}`);
    } else assert.deepEqual(result.image.data.subarray(i * 4, i * 4 + 4),
      before.data.subarray(i * 4, i * 4 + 4), `Outside pixel ${i}`);
  }
  assert.equal(result.interior[146 * 466 + 56], 0, "Clipped top-left is not an edit target");
  assert.equal(result.interior[236 * 466 + 219], 0, "Clipped bottom-right is not an edit target");
});

test("all atlas panel footprints and label masks remain valid after map replacement", () => {
  const masks = JSON.parse(fs.readFileSync(path.join(evidence, "masks.json"), "utf8"));
  const foreground = Uint8Array.from({ length: 466 * 466 }, (_, i) =>
    Number(Math.max(...result.image.data.subarray(i * 4, i * 4 + 3)) >= 25));
  for (const panel of require("./background-regions.spec.json").panels) {
    assert.deepEqual(scanlines(fillRows(flood(foreground, 466, panel.seed), 466), 466),
      masks[panel.id].footprintRuns, panel.id);
  }
  for (const [id, mask] of Object.entries(masks).filter(([id]) => id.startsWith("T"))) {
    for (const [y, x0, x1] of mask.foregroundRuns) for (let x = x0; x <= x1; x++) {
      const i = (y * 466 + x) * 4;
      assert.deepEqual(result.image.data.subarray(i, i + 4), before.data.subarray(i, i + 4), id);
    }
  }
});

test("ocean probes contain no former horizontal or vertical dark grid troughs", () => {
  const green = (x, y) => result.image.data[(y * 466 + x) * 4 + 1];
  // Southern ocean traverses every interior meridian, including the wide highlight.
  for (let x = 72; x <= 204; x++) {
    assert(green(x, 232) >= 145, `Residual meridian at ${x},232`);
    assert(Math.abs(green(x + 1, 232) - green(x, 232)) <= 2, `Vertical seam at ${x},232`);
  }
  // The Atlantic transect lies west of Africa and east of South America.
  for (let y = 169; y <= 230; y++) {
    assert(green(126, y) >= 145, `Residual parallel at 126,${y}`);
    assert(Math.abs(green(126, y + 1) - green(126, y)) <= 4, `Horizontal seam at 126,${y}`);
  }
  for (const [longitude, latitude] of [[-100,40],[-55,-10],[20,0],[90,50],[135,-25]]) {
    const [x, y] = project(longitude, latitude).map(Math.floor);
    assert(green(x, y) < 70, `Missing continent at ${x},${y}`);
  }
});

test("the geographic projection calibrates Americas, Greenwich, Asia and both dateline edges", () => {
  assert.deepEqual(project(-180, 85), [61,155]);
  assert.deepEqual(project(180, -60), [211,231]);
  assert.equal(project(0, 0)[0], SPEC.projection.greenwichX);
  assert.equal(project(0, 0)[1], SPEC.projection.equatorY);
  for (const [longitude, expected] of [[-120,86],[-60,111],[0,136],[60,161],[120,186]]) {
    for (const latitude of [-60,0,40,85]) assert.equal(project(longitude, latitude)[0], expected);
  }
  const greenAt = (longitude, latitude) => {
    const [x, y] = project(longitude, latitude).map(Math.floor);
    return result.image.data[(y * 466 + x) * 4 + 1];
  };
  for (const point of [[-100,40],[-55,-10],[20,0],[90,50],[135,-25]]) {
    assert(greenAt(...point) < 70, `Geographic land missing at ${point}`);
  }
  for (const point of [[-150,0],[-30,0],[80,-30],[160,0]]) {
    assert(greenAt(...point) >= 145, `Geographic ocean missing at ${point}`);
  }
});

test("generator rasterizes supplied polygons and holes while preserving pixels outside P3", () => {
  const geography = { features: [{ geometry: { type: "Polygon", coordinates: [
    [[-100,40],[-60,40],[-60,10],[-100,10],[-100,40]],
    [[-90,30],[-80,30],[-80,20],[-90,20],[-90,30]],
  ] } }, { geometry: { type: "MultiPolygon", coordinates: [[
    [[100,60],[120,60],[120,50],[100,50],[100,60]],
  ]] } }] };
  const land = geographicCoverage(466, 466, geography);
  const coverageAt = (longitude, latitude) => {
    const [x, y] = project(longitude, latitude).map(Math.floor);
    return land[y * 466 + x];
  };
  assert.equal(coverageAt(-95, 35), 1);
  assert.equal(coverageAt(-85, 25), 0, "Polygon holes must remain ocean");
  assert.equal(coverageAt(110, 55), 1);
  assert.equal(coverageAt(0, 0), 0);
  const generated = removeMapGrid(before, geography);
  assert.deepEqual(before.data, original);
  assert.equal(compareMap(before, generated).changedOutsideInterior, 0);
  assert.equal(compareMap(before, generated).changedAlpha, 0);
  assert.throws(() => readGeography(path.join(root, "_investigate", "missing-map-source-test.geojson")),
    /Natural Earth source missing:.*Download it/);
});

test("optional crop rendering and the measured scanline report reproduce without stored images", () => {
  for (const image of [before, result.image]) {
    for (const scale of [1, 4]) {
      const preview = crop(image, scale);
      assert.equal(preview.w, 170 * scale);
      assert.equal(preview.h, 95 * scale);
      for (let y = 0; y < preview.h; y++) for (let x = 0; x < preview.w; x++) {
        const source = ((144 + Math.floor(y / scale)) * image.w + 53 + Math.floor(x / scale)) * 4;
        const target = (y * preview.w + x) * 4;
        assert.deepEqual(preview.data.subarray(target, target + 4), image.data.subarray(source, source + 4));
      }
    }
  }
  const report = compareMap(before, result);
  report.outputSha256 = sha256(committedPath);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(evidence, "map-grid.json"), "utf8")), report);
  assert.deepEqual(expandRuns(report.interiorRuns, 466, 466), result.interior);
});
