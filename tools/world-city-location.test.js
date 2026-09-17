const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const { generate, readSource, CODE_IDS } = require("./generate-city-locations");

const root = path.resolve(__dirname, "..");
const data = fs.readFileSync(path.join(root, "utils", "data", "world-city-locations.js"), "utf8");
const source = fs.readFileSync(path.join(root, "utils", "world-city-location.js"), "utf8");
const { worldCityLongitude, CITY_LONGITUDES, CITY_CODE_ALIASES } = vm.runInNewContext(
  data.replace(/export /g, "") + "\n" +
  source.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "").replace(/export /g, "") +
  "\n;({ worldCityLongitude, CITY_LONGITUDES, CITY_CODE_ALIASES });"
);
const lookup = (city, cityCode) => worldCityLongitude({ city, cityCode });

test("bundled city data retains its reviewed fingerprint and compact offline shape", () => {
  assert.equal(createHash("sha256").update(data).digest("hex"),
    "fcd35deefef1e43a14dfd42264672cf6608e48bb85aa10c8156c42f716724876");
  assert.equal(CITY_LONGITUDES.trimEnd().split("\n").length, 7442);
  assert.ok(Buffer.byteLength(data) < 180000, "watch table must remain compact");
  assert.ok(CITY_LONGITUDES.length +
    Object.values(CITY_CODE_ALIASES).reduce((sum, entry) => sum + entry.names.length, 0) < 150000);
});

test("uses actual WGS84 city coordinates, including metropolitan codes, never time-zone arithmetic", () => {
  const examples = [
    ["Vancouver", "YVR", -123.11934],
    ["San Francisco", "SFO", -122.41942],
    ["Kathmandu", "KTM", 85.3206],
    ["Tokyo", "TYO", 139.69171],
    ["New York", "NYC", -74.00597],
    ["London", "LON", -0.12574],
    ["Los Angeles", "LAX", -118.24368],
    ["New Delhi", "DEL", 77.23149],
    ["Delhi", "DEL", 77.23149],
  ];
  for (const [city, cityCode, longitude] of examples) {
    assert.equal(lookup(city, cityCode), longitude);
    assert.equal(worldCityLongitude({ city, cityCode, hour: 0, minute: 0, utcOffset: 0 }), longitude);
    assert.equal(worldCityLongitude({ city, cityCode, hour: 23, minute: 59, utcOffset: 14 }), longitude);
  }
});

test("name-only coverage spans continents, fractional-offset zones and small administrative capitals", () => {
  for (const [city, longitude] of [
    ["Beijing", 116.39723],
    ["Honolulu", -157.85833],
    ["Reykjavik", -21.89541],
    ["Mumbai", 72.88261],
    ["Nairobi", 36.81667],
    ["Cape Town", 18.42322],
    ["Buenos Aires", -58.37723],
    ["São Paulo", -46.63611],
    ["Sao Paulo", -46.63611],
    ["Ponta Delgada", -25.66874],
    ["Pago Pago", -170.7025],
    ["New York", -74.00597],
    ["New York City", -74.00597],
    ["Kathmandu", 85.3206],
  ]) assert.equal(lookup(city), longitude, city);
});

test("normalizes only case and whitespace, not spelling, punctuation, accents or substrings", () => {
  assert.equal(lookup("  nEw \t  yOrK\n ", " nyc "), -74.00597);
  assert.equal(lookup("\tCAPe    TOWN\n"), 18.42322);
  assert.equal(lookup("  SÃO  PAULO "), -46.63611);
  for (const name of ["NewYork", "New York, USA", "Tokyo airport", "Kathmand", "Reykjavíkx",
    "city:Tokyo", "Tokyo|London", "|tokyo|"]) assert.equal(lookup(name), null, name);
});

test("ambiguous city names remain hidden unless an explicitly verified code disambiguates", () => {
  for (const name of ["London", "Vancouver", "San Francisco", "Paris", "Sydney", "Suva",
    "Los Angeles", "New Delhi"]) {
    assert.equal(lookup(name), null, name);
    assert.equal(lookup(name, "ZZZ"), null, name);
  }
  assert.equal(lookup("London", "LON"), -0.12574);
  assert.equal(lookup("Vancouver", "YVR"), -123.11934);
  assert.equal(lookup("San Francisco", "SFO"), -122.41942);
  assert.equal(lookup("London", "YVR"), null);
  assert.equal(lookup("Tokyo", "NYC"), null);
  assert.equal(lookup("Nairobi", "TYO"), null);
  assert.equal(lookup("Los Angeles", "DEL"), null);
  assert.equal(lookup("New Delhi", "LAX"), null);
});

test("localized aliases require a verified code/name pair, and unknown labels fail closed", () => {
  assert.equal(lookup("東京", "TYO"), 139.69171);
  assert.equal(lookup("東京都", "TYO"), 139.69171);
  assert.equal(lookup("倫敦", "LON"), -0.12574);
  assert.equal(lookup("溫哥華", "YVR"), -123.11934);
  assert.equal(lookup("東京"), null);
  assert.equal(lookup("東京", "LON"), null);
  assert.equal(lookup("Unrecognized localized city", "TYO"), null);
  assert.equal(lookup("New York", "JFK"), -74.00597, "unknown code does not prevent safe name lookup");
  assert.equal(lookup("JFK", "JFK"), null, "do not reinterpret an airport as a city");
  assert.equal(lookup("LHR", "LHR"), null);
  assert.equal(lookup("CDG", "CDG"), null);
});

test("all bundled code mappings and their exact aliases resolve consistently", () => {
  assert.deepEqual(Object.keys(CITY_CODE_ALIASES).sort(), Object.keys(CODE_IDS).sort());
  for (const [code, entry] of Object.entries(CITY_CODE_ALIASES)) {
    assert(entry.names.startsWith("|") && entry.names.endsWith("|"));
    assert(Number.isFinite(entry.longitude) && Math.abs(entry.longitude) <= 180);
    const aliases = entry.names.slice(1, -1).split("|");
    assert.equal(new Set(aliases).size, aliases.length);
    assert(aliases.includes(code.toLowerCase()));
    for (const alias of aliases) {
      assert(alias.length > 0);
      assert.equal(lookup(alias, code), entry.longitude, `${code}: ${alias}`);
    }
  }
});

test("every packed name searches correctly with a finite geographic longitude", () => {
  const lines = CITY_LONGITUDES.trimEnd().split("\n");
  let previous = "";
  for (const line of lines) {
    const [name, coordinate] = line.split("\t");
    assert.ok(previous < name, `not strictly sorted: ${name}`);
    previous = name;
    const expected = Number(coordinate);
    assert(coordinate.length > 0 && Number.isFinite(expected) && Math.abs(expected) <= 180);
    assert.equal(lookup(name), expected, name);
    assert.equal(lookup(name, "__proto__"), expected, name);
    assert.equal(lookup(name + "\u0001"), null, `prefix/adjacent search: ${name}`);
  }
  assert.equal(lookup("\u0001"), null, "before first row");
  assert.equal(lookup("\uffff"), null, "after last row");
});

function fixtureRows() {
  return Object.entries(CODE_IDS).map(([code, id], index) => ({
    id, name: code === "NYC" ? "New York City" : `City ${code}`,
    ascii: code === "NYC" ? "New York City" : `City ${code}`,
    alternates: code === "NYC" ? [code, "New York"] : [code],
    longitude: index * 10, population: 200000, feature: "PPL", country: "ZZ",
  }));
}

test("generator rejects collisions across all source rows, including excluded small cities", () => {
  const row = (id, name, extra = {}) => ({
    id, name, ascii: name, alternates: [], longitude: 12.34567,
    population: 200000, feature: "PPL", country: "ZZ", ...extra,
  });
  const rows = [...fixtureRows(),
    row("1", "Duplicate"),
    row("2", "Tiny Town", { population: 10, alternates: ["DUPLICATE"] }),
    row("3", "Same Place"), row("4", "Same Place"),
    row("5", "Small Capital", { population: 2, feature: "PPLC" }),
    row("6", "Unique City"),
  ];
  const generated = generate(rows);
  assert.equal(generated.identities.get("duplicate"), null);
  assert.equal(generated.identities.get("same place"), null);
  const { CITY_LONGITUDES: packed } = vm.runInNewContext(
    generated.content.replace(/export /g, "") + "\n;({ CITY_LONGITUDES });");
  assert(!packed.includes("duplicate\t") && !packed.includes("same place\t"));
  assert(!packed.includes("tiny town\t"));
  assert(packed.includes("small capital\t12.34567\n"));
  assert(packed.includes("unique city\t12.34567\n"));
  assert.equal(generated.stats.ambiguousNamesOmitted, 2);
  assert.equal(generate(rows).content, generated.content, "Generation must remain deterministic");
});

test("generator verifies explicit code and name aliases instead of inventing them", () => {
  const rows = fixtureRows();
  rows.find(row => row.id === CODE_IDS.YVR).alternates = [];
  assert.throws(() => generate(rows), /Unverified city code: YVR/);
  const other = fixtureRows();
  other.find(row => row.id === CODE_IDS.NYC).alternates = ["NYC"];
  assert.throws(() => generate(other), /Unverified name alias: New York/);
  assert.throws(() => readSource(path.join(root, "_investigate", "missing-source-test.zip")),
    /GeoNames source missing:.*Download it/);
});

test("missing/malformed data and unknown names return null without mutating the record", () => {
  for (const record of [undefined, null, false, 7, "", [], {}, { cityCode: "TYO" },
    { city: null }, { city: 4 }, { city: "" }, { city: "\t\n ", cityCode: "TYO" }]) {
    assert.equal(worldCityLongitude(record), null);
  }
  for (const code of [undefined, null, "", 42, {}, "ZZZ", "toString", "__proto__"]) {
    assert.equal(lookup("Not a known city", code), null);
    assert.equal(lookup("Kathmandu", code), 85.3206);
  }
  const record = Object.freeze({ city: "Vancouver", cityCode: "YVR" });
  assert.equal(worldCityLongitude(record), -123.11934);
});
