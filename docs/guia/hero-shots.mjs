// Screenshots for the guide (docs/guia/img/*.jpg), taken from the dev harness with its simulated hass: never real HA.
// Every shot uses the generic living room (?room=generic), so nothing of any real home ends up in the guide.
// Usage (repo root, with `pnpm dev` running): CHROME_PATH=<chromium> node docs/guia/hero-shots.mjs [baseUrl] [name…]
//   (with names, only those shots are taken)
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const base = (args[0]?.startsWith("http") ? args.shift() : "http://127.0.0.1:5178/").replace(/\/?$/, "/");
const only = new Set(args);
const out = join(dirname(fileURLToPath(import.meta.url)), "img");

// the clock starts at a set time (Santiago, like the harness's hass.config), so «hace N min», «Sol hoy» and
// «Repetir el día» don't depend on when the script runs
const NIGHT = "2026-11-14T21:10:00-03:00";
const DAY = "2026-11-14T10:40:00-03:00";

// plain names for the harness lights (what the guide shows)
const NAMES = {
  "light.tv_left": "Aplique izquierdo",
  "light.tv_right": "Aplique derecho",
  "light.armchair_lamp": "Lámpara de pie",
  "media_player.living_room_tv": "TV",
  "weather.forecast_home": "Home",
};
const K = (pct, kelvin) => ({ state: "on", brightness: Math.round((pct / 100) * 255), color_temp_kelvin: kelvin, color_mode: "color_temp", rgb_color: null, hs_color: null });
const RGB = (pct, rgb) => ({ state: "on", brightness: Math.round((pct / 100) * 255), rgb_color: rgb, color_mode: "rgb", hs_color: null, color_temp_kelvin: null });
const OFF = { state: "off", brightness: null, rgb_color: null, hs_color: null, color_temp_kelvin: null };
const WARM = { "light.tv_left": K(70, 2700), "light.tv_right": K(70, 2700), "light.armchair_lamp": K(85, 2400) };

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const failed = [];

/** Opens the harness, sets names and light states, runs `act`, saves `<name>.jpg`. */
async function shot(name, { query = "", viewport = { width: 1180, height: 700 }, dpr = 1.35, time = NIGHT, lights = WARM, act, target = "card", mobile = false, clock = true }) {
  if (only.size && !only.has(name)) return;
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, timezoneId: "America/Santiago", locale: "es-CL", isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  // everything «changed» 25 min before the shot, so the panels say «hace 25 min» (not the fixture's date)
  // (the clock keeps running: a frozen Date.now would leave fades and pulses running forever)
  if (clock) {
    await page.clock.install({ time: new Date(new Date(time).getTime() - 25 * 60000) });
    await page.clock.resume();
  }
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem("ha-plano-3d:ayuda-vista", "1");
    } catch {}
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(`${base}?room=generic${query}`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.querySelector("ha-plano-3d-card")?.shadowRoot?.querySelector("canvas"));
    await page.evaluate(
      ({ names, lights }) => {
        const m = window.__mock;
        for (const [id, n] of Object.entries(names)) {
          const s = m.hass.states[id];
          if (s) m.external(id, s.state, { friendly_name: n });
        }
        // a neutral input on the TV (no streaming brand on the 3D screen)
        m.external("media_player.living_room_tv", "on", { app_name: "HDMI 1", source: "HDMI 1" });
        for (const [id, { state, ...a }] of Object.entries(lights)) m.external(id, state, a);
        const fresh = /^(light|cover|binary_sensor|climate|fan|switch|input_boolean|sensor|media_player)\./;
        for (const [id, s] of Object.entries(m.hass.states)) {
          if (!fresh.test(id)) continue;
          m.external(id, "__", {});
          m.external(id, s.state, { ...s.attributes });
        }
        if (window.__editor) window.__editor.hass = m.hass;
        // the page chrome around the card (title, test buttons, call log) stays out of the pictures
        const st = document.createElement("style");
        st.textContent = "main > h1, .tools, #log { display: none !important }";
        document.head.appendChild(st);
      },
      { names: NAMES, lights },
    );
    if (clock) await page.clock.fastForward(25 * 60000);
    await page.waitForTimeout(1800); // the «changed from outside» pulse and the fades are over
    const card = page.locator("ha-plano-3d-card");
    const ctxObj = { page, card, mi: (text) => card.locator(".mi", { hasText: text }).first() };
    const clip = act ? await act(ctxObj) : undefined;
    await page.waitForTimeout(600);
    const opts = { path: join(out, `${name}.jpg`), type: "jpeg", quality: 80 };
    if (target === "main") await page.locator("main").screenshot(opts);
    else if (target === "page") await page.screenshot(opts);
    else if (clip) await page.screenshot({ ...opts, clip });
    // (a clip of the page, not the element: with rain on the glass the scene keeps drawing and an element shot
    // can time out waiting for a quiet frame)
    else await page.screenshot({ ...opts, clip: await card.boundingBox(), timeout: 60000 });
    console.log("shot", name, errors.length ? `(page errors: ${errors.join("; ")})` : "");
  } catch (e) {
    failed.push(`${name}: ${e.message.split("\n")[0]}`);
    console.log("FAILED", name, e.message.split("\n")[0]);
  }
  await ctx.close();
}

const showMarkers = async ({ page, card, mi }) => {
  await card.locator(".tb.lights").click();
  await mi("Mostrar en la vista").click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
};
const openMenu = async ({ page, card }, kind) => {
  await card.locator(`.tb.${kind}`).click();
  await page.waitForTimeout(500);
};
const hideOverlays = async ({ page }) => {
  // only the 3D canvas stays (no bar, hints, markers or readings)
  await page.evaluate(() => {
    const root = document.querySelector("ha-plano-3d-card").shadowRoot;
    const st = document.createElement("style");
    st.textContent = "*:not(canvas):not(:has(canvas)) { visibility: hidden !important } canvas { visibility: visible !important }";
    root.appendChild(st);
  });
};
const big = { width: 1200, height: 900 };

// ---- covers: the generic room, warm and late at night (no overlays)
await shot("hero-calido", { query: "&devices=1&height=860", viewport: big, dpr: 1.4, act: hideOverlays });
await shot("hero-noche", {
  query: "&height=860",
  viewport: big,
  dpr: 1.2,
  lights: { "light.tv_left": K(40, 2200), "light.tv_right": OFF, "light.armchair_lamp": RGB(55, [255, 120, 40]) },
  act: hideOverlays,
});

// ---- the card with a lamp's panel next to it, right after a change (Deshacer + Apagar en…)
await shot("panel-luz", {
  query: "&timer=1&height=720",
  viewport: { width: 1180, height: 820 },
  act: async (c) => {
    await showMarkers(c);
    await c.card.locator('.marker[data-entity="light.armchair_lamp"]').click();
    await c.page.waitForTimeout(500);
    await c.card.locator(".panel input[type=range]").first().fill("65");
    await c.page.waitForTimeout(900);
  },
});

// ---- the three menus
await shot("menu-escenas", { query: "&area=salon&height=600", act: (c) => openMenu(c, "scenes") });
await shot("menu-dispositivos", { query: "&devices=1&height=600", act: (c) => openMenu(c, "lights") });
await shot("menu-vista", { query: "&devices=1&height=720", viewport: { width: 1180, height: 820 }, act: (c) => openMenu(c, "view") });

// ---- the phone: bottom bar and sheet
await shot("telefono", {
  query: "&devices=1",
  viewport: { width: 390, height: 760 },
  dpr: 2,
  mobile: true,
  act: async (c) => {
    await c.card.locator(".tb.lights").click();
    await c.page.waitForTimeout(700);
  },
});

// ---- gestures: dragging up on a lamp changes its brightness
await shot("gesto-brillo", {
  query: "&height=600",
  clock: false, // (with the installed clock the hold timer wins and the drag opens the panel instead)
  act: async (c) => {
    await showMarkers(c);
    const mk = await c.card.locator('.marker[data-entity="light.armchair_lamp"]').boundingBox();
    const x = mk.x + mk.width / 2;
    const y = mk.y + mk.height / 2 + 40;
    await c.page.mouse.move(x, y);
    await c.page.mouse.down();
    await c.page.mouse.move(x, y + 45, { steps: 12 });
    await c.page.waitForTimeout(500);
    // the shot is taken while the button is still held
  },
});

// ---- several lamps at once
await shot("varias", {
  query: "&height=600",
  act: async (c) => {
    await openMenu(c, "lights");
    await c.mi("Seleccionar varias").click();
    await c.page.waitForTimeout(500);
    await c.card.locator('.marker[data-entity="light.tv_left"]').click();
    await c.card.locator('.marker[data-entity="light.tv_right"]').click();
    await c.page.waitForTimeout(600);
  },
});

// ---- devices by day: the window's «Sol hoy» panel, the blind and the sun patch
await shot("ventana-sol", {
  query: "&devices=1&sun=day&weather=sunny&height=600",
  time: DAY,
  lights: { "light.tv_left": OFF, "light.tv_right": OFF, "light.armchair_lamp": OFF },
  act: async (c) => {
    await showMarkers(c);
    await c.card.locator('.marker[data-entity="binary_sensor.ventana_sala"]').click();
    await c.page.waitForTimeout(1200);
  },
});

// ---- styles and the top view
await shot("estilo-plano", {
  query: "&devices=1&height=600",
  act: async (c) => {
    await openMenu(c, "view");
    await c.card.getByText("Plano técnico", { exact: true }).click();
    await c.page.keyboard.press("Escape");
  },
});
await shot("vista-arriba", {
  query: "&devices=1&height=600",
  act: async (c) => {
    await openMenu(c, "view");
    await c.card.getByText("Desde arriba", { exact: true }).click();
    await c.page.keyboard.press("Escape");
    await c.page.waitForTimeout(1200);
  },
});

// ---- information: open window while it rains, power and temperature
await shot("aviso-lluvia", {
  query: "&devices=1&weather=rainy&window=open&height=600",
  act: async (c) => {
    await showMarkers(c);
    await c.card.locator('.marker[data-entity="binary_sensor.ventana_sala"]').click();
    await c.page.waitForTimeout(900);
  },
});
await shot("consumo-temperatura", {
  query: "&devices=1&power=1&temps=3&height=600",
  act: async (c) => {
    await openMenu(c, "view");
    await c.mi("Consumo").click();
    await c.mi("Temperatura").click();
    await c.page.keyboard.press("Escape");
    await c.page.waitForTimeout(800);
  },
});
await shot("repetir-dia", {
  query: "&devices=1&height=600",
  act: async (c) => {
    await openMenu(c, "view");
    await c.mi("Repetir el día").click();
    await c.page.waitForFunction(() => /Repitiendo/.test(document.querySelector("ha-plano-3d-card").shadowRoot.textContent), null, { timeout: 15000 });
    // the slider counts minutes from 24 h ago: 1335 is 22 h 15 min later, this evening around 19:30
    await c.card.getByLabel("Hora del día que se repite").fill("1335");
    await c.page.waitForTimeout(1200);
  },
});
await shot("lectura-historial", {
  query: "&temps=1&height=600",
  act: async (c) => {
    await c.card.locator(".reading").first().click();
    await c.page.waitForTimeout(1200);
  },
});

// ---- the visual editor (the harness shows its simple fields; Home Assistant shows its own)
const editorView = { width: 1120, height: 900 };
await shot("editor", { query: "&editor=1&height=560", viewport: editorView, dpr: 1.4, target: "main", act: async (c) => {
  await c.page.waitForFunction(() => window.__editor?.shadowRoot?.querySelector("ha-expansion-panel, details"), null, { timeout: 15000 });
  await c.page.evaluate(() => (window.__editor.hass = window.__mock.hass));
} });
await shot("editor-ubicar", { query: "&editor=1&height=560", viewport: editorView, dpr: 1.4, target: "main", act: async (c) => {
  await c.page.waitForFunction(() => window.__editor?.shadowRoot?.querySelector("ha-expansion-panel, details"), null, { timeout: 15000 });
  await c.page.evaluate(() => (window.__editor.hass = window.__mock.hass));
  await c.page.locator("#editor button", { hasText: "Ubicar" }).nth(2).click();
  await c.page.waitForTimeout(800);
} });
await shot("editor-mi-habitacion", { query: "&editor=1&height=560", viewport: editorView, dpr: 1.4, target: "main", act: async (c) => {
  await c.page.waitForFunction(() => window.__editor?.shadowRoot?.querySelector("ha-expansion-panel, details"), null, { timeout: 15000 });
  await c.page.evaluate(() => (window.__editor.hass = window.__mock.hass));
  await c.page.locator('#editor select[name="room_choice"]').selectOption("custom");
  await c.page.waitForTimeout(1500);
} });

await browser.close();
if (failed.length) {
  console.log(`FAILED:\n${failed.join("\n")}`);
  process.exitCode = 1;
}
