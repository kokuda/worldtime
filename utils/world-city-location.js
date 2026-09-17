import { CITY_LONGITUDES, CITY_CODE_ALIASES } from "./data/world-city-locations";

function normalizeName(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function findLongitude(name) {
  // Binary-search records in the packed string without splitting thousands of
  // names into an object/array on the watch. Bounds always fall on record starts.
  let low = 0;
  let high = CITY_LONGITUDES.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const start = CITY_LONGITUDES.lastIndexOf("\n", middle - 1) + 1;
    const end = CITY_LONGITUDES.indexOf("\n", middle);
    const separator = CITY_LONGITUDES.indexOf("\t", start);
    const candidate = CITY_LONGITUDES.slice(start, separator);
    if (candidate === name) {
      const longitude = Number(CITY_LONGITUDES.slice(separator + 1, end));
      return Number.isFinite(longitude) && Math.abs(longitude) <= 180 ? longitude : null;
    }
    if (candidate < name) low = end + 1;
    else high = start;
  }
  return null;
}

export function worldCityLongitude(cityRecord) {
  if (!cityRecord || typeof cityRecord.city !== "string") return null;
  const name = normalizeName(cityRecord.city);
  if (!name || name.indexOf("|") >= 0) return null;
  const code = typeof cityRecord.cityCode === "string" ? cityRecord.cityCode.trim().toUpperCase() : "";
  if (Object.prototype.hasOwnProperty.call(CITY_CODE_ALIASES, code)) {
    const entry = CITY_CODE_ALIASES[code];
    // A known code can disambiguate/localize a name only when this exact pair
    // occurs in the source; conflicting or unrecognized labels fail closed.
    return entry.names.indexOf(`|${name}|`) >= 0 &&
      Number.isFinite(entry.longitude) && Math.abs(entry.longitude) <= 180 ? entry.longitude : null;
  }
  return findLongitude(name);
}
