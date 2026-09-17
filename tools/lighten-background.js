const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { readPNG, writePNG } = require("./blank-panels");

const ROOT = path.resolve(__dirname, "..");
const BASELINE = path.join(ROOT, "reference", "background-pre-tone-e1768c5.png");
const BASELINE_SHA256 = "9d980a0f66226c16868787084f9ecfba25dbb7a12a44becf8b12ca6e11957191";
const STRENGTH = 0.45;
const sha256 = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function toneRGB(rgb, strength = STRENGTH) {
  assert(Number.isFinite(strength) && strength >= 0 && strength <= 0.6, "Strength must be in [0, 0.6]");
  const m = Math.max(...rgb) / 255;
  // One common multiplier preserves RGB ratios before rounding, with a gentle
  // toe and shoulder instead of lifted blacks or clipped highlight channels.
  const gain = 1 + strength * m * (1 - m);
  return rgb.map(value => Math.round(value * gain));
}

function lighten(image, strength = STRENGTH) {
  const data = Buffer.from(image.data);
  for (let i = 0; i < data.length; i += 4) {
    const rgb = toneRGB([...image.data.subarray(i, i + 3)], strength);
    rgb.forEach((value, c) => { data[i + c] = value; });
  }
  return { w: image.w, h: image.h, data };
}

function compare(before, after, masks) {
  assert.equal(after.w, before.w);
  assert.equal(after.h, before.h);
  let blackPixels = 0, changedBlackPixels = 0, changedAlphaPixels = 0;
  let changedPixels = 0, darkenedChannels = 0, newlyClippedChannels = 0;
  let nearBlackPixels = 0, changedNearBlackPixels = 0;
  for (let i = 0; i < before.data.length; i += 4) {
    const black = before.data[i] === 0 && before.data[i + 1] === 0 && before.data[i + 2] === 0;
    const changed = [0, 1, 2].some(c => before.data[i + c] !== after.data[i + c]);
    blackPixels += Number(black);
    changedBlackPixels += Number(black && changed);
    const nearBlack = Math.max(...before.data.subarray(i, i + 3)) <= 16;
    nearBlackPixels += Number(nearBlack);
    changedNearBlackPixels += Number(nearBlack && changed);
    changedPixels += Number(changed);
    changedAlphaPixels += Number(before.data[i + 3] !== after.data[i + 3]);
    for (let c = 0; c < 3; c++) {
      darkenedChannels += Number(after.data[i + c] < before.data[i + c]);
      newlyClippedChannels += Number(before.data[i + c] < 255 && after.data[i + c] === 255);
    }
  }
  const luma = (image, i) => 0.2126 * image.data[i] + 0.7152 * image.data[i + 1] + 0.0722 * image.data[i + 2];
  const regions = Object.entries(masks).map(([id, mask]) => {
    let count = 0, a = 0, b = 0;
    for (const [y, x0, x1] of mask.footprintRuns || mask.foregroundRuns) {
      for (let x = x0; x <= x1; x++) {
        const i = (y * before.w + x) * 4;
        a += luma(before, i); b += luma(after, i); count++;
      }
    }
    return { id, pixels: count, before: +(a / count).toFixed(3),
      after: +(b / count).toFixed(3), increasePercent: +((b / a - 1) * 100).toFixed(2) };
  });
  return { dimensions: [before.w, before.h], blackPixels, changedBlackPixels,
    nearBlackDefinition: "max(R,G,B) <= 16", nearBlackPixels, changedNearBlackPixels,
    changedAlphaPixels, changedPixels, darkenedChannels, newlyClippedChannels,
    brightnessMetric: "Mean encoded RGB luma, 0.2126 R + 0.7152 G + 0.0722 B (0..255), not linear luminance",
    regions };
}

function main() {
  const [outputArg, strengthArg] = process.argv.slice(2);
  assert(outputArg && process.argv.length <= 4, "Usage: node tools\\lighten-background.js <output.png> [strength=0.45]");
  const output = path.resolve(outputArg);
  assert(output !== BASELINE, "Never overwrite the historical baseline");
  assert.equal(sha256(BASELINE), BASELINE_SHA256, "Historical baseline fingerprint mismatch");
  const strength = strengthArg === undefined ? STRENGTH : Number(strengthArg);
  const before = readPNG(BASELINE), after = lighten(before, strength);
  writePNG(output, after);
  const masks = JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "background-regions", "masks.json"), "utf8"));
  const report = { baselineSha256: BASELINE_SHA256, outputSha256: sha256(output), strength,
    ...compare(before, readPNG(output), masks) };
  fs.writeFileSync(output.replace(/\.png$/i, "") + ".tone.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  console.log("Tone-only historical stage. Use tools\\remove-map-grid.js to reproduce the current grid-free artwork.");
}

module.exports = { toneRGB, lighten, compare, BASELINE, BASELINE_SHA256, STRENGTH, sha256 };
if (require.main === module) main();
