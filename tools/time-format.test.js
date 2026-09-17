const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const constants = fs.readFileSync(
  path.join(root, "utils", "config", "constants.js"), "utf8"
);
const values = vm.runInNewContext(constants.replace(/export /g, "") + "\n;({ " +
  [...constants.matchAll(/export const (\w+)/g)].map(match => match[1]).join(",") +
  " });");
const source = fs.readFileSync(path.join(root, "utils", "time-format.js"), "utf8");
const { normalizeClockFormat, formatDigitalTime } = vm.runInNewContext(
  source.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "")
    .replace(/export /g, "") +
    "\n;({ normalizeClockFormat, formatDigitalTime });",
  values
);

test("clock format defaults to 12-hour and rejects malformed stored values", () => {
  for (const value of [undefined, null, "", "bogus", true, 0, "0", '"12x"']) {
    assert.equal(normalizeClockFormat(value), values.CLOCK_FORMAT_12, String(value));
  }
  assert.equal(normalizeClockFormat('"24"'), values.CLOCK_FORMAT_24);
  assert.equal(normalizeClockFormat(24), values.CLOCK_FORMAT_24);
  assert.equal(normalizeClockFormat("24-hour"), values.CLOCK_FORMAT_24);
  assert.equal(normalizeClockFormat('"12"'), values.CLOCK_FORMAT_12);
  assert.equal(normalizeClockFormat("12H"), values.CLOCK_FORMAT_12);
  assert.equal(normalizeClockFormat("invalid", values.CLOCK_FORMAT_24),
    values.CLOCK_FORMAT_24);
});

test("formats local digital time without changing the analog clock inputs", () => {
  assert.equal(formatDigitalTime(0, 3, values.CLOCK_FORMAT_12), "12:03");
  assert.equal(formatDigitalTime(12, 3, values.CLOCK_FORMAT_12), "12:03");
  assert.equal(formatDigitalTime(13, 3, values.CLOCK_FORMAT_12), "01:03");
  assert.equal(formatDigitalTime(23, 59, values.CLOCK_FORMAT_12), "11:59");
  assert.equal(formatDigitalTime(0, 3, values.CLOCK_FORMAT_24), "00:03");
  assert.equal(formatDigitalTime(23, 59, values.CLOCK_FORMAT_24), "23:59");
});
