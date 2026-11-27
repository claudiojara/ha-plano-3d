// Headless Chrome screenshots of the dev harness (mock hass, never real HA).
// Usage: pnpm dev  (in another shell)  then  pnpm shots [baseUrl]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://127.0.0.1:5178/";
const out = new URL("../shots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const executablePath =
  process.env.CHROME_PATH ??
  (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome");

const browser = await chromium.launch({ executablePath, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const errors = [];

async function session(name, viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector("ha-plano-3d-card")?.shadowRoot?.querySelector("canvas"));
  await page.waitForTimeout(800);
  const card = page.locator("ha-plano-3d-card");
  await card.screenshot({ path: `${out}${name}-1-overview.png` });
  // markers are hidden until the camera is close: Luces › "Mostrar en la vista" makes them all clickable
  await page.locator("ha-plano-3d-card .tb.lights").click();
  await page.locator("ha-plano-3d-card .menu .mi", { hasText: "Mostrar en la vista" }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500); // the view reframes back after the menu closes

  // raycast pick: tap the fixture just below its marker (not the marker button itself)
  const mk = await page.locator('ha-plano-3d-card .marker[data-entity="light.tv_backlight"]').boundingBox();
  const px = mk.x + mk.width / 2;
  const py = mk.y + mk.height / 2 + (opts.mobile ? 24 : 40);
  if (opts.mobile) await page.touchscreen.tap(px, py);
  else await page.mouse.click(px, py);
  await page.waitForTimeout(300);
  const picked = await page.locator("ha-plano-3d-card .panel h2").textContent().catch(() => null);
  console.log(name, "raycast pick ->", picked);
  if (picked !== "TV Backlight") errors.push(`${name}: raycast pick failed (${picked})`);
  await page.keyboard.press("Escape");

  // open the WLED bar panel via its marker (keyboard-accessible button)
  await page.locator('ha-plano-3d-card .marker[data-entity="light.tv_backlight"]').click();
  await page.waitForTimeout(400);
  await card.screenshot({ path: `${out}${name}-2-panel-tv_backlight.png` });

  // change brightness and color through the panel, then check the scene reacts
  const range = page.locator("ha-plano-3d-card .panel input[type=range]").first();
  await range.fill("30");
  await page.locator("ha-plano-3d-card .panel .sw").nth(3).click();
  await page.waitForTimeout(700);
  await card.screenshot({ path: `${out}${name}-3-after-change.png` });

  // Hue sconce: color temp + effects; Escape closes
  await page.keyboard.press("Escape");
  await page.locator('ha-plano-3d-card .marker[data-entity="light.tv_right"]').click();
  await page.waitForTimeout(400);
  await card.screenshot({ path: `${out}${name}-4-panel-hue.png` });
  await page.keyboard.press("Escape");

  // orbit: drag across the canvas
  const box = await page.locator("ha-plano-3d-card canvas").boundingBox();
  if (opts.mobile) {
    // real one-finger touch drag through the DevTools protocol
    const cdp = await ctx.newCDPSession(page);
    const x0 = box.x + box.width * 0.75;
    const y0 = box.y + box.height * 0.5;
    const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y0, id: 1 }] });
    await touch("touchStart", x0);
    for (let i = 1; i <= 15; i++) {
      await touch("touchMove", x0 - i * 12);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd", x0 - 180);
  } else {
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.42, { steps: 15 });
    await page.mouse.up();
  }
  await page.waitForTimeout(1200);
  await card.screenshot({ path: `${out}${name}-5-orbit.png` });

  // external change must update the scene live
  await page.evaluate(() => window.__mock.external("light.dining_ceiling", "off", { brightness: null, rgb_color: null }));
  await page.evaluate(() => window.__mock.external("light.cube_lamp", "on", { rgb_color: [255, 200, 120], brightness: 255 }));
  await page.locator("ha-plano-3d-card .recenter").click(); // only shown while the camera is away from home
  await page.waitForTimeout(900);
  await card.screenshot({ path: `${out}${name}-6-external-change.png` });

  // presence sensor panel (FP2 zones); Salón + Sillón occupied in the fixtures
  await page.locator('ha-plano-3d-card .marker[data-entity="sensor:0"]').click();
  await page.waitForTimeout(400);
  await card.screenshot({ path: `${out}${name}-7-sensor.png` });
  await page.keyboard.press("Escape");

  // WLED bar: the simulated effect must animate (two frames differ) and the panel says "simulado"
  await page.locator('ha-plano-3d-card .marker[data-entity="light.tv_backlight"]').click();
  await page.waitForTimeout(300);
  const hint = await page.locator("ha-plano-3d-card .panel .fxhint").textContent().catch(() => null);
  console.log(name, "fx hint ->", hint);
  if (!hint || !hint.includes("simulado")) errors.push(`${name}: missing simulated-effect hint`);
  const bar = await page.locator('ha-plano-3d-card .marker[data-entity="light.tv_backlight"]').boundingBox();
  const clip = { x: bar.x - 30, y: bar.y, width: 60, height: opts.mobile ? 90 : 110 };
  const shotA = await page.screenshot({ clip });
  await page.waitForTimeout(500);
  const a2 = await page.screenshot({ clip });
  if (Buffer.compare(shotA, a2) === 0) errors.push(`${name}: effect did not animate`);
  else console.log(name, "effect animates: yes");
  await card.screenshot({ path: `${out}${name}-8-effect.png` });
  await page.keyboard.press("Escape");

  // toolbar: Escenas menu (popover on desktop, bottom sheet on the phone); start Halloween · Terror
  await page.locator("ha-plano-3d-card .tb.scenes").click();
  await page.waitForTimeout(300);
  await page.locator("ha-plano-3d-card .mi", { hasText: "Terror" }).click();
  await page.waitForTimeout(400);
  await card.screenshot({ path: `${out}${name}-10-menu.png` });
  const running = await page.locator("ha-plano-3d-card .mi.running").allTextContents();
  console.log(name, "running ->", running.map((t) => t.replace(/\s+/g, " ").trim()));
  // «Detener» under En curso (Halloween stops with its stop_with script)
  await page.locator("ha-plano-3d-card .mi.stop").first().click();
  await page.keyboard.press("Escape");

  // starting player sheet: choose 4 players, start, wait for the result
  await page.locator("ha-plano-3d-card .tb.scenes").click();
  await page.locator("ha-plano-3d-card .mi", { hasText: "Elegir jugador inicial" }).click();
  await page.waitForTimeout(300);
  await page.locator('ha-plano-3d-card .step[aria-label="Menos jugadores"]').click();
  await card.screenshot({ path: `${out}${name}-12-sheet.png` });
  await page.locator("ha-plano-3d-card .sheet .start").click();
  await page.waitForFunction(() => document.querySelector("ha-plano-3d-card").shadowRoot.querySelector(".sheet .result"), null, { timeout: 15000 });
  await page.waitForTimeout(900);
  const winner = await page.locator("ha-plano-3d-card .sheet .result strong").textContent();
  console.log(name, "starting player ->", winner);
  await card.screenshot({ path: `${out}${name}-13-sheet-result.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(6000); // let the mock script finish

  // orbit toggle (Vista popover): the view keeps moving by itself
  await page.locator("ha-plano-3d-card .tb.view").click();
  await page.locator("ha-plano-3d-card .mi", { hasText: "Órbita automática" }).click();
  await page.keyboard.press("Escape");
  const o1 = await page.locator("ha-plano-3d-card canvas").screenshot();
  await page.waitForTimeout(800);
  const o2 = await page.locator("ha-plano-3d-card canvas").screenshot();
  if (Buffer.compare(o1, o2) === 0) errors.push(`${name}: orbit did not move`);
  else console.log(name, "orbit moves: yes");
  await card.screenshot({ path: `${out}${name}-11-orbit-auto.png` });

  const calls = await page.evaluate(() => window.__calls ?? []);
  console.log(name, "service calls:", JSON.stringify(calls));
  await ctx.close();
}

await session("desktop", { width: 1180, height: 760 });
await session("phone", { width: 390, height: 844 }, { mobile: true, dpr: 3 });
await browser.close();
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "no page errors");
console.log("screenshots in", out);
