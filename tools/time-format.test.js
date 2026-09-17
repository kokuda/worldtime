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
const { formatDigitalTime } = vm.runInNewContext(
  source.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "")
    .replace(/export /g, "") +
    "\n;({ formatDigitalTime });",
  values
);

test("formats local digital time from the system 12/24-hour preference", () => {
  assert.equal(formatDigitalTime(0, 3, false), "12:03");
  assert.equal(formatDigitalTime(12, 3, false), "12:03");
  assert.equal(formatDigitalTime(13, 3, false), "01:03");
  assert.equal(formatDigitalTime(23, 59, false), "11:59");
  assert.equal(formatDigitalTime(0, 3, true), "00:03");
  assert.equal(formatDigitalTime(23, 59, true), "23:59");
});
