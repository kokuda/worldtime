export function isClockInteger(value, min, max) {
  return typeof value === "number" && value >= min && value <= max && Math.floor(value) === value;
}

export class WorldClockSelection {
  constructor() {
    this.selectedKey = null;
  }

  read(sensor, advance = false) {
    const count = sensor.getCount();
    if (!isClockInteger(count, 0, Number.MAX_SAFE_INTEGER)) {
      throw new Error("WorldClock returned an invalid city count");
    }
    if (count === 0) {
      this.selectedKey = null;
      return null;
    }

    const cities = [];
    for (let index = 0; index < count; index++) {
      const info = sensor.getInfo(index);
      if (!info || typeof info.city !== "string" || !info.city.trim() ||
          !isClockInteger(info.hour, 0, 23) || !isClockInteger(info.minute, 0, 59)) {
        throw new Error(`WorldClock returned invalid city data at index ${index}`);
      }
      const city = info.city.trim();
      const code = typeof info.cityCode === "string" ? info.cityCode.trim() : "";
      cities.push({ key: code || city, city, hour: info.hour, minute: info.minute });
    }

    const selected = cities.findIndex(city => city.key === this.selectedKey);
    // A removed city selects the new first entry, even if removal is discovered
    // during a tap. Otherwise the tap advances exactly once, wrapping at the end.
    const index = selected < 0 ? 0 : (selected + (advance ? 1 : 0)) % cities.length;
    this.selectedKey = cities[index].key;
    return cities[index];
  }
}
