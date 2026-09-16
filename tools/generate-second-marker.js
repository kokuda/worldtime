const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { writePNG } = require("./blank-panels");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "utils", "config", "constants.js"), "utf8");
const config = vm.runInNewContext(source.replace(/export /g, "") + `\n;({
  COLOR_SECOND_MARKER, SECOND_MARKER_CANVAS, SECOND_MARKER_INNER_RADIUS,
  SECOND_MARKER_OUTER_RADIUS, SECOND_MARKER_ANGLE
});`);

function renderSecondMarker() {
  const w = config.SECOND_MARKER_CANVAS, h = w, samples = 8;
  const data = Buffer.alloc(w * h * 4);
  const halfAngle = config.SECOND_MARKER_ANGLE * Math.PI / 360;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let coverage = 0;
    for (let sy = 0; sy < samples; sy++) for (let sx = 0; sx < samples; sx++) {
      const dx = x + (sx + 0.5) / samples - w / 2;
      const dy = y + (sy + 0.5) / samples - h / 2;
      const radius = Math.hypot(dx, dy);
      if (radius >= config.SECOND_MARKER_INNER_RADIUS &&
          radius <= config.SECOND_MARKER_OUTER_RADIUS &&
          Math.abs(Math.atan2(dx, -dy)) <= halfAngle) coverage++;
    }
    if (!coverage) continue;
    const offset = (y * w + x) * 4;
    data[offset] = (config.COLOR_SECOND_MARKER >> 16) & 255;
    data[offset + 1] = (config.COLOR_SECOND_MARKER >> 8) & 255;
    data[offset + 2] = config.COLOR_SECOND_MARKER & 255;
    data[offset + 3] = Math.round(255 * coverage / (samples * samples));
  }
  return { w, h, data };
}

if (require.main === module) {
  const output = path.join(root, "assets", "common.r", "second.png");
  writePNG(output, renderSecondMarker());
  console.log(`Rendered reference-style seconds marker: ${output}`);
}

module.exports = { renderSecondMarker };
