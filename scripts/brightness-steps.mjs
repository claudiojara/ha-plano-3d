// Renders one light at several brightness levels in the harness and composes them side by side.
// Usage (with pnpm dev running): node scripts/brightness-steps.mjs <tag> [entity] [rgb]
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";

const tag = process.argv[2] ?? "now";
const entity = process.argv[3] ?? "light.cube_lamp";
const rgb = process.argv[4] ?? "255,177,110";
const steps = (process.env.STEPS ?? "10,30,60,100").split(",").map(Number);
const out = new URL("../shots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const executablePath = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({ executablePath, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
// other lights off so only the measured light contributes
const OTHERS = ["light.dining_wall", "light.floor_lamp", "light.dining_ceiling", "light.tv_right", "light.tv_left", "light.armchair_lamp", "light.tv_backlight", "light.cube_lamp"].filter((e) => e !== entity);
const others = OTHERS.map((e) => `&state=${e}:0`).join("");
const files = [];
for (const p of steps) {
  const b = Math.round((p / 100) * 255);
  await page.goto(`http://127.0.0.1:5178/?height=560&state=${entity}:${b}:${rgb}${others}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const m = await page.locator(`ha-plano-3d-card .marker[data-entity="${entity}"]`).boundingBox();
  const f = `${out}steps-${tag}-${p}.png`;
  await page.screenshot({ path: f, clip: { x: Math.max(0, m.x - 150), y: Math.max(0, m.y - 110), width: 300, height: 240 } });
  files.push([p, f]);
}
const html = `<body style="margin:0;background:#111;display:flex;flex-wrap:nowrap;align-items:flex-start;gap:6px;font:14px system-ui;color:#eee">${files
  .map(([p, f]) => `<figure style="margin:0;text-align:center"><img style="display:block;width:300px;height:240px" src="data:image/png;base64,${readFileSync(f).toString("base64")}"><figcaption>${p} %</figcaption></figure>`)
  .join("")}</body>`;
const comp = await browser.newPage({ viewport: { width: steps.length * 306, height: 268 } });
await comp.setContent(html);
await comp.waitForTimeout(300);
await comp.screenshot({ path: `${out}brightness-${tag}.png` });
console.log(`${out}brightness-${tag}.png`);
await browser.close();
