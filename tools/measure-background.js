// Read-only measurements of the committed PNG, not the generator's old masks.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { readPNG, writePNG } = require("./blank-panels");

const ROOT = path.resolve(__dirname, "..");
const SPEC = path.join(__dirname, "background-regions.spec.json");
const SOURCE = path.join(ROOT, "assets", "common.r", "background.png");
const LAYOUT = path.join(ROOT, "page", "index.layout.common.js");
const OUTPUT = path.join(ROOT, "docs", "background-regions");
const sha256 = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const textSha256 = text => crypto.createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");

function bounds(mask, w) {
  let x0 = w, y0 = mask.length / w, x1 = -1, y1 = -1, area = 0;
  let sx = 0, sy = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = i % w, y = Math.floor(i / w);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    sx += x; sy += y; area++;
  }
  assert(area > 0, "Empty region");
  return {
    bbox: [x0, y0, x1 - x0 + 1, y1 - y0 + 1],
    area,
    centroid: [Number((sx / area).toFixed(3)), Number((sy / area).toFixed(3))]
  };
}

function flood(foreground, w, seed) {
  const h = foreground.length / w;
  assert(seed[0] >= 0 && seed[0] < w && seed[1] >= 0 && seed[1] < h);
  const start = seed[1] * w + seed[0];
  assert(foreground[start], "Seed is not in foreground");
  const mask = new Uint8Array(foreground.length), queue = [start];
  mask[start] = 1;
  for (let j = 0; j < queue.length; j++) {
    const i = queue[j], x = i % w, y = Math.floor(i / w);
    const neighbors = [];
    if (x > 0) neighbors.push(i - 1);
    if (x < w - 1) neighbors.push(i + 1);
    if (y > 0) neighbors.push(i - w);
    if (y < h - 1) neighbors.push(i + w);
    for (const n of neighbors) {
      if (!mask[n] && foreground[n]) { mask[n] = 1; queue.push(n); }
    }
  }
  return mask;
}

function scanlines(mask, w) {
  const runs = [];
  for (let y = 0; y < mask.length / w; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const start = x;
      while (x + 1 < w && mask[y * w + x + 1]) x++;
      runs.push([y, start, x]);
    }
  }
  return runs;
}

function fillRows(mask, w) {
  // These four panel silhouettes are horizontally convex; fill dark map/grid
  // pixels without inventing a rectangle or dilating the exterior contour.
  const result = mask.slice();
  for (let y = 0; y < mask.length / w; y++) {
    let first = -1, last = -1;
    for (let x = 0; x < w; x++) if (mask[y * w + x]) {
      if (first < 0) first = x;
      last = x;
    }
    if (first >= 0) result.fill(1, y * w + first, y * w + last + 1);
  }
  return result;
}

function dilate(mask, w, radius) {
  const result = mask.slice(), h = mask.length / w;
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    const x = i % w, y = Math.floor(i / w);
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < w && yy >= 0 && yy < h) result[yy * w + xx] = 1;
    }
  }
  return result;
}

function intersects(a, b) {
  return a.some((v, i) => v && b[i]);
}

function inPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function boundary(mask, w) {
  const h = mask.length / w, points = [];
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    const x = i % w, y = Math.floor(i / w);
    if (x === 0 || x === w - 1 || y === 0 || y === h - 1 ||
        !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w]) points.push([x, y]);
  }
  return points;
}

function circleSummary(mask, w) {
  const { bbox } = bounds(mask, w);
  // Geometric pixel-edge center, unlike the centroid of integer pixel indices.
  const center = [bbox[0] + bbox[2] / 2, bbox[1] + bbox[3] / 2];
  const radii = boundary(mask, w).map(([x, y]) => Math.hypot(x + 0.5 - center[0], y + 0.5 - center[1]));
  return {
    center, nominalRadius: (bbox[2] + bbox[3]) / 4,
    boundaryPixelCenterRadius: [Number(Math.min(...radii).toFixed(3)), Number(Math.max(...radii).toFixed(3))],
    use: "Descriptive approximation only. Use footprintRuns, not this circle, for containment."
  };
}

function widgetInventory() {
  const original = fs.readFileSync(LAYOUT, "utf8");
  const constantsImport = original.match(/import\s*\{([^}]+)\}\s*from\s*["']\.\.\/utils\/config\/constants["']/);
  assert(constantsImport, "Cannot locate layout constants import");
  const constantsSource = fs.readFileSync(path.join(ROOT, "utils", "config", "constants.js"), "utf8");
  const constants = vm.runInNewContext(constantsSource.replace(/export /g, "") +
    `\n;({${constantsImport[1]}});`);
  const exported = [...original.matchAll(/export const (\w+)/g)].map(m => m[1]);
  const source = original.replace(/import[\s\S]*?from\s*["'][^"']+["'];/g, "").replace(/export const /g, "const ");
  const geometry = vm.runInNewContext(
    `${source}\n;({${exported.join(",")}, FACE_DX, FACE_DY, DIAL_CX, DIAL_CY, SEC_RING_R});`,
    { DEVICE_WIDTH: 466, DEVICE_HEIGHT: 466, ...constants,
      hmUI: { align: { CENTER_H: 0, CENTER_V: 0, LEFT: 0, RIGHT: 0 }, text_style: { NONE: 0 } } },
    { timeout: 1000 }
  );
  const items = [];
  const entries = exported.flatMap(name => Array.isArray(geometry[name])
    ? geometry[name].map((value, index) => [`${name}[${index}]`, value])
    : [[name, geometry[name]]]);
  for (const [name, value] of entries) {
    if (!value || typeof value !== "object" || !("x" in value) || name === "BACKGROUND") continue;
    const x = value.x - geometry.FACE_DX, y = value.y - geometry.FACE_DY;
    let width = value.w, height = value.h;
    if (value.src) {
      const image = readPNG(path.join(ROOT, "assets", "common.r", value.src));
      width = value.w === undefined ? image.w : value.w;
      height = value.h === undefined ? image.h : value.h;
    }
    assert([x, y, width, height].every(Number.isFinite), `Invalid geometry for ${name}`);
    const item = { name, bbox: [x, y, width, height] };
    if (value.src) item.asset = value.src;
    if (value.text_size) item.textSize = value.text_size;
    if ("center_x" in value) item.rotationPivot = [x + value.center_x, y + value.center_y];
    if ("angle" in value) item.angle = value.angle;
    if ("line_width" in value) item.lineWidth = value.line_width;
    items.push(item);
  }
  items.push({
    name: "BATT_FILL_MAX",
    bbox: [geometry.BATT_FILL_X - geometry.FACE_DX, geometry.BATT_FILL_Y - geometry.FACE_DY,
      geometry.BATT_FILL_MAX_W, geometry.BATT_FILL_H]
  });
  return {
    source: "page/index.layout.common.js", sha256: textSha256(original), hashNormalization: "LF line endings",
    atDeviceSize: [466, 466], faceNudge: [geometry.FACE_DX, geometry.FACE_DY],
    analogPivot: [geometry.DIAL_CX, geometry.DIAL_CY], secondsRingRadius: geometry.SEC_RING_R,
    renderedBackground: {
      sourceSize: [466, 466],
      imageSize: [466 * geometry.WORLD_CITY_ARC.artworkScale, 466 * geometry.WORLD_CITY_ARC.artworkScale],
      origin: [geometry.BACKGROUND.x, geometry.BACKGROUND.y],
      sourceToImageScale: geometry.WORLD_CITY_ARC.artworkScale,
      analogCenter: [geometry.WORLD_CITY_ARC.centerX, geometry.WORLD_CITY_ARC.centerY],
      cityLabelRadius: geometry.WORLD_CITY_ARC.radius,
    },
    note: "Layout boxes with nudge removed, not source-background glyph masks. Explicit image sizes take precedence over source canvas sizes. Use renderedBackground to map source artwork into the framebuffer.",
    items
  };
}

function measure() {
  const spec = JSON.parse(fs.readFileSync(SPEC, "utf8"));
  assert.equal(sha256(SOURCE), spec.sourceSha256, "Background changed. Re-measure/review seeds, ROIs and thresholds before updating the pinned hash.");
  const image = readPNG(SOURCE), { w, h, data } = image;
  assert.equal(w, spec.width); assert.equal(h, spec.height);
  const brightness = Uint8Array.from({ length: w * h }, (_, i) => Math.max(data[4 * i], data[4 * i + 1], data[4 * i + 2]));
  const foreground = Uint8Array.from(brightness, v => Number(v >= spec.foregroundThreshold));
  const panels = [], labels = [], masks = {}, protection = new Uint8Array(w * h);
  const occupied = new Uint8Array(w * h);
  for (const item of spec.panels) {
    const connected = flood(foreground, w, item.seed);
    const footprint = fillRows(connected, w);
    assert.deepEqual(bounds(footprint, w).bbox, item.expectedBounds, `${item.id}: unexpected footprint`);
    assert(!intersects(occupied, footprint), `${item.id}: overlapping panels`);
    footprint.forEach((v, i) => { if (v) occupied[i] = 1; });
    const guard = dilate(footprint, w, spec.panelProtectionMargin);
    guard.forEach((v, i) => { if (v) protection[i] = 1; });
    const measurement = { id: item.id, name: item.name, ...bounds(footprint, w) };
    const rows = scanlines(footprint, w);
    measurement.sampledHorizontalExtents = rows.filter((_, i) => i % 10 === 0 || i === rows.length - 1);
    if (item.id === "P2") measurement.circle = circleSummary(footprint, w);
    // Nonblack boundary pixels are uncertain, so report sensitivity rather than
    // quietly treating the threshold contour as a subpixel ground truth.
    measurement.thresholdSensitivity = [12, 40, 60].map(threshold => {
      const candidate = flood(Uint8Array.from(brightness, v => Number(v >= threshold)), w, item.seed);
      return { threshold, ...bounds(candidate, w) };
    });
    panels.push(measurement);
    masks[item.id] = { footprintRuns: scanlines(footprint, w), protectedRuns: scanlines(guard, w) };
  }
  const labelUnion = new Uint8Array(w * h);
  for (const item of spec.labels) {
    const [x, y, width, height] = item.roi;
    assert(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= w && y + height <= h);
    const mask = new Uint8Array(w * h), rejected = [];
    for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) {
      if (item.selectionPolygon && !inPolygon(xx + 0.5, yy + 0.5, item.selectionPolygon)) continue;
      const i = yy * w + xx;
      if (!foreground[i]) continue;
      if (protection[i]) rejected.push([xx, yy]);
      else mask[i] = 1;
    }
    assert(!intersects(mask, labelUnion), `${item.id}: label masks overlap`);
    assert(!intersects(mask, protection), `${item.id}: label touches protected panel`);
    mask.forEach((v, i) => { if (v) labelUnion[i] = 1; });
    labels.push({
      ...item, ...bounds(mask, w), panelPixelsExcludedFromRoi: rejected.length,
      maskUse: "Candidate foreground only; excludes dim pixels below threshold. Preserve original antialiasing/coverage when editing."
    });
    masks[item.id] = { foregroundRuns: scanlines(mask, w) };
  }
  const widgets = widgetInventory();
  const analog = panels.find(p => p.id === "P2").circle;
  const unassigned = Uint8Array.from(foreground, (v, i) => Number(v && !protection[i] && !labelUnion[i]));
  const remaining = unassigned.slice(), unassignedComponents = [];
  for (let i = 0; i < remaining.length; i++) if (remaining[i]) {
    const component = flood(remaining, w, [i % w, Math.floor(i / w)]);
    const info = bounds(component, w);
    component.forEach((v, j) => { if (v) remaining[j] = 0; });
    unassignedComponents.push(info);
  }
  return {
    image, masks,
    reference: {
      schemaVersion: 1,
      source: { path: "assets/common.r/background.png", sha256: sha256(SOURCE), width: w, height: h },
      coordinates: { origin: "top-left of unshifted source PNG", x: "right", y: "down",
        bbox: "[x,y,width,height], right/bottom exclusive", runs: "[y,xStart,xEnd], both x endpoints inclusive",
        pixelIndexCenter: "(x+0.5,y+0.5) in geometric pixel-edge coordinates" },
      method: { foreground: `max(R,G,B) >= ${spec.foregroundThreshold}`,
        panels: "4-connected seed flood; fill each row between its first/last selected pixel. No dilation of the measured footprint.",
        labels: "Individually reviewed ROI/polygon intersected with foreground, minus all protected panels. ROI is NOT an edit mask.",
        protectionMargin: spec.panelProtectionMargin,
        precision: "Threshold-defined raster measurements. Faint resampling halos are not a uniquely defined physical edge." },
      analogComparison: { backgroundCenter: analog.center, livePivot: widgets.analogPivot,
        deltaLiveMinusBackground: widgets.analogPivot.map((v, i) => v - analog.center[i]),
        warning: "The printed LCD center and live widget pivot are different. Do not center a background edit on the live pivot." },
      unassignedForeground: {
        area: unassigned.reduce((sum, v) => sum + v, 0),
        components: unassignedComponents.sort((a, b) => b.area - a.area),
        note: "Above-threshold pixels outside protected panels and reviewed text masks. Inspect before adding new regions."
      },
      panels, labels, widgets
    }
  };
}

function serialize(value) {
  // Keep each numeric tuple readable on one line, especially scanline masks.
  return JSON.stringify(value, null, 2).replace(/\[\s+(-?\d[\d.\s,eE+-]*)\s+\]/g,
    (_, numbers) => `[${numbers.split(",").map(n => n.trim()).join(", ")}]`) + "\n";
}

function maskImage(mask, image) {
  const data = Buffer.alloc(image.w * image.h * 4);
  mask.forEach((v, i) => {
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = v ? 255 : 0;
    data[4 * i + 3] = 255;
  });
  return { w: image.w, h: image.h, data };
}

function expandRuns(runs, w, h) {
  const mask = new Uint8Array(w * h);
  for (const [y, x0, x1] of runs) {
    assert(y >= 0 && y < h && x0 >= 0 && x1 < w && x0 <= x1);
    mask.fill(1, y * w + x0, y * w + x1 + 1);
  }
  return mask;
}

function coordinateTables(reference) {
  const bbox = b => `\`${b.join(", ")}\``;
  const panelRows = reference.panels.map(p =>
    `| ${p.id} | ${p.name} | ${bbox(p.bbox)} | ${p.area} |`).join("\n");
  const labelRows = reference.labels.map(t =>
    `| ${t.id} | ${t.name} | ${t.tone} | ${bbox(t.bbox)} | ${t.area} |`).join("\n");
  const widgetRows = reference.widgets.items.map(w =>
    `| \`${w.name}\` | ${bbox(w.bbox)} | ${w.textSize || "-"} | ${w.angle === undefined ? "-" : w.angle} | ${w.asset ? `\`${w.asset}\`` : "-"} |`).join("\n");
  const samples = reference.panels.map(p =>
    `### ${p.id}: ${p.name}\n\n| y | First x | Last x (inclusive) |\n|---:|---:|---:|\n` +
    p.sampledHorizontalExtents.map(r => `| ${r.join(" | ")} |`).join("\n")).join("\n\n");
  return `# Measured coordinates

Generated by [measure-background.js](../../tools/measure-background.js).
Read the [atlas guide](README.md) before using these values for an edit.

Source SHA-256: \`${reference.source.sha256}\`.
Layout SHA-256 (LF-normalized): \`${reference.widgets.sha256}\`.

Background boxes are **x, y, width, height** in the source 466x466 PNG.
Widget boxes use unshifted layout coordinates, not source-background coordinates.
Their right/bottom limits are exclusive. These are **not** rectangular edit masks.

## LCD panel footprints

Includes edge shadow/antialiasing above the specified threshold, not just flat fill.
The complete curved outlines are stored as scanlines in [masks.json](masks.json).

| ID | Panel | Bounding box | Footprint pixels |
|---|---|---|---:|
${panelRows}

The analog footprint's geometric bbox center is **(326,152)** and its
nominal radius is **71**. Its raster outline is not an exact ideal circle.
The live widget pivot is **(316,148)**, offset **(-10,-4)** from that center.
Do not use the live pivot or the printed-number ring to select the LCD.
At runtime the current 466px target packages the background as
${reference.widgets.renderedBackground.imageSize[0]}px. Apply the scale
${reference.widgets.renderedBackground.sourceToImageScale.toFixed(6)} and background origin
\`${reference.widgets.renderedBackground.origin.join(", ")}\` to source pixels.
The rendered LCD center is therefore approximately
\`${reference.widgets.renderedBackground.analogCenter.map(v => v.toFixed(2)).join(", ")}\`.

## Baked text and marks

Boxes tightly enclose the selected foreground pixels at ${reference.method.foreground},
after panel protection. Fainter halos are excluded.
Exact individual candidate masks are stored as scanlines in [masks.json](masks.json).
The \`pwr on\` ROI uses a polygon to avoid including the nearby printed 15.

| ID | Printed item | Existing tone | Bounding box | Candidate pixels |
|---|---|---|---|---:|
${labelRows}

## Live widgets (not baked artwork)

Taken from [the layout](../../page/index.layout.common.js), with the
whole-face nudge removed. Text boxes include alignment space; they are not
visible-glyph bounds. The hour/minute and second image boxes include transparent
pixels; their configured rotation pivot is (316,148).

| Export | Bounding box | Text size | Angle | Image |
|---|---|---:|---:|---|
${widgetRows}

The analog seconds ring is radius ${reference.widgets.secondsRingRadius}, centered on the
**live** pivot. Both the ring and the lower LCD cell dividers are widgets,
not pixels that can be recolored in the background image.
City glyph boxes describe the maximum-length pooled layout; shorter names
recenter within the same lower arc. Their transparent corners are not ink.
The geometry tests account for the packaged background and glyph sizes before
checking rotated ink against P2 and the live inner ring. The city-label pivots
follow one circle concentric with the rendered LCD, rather than a varying
midpoint between source-space circles.

## Curved-edge samples

Every tenth scanline plus the last; do not interpolate these samples into an
edit mask. [masks.json](masks.json) contains every scanline.

${samples}

## Unassigned pixels

${reference.unassignedForeground.area} above-threshold pixels remain in
${reference.unassignedForeground.components.length} small components:
${reference.unassignedForeground.components.map(c => `${bbox(c.bbox)} (${c.area} pixels)`).join("; ")}.
These are isolated lower-panel edge residue, not another text label.
They are not separate editing targets. Complete details and edge-threshold sensitivity are in
[regions.json](regions.json).
`;
}

function main() {
  assert(process.argv.slice(2).every(arg => ["--check", "--visuals"].includes(arg)),
    "Usage: node tools\\measure-background.js [--check | --visuals]");
  const check = process.argv.includes("--check");
  const visuals = process.argv.includes("--visuals");
  assert(!(check && visuals), "Visual previews are generated separately from read-only checks");
  const { reference, masks, image } = measure();
  const files = {
    "regions.json": serialize(reference),
    "masks.json": serialize(masks),
    "coordinates.md": coordinateTables(reference)
  };
  if (!check) fs.mkdirSync(OUTPUT, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(OUTPUT, name);
    if (check) assert.equal(fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n"), content, `Stale reference: ${name}`);
    else fs.writeFileSync(file, content);
  }
  if (visuals) {
    const directory = path.join(ROOT, "_investigate", "background-regions");
    fs.mkdirSync(directory, { recursive: true });
    const protectedMask = new Uint8Array(image.w * image.h), textMask = protectedMask.slice();
    for (const [id, record] of Object.entries(masks)) {
      const target = id.startsWith("P") ? protectedMask : textMask;
      const mask = expandRuns(record.protectedRuns || record.foregroundRuns, image.w, image.h);
      mask.forEach((v, i) => { if (v) target[i] = 1; });
    }
    for (const [name, mask] of [["protected-panels.png", protectedMask], ["label-candidates.png", textMask]]) {
      writePNG(path.join(directory, name), maskImage(mask, image));
    }
  }
  console.log(`${check ? "Verified" : "Measured"} ${reference.panels.length} panels, ${reference.labels.length} labels/marks, ${reference.widgets.items.length} widget boxes.`);
  for (const p of reference.panels) console.log(`${p.id} ${p.name}: ${p.bbox}`);
  for (const t of reference.labels) console.log(`${t.id} ${t.name}: ${t.bbox} (${t.panelPixelsExcludedFromRoi} protected pixels excluded)`);
  console.log(JSON.stringify(reference.analogComparison));
  console.log(`Unassigned foreground: ${reference.unassignedForeground.area} pixels; ${reference.unassignedForeground.components.length} components.`);
}

module.exports = { bounds, flood, scanlines, fillRows, dilate, intersects, inPolygon, expandRuns, measure, serialize, textSha256 };
if (require.main === module) main();
