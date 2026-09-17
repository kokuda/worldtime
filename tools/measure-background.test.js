const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const {
  bounds, flood, scanlines, fillRows, dilate, intersects, inPolygon,
  expandRuns, measure, serialize, textSha256
} = require("./measure-background");
const { readPNG, writePNG } = require("./blank-panels");
const root = path.resolve(__dirname, "..");

test("flood uses four-connected neighbors and does not wrap at row edges", () => {
  const input = Uint8Array.from([
    0, 0, 1,
    1, 0, 1,
    0, 1, 0
  ]);
  assert.deepEqual([...flood(input, 3, [2, 0])], [0, 0, 1, 0, 0, 1, 0, 0, 0]);
  assert.throws(() => flood(input, 3, [0, 0]), /Seed is not in foreground/);
});

test("panel scanlines preserve a curved outline instead of filling its bbox", () => {
  const input = Uint8Array.from([
    0, 0, 1, 0, 0,
    0, 1, 0, 1, 0,
    1, 1, 1, 1, 1
  ]);
  const filled = fillRows(input, 5);
  assert.deepEqual(scanlines(filled, 5), [[0, 2, 2], [1, 1, 3], [2, 0, 4]]);
  assert.deepEqual(bounds(filled, 5).bbox, [0, 0, 5, 3]);
  assert.equal(filled[0], 0);
  assert.equal(filled[4], 0);
});

test("inclusive scanline runs round-trip holes and edge pixels", () => {
  const mask = Uint8Array.from([1, 0, 1, 1, 0, 1, 0, 1]);
  const runs = scanlines(mask, 4);
  assert.deepEqual(runs, [[0, 0, 0], [0, 2, 3], [1, 1, 1], [1, 3, 3]]);
  assert.deepEqual(expandRuns(runs, 4, 2), mask);
  assert.throws(() => expandRuns([[0, 2, 4]], 4, 2));
  assert.throws(() => expandRuns([[2, 0, 1]], 4, 2));
});

test("panel protection uses a bounded disk, not a square expansion", () => {
  const mask = new Uint8Array(25);
  mask[12] = 1;
  const result = dilate(mask, 5, 2);
  assert.equal(bounds(result, 5).area, 13);
  assert.equal(result[0], 0);
  assert.equal(result[2], 1);
  assert.equal(result[24], 0);
  const corner = new Uint8Array(25);
  corner[0] = 1;
  assert.equal(bounds(dilate(corner, 5, 2), 5).area, 6);
});

test("pwr on polygon excludes the neighboring 15", () => {
  const spec = require("./background-regions.spec.json");
  const polygon = spec.labels.find(l => l.id === "T04").selectionPolygon;
  assert(inPolygon(441.5, 144.5, polygon));
  assert(!inPolygon(411.5, 145.5, polygon));
});

test("existing PNG codec can be imported without blanking the asset", () => {
  const source = path.join(root, "assets", "common.r", "background.png");
  const original = fs.readFileSync(source);
  const dir = path.join(root, "_investigate", `regions-codec-${process.pid}`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "roundtrip.png");
  try {
    const image = readPNG(source);
    writePNG(file, image);
    assert.deepEqual(readPNG(file), image);
    assert.deepEqual(fs.readFileSync(source), original);
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
});

test("real atlas covers the four panels and all 22 labels without crossing panels", () => {
  const { reference, masks } = measure();
  assert.equal(reference.panels.length, 4);
  assert.equal(reference.labels.length, 22);
  assert.equal(reference.widgets.items.length, 37);
  assert.deepEqual(reference.panels.map(p => p.bbox), [
    [52, 58, 175, 79], [255, 81, 142, 142], [53, 144, 170, 95], [40, 252, 384, 152]
  ]);
  assert.deepEqual(reference.analogComparison.backgroundCenter, [326, 152]);
  assert.deepEqual(Array.from(reference.analogComparison.livePivot), [316, 148]);
  const protect = new Uint8Array(466 * 466), occupied = protect.slice();
  for (const panel of reference.panels) {
    const footprint = expandRuns(masks[panel.id].footprintRuns, 466, 466);
    assert(!intersects(footprint, occupied));
    assert.deepEqual(bounds(footprint, 466).bbox, panel.bbox);
    footprint.forEach((v, i) => { if (v) occupied[i] = 1; });
    const guard = expandRuns(masks[panel.id].protectedRuns, 466, 466);
    guard.forEach((v, i) => { if (v) protect[i] = 1; });
  }
  const labels = new Uint8Array(466 * 466);
  for (const label of reference.labels) {
    const mask = expandRuns(masks[label.id].foregroundRuns, 466, 466);
    assert(!intersects(mask, protect), label.id);
    assert(!intersects(mask, labels), label.id);
    assert.deepEqual(bounds(mask, 466).bbox, label.bbox);
    labels.set(labels.map((v, i) => v || mask[i]));
  }
  // Regression examples of pixels that broad header/dial edits must not touch.
  assert.equal(protect[62 * 466 + 205], 1);
  assert.equal(protect[260 * 466 + 320], 1);
  assert.equal(protect[195 * 466 + 215], 1);
  assert.equal(reference.unassignedForeground.area, 6);
  assert(reference.unassignedForeground.components.every(c => c.area <= 3));
});

test("reference serialization is valid JSON and keeps numeric tuples compact", () => {
  const object = { box: [52, 58, 175, 79], delta: [-10, -4], value: 1.25 };
  const text = serialize(object);
  assert(text.includes("[52, 58, 175, 79]"));
  assert.deepEqual(JSON.parse(text), object);
});

test("layout fingerprints survive Windows line-ending conversion", () => {
  assert.equal(textSha256("a\nb\n"), textSha256("a\r\nb\r\n"));
});

test("checked-in JSON, coordinate tables and scanline masks match current sources", () => {
  const output = execFileSync(process.execPath, [path.join(__dirname, "measure-background.js"), "--check"], { encoding: "utf8" });
  assert.match(output, /Verified 4 panels, 22 labels\/marks, 37 widget boxes/);
});
