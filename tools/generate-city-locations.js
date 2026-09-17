const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { parseArgs } = require("node:util");

const ROOT = path.resolve(__dirname, "..");
const SOURCE = path.join(ROOT, "_investigate", "source-data", "cities15000.zip");
const OUTPUT = path.join(ROOT, "utils", "data", "world-city-locations.js");
const SOURCE_SHA256 = "41ab6152eed8d36c4a0ce033bef9a03c97d8edb1f4ee5898e942c2b83059f734";
const CODE_IDS = {
  DEL: "1273294",
  KTM: "1283240",
  LAX: "5368361",
  LON: "2643743",
  NYC: "5128581",
  SFO: "5391959",
  TYO: "1850147",
  YVR: "6173331",
};
const NAME_ALIASES = { "New York": "5128581" };

function normalizeName(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function readSource(file = SOURCE) {
  if (!fs.existsSync(file)) {
    throw new Error(`GeoNames source missing: ${file}. Download it as described in reference/world-city-locations/README.md, or pass --source <zip>.`);
  }
  const zip = fs.readFileSync(file);
  if (crypto.createHash("sha256").update(zip).digest("hex") !== SOURCE_SHA256) {
    throw new Error("GeoNames snapshot SHA-256 mismatch; review source changes before updating the pin");
  }
  // This hash-pinned archive has one deflated member and a data descriptor.
  const trailer = zip.length - 22;
  if (zip.readUInt32LE(trailer) !== 0x06054b50 || zip.readUInt16LE(trailer + 10) !== 1) {
    throw new Error("Unexpected GeoNames ZIP directory");
  }
  const central = zip.readUInt32LE(trailer + 16);
  const local = zip.readUInt32LE(central + 42);
  const nameLength = zip.readUInt16LE(local + 26);
  const start = local + 30 + nameLength + zip.readUInt16LE(local + 28);
  if (zip.readUInt32LE(central) !== 0x02014b50 || zip.readUInt32LE(local) !== 0x04034b50 ||
      zip.readUInt16LE(local + 8) !== 8 ||
      zip.subarray(local + 30, local + 30 + nameLength).toString("utf8") !== "cities15000.txt") {
    throw new Error("Unexpected GeoNames ZIP member");
  }
  const text = zlib.inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(central + 20)));
  if (text.length !== zip.readUInt32LE(central + 24)) throw new Error("Invalid GeoNames member size");
  return text.toString("utf8").trimEnd().split("\n").map(line => {
    const fields = line.replace(/\r$/, "").split("\t");
    const [id, name, ascii, alternates, latitude, longitude, featureClass, feature, country] = fields;
    const population = Number(fields[14]);
    if (fields.length !== 19 || !/^\d+$/.test(id) || featureClass !== "P" ||
        !name || !ascii || !Number.isFinite(Number(latitude)) || Math.abs(Number(latitude)) > 90 ||
        !Number.isFinite(Number(longitude)) || Math.abs(Number(longitude)) > 180 ||
        !Number.isSafeInteger(population) || population < 0) {
      throw new Error(`Invalid GeoNames city record ${id}`);
    }
    return { id, name, ascii, alternates: alternates ? alternates.split(",") : [],
      longitude: Number(longitude), population, feature, country };
  });
}

function generate(rows = readSource()) {
  const byId = new Map(rows.map(row => [row.id, row]));
  const identities = new Map();
  const candidates = new Set();
  const eligible = rows.filter(row =>
    row.population >= 100000 || row.feature === "PPLC" || row.feature === "PPLA");

  function addIdentity(name, id) {
    const key = normalizeName(name);
    if (!key) return;
    if (/[\t\n|]/.test(key)) throw new Error(`Unsupported city-name delimiter: ${name}`);
    if (!identities.has(key)) identities.set(key, id);
    else if (identities.get(key) !== id) identities.set(key, null);
  }

  // All source cities and their alternate names veto collisions, even cities
  // below the packaging cutoff. Equal longitudes never merge distinct cities.
  for (const row of rows) {
    for (const name of [row.name, row.ascii, ...row.alternates]) addIdentity(name, row.id);
  }
  for (const row of eligible) {
    candidates.add(normalizeName(row.name));
    candidates.add(normalizeName(row.ascii));
  }
  for (const [name, id] of Object.entries(NAME_ALIASES)) {
    const row = byId.get(id);
    if (!row || !row.alternates.includes(name)) throw new Error(`Unverified name alias: ${name}`);
    candidates.add(normalizeName(name));
  }

  const names = [];
  const resolvedIds = new Set();
  let ambiguousNames = 0;
  for (const name of [...candidates].sort()) {
    const id = identities.get(name);
    if (id === null) {
      ambiguousNames++;
      continue;
    }
    const row = byId.get(id);
    if (!row) throw new Error(`Missing city identity: ${name}`);
    names.push(`${name}\t${row.longitude}\n`);
    resolvedIds.add(id);
  }

  const codes = {};
  for (const [code, id] of Object.entries(CODE_IDS)) {
    const row = byId.get(id);
    // Codes are explicit CITY aliases in GeoNames, not inferred airport codes.
    if (!row || !row.alternates.includes(code)) throw new Error(`Unverified city code: ${code}`);
    const aliases = [...new Set([row.name, row.ascii, ...row.alternates].map(normalizeName))].sort();
    codes[code] = { longitude: row.longitude, names: `|${aliases.join("|")}|` };
  }
  const packed = names.join("");
  const content = [
    "// Generated by tools/generate-city-locations.js; do not edit.",
    "// GeoNames (CC BY 4.0), https://www.geonames.org/",
    "// Attribution, snapshot hash and selection: reference/world-city-locations/README.md",
    `export const CITY_LONGITUDES = ${JSON.stringify(packed)};`,
    `export const CITY_CODE_ALIASES = ${JSON.stringify(codes)};`,
    "",
  ].join("\n");
  const stats = {
    sourceCities: rows.length,
    eligibleCities: eligible.length,
    countriesAndTerritories: new Set(eligible.map(row => row.country)).size,
    nameOnlyCities: resolvedIds.size,
    nameKeys: names.length,
    ambiguousNamesOmitted: ambiguousNames,
    codes: Object.keys(codes).length,
    generatedBytes: Buffer.byteLength(content),
    packedNameCharacters: packed.length,
    codeAliasCharacters: Object.values(codes).reduce((sum, entry) => sum + entry.names.length, 0),
  };
  return { content, stats, rows, identities, codes };
}

if (require.main === module) {
  const { values } = parseArgs({ options: {
    check: { type: "boolean", default: false },
    source: { type: "string", default: SOURCE },
  } });
  const { content, stats } = generate(readSource(values.source));
  if (values.check) {
    if (!fs.existsSync(OUTPUT) || fs.readFileSync(OUTPUT, "utf8") !== content) {
      throw new Error("Generated city locations are stale; run node tools\\generate-city-locations.js");
    }
  } else {
    fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
    fs.writeFileSync(OUTPUT, content);
  }
  console.log(JSON.stringify(stats, null, 2));
}

module.exports = { generate, readSource, normalizeName, SOURCE_SHA256, CODE_IDS, NAME_ALIASES };
