const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readPNG } = require("./blank-panels");
const { toneRGB, lighten, compare, BASELINE, BASELINE_SHA256, STRENGTH, sha256 } = require("./lighten-background");
const { measure, flood, fillRows, scanlines } = require("./measure-background");
const root = path.resolve(__dirname, "..");

test("curve keeps black/white fixed, lifts monotonically, and retains channel ratios within rounding", () => {
  assert.deepEqual(toneRGB([0, 0, 0]), [0, 0, 0]);
  assert.deepEqual(toneRGB([255, 255, 255]), [255, 255, 255]);
  assert.throws(() => toneRGB([100, 100, 100], NaN));
  assert.throws(() => toneRGB([100, 100, 100], 0.61));
  let previous = -1;
  for (let m = 0; m <= 255; m++) {
    const value = toneRGB([m, m, m])[0];
    assert(value >= m && value >= previous && value <= 255);
    assert.equal(value >= 25, m >= 24, "Updated threshold must select exactly the same original pixels");
    previous = value;
    const rgb = [m, Math.floor(m / 2), Math.floor(m / 3)];
    const gain = 1 + STRENGTH * (m / 255) * (1 - m / 255);
    toneRGB(rgb).forEach((v, c) => assert(Math.abs(v - rgb[c] * gain) <= 0.5));
  }
});

test("processing never mutates input or alpha, including partially transparent pixels", () => {
  const image = { w: 2, h: 1, data: Buffer.from([0, 0, 0, 0, 147, 153, 141, 127]) };
  const original = Buffer.from(image.data);
  const result = lighten(image);
  assert.deepEqual(image.data, original);
  assert.deepEqual(result.data, Buffer.from([0, 0, 0, 0, 163, 170, 156, 127]));
});

test("committed image is exactly reproducible and all measured panels/labels improve modestly", () => {
  assert.equal(sha256(BASELINE), BASELINE_SHA256);
  const before = readPNG(BASELINE);
  const after = readPNG(path.join(root, "assets", "common.r", "background.png"));
  assert.deepEqual(after, lighten(before));
  const { masks, reference } = measure();
  const report = compare(before, after, masks);
  assert.equal(report.blackPixels, 2);
  assert.equal(report.nearBlackPixels, 111914);
  for (const key of ["changedBlackPixels", "changedNearBlackPixels", "changedAlphaPixels",
    "darkenedChannels", "newlyClippedChannels"]) assert.equal(report[key], 0, key);
  assert.equal(report.regions.length, 26);
  for (const region of report.regions) {
    assert(region.increasePercent >= 8 && region.increasePercent <= 12, region.id);
  }
  const saved = JSON.parse(fs.readFileSync(path.join(root, "docs", "background-regions", "tone.json"), "utf8"));
  assert.deepEqual(saved, { baselineSha256: BASELINE_SHA256,
    outputSha256: sha256(path.join(root, "assets", "common.r", "background.png")), strength: STRENGTH, ...report });
  const foreground = Uint8Array.from({ length: before.w * before.h }, (_, i) =>
    Number(Math.max(...before.data.subarray(i * 4, i * 4 + 3)) >= 24));
  for (const panel of require("./background-regions.spec.json").panels) {
    assert.deepEqual(masks[panel.id].footprintRuns,
      scanlines(fillRows(flood(foreground, before.w, panel.seed), before.w), before.w));
  }
  assert.deepEqual(reference.panels.map(p => p.area), [11760, 15960, 15529, 49183]);
});

test("LCD and ghost constants follow the same curve; ink and geometry remain independent", () => {
  const constants = fs.readFileSync(path.join(root, "utils", "config", "constants.js"), "utf8");
  const color = name => Number(constants.match(new RegExp(`export const ${name} = (0x[0-9a-f]+)`))[1]);
  const packed = rgb => rgb[0] * 65536 + rgb[1] * 256 + rgb[2];
  assert.equal(color("COLOR_LCD_LIT"), packed(toneRGB([147, 153, 141])));
  assert.equal(color("COLOR_GHOST"), packed(toneRGB([139, 144, 132])));
  assert.equal(color("COLOR_INK"), 0x22251c);
});
