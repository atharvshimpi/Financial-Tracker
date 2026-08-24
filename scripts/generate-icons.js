/**
 * Generates all app icon and splash assets.
 * Run once with: npm run generate-icons
 * Then rebuild with EAS for the icons to take effect on device.
 *
 * Design: trending-up arrow (matches the onboarding screen header icon).
 * Colors: brand green #15803d background, white icon.
 */

const path = require("path");
const Jimp = require("jimp");

const ASSETS = path.join(__dirname, "..", "assets", "images");
const SIZE = 1024;

const BRAND_GREEN = Jimp.rgbaToInt(21, 128, 61, 255);
const TRANSPARENT = 0x00000000;

// ── Drawing helpers ───────────────────────────────────────────────────────────

function fillCircle(img, cx, cy, radius, r, g, b, a = 255) {
  cx = Math.round(cx);
  cy = Math.round(cy);
  radius = Math.round(radius);
  const x0 = Math.max(0, cx - radius);
  const y0 = Math.max(0, cy - radius);
  const w  = Math.min(SIZE, cx + radius + 1) - x0;
  const h  = Math.min(SIZE, cy + radius + 1) - y0;
  const r2 = radius * radius;
  img.scan(x0, y0, w, h, function (px, py, idx) {
    const dx = px - cx, dy = py - cy;
    if (dx * dx + dy * dy <= r2) {
      this.bitmap.data[idx]     = r;
      this.bitmap.data[idx + 1] = g;
      this.bitmap.data[idx + 2] = b;
      this.bitmap.data[idx + 3] = a;
    }
  });
}

// Draws a thick line by stamping a filled circle at every pixel along Bresenham's path.
function drawThickLine(img, x1, y1, x2, y2, thickness, r, g, b, a = 255) {
  x1 = Math.round(x1); y1 = Math.round(y1);
  x2 = Math.round(x2); y2 = Math.round(y2);
  const half = Math.round(thickness / 2);

  const dx = Math.abs(x2 - x1), sx = x1 < x2 ? 1 : -1;
  const dy = Math.abs(y2 - y1), sy = y1 < y2 ? 1 : -1;
  let err = dx - dy;
  let cx = x1, cy = y1;

  // Stamp every ~half pixels to avoid gaps on shallow lines
  const step = Math.max(1, Math.floor(half / 2));
  let dist = 0;

  while (true) {
    if (dist % step === 0) fillCircle(img, cx, cy, half, r, g, b, a);
    if (cx === x2 && cy === y2) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; cx += sx; }
    if (e2 <  dx) { err += dx; cy += sy; }
    dist++;
  }
  // Always stamp the endpoint
  fillCircle(img, x2, y2, half, r, g, b, a);
}

// Draws an open arrowhead (two wing lines) at point (tx, ty),
// coming from direction (fx, fy) → (tx, ty).
function drawArrowhead(img, fx, fy, tx, ty, wingLen, thickness, r, g, b, a = 255) {
  const dx = tx - fx, dy = ty - fy;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return;
  const ux = dx / len, uy = dy / len;

  // Wing angle: 145° back from the forward direction (opens to ~70°)
  const angle = (145 * Math.PI) / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);

  // Rotate forward unit vector by ±angle
  const w1x = ux * cos - uy * sin;
  const w1y = ux * sin + uy * cos;
  const w2x = ux * cos + uy * (-sin);
  const w2y = ux * (-sin) + uy * cos; // same as ux*sin + uy*cos but mirrored

  // Actually compute both wings correctly
  const wing1x = Math.round(tx + w1x * wingLen);
  const wing1y = Math.round(ty + w1y * wingLen);

  // Mirror: rotate by -angle
  const cos2 = Math.cos(-angle), sin2 = Math.sin(-angle);
  const w3x = ux * cos2 - uy * sin2;
  const w3y = ux * sin2 + uy * cos2;
  const wing2x = Math.round(tx + w3x * wingLen);
  const wing2y = Math.round(ty + w3y * wingLen);

  drawThickLine(img, tx, ty, wing1x, wing1y, thickness, r, g, b, a);
  drawThickLine(img, tx, ty, wing2x, wing2y, thickness, r, g, b, a);
}

/**
 * Draws the trending-up icon centered in the 1024×1024 canvas.
 *
 * Shape: polyline (230,745)→(415,500)→(560,615)→(760,285) + open arrowhead at end.
 * All points sit within radius ~310 from center — well inside the adaptive safe zone.
 */
function drawTrendingUp(img, r, g, b, a = 255) {
  const THICKNESS = 56;
  const ARROW_LEN = 148;

  // Polyline segments
  const pts = [
    [230, 745],
    [415, 500],
    [560, 615],
    [760, 285],
  ];

  for (let i = 0; i < pts.length - 1; i++) {
    drawThickLine(img, pts[i][0], pts[i][1], pts[i+1][0], pts[i+1][1], THICKNESS, r, g, b, a);
  }

  // Arrowhead at the final point, coming from the second-to-last point
  const [fx, fy] = pts[pts.length - 2];
  const [tx, ty] = pts[pts.length - 1];
  drawArrowhead(img, fx, fy, tx, ty, ARROW_LEN, THICKNESS, r, g, b, a);
}

// ── Asset generation ──────────────────────────────────────────────────────────

async function main() {
  console.log("Generating app icons…\n");

  // 1. Adaptive icon foreground — white icon on transparent
  const fg = await Jimp.create(SIZE, SIZE, TRANSPARENT);
  drawTrendingUp(fg, 255, 255, 255);
  await fg.writeAsync(path.join(ASSETS, "android-icon-foreground.png"));
  console.log("✓  android-icon-foreground.png");

  // 2. Adaptive icon background — solid brand green
  const bg = await Jimp.create(SIZE, SIZE, BRAND_GREEN);
  await bg.writeAsync(path.join(ASSETS, "android-icon-background.png"));
  console.log("✓  android-icon-background.png");

  // 3. Monochrome icon — white icon on transparent (Android themed icons)
  const mono = await Jimp.create(SIZE, SIZE, TRANSPARENT);
  drawTrendingUp(mono, 255, 255, 255);
  await mono.writeAsync(path.join(ASSETS, "android-icon-monochrome.png"));
  console.log("✓  android-icon-monochrome.png");

  // 4. Splash icon — white icon on transparent (shown over green splash bg)
  const splash = await Jimp.create(SIZE, SIZE, TRANSPARENT);
  drawTrendingUp(splash, 255, 255, 255);
  await splash.writeAsync(path.join(ASSETS, "splash-icon.png"));
  console.log("✓  splash-icon.png");

  // 5. General icon — green bg + white icon (iOS / web fallback)
  const icon = await Jimp.create(SIZE, SIZE, BRAND_GREEN);
  drawTrendingUp(icon, 255, 255, 255);
  await icon.writeAsync(path.join(ASSETS, "icon.png"));
  console.log("✓  icon.png");

  console.log("\nDone. Run `eas build --profile development --platform android` to apply.");
}

main().catch((err) => {
  console.error("Icon generation failed:", err.message);
  process.exit(1);
});
