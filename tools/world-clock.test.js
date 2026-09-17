const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const configSource = fs.readFileSync(path.join(root, "utils", "config", "constants.js"), "utf8");
const config = vm.runInNewContext(configSource.replace(/export /g, "") + "\n;({ " +
  [...configSource.matchAll(/export const (\w+)/g)].map(m => m[1]).join(",") + " });");
const source = fs.readFileSync(path.join(root, "utils", "world-clock.js"), "utf8");
const locationData = fs.readFileSync(path.join(root, "utils", "data", "world-city-locations.js"), "utf8");
const locationSource = fs.readFileSync(path.join(root, "utils", "world-city-location.js"), "utf8");
const { worldCityLongitude } = vm.runInNewContext(
  locationData.replace(/export /g, "") + "\n" +
  locationSource.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "").replace(/export /g, "") +
  "\n;({ worldCityLongitude });"
);
const { WorldClockSelection, worldCityFrame } = vm.runInNewContext(
  source.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "").replace(/export /g, "") +
  "\n;({ WorldClockSelection, worldCityFrame });", { ...config, worldCityLongitude }
);
const city = (name, code, hour, minute) => ({ city: name, cityCode: code, hour, minute });
const entries = () => [
  city("San Francisco", "SFO", 23, 59),
  city("Kathmandu", "KTM", 12, 45),
  city("Tokyo", "TYO", 15, 30)
];
const sensor = list => ({ getCount: () => list.length, getInfo: i => list[i] });
const fixtureLongitude = record => {
  const coordinates = { SFO: -122.4194, KTM: 85.324, TYO: 139.6917, LON: -0.1278 };
  return Object.hasOwn(coordinates, record.cityCode) ? coordinates[record.cityCode] : null;
};
const firmwareSensor = list => ({
  instance: {
    list,
    getWorldClockInfo(index) { return this.list[index]; }
  },
  getCount() { return this.instance.list.length; },
  getInfo(index) { return this.instance.getWorldClockCountInfo(index); }
});

test("firmware method mismatch reads native cities with the correct receiver and cycles", () => {
  const list = entries(), data = firmwareSensor(list), selection = new WorldClockSelection();
  assert.throws(() => data.getInfo(0), /not a function/);
  assert.equal(selection.read(data).key, "SFO");
  assert.equal(selection.read(data, true).key, "KTM");
  list[1].minute = 46;
  assert.equal(selection.read(data).minute, 46);
  list.reverse();
  assert.equal(selection.read(data).key, "KTM");
  assert.equal(selection.read(data, true).key, "TYO");
  assert.equal(selection.read(data, true).key, "SFO");
});

test("native compatibility reads retain validation, explicit errors and empty-list behavior", () => {
  const list = entries(), data = firmwareSensor(list), selection = new WorldClockSelection();
  selection.read(data);
  list[1] = city("bad", "BAD", 24, 0);
  assert.throws(() => selection.read(data, true), /invalid city data/);
  assert.equal(selection.selectedKey, "SFO");
  list.length = 0;
  assert.equal(selection.read(data), null);
  assert.equal(selection.selectedKey, null);
  list.push(entries()[0]);
  data.instance.getWorldClockInfo = () => { throw new Error("native read failed"); };
  assert.throws(() => selection.read(data), /native read failed/);
  data.instance.getWorldClockInfo = index => list[index];
  assert.equal(selection.read(data).key, "SFO");
});

test("normal wrappers stay authoritative and unrelated API errors are not hidden", () => {
  const data = sensor(entries()), selection = new WorldClockSelection();
  data.instance = {
    getWorldClockCountInfo() { throw new Error("not called directly"); },
    getWorldClockInfo() { throw new Error("not called directly"); }
  };
  assert.equal(selection.read(data).key, "SFO");
  data.getInfo = () => { throw new Error("wrapper failed"); };
  for (const native of [data.instance, {}, null, undefined]) {
    data.instance = native;
    assert.throws(() => selection.read(data), /wrapper failed/);
  }
});

test("cycles only configured cities, wraps, and does not advance on ticks", () => {
  const selection = new WorldClockSelection(), data = sensor(entries());
  assert.equal(selection.read(data).city, "San Francisco");
  assert.equal(selection.read(data).city, "San Francisco");
  assert.equal(selection.read(data, true).city, "Kathmandu");
  assert.equal(selection.read(data, true).city, "Tokyo");
  assert.equal(selection.read(data, true).city, "San Francisco");
});

test("uses reported city clock including fractional zones and midnight, not local offsets", () => {
  const selection = new WorldClockSelection(), list = entries(), data = sensor(list);
  assert.equal(selection.read(data).hour, 23);
  list[0].hour = 0; list[0].minute = 0;
  assert.equal(selection.read(data).hour, 0);
  assert.equal(selection.read(data).minute, 0);
  assert.equal(selection.read(data, true).minute, 45);
  list[1].hour = 13;
  assert.equal(selection.read(data).hour, 13);
});

test("empty list returns explicit local state; one city stays selected", () => {
  const selection = new WorldClockSelection();
  assert.equal(selection.read(sensor([])), null);
  const data = sensor([entries()[0]]);
  assert.equal(selection.read(data).key, "SFO");
  assert.equal(selection.read(data, true).key, "SFO");
  assert.equal(selection.read(sensor([]), true), null);
  assert.equal(selection.selectedKey, null);
});

test("preserves city identity across reorder and resets when removed", () => {
  const selection = new WorldClockSelection(), list = entries(), data = sensor(list);
  selection.read(data); selection.read(data, true);
  list.reverse();
  assert.equal(selection.read(data).key, "KTM");
  list.splice(1, 1);
  assert.equal(selection.read(data, true).key, "SFO");
  assert.equal(selection.read(data, true).key, "TYO");
});

test("longitude order ignores sensor order, preserves times, retains unknowns last and wraps", () => {
  const list = [
    city("Unknown A", "A", 1, 2), entries()[2], entries()[1],
    city("Unknown B", "B", 3, 4), entries()[0]
  ];
  const original = JSON.stringify(list);
  const selection = new WorldClockSelection(), data = sensor(list);
  for (const key of ["SFO", "KTM", "TYO", "A", "B", "SFO"]) {
    const result = selection.read(data, selection.selectedKey !== null);
    assert.equal(result.key, key);
    assert.equal(result.hour, list.find(entry => entry.cityCode === key).hour);
    assert.equal(result.minute, list.find(entry => entry.cityCode === key).minute);
  }
  assert.equal(JSON.stringify(list), original, "Sorting must not mutate sensor records");
});

test("equal longitudes and unknowns retain sensor order without dropping any entries", () => {
  const list = [
    city("Unknown", "U", 0, 0), city("East B", "B", 0, 0),
    city("East A", "A", 0, 0), city("West", "W", 0, 0)
  ];
  const selection = new WorldClockSelection(record => record.cityCode === "U" ? null :
    record.cityCode === "W" ? -180 : 180);
  const data = sensor(list);
  for (const key of ["W", "B", "A", "U", "W"]) {
    assert.equal(selection.read(data, selection.selectedKey !== null).key, key);
  }
});

test("coordinates are cached by code and name across ticks and reorders, and removed entries are pruned", () => {
  const lookups = [];
  const list = entries(), data = sensor(list);
  const selection = new WorldClockSelection(record => {
    lookups.push([record.cityCode, record.city]);
    return worldCityLongitude(record);
  });
  selection.read(data);
  selection.read(data, true);
  list.reverse();
  list[1].hour = 13;
  assert.equal(selection.read(data).key, "KTM");
  assert.equal(lookups.length, 3);
  list[1].city = "Unmapped";
  assert.equal(selection.read(data).location.longitude, null);
  assert.equal(lookups.length, 4);
  list.pop();
  selection.read(data);
  assert.equal(selection.locations.size, 2);
  list.length = 0;
  selection.read(data);
  assert.equal(selection.locations.size, 0);
  list.push(entries()[0]);
  selection.read(data);
  assert.equal(lookups.length, 5);
});

test("city names remain localized and long names are not silently truncated", () => {
  const selection = new WorldClockSelection();
  const name = "  A very long configured city name  ";
  assert.equal(selection.read(sensor([city(name, "", 9, 15)])).city, name.trim());
  const localized = city("\u6771\u4eac", "TYO", 9, 0);
  assert.equal(selection.read(sensor([localized])).city, localized.city);
});

test("malformed reads throw without changing the current selection; later reads recover", () => {
  const selection = new WorldClockSelection(), list = entries(), data = sensor(list);
  selection.read(data);
  for (const count of [NaN, Infinity, -1, 0.5, "2", undefined]) {
    assert.throws(() => selection.read({ getCount: () => count }), /invalid city count/);
  }
  for (const bad of [null, {}, city("", "X", 1, 0), city("X", "X", 24, 0),
    city("X", "X", 1, 60), city("X", "X", NaN, 0), city("X", "X", 1, -1)]) {
    assert.throws(() => selection.read(sensor([bad]), true), /invalid city data/);
    assert.equal(selection.selectedKey, "SFO");
  }
  assert.throws(() => selection.read({ getCount() { throw new Error("sensor unavailable"); } }), /sensor unavailable/);
  assert.equal(selection.read(data).key, "SFO");
});

function watchfaceHarness(list = entries(), separateReceivers = false, nativeClock = false,
  locateCity = worldCityLongitude, systemTimeFormat = 12) {
  let face, interval, stopped = false, destroyed = false;
  const logs = [], widgets = [], angles = [];
  const layout = fs.readFileSync(path.join(root, "page", "index.layout.common.js"), "utf8");
  const constants = fs.readFileSync(path.join(root, "utils", "config", "constants.js"), "utf8");
  const values = vm.runInNewContext(constants.replace(/export /g, "") + "\n;({ " +
    [...constants.matchAll(/export const (\w+)/g)].map(m => m[1]).join(",") + " });");
  const timeFormat = fs.readFileSync(path.join(root, "utils", "time-format.js"), "utf8");
  const timeFormatValues = vm.runInNewContext(
    timeFormat.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "")
      .replace(/export /g, "") +
      "\n;({ formatDigitalTime });",
    values
  );
  const hmUI = {
    align: { CENTER_H: 1, CENTER_V: 2, LEFT: 3, RIGHT: 4 }, text_style: { NONE: 0 },
    widget: Object.fromEntries(["IMG", "ARC", "FILL_RECT", "TEXT", "BUTTON", "STROKE_RECT"].map(x => [x, x])),
    prop: { TEXT: "TEXT", ANGLE: "ANGLE", MORE: "MORE", VISIBLE: "VISIBLE" },
    createWidget(type, props) {
      const result = { type, props, updates: [], setProperty(key, value) {
        this.updates.push({ key, value });
        if (key === "ANGLE") angles.push(value);
      } };
      widgets.push(result); return result;
    }
  };
  const exports = [...layout.matchAll(/export const (\w+)/g)].map(m => m[1]);
  const geometry = vm.runInNewContext(layout.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "")
    .replace(/export /g, "") + `\n;({ ${exports.join(",")} });`,
  { hmUI, DEVICE_WIDTH: 466, DEVICE_HEIGHT: 466, ...values });
  class Clock {
    constructor() {
      if (nativeClock) Object.assign(this, firmwareSensor(list));
    }
    getCount() { return list.length; }
    getInfo(i) { return list[i]; }
    destroy() { destroyed = true; }
  }
  const code = fs.readFileSync(path.join(root, "page", "index.js"), "utf8")
    .replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "");
  vm.runInNewContext(code, {
    ...values, ...timeFormatValues, ...geometry, hmUI, worldCityFrame, WorldClock: Clock,
    getTimeFormat: () => systemTimeFormat,
    TIME_FORMAT_24: 24,
    WorldClockSelection: class extends WorldClockSelection {
      constructor() { super(locateCity); }
    },
    Logger: { getLogger: () => ({ log: text => logs.push(text) }) },
    getStorageSync: () => undefined,
    Weather: class { getForecast() { return {}; } },
    Battery: class { getCurrent() { return 70; } },
    Step: class { getCurrent() { return 300; } },
    createTimer: (delay, repeat, callback) => { interval = callback; return 1; },
    stopTimer: () => { stopped = true; },
    WatchFace: value => {
      face = value;
      if (separateReceivers) {
        const methods = Object.entries(value).filter(([, method]) => typeof method === "function");
        for (const [name, method] of methods) {
          face[name] = (...args) => method.apply({ ...face }, args);
        }
      }
    }
  });
  face.onInit(); face.build();
  return { face, list, logs, widgets, geometry, tick: () => interval(), stopped: () => stopped, destroyed: () => destroyed };
}

test("main digital clock follows the watch system 12/24-hour setting", () => {
  const twelve = watchfaceHarness();
  assert.equal(twelve.face.w.h24.updates.at(-1).value, "12H");
  assert.match(twelve.face.w.time.updates.at(-1).value, /^(0[1-9]|1[0-2]):[0-5]\d$/);

  const twentyFour = watchfaceHarness(entries(), false, false, worldCityLongitude, 24);
  assert.equal(twentyFour.face.w.h24.updates.at(-1).value, "24H");
  assert.match(twentyFour.face.w.time.updates.at(-1).value, /^(?:[01]\d|2[0-3]):[0-5]\d$/);
});

test("tap changes only the analog city's time, and tick updates do not reset scrolling", () => {
  const h = watchfaceHarness();
  const digitalUpdates = h.face.w.time.updates.length;
  assert.equal(h.face.worldClockState.label, "San Francisco");
  h.tick();
  assert.equal(h.face.w.worldCity.updates.length, 1);
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.worldClockState.label, "Kathmandu");
  assert.equal(h.face.w.hourHand.updates.at(-1).value, 22.5);
  assert.equal(h.face.w.minuteHand.updates.at(-1).value, 270);
  assert.equal(h.face.w.time.updates.length, digitalUpdates + 1);
  assert.equal(h.face.w.secondHand.updates.at(-1).value % 6, 0);
  h.face.onDestroy();
  assert(h.stopped()); assert(h.destroyed());
});

test("no cities and sensor failures show distinct visible states and log recovery", () => {
  const h = watchfaceHarness([]);
  assert.equal(h.face.worldClockState.label, "LOCAL");
  h.list.push(city("bad", "BAD", NaN, 0));
  h.tick();
  assert.equal(h.face.worldClockState.label, "CLOCK ERROR");
  h.tick();
  assert.equal(h.logs.filter(x => x.includes("world clock read failed")).length, 1);
  h.list[0] = entries()[0];
  h.tick();
  assert.equal(h.face.worldClockState.label, "San Francisco");
  assert(h.logs.includes("world clock recovered"));
});

test("city state survives separate lifecycle and method receivers", () => {
  const h = watchfaceHarness(entries(), true);
  assert.equal(h.face.worldClockState.label, "San Francisco");
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.worldClockState.label, "Kathmandu");
  h.tick();
  assert.equal(h.face.worldClockState.label, "Kathmandu");
  assert.equal(h.face.w.worldCity.updates.length, 1);
  h.face.onDestroy();
  assert(h.stopped());
  assert(h.destroyed());
  assert.equal(h.face.worldClockState.sensor, null);
  h.face.onInit();
  h.face.build();
  assert.equal(h.face.worldClockState.label, "San Francisco");
  assert.equal(h.face.w.worldCity.updates.length, 1);
});

test("firmware compatibility supports face taps, error recovery and sensor cleanup", () => {
  const h = watchfaceHarness(entries(), true, true);
  assert.equal(h.face.worldClockState.label, "San Francisco");
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.worldClockState.label, "Kathmandu");
  assert.equal(h.face.w.hourHand.updates.at(-1).value, 22.5);
  assert.equal(h.face.w.minuteHand.updates.at(-1).value, 270);
  h.list[1].hour = NaN;
  h.tick();
  assert.equal(h.face.worldClockState.label, "CLOCK ERROR");
  h.list[1].hour = 13;
  h.tick();
  assert.equal(h.face.worldClockState.label, "Kathmandu");
  assert.equal(h.face.w.hourHand.updates.at(-1).value, 52.5);
  assert(h.logs.includes("world clock recovered"));
  h.face.onDestroy();
  assert(h.stopped());
  assert(h.destroyed());
});

test("selection preserves the source city code separately from its fallback identity", () => {
  const selection = new WorldClockSelection();
  assert.equal(selection.read(sensor([city(" London ", " LON ", 12, 0)])).cityCode, "LON");
  const result = selection.read(sensor([city("London", "", 12, 0)]));
  assert.equal(result.key, "London");
  assert.equal(result.cityCode, "");
});

test("one map meridian follows the analog selection without moving on ordinary ticks or DST", () => {
  const lookups = [];
  const h = watchfaceHarness(entries(), true, true, record => {
    lookups.push(record.cityCode);
    return fixtureLongitude(record);
  });
  const marker = h.face.w.worldMapLine;
  const widgets = h.widgets.length;
  const lastPosition = () => marker.updates.filter(update => update.key === "MORE").at(-1).value;
  assert.equal(marker.updates.at(-1).value, true);
  assert.deepEqual(lastPosition(), h.geometry.worldMapLineLayout(-122.4194));
  h.tick();
  h.list[0].hour = 1;
  h.list[0].timeZoneHour = -7;
  h.tick();
  assert.deepEqual(lookups, ["SFO", "KTM", "TYO"], "Sort and marker share cached coordinates, independent of time");
  const west = lastPosition().x;
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.worldClockState.label, "Kathmandu");
  assert.deepEqual(lastPosition(), h.geometry.worldMapLineLayout(85.324));
  assert(lastPosition().x > west);
  h.face.w.worldCityTap.props.click_func();
  assert.deepEqual(lastPosition(), h.geometry.worldMapLineLayout(139.6917));
  h.face.w.worldCityTap.props.click_func();
  assert.equal(lastPosition().x, west);
  assert.equal(h.widgets.length, widgets, "City changes must reuse one existing marker");
});

test("the real offline lookup connects a firmware city record to its geographic meridian", () => {
  const h = watchfaceHarness([city("Vancouver", "YVR", 15, 23), city("Kathmandu", "KTM", 4, 8)],
    true, true);
  assert.equal(h.face.worldClockState.mapLongitude, -123.11934);
  const marker = h.face.w.worldMapLine;
  assert.deepEqual(marker.updates.filter(update => update.key === "MORE").at(-1).value,
    h.geometry.worldMapLineLayout(-123.11934));
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.worldClockState.mapLongitude, 85.3206);
  assert.equal(h.face.worldClockState.label, "Kathmandu");
  assert.equal(marker.updates.at(-1).value, true);
});

test("Los Angeles and New Delhi have visible meridians in west-to-east cycling", () => {
  const h = watchfaceHarness([
    city("New Delhi", "DEL", 5, 45), city("Tokyo", "TYO", 9, 15),
    city("Los Angeles", "LAX", 17, 15), city("London", "LON", 1, 15)
  ], true, true);
  const marker = h.face.w.worldMapLine;
  let previous = -Infinity;
  for (const [index, name] of ["Los Angeles", "London", "New Delhi", "Tokyo"].entries()) {
    if (index) h.face.w.worldCityTap.props.click_func();
    assert.equal(h.face.worldClockState.label, name);
    assert.equal(marker.updates.at(-1).value, true);
    const position = marker.updates.filter(update => update.key === "MORE").at(-1).value;
    assert(position.x > previous, `${name} must be east of the previous city`);
    assert.equal(position.w, 5);
    previous = position.x;
  }
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.worldClockState.label, "Los Angeles");
});

test("unknown cities hide the map line and log once without changing the city's clock", () => {
  const h = watchfaceHarness([city("Unmapped city", "UNKNOWN", 10, 15), entries()[0]]);
  assert.equal(h.face.worldClockState.label, "San Francisco");
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.worldClockState.label, "Unmapped city");
  assert.equal(h.face.w.worldMapLine.updates.at(-1).value, false);
  assert.equal(h.face.w.hourHand.updates.at(-1).value, 307.5);
  h.tick(); h.tick();
  assert.equal(h.logs.filter(text => text.includes("world map unavailable")).length, 1);
  h.face.w.worldCityTap.props.click_func();
  assert.equal(h.face.w.worldMapLine.updates.at(-1).value, true);
  assert(h.logs.includes("world map recovered"));
});

test("empty lists and sensor errors remove stale meridians, and recovery restores them", () => {
  const h = watchfaceHarness();
  h.list[0].hour = NaN;
  h.tick();
  assert.equal(h.face.worldClockState.label, "CLOCK ERROR");
  assert.equal(h.face.w.worldMapLine.updates.at(-1).value, false);
  assert.equal(h.face.worldClockState.mapLongitude, null);
  h.list[0].hour = 12;
  h.tick();
  assert.equal(h.face.w.worldMapLine.updates.at(-1).value, true);
  h.list.length = 0;
  h.tick();
  assert.equal(h.face.worldClockState.label, "LOCAL");
  assert.equal(h.face.w.worldMapLine.updates.at(-1).value, false);
  h.list.push(entries()[0]);
  h.face.onDestroy(); h.face.onInit(); h.face.build();
  assert.equal(h.face.w.worldMapLine.updates.at(-1).value, true);
});

test("coordinate lookup failures stay distinct from World Clock failures", () => {
  for (const result of [NaN, Infinity, -181, 181, "0", undefined]) {
    const h = watchfaceHarness(entries(), false, false, () => result);
    assert.equal(h.face.worldClockState.label, "San Francisco");
    assert.equal(h.face.w.worldMapLine.updates.at(-1).value, false);
    assert(h.logs.some(text => text.includes("Invalid city longitude")));
  }
  const h = watchfaceHarness(entries(), false, false, () => { throw new Error("lookup broken"); });
  assert.equal(h.face.worldClockState.label, "San Francisco");
  assert.equal(h.face.w.worldMapLine.updates.at(-1).value, false);
  assert(h.logs.some(text => text.includes("lookup broken")));
});

test("geographic meridians map west to east and remain inside the rendered map panel", () => {
  const { measure, expandRuns } = require("./measure-background");
  const panel = expandRuns(measure().masks.P3.footprintRuns, 466, 466);
  const { geometry } = watchfaceHarness();
  const { left, top, right, bottom } = geometry.WORLD_MAP_PROJECTION;
  assert.deepEqual([left, top, right - left, bottom - top],
    require("./map-grid.spec.json").projection.sourceBounds,
    "The widget and baked geography must use identical projection bounds");
  const west = geometry.worldMapLineLayout(-180);
  const east = geometry.worldMapLineLayout(180);
  const greenwich = geometry.worldMapLineLayout(0);
  assert(east.x > west.x);
  assert(Math.abs(greenwich.x - (west.x + east.x) / 2) <= 1);
  let previous = west.x;
  for (let longitude = -180; longitude <= 180; longitude += 0.5) {
    const line = geometry.worldMapLineLayout(longitude);
    assert(line.x >= previous);
    assert.equal(line.w, 5);
    assert.equal(line.y, west.y);
    assert.equal(line.h, west.h);
    for (let y = line.y; y < line.y + line.h; y++) for (let x = line.x; x < line.x + line.w; x++) {
      const sourceX = (x + 0.5 - geometry.BACKGROUND.x) / geometry.WORLD_CITY_ARC.artworkScale;
      const sourceY = (y + 0.5 - geometry.BACKGROUND.y) / geometry.WORLD_CITY_ARC.artworkScale;
      assert.equal(panel[Math.floor(sourceY) * 466 + Math.floor(sourceX)], 1,
        `Meridian at ${longitude} leaves P3`);
    }
    previous = line.x;
  }
});

test("LCD frame uppercases supported names and scrolls the complete long name with a gap", () => {
  for (const elapsed of [0, 1, 2, 20, 120]) {
    assert.equal(worldCityFrame("San Francisco", elapsed).text, "SAN FRANCISCO");
  }
  assert.equal(worldCityFrame("Tokyo", 100).text, "TOKYO");
  const name = "A VERY LONG CITY NAME";
  const loop = name + "   ";
  for (let offset = 0; offset < loop.length * 2; offset++) {
    const frame = worldCityFrame(name, offset * config.WORLD_CITY_SCROLL_SECONDS);
    assert.equal(frame.curved, true);
    assert.equal(frame.text.length, config.WORLD_CITY_MAX_GLYPHS);
    assert.equal(frame.text, (loop + loop).slice(offset % loop.length, offset % loop.length + config.WORLD_CITY_MAX_GLYPHS));
  }
  assert.equal(worldCityFrame("\u6771\u4eac", 0).curved, false);
  assert.equal(worldCityFrame("Montr\u00e9al", 0).text, "Montr\u00e9al");
});

test("San Francisco uses all thirteen glyphs and never scrolls", () => {
  const h = watchfaceHarness();
  const expected = "SAN FRANCISCO";
  assert.equal(h.face.worldClockState.frame, expected);
  assert.equal(h.face.w.worldCityGlyphs.length, expected.length);
  h.face.w.worldCityGlyphs.forEach((glyph, index) => {
    assert.equal(glyph.updates.filter(update => update.key === "MORE").at(-1).value.src,
      `city-glyphs/${expected.charCodeAt(index)}.png`);
  });
  const updates = h.face.w.worldCityGlyphs.map(glyph => glyph.updates.length);
  h.face.updateAnalog(new Date(h.face.worldClockState.scrollStart + 120000));
  assert.equal(h.face.worldClockState.frame, expected);
  assert.deepEqual(h.face.w.worldCityGlyphs.map(glyph => glyph.updates.length), updates);
});

test("scrolling advances on elapsed time, resets for another city, and preserves non-LCD names", () => {
  const h = watchfaceHarness([city("A VERY LONG CITY NAME", "LONG", 1, 15), city("Tokyo", "TYO", 9, 0)]);
  h.face.w.worldCityTap.props.click_func();
  const start = h.face.worldClockState.scrollStart;
  const initial = h.face.worldClockState.frame;
  h.face.updateAnalog(new Date(start + 1000));
  assert.equal(h.face.worldClockState.frame, initial);
  h.face.updateAnalog(new Date(start + 2000));
  assert.equal(h.face.worldClockState.frame, worldCityFrame(h.list[0].city, 2).text);
  h.face.updateAnalog(new Date(start + 2000), true);
  assert.equal(h.face.worldClockState.frame, "TOKYO");
  assert.equal(h.face.worldClockState.scrollStart, start + 2000);
  assert.equal(h.face.w.worldCityGlyphs.filter(g => g.updates.filter(u => u.key === "VISIBLE").at(-1).value).length, 5);
  h.list[1].city = "\u6771\u4eac";
  h.tick();
  assert.equal(h.face.w.worldCity.updates.at(-1).value, "\u6771\u4eac");
  assert(h.face.w.worldCityGlyphs.every(g => !g.updates.filter(u => u.key === "VISIBLE").at(-1).value));
});

test("city glyph pivots follow one circle concentric with the outer LCD", () => {
  const { geometry } = watchfaceHarness();
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
  assert.equal(config.ASSET_DESIGN_WIDTH, Math.max(...manifest.targets.common.platforms.map(p => p.dw)));
  const arc = geometry.WORLD_CITY_ARC;
  assert.equal(arc.artworkScale, 452 / 466);
  assert.equal(arc.glyphScale, 31 / 32);
  assert.equal(arc.centerX, geometry.BACKGROUND.x + 326 * 452 / 466);
  assert.equal(arc.centerY, geometry.BACKGROUND.y + 152 * 452 / 466);
  for (let count = 1; count <= config.WORLD_CITY_MAX_GLYPHS; count++) {
    for (let index = 0; index < count; index++) {
      const glyph = geometry.worldCityGlyphLayout(index, count);
      const dx = glyph.x + glyph.center_x - arc.centerX;
      const dy = glyph.y + glyph.center_y - arc.centerY;
      assert(Math.abs(Math.hypot(dx, dy) - arc.radius) <= Math.SQRT1_2,
        "All pivots must stay on the same radius, allowing pixel rounding only");
      const mirror = geometry.worldCityGlyphLayout(count - 1 - index, count);
      assert(Math.abs(glyph.x + mirror.x + glyph.center_x + mirror.center_x - arc.centerX * 2) <= 1);
      assert.equal(glyph.y, mirror.y);
      assert.equal(glyph.angle + mirror.angle, 0);
    }
  }
});

test("larger city glyphs and the reference-sized ring leave a wider readable track", () => {
  const { geometry } = watchfaceHarness();
  const { readPNG } = require("./blank-panels");
  const image = readPNG(path.join(root, "assets", "common.r", "city-glyphs", "77.png"));
  const solid = [];
  for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) {
    if (image.data[(y * image.w + x) * 4 + 3] >= 128) solid.push([x, y]);
  }
  const height = Math.max(...solid.map(p => p[1])) - Math.min(...solid.map(p => p[1])) + 1;
  assert(height * geometry.WORLD_CITY_ARC.glyphScale >= 12.5, "Previous glyph height was under 10px");
  assert.equal(geometry.SECOND_RING.w, 92);
  assert.equal(geometry.WORLD_CITY_TEXT.text_size, 16);
  // The widest glyph must retain separation even at the inside of the curve.
  const width = Math.max(...solid.map(p => p[0])) - Math.min(...solid.map(p => p[0])) + 1;
  const step = Math.abs(geometry.worldCityGlyphLayout(0, 2).angle -
    geometry.worldCityGlyphLayout(1, 2).angle) * Math.PI / 180;
  assert((geometry.WORLD_CITY_ARC.radius - height / 2 * geometry.WORLD_CITY_ARC.glyphScale) *
    2 * Math.sin(step / 2) > width * geometry.WORLD_CITY_ARC.glyphScale,
  "Larger letters must not crowd together on the inner arc");
});

test("seconds marker matches the reference ochre, slim radial shape and packaged pivot", () => {
  const { readPNG } = require("./blank-panels");
  const { renderSecondMarker } = require("./generate-second-marker");
  const image = readPNG(path.join(root, "assets", "common.r", "second.png"));
  assert.deepEqual(image, renderSecondMarker(), "Regenerate the seconds marker after config changes");
  const { geometry } = watchfaceHarness();
  const marker = geometry.SECOND_HAND, arc = geometry.WORLD_CITY_ARC;
  assert.equal(marker.w, 145);
  assert.equal(marker.h, 145);
  assert.equal(marker.center_x, 72);
  assert.equal(marker.center_y, 72);
  assert.equal(marker.x + marker.center_x, geometry.SECOND_RING.x + geometry.SECOND_RING.w / 2);
  assert.equal(marker.y + marker.center_y, geometry.SECOND_RING.y + geometry.SECOND_RING.h / 2);
  const reference = readPNG(path.join(root, "reference", "background-final-J3.png"));
  const sample = (133 * reference.w + 273) * 4;
  for (let channel = 0; channel < 3; channel++) {
    const actual = (config.COLOR_SECOND_MARKER >> ((2 - channel) * 8)) & 255;
    assert(Math.abs(actual - reference.data[sample + channel]) <= 8, "Marker colour differs from the reference core");
  }
  const solid = [];
  for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) {
    if (image.data[(y * image.w + x) * 4 + 3] >= 128) solid.push([x, y]);
  }
  const width = Math.max(...solid.map(p => p[0])) - Math.min(...solid.map(p => p[0])) + 1;
  const height = Math.max(...solid.map(p => p[1])) - Math.min(...solid.map(p => p[1])) + 1;
  assert(width >= 5 && width <= 7, "Reference marker is slimmer than the previous 9px block");
  assert(height >= 20 && height <= 22, "Reference marker extends across the enlarged track");
  const { measure, expandRuns } = require("./measure-background");
  const panel = expandRuns(measure().masks.P2.footprintRuns, 466, 466);
  for (let seconds = 0; seconds < 60; seconds++) {
    const radians = seconds * Math.PI / 30;
    for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) {
      if (!image.data[(y * image.w + x) * 4 + 3]) continue;
      const dx = (x + 0.5) * marker.w / image.w - marker.center_x;
      const dy = (y + 0.5) * marker.h / image.h - marker.center_y;
      assert(Math.hypot(dx, dy) < marker.w / 2 - 1, "Seconds marker clips its rotation canvas");
      assert(Math.hypot(dx, dy) > geometry.SECOND_RING.w / 2 + geometry.SECOND_RING.line_width / 2,
        "Seconds marker crosses the inner ring");
      const xx = marker.x + marker.center_x + dx * Math.cos(radians) - dy * Math.sin(radians);
      const yy = marker.y + marker.center_y + dx * Math.sin(radians) + dy * Math.cos(radians);
      const sourceX = (xx - geometry.BACKGROUND.x) / arc.artworkScale;
      const sourceY = (yy - geometry.BACKGROUND.y) / arc.artworkScale;
      assert.equal(panel[Math.floor(sourceY) * 466 + Math.floor(sourceX)], 1,
        `Seconds marker leaves P2 at second ${seconds}`);
    }
  }
});

test("every rotated LCD glyph pixel fits P2 outside the inner seconds ring", () => {
  const { measure, expandRuns } = require("./measure-background");
  const { masks, reference } = measure();
  const panel = expandRuns(masks.P2.footprintRuns, 466, 466);
  const { readPNG } = require("./blank-panels");
  const { geometry } = watchfaceHarness();
  assert.deepEqual(fs.readdirSync(path.join(root, "assets", "common.r", "city-glyphs")).sort(),
    [...config.WORLD_CITY_CHARACTERS].map(character => `${character.charCodeAt(0)}.png`).sort());
  for (const character of config.WORLD_CITY_CHARACTERS) {
    const image = readPNG(path.join(root, "assets", "common.r", "city-glyphs", `${character.charCodeAt(0)}.png`));
    assert.equal(image.w, config.WORLD_CITY_GLYPH_CANVAS);
    assert.equal(image.h, image.w);
    let inkPixels = 0;
    for (let i = 0; i < image.data.length; i += 4) {
      if (image.data[i + 3]) inkPixels++;
      if (!image.data[i + 3]) continue;
      for (let channel = 0; channel < 3; channel++) {
        const expected = (config.COLOR_INK >> ((2 - channel) * 8)) & 255;
        assert.equal(image.data[i + channel], expected, "Regenerate glyphs after changing ink colour");
      }
    }
    assert(character === " " ? inkPixels === 0 : inkPixels > 0, `Invalid glyph coverage: ${character}`);
    for (let count = 1; count <= config.WORLD_CITY_MAX_GLYPHS; count++) {
      for (let index = 0; index < count; index++) {
        const glyph = geometry.worldCityGlyphLayout(index, count);
        const radians = glyph.angle * Math.PI / 180;
        for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) {
          if (!image.data[(y * image.w + x) * 4 + 3]) continue;
          const arc = geometry.WORLD_CITY_ARC;
          const dx = (x + 0.5) * arc.glyphScale - glyph.center_x;
          const dy = (y + 0.5) * arc.glyphScale - glyph.center_y;
          assert(Math.hypot(dx, dy) < glyph.w / 2 - 1, "Rotation canvas clips ink");
          const xx = glyph.x + glyph.center_x + dx * Math.cos(radians) - dy * Math.sin(radians);
          const yy = glyph.y + glyph.center_y + dx * Math.sin(radians) + dy * Math.cos(radians);
          const sourceX = (xx - geometry.BACKGROUND.x) / arc.artworkScale;
          const sourceY = (yy - geometry.BACKGROUND.y) / arc.artworkScale;
          assert.equal(panel[Math.floor(sourceY) * 466 + Math.floor(sourceX)], 1,
            `${character} ${count}/${index} outside rendered P2 at ${xx},${yy}`);
          const [cx, cy] = reference.widgets.analogPivot;
          assert(Math.hypot(xx - cx - 6, yy - cy - 8) >= reference.widgets.secondsRingRadius + 1,
            `${character} ${count}/${index} overlaps inner ring at ${xx},${yy}`);
        }
      }
    }
  }
});

test("city label and transparent touch square stay inside measured P2", () => {
  const { measure, expandRuns } = require("./measure-background");
  const { masks } = measure();
  const panel = expandRuns(masks.P2.footprintRuns, 466, 466);
  const { geometry } = watchfaceHarness();
  for (const name of ["WORLD_CITY_TEXT", "WORLD_CITY_TAP"]) {
    const { x, y, w, h } = geometry[name];
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const sourceX = (xx + 0.5 - geometry.BACKGROUND.x) / geometry.WORLD_CITY_ARC.artworkScale;
      const sourceY = (yy + 0.5 - geometry.BACKGROUND.y) / geometry.WORLD_CITY_ARC.artworkScale;
      assert.equal(panel[Math.floor(sourceY) * 466 + Math.floor(sourceX)], 1,
        `${name} pixel ${xx},${yy} is outside rendered P2`);
    }
  }
  const { readPNG } = require("./blank-panels");
  const image = readPNG(path.join(root, "assets", "common.r", "world-city-tap.png"));
  assert.equal(image.w, 100); assert.equal(image.h, 100);
  for (let i = 3; i < image.data.length; i += 4) assert.equal(image.data[i], 0);
});
