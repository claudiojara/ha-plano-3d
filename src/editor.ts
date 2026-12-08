/**
 * <ha-plano-3d-card-editor>: the card's visual editor, in folding sections (HA's ha-expansion-panel, or
 * <details> where it is not loaded): Habitación (the generic one, or one's own written in YAML), Luces (one
 * row per light: name, type and "Ubicar" — tap the preview where it is —, expanding to its fields), TV,
 * Sensores (what YAML has), Escenas (an HA area's scenes, or an explicit list), Menús (`menu:` and
 * `tap_action:`) and Opciones. Uses Home Assistant's ha-form when it can be loaded, plain inputs otherwise
 * (dev harness). It edits the raw config and leaves every other key (presence, readings, the action keys it
 * has no field for…) as written.
 */
import { VIEW_MODES } from "./top-view";
import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { IMPORT_KINDS, areaCandidates, importArea, overflow, type AreaCandidate } from "./area-import";
import {
  addAction,
  addLight,
  areaName,
  automatic,
  detectedScenes,
  editorActions,
  editorArea,
  editorLights,
  lightKindOptions,
  moveAction,
  personalize,
  removeAction,
  editorMenu,
  removeLight,
  roomChoice,
  sensorCounts,
  setLightTapAction,
  setMenuPart,
  setPanelPosition,
  setTapAction,
  roomChoices,
  roomOf,
  serviceRows,
  setArea,
  setRoomChoice,
  updateAction,
  updateLight,
  type ActionPatch,
  type RawConfig,
  type RoomChoice,
  outsideFields,
  setOutside,
  addDevice,
  devicesError,
  addVirtualCover,
  editorDevices,
  placementOf,
  placementOptions,
  removeDevice,
  updateDevice,
  funFields,
  setFun,
  setStyleField,
  setViewModeField,
  styleField,
  viewModeField,
  setTimerScript,
  timerFields,
} from "./editor-model";
import { STYLES } from "./blueprint";
import { SEASONS } from "./season";
import { DEVICE_KEYS, DEVICE_KEY_LIST, type DeviceKey } from "./devices";
import { langOf, translator, type Key, type T } from "./i18n";
import { PLACE_CANCEL_EVENT, PLACE_EVENT, PLACED_EVENT, type PlacedDetail, type PlaceRequest } from "./placement";
import { resolveRoom, roomSupports } from "./room-config";
import { MENU_KEYS, type MenuKey, type TapAction } from "./menu-config";
import type { Hass, LightConfig, RoomPosition } from "./types";

interface FieldSchema {
  name: string;
  selector: Record<string, unknown>;
  required?: boolean;
}

/** Field name -> label key. */
const LABELS: Record<string, Key> = {
  room_choice: "editor.room",
  room: "editor.room_yaml",
  entity: "editor.light",
  kind: "editor.kind",
  x: "editor.x",
  y: "editor.y",
  z: "editor.z",
  add: "editor.add_light",
  tv: "editor.tv_entity",
  title: "editor.title",
  height: "editor.height",
  area: "editor.area",
  target: "editor.target",
  name: "editor.name",
  icon: "editor.icon",
  section: "editor.section",
  transition: "editor.transition",
  add_action: "editor.add_scene",
  camera: "editor.camera",
  tv_lights: "editor.tv_lights",
  tap_action: "editor.tap_action",
  panel_position: "editor.panel_position",
  light_tap_action: "editor.light_tap_action",
  weather: "editor.weather",
  sun_on: "editor.sun_on",
  sun_orientation: "editor.sun_orientation",
  device_entity: "editor.device_entity",
  virtual_name: "editor.virtual_name",
  place: "editor.placement",
  style: "editor.style",
  type: "editor.unit",
  device_tap: "editor.device_tap",
  switch_style: "editor.switch_style",
  opening_style: "editor.opening_style",
  open_amount: "editor.open_amount",
  fun: "editor.fun",
  residents: "editor.residents",
  roulette: "editor.roulette",
  seasonal: "editor.seasonal",
  card_style: "editor.card_style",
  view_mode: "editor.view_mode",
  timer_script: "editor.timer_script",
  ...(Object.fromEntries(DEVICE_KEY_LIST.map((k) => [`add_${k}`, `editor.add_${k}`])) as Record<string, Key>),
  ...(Object.fromEntries(MENU_KEYS.map((k) => [`menu_${k}`, `editor.menu_${k}`])) as Record<string, Key>),
};

/** The editor's folding sections, in order. */
type SectionId = "room" | "lights" | "tv" | "devices" | "sensors" | "scenes" | "menus" | "options";

const SCENE_DOMAINS = ["scene", "script"];

/** Makes sure HA's ha-form is defined: asking the card helpers for an entities card's editor pulls it in. */
async function ensureHaForm(timeoutMs = 4000): Promise<boolean> {
  if (customElements.get("ha-form")) return true;
  const w = window as Window & { loadCardHelpers?: () => Promise<{ createCardElement?: (c: object) => Promise<HTMLElement> | HTMLElement }> };
  // outside Home Assistant (the dev page, the demo) no ha-form will come: plain inputs right away
  if (!w.loadCardHelpers) return false;
  void (async () => {
    const helpers = await w.loadCardHelpers?.();
    const card = await helpers?.createCardElement?.({ type: "entities", entities: [] });
    await (card?.constructor as { getConfigElement?: () => Promise<unknown> } | undefined)?.getConfigElement?.();
  })().catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ok = await Promise.race([
    customElements.whenDefined("ha-form").then(() => true),
    new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), timeoutMs))),
  ]);
  clearTimeout(timer);
  return ok;
}

const nonce = () => Math.random().toString(36).slice(2, 10);

const round2 = (v: number) => Math.round(v * 100) / 100;

export class SalonCardEditor extends LitElement {
  static properties = {
    _raw: { state: true },
    _form: { state: true },
    _placing: { state: true },
    _roomError: { state: true },
    _open: { state: true },
    _lightOpen: { state: true },
    _panels: { state: true },
    _pick: { state: true },
    _imported: { state: true },
    _queue: { state: true },
  };

  declare _raw: RawConfig;
  declare _form: "loading" | "ready" | "fallback";
  declare _placing?: number;
  declare _roomError?: string;
  /** which sections are unfolded (kept across hass updates, which re-render the editor) */
  declare _open: Partial<Record<SectionId, boolean>>;
  /** the light row unfolded to its fields (one at a time) */
  declare _lightOpen?: number;
  /** HA's ha-expansion-panel is defined (else <details>) */
  declare _panels: boolean;
  /** «Traer lo de un área»: ticks the user changed (entity → ticked), over each row's default */
  declare _pick: Record<string, boolean>;
  /** what the last import added (the editor then offers to place its lights one by one) */
  declare _imported?: { n: number; area: string; lights: number[]; devices: boolean };
  /** «Ubicar las luces una por una»: the lights still to place, and how many there were */
  declare _queue?: { left: number[]; total: number };
  private _hass?: Hass;
  private readonly placeNonce = nonce();

  constructor() {
    super();
    this._raw = {};
    this._form = "loading";
    this._open = { room: true, lights: true };
    this._panels = !!customElements.get("ha-expansion-panel");
    this._pick = {};
  }

  setConfig(config: RawConfig) {
    this._raw = { ...config };
  }

  set hass(hass: Hass) {
    this._hass = hass;
    this.requestUpdate();
  }

  get hass(): Hass | undefined {
    return this._hass;
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener(PLACED_EVENT, this.onPlaced);
    window.addEventListener(PLACE_CANCEL_EVENT, this.onPlaceCancel);
    if (this._form === "loading") void ensureHaForm().then((ok) => (this._form = ok ? "ready" : "fallback"));
    // HA loads ha-expansion-panel lazily (the hidden expandable ha-form in render() pulls it in)
    if (!this._panels) void customElements.whenDefined("ha-expansion-panel").then(() => (this._panels = true));
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener(PLACED_EVENT, this.onPlaced);
    window.removeEventListener(PLACE_CANCEL_EVENT, this.onPlaceCancel);
    if (this._placing !== undefined) this.stopPlacing();
  }

  private emit(raw: RawConfig) {
    this._raw = raw;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: raw }, bubbles: true, composed: true }));
  }

  // ---------- "Ubicar" ----------

  private startPlacing(index: number, light: LightConfig) {
    this._placing = index;
    const req: PlaceRequest = { nonce: this.placeNonce, index, kind: light.kind, name: this.nameOf(light.entity) };
    window.dispatchEvent(new CustomEvent(PLACE_EVENT, { detail: req }));
  }

  private stopPlacing() {
    this._placing = undefined;
    this._queue = undefined;
    window.dispatchEvent(new CustomEvent(PLACE_EVENT, { detail: null }));
  }

  private onPlaced = (e: Event) => {
    const d = (e as CustomEvent<PlacedDetail>).detail;
    if (!d || d.nonce !== this.placeNonce) return;
    this._placing = undefined;
    this.emit(updateLight(this._raw, d.index, { position: d.position }));
    this.placeNext();
  };

  private onPlaceCancel = (e: Event) => {
    if ((e as CustomEvent<{ nonce: string }>).detail?.nonce === this.placeNonce) {
      this._placing = undefined;
      this._queue = undefined;
    }
  };

  /** «Ubicar las luces una por una»: starts on the next light of the queue (the queue ends after the last one). */
  private placeNext() {
    const q = this._queue;
    const lights = editorLights(this._raw);
    if (!q) return;
    const left = q.left.filter((i) => i < lights.length);
    const next = left.shift();
    if (next === undefined) {
      if (this._placing !== undefined) this.stopPlacing();
      this._queue = undefined;
      return;
    }
    this._queue = { left, total: q.total };
    this.startPlacing(next, lights[next]);
  }

  private placeAll(indexes: number[]) {
    if (!indexes.length) return;
    this._queue = { left: [...indexes], total: indexes.length };
    this._imported = undefined;
    this.placeNext();
  }

  // ---------- fields ----------

  /** Texts in Home Assistant's language. */
  private get t(): T {
    return translator(langOf(this._hass));
  }

  private label(name: string): string {
    const k = LABELS[name];
    return k ? this.t(k) : name;
  }

  private nameOf(entity: string): string {
    return (this._hass?.states[entity]?.attributes.friendly_name as string | undefined) ?? entity;
  }

  /** One small form: ha-form when available, plain inputs otherwise. */
  private form(schema: FieldSchema[], data: Record<string, unknown>, onChange: (value: Record<string, unknown>) => void, grid = false): TemplateResult {
    if (this._form === "ready") {
      return html`<ha-form
        .hass=${this._hass}
        .data=${data}
        .schema=${grid ? [{ type: "grid", name: "", column_min_width: "70px", schema }] : schema}
        .computeLabel=${(s: FieldSchema) => this.label(s.name)}
        @value-changed=${(e: CustomEvent<{ value: Record<string, unknown> }>) => {
          e.stopPropagation();
          onChange(e.detail.value);
        }}
      ></ha-form>`;
    }
    return html`<div class="fallback ${grid ? "grid" : ""}">${schema.map((f) => this.fallbackField(f, data, onChange))}</div>`;
  }

  private fallbackField(f: FieldSchema, data: Record<string, unknown>, onChange: (v: Record<string, unknown>) => void): TemplateResult {
    const set = (value: unknown) => onChange({ ...data, [f.name]: value });
    const label = this.label(f.name);
    const sel = f.selector;
    if (sel.boolean) {
      return html`<label class="check"
        ><input type="checkbox" name=${f.name} .checked=${live(!!data[f.name])} @change=${(e: Event) => set((e.target as HTMLInputElement).checked)} /> ${label}</label
      >`;
    }
    if ((sel.entity as { multiple?: boolean } | undefined)?.multiple) {
      // several entities: a comma-separated list
      const v = data[f.name];
      return html`<label
        >${label}
        <input
          name=${f.name}
          .value=${live(Array.isArray(v) ? v.join(", ") : "")}
          @change=${(e: Event) => {
            const ids = (e.target as HTMLInputElement).value.split(/[\s,]+/).filter(Boolean);
            set(ids.length ? ids : undefined);
          }}
      /></label>`;
    }
    if (sel.select) {
      const options = (sel.select as { options: { value: string; label: string }[] }).options;
      return html`<label
        >${label}
        <select name=${f.name} @change=${(e: Event) => set((e.target as HTMLSelectElement).value)}>
          ${options.map((o) => html`<option .value=${o.value} ?selected=${o.value === data[f.name]}>${o.label}</option>`)}
        </select></label
      >`;
    }
    if (sel.number) {
      const n = sel.number as { min?: number; max?: number; step?: number };
      return html`<label
        >${label}
        <input
          type="number"
          name=${f.name}
          min=${n.min ?? ""}
          max=${n.max ?? ""}
          step=${n.step ?? "any"}
          .value=${data[f.name] === undefined ? "" : String(data[f.name])}
          @change=${(e: Event) => {
            const v = (e.target as HTMLInputElement).value;
            set(v === "" ? undefined : Number(v));
          }}
      /></label>`;
    }
    if (sel.object) {
      return html`<label
        >${label} (JSON)
        <textarea name=${f.name} rows="10" .value=${JSON.stringify(data[f.name] ?? {}, null, 1)} @change=${(e: Event) => {
          try {
            set(JSON.parse((e.target as HTMLTextAreaElement).value));
          } catch {
            this._roomError = this.t("editor.bad_json");
          }
        }}></textarea>
      </label>`;
    }
    if (sel.area) {
      const areas = Object.values(this._hass?.areas ?? {}).sort((a, b) => a.name.localeCompare(b.name, langOf(this._hass)));
      return html`<label
        >${label}
        <select name=${f.name} @change=${(e: Event) => set((e.target as HTMLSelectElement).value || undefined)}>
          <option value="" ?selected=${!data[f.name]}>${this.t("editor.none")}</option>
          ${areas.map((a) => html`<option .value=${a.area_id} ?selected=${a.area_id === data[f.name]}>${a.name}</option>`)}
        </select></label
      >`;
    }
    // entity and text: a text input (entity ids suggested from hass.states)
    const d = (sel.entity as { domain?: string | string[] } | undefined)?.domain;
    const domains = d === undefined ? [] : Array.isArray(d) ? d : [d];
    const list = domains.length ? `ids-${domains.join("-")}` : undefined;
    const ids = Object.keys(this._hass?.states ?? {}).filter((id) => domains.includes(id.split(".")[0]));
    return html`<label
      >${label}
      <input
        name=${f.name}
        list=${list ?? nothing}
        .value=${live((data[f.name] as string | undefined) ?? "")}
        @change=${(e: Event) => set((e.target as HTMLInputElement).value || undefined)}
      />
      ${list ? html`<datalist id=${list}>${ids.map((id) => html`<option value=${id}></option>`)}</datalist>` : nothing}
    </label>`;
  }

  // ---------- sections ----------

  private renderRoom(): TemplateResult {
    const choice = roomChoice(this._raw);
    const roomForm = this.form(
      [{ name: "room_choice", selector: { select: { mode: "dropdown", options: roomChoices(this.t) } } }],
      { room_choice: choice },
      (v) => this.emit(setRoomChoice(this._raw, v.room_choice as RoomChoice)),
    );
    let custom: TemplateResult | typeof nothing = nothing;
    if (choice === "custom") {
      let error: string | undefined = this._roomError;
      try {
        resolveRoom(this._raw.room);
      } catch (e) {
        error = (e as Error).message;
      }
      custom = html`${this.form([{ name: "room", selector: { object: {} } }], { room: this._raw.room }, (v) => {
          this._roomError = undefined;
          this.emit({ ...this._raw, room: v.room });
        })}
        ${error ? html`<p class="error">${error}</p>` : html`<p class="help">${this.t("editor.room_help")}</p>`}`;
    }
    return html`${roomForm} ${custom} ${this.renderAreaImport()}`;
  }

  /**
   * «Traer lo de un área»: the area picker (the same `area` the Escenas menu uses) and a checklist of what that area
   * has that the card does not draw yet, by kind; «Agregar N» adds the ticked ones (lights spread around the room,
   * covers and sensors on free windows and doors), then the editor offers to place the new lights one by one.
   */
  private renderAreaImport(): TemplateResult {
    const t = this.t;
    const area = editorArea(this._raw);
    const room = roomOf(this._raw);
    const areaForm = this.form([{ name: "area", selector: { area: {} } }], { area }, (v) => {
      this._pick = {};
      this._imported = undefined;
      this.emit(setArea(this._raw, (v.area as string | undefined) || undefined));
    });
    const done = this._imported
      ? html`<div class="imported" role="status">
          <p><b>${t("editor.import_done", { n: this._imported.n, area: this._imported.area })}</b></p>
          ${this._imported.lights.length
            ? html`<p class="help">${t("editor.import_lights")}</p>
                <div class="row-actions"><button class="btn" @click=${() => this.placeAll(this._imported!.lights)}>${t("editor.place_all")}</button></div>`
            : nothing}
          ${this._imported.devices ? html`<p class="help">${t("editor.import_devices")}</p>` : nothing}
        </div>`
      : nothing;
    if (!area) return html`<h3 class="ihead">${t("editor.import_title")}</h3><p class="help">${t("editor.import_help")}</p>${areaForm}`;
    const label = areaName(this._hass, area);
    const list = areaCandidates(this._raw, area, this._hass, room, langOf(this._hass));
    const wanted = (c: AreaCandidate) => this._pick[c.entity] ?? c.checked;
    // what the ticked ones leave without a window or door (unticking one frees its place)
    const over = overflow(list.filter(wanted), this._raw, room);
    const picked = list.filter((c) => wanted(c) && !over.has(c.entity));
    const noteOf = (c: AreaCandidate) => over.get(c.entity) ?? (c.note === "no_window" || c.note === "no_door" ? undefined : c.note);
    const setMany = (rows: AreaCandidate[], on: boolean) => {
      const next = { ...this._pick };
      for (const c of rows) next[c.entity] = on;
      this._pick = next;
    };
    const groups = IMPORT_KINDS.map((kind) => {
      const rows = list.filter((c) => c.kind === kind);
      if (!rows.length) return nothing;
      const on = rows.filter(wanted).length;
      const all = on === rows.length;
      return html`<fieldset class="pick">
        <legend>
          <span>${t(`import.${kind}` as Key)} <small>· ${on}/${rows.length}</small></span>
          ${rows.length > 1 ? html`<button type="button" class="linkish" @click=${() => setMany(rows, !all)}>${t(all ? "import.none" : "import.all")}</button>` : nothing}
        </legend>
        ${rows.map((c) => {
          const note = noteOf(c);
          const blocked = over.has(c.entity);
          return html`<label class="check ${blocked ? "blocked" : ""}"
            ><input
              type="checkbox"
              .checked=${live(wanted(c))}
              @change=${(e: Event) => (this._pick = { ...this._pick, [c.entity]: (e.target as HTMLInputElement).checked })}
            />
            <span class="what"
              ><span class="nm">${c.name}</span>${c.light || note
                ? html`<small>${c.light ? t(`kind.${c.light}` as Key) : ""}${c.light && note ? " · " : ""}${note ? t(`import.note_${note}` as Key) : ""}</small>`
                : nothing}</span
            ></label
          >`;
        })}
      </fieldset>`;
    });
    const add = () => {
      const r = importArea(this._raw, area, label, picked, room);
      const n = Object.values(r.added).reduce((a, b) => a + (b ?? 0), 0);
      this._pick = {};
      this._imported = { n, area: label, lights: r.newLights, devices: !!(r.added.covers || r.added.openings || r.added.climate || r.added.switches) };
      this._open = { ...this._open, lights: true };
      this.emit(r.raw);
    };
    return html`<h3 class="ihead">${t("editor.import_title")}</h3>
      <p class="help">${t("editor.import_help")}</p>
      ${areaForm} ${done}
      ${list.length
        ? html`${groups}
            <div class="import-bar"><button class="btn" ?disabled=${!picked.length} @click=${add}>${t("editor.import_add", { n: picked.length })}</button></div>`
        : this._imported
          ? nothing
          : html`<p class="help">${t("editor.import_none", { area: label })}</p>`}`;
  }

  /**
   * Luces: one row per light (name, type, «Ubicar»); tapping the row unfolds its fields (entity, type, what a
   * tap does, position, Quitar). «Ubicar» stays outside the row's button, so it never folds or unfolds it.
   */
  private renderLights(): TemplateResult {
    const room = roomOf(this._raw);
    const lights = editorLights(this._raw);
    const kinds = lightKindOptions(this.t);
    const pos = (axis: "x" | "y" | "z", max: number): FieldSchema => ({ name: axis, selector: { number: { min: 0, max, step: 0.01, mode: "box", unit_of_measurement: "m" } } });
    const tapOptions = [
      { value: "default", label: this.t("editor.tap_default") },
      { value: "panel", label: this.t("editor.tap_panel") },
      { value: "toggle", label: this.t("editor.tap_toggle") },
    ];
    const rows = lights.map((l, i) => {
      const placing = this._placing === i;
      const open = this._lightOpen === i;
      const name = this.nameOf(l.entity);
      const kind = kinds.find((k) => k.value === l.kind)?.label ?? l.kind;
      return html`<div class="light ${placing ? "placing" : ""} ${open ? "open" : ""}">
        <div class="light-head">
          <button class="lrow" aria-expanded=${open ? "true" : "false"} aria-controls="light-${i}" aria-label=${this.t("editor.details_x", { name })} @click=${() => (this._lightOpen = open ? undefined : i)}>
            <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z" /></svg>
            <span class="lname"><b>${name}</b><small>${kind}</small></span>
          </button>
          <button class="btn ${placing ? "" : "outline"}" ?disabled=${this._placing !== undefined && !placing} @click=${() => (placing ? this.stopPlacing() : this.startPlacing(i, l))}>
            ${placing ? this.t("card.cancel") : this.t("editor.place")}
          </button>
        </div>
        ${placing
          ? this._queue
            ? html`<p class="help strong">${this.t("editor.place_step", { i: this._queue.total - this._queue.left.length, n: this._queue.total, name })}</p>
                <div class="row-actions">
                  <button class="btn ghost" @click=${() => this.placeNext()}>${this.t("editor.skip")}</button>
                </div>`
            : html`<p class="help strong">${this.t("editor.placing_help")}</p>`
          : nothing}
        ${open
          ? html`<div class="light-body" id="light-${i}">
              ${this.form(
                [
                  { name: "entity", selector: { entity: { domain: "light" } }, required: true },
                  { name: "kind", selector: { select: { mode: "dropdown", options: kinds } } },
                  { name: "light_tap_action", selector: { select: { mode: "dropdown", options: tapOptions } } },
                ],
                { entity: l.entity, kind: l.kind, light_tap_action: l.tap_action ?? "default" },
                (v) => {
                  const tap = v.light_tap_action === "panel" || v.light_tap_action === "toggle" ? (v.light_tap_action as TapAction) : undefined;
                  if (tap !== l.tap_action) return this.emit(setLightTapAction(this._raw, i, tap));
                  this.emit(updateLight(this._raw, i, { entity: (v.entity as string) || l.entity, kind: (v.kind as LightConfig["kind"]) ?? l.kind }));
                },
              )}
              <div class="xyz">
                ${this.form([pos("x", room.size.length), pos("y", room.size.depth), pos("z", room.size.height)], { x: l.position[0], y: l.position[1], z: l.position[2] }, (v) => {
                  const p: RoomPosition = [Number(v.x ?? l.position[0]), Number(v.y ?? l.position[1]), Number(v.z ?? l.position[2])];
                  this.emit(updateLight(this._raw, i, { position: p }));
                }, true)}
              </div>
              <div class="row-actions">
                <button
                  class="btn ghost"
                  aria-label=${this.t("editor.remove_x", { name })}
                  @click=${() => {
                    this._lightOpen = undefined;
                    this.emit(removeLight(this._raw, i));
                  }}
                >
                  ${this.t("editor.remove")}
                </button>
              </div>
            </div>`
          : nothing}
      </div>`;
    });
    return html`${lights.length ? nothing : html`<p class="help">${this.t("editor.no_lights")}</p>`}
      ${rows}
      <div class="add">
        ${this.form([{ name: "add", selector: { entity: { domain: "light" } } }], { add: undefined }, (v) => {
          if (typeof v.add === "string" && v.add.startsWith("light.")) {
            this.emit(addLight(this._raw, v.add, room));
            this._lightOpen = editorLights(this._raw).length - 1;
          }
        })}
      </div>`;
  }

  private renderScenes(): TemplateResult {
    const area = editorArea(this._raw);
    const actions = editorActions(this._raw);
    const areaForm = this.form([{ name: "area", selector: { area: {} } }], { area }, (v) => this.emit(setArea(this._raw, (v.area as string | undefined) || undefined)));
    if (!actions) {
      const n = detectedScenes(this._raw, this._hass).length;
      const where = area ? areaName(this._hass, area) : "";
      const help = !area
        ? this.t("editor.pick_area")
        : n === 1
          ? this.t("editor.area_one", { area: where })
          : n
            ? this.t("editor.area_many", { n, area: where })
            : this.t("editor.area_none", { area: where });
      return html`${areaForm}
        <p class="help">${help}</p>
        ${area
          ? html`<div class="row-actions">
                <button class="btn" @click=${() => this.emit(personalize(this._raw, this._hass))}>${this.t("editor.personalize")}</button>
              </div>
              <p class="help">${this.t("editor.personalize_help")}</p>`
          : this.addSceneForm()}`;
    }
    const rows = serviceRows(this._raw);
    const others = actions.length - rows.length;
    const set = (i: number, patch: ActionPatch) => this.emit(updateAction(this._raw, i, patch));
    const items = rows.map((i, k) => {
      const a = actions[i];
      const entity = a.target?.entity_id ?? "";
      const scene = entity.startsWith("scene.");
      const label = a.name || entity;
      const transition = (a.data as { transition?: unknown } | undefined)?.transition;
      return html`<div class="light scene-row">
        <div class="light-head">
          <b>${label}</b>
          <span class="actions">
            <button class="btn ghost" aria-label=${this.t("editor.up_x", { name: label })} ?disabled=${k === 0} @click=${() => this.emit(moveAction(this._raw, i, -1))}>↑</button>
            <button class="btn ghost" aria-label=${this.t("editor.down_x", { name: label })} ?disabled=${k === rows.length - 1} @click=${() => this.emit(moveAction(this._raw, i, 1))}>↓</button>
            <button class="btn ghost" aria-label=${this.t("editor.remove_x", { name: label })} @click=${() => this.emit(removeAction(this._raw, i))}>${this.t("editor.remove")}</button>
          </span>
        </div>
        ${this.form(
          [
            { name: "target", selector: { entity: { domain: SCENE_DOMAINS } }, required: true },
            { name: "name", selector: { text: {} }, required: true },
            { name: "icon", selector: { icon: {} } },
            { name: "section", selector: { text: {} } },
            ...(scene ? [{ name: "transition", selector: { number: { min: 0, max: 300, step: 0.5, mode: "box", unit_of_measurement: "s" } } }] : []),
          ],
          { target: entity, name: a.name, icon: a.icon, section: a.section, ...(scene ? { transition: typeof transition === "number" ? transition : undefined } : {}) },
          (v) => {
            // only the fields that changed: every other key of the action stays as written
            const patch: ActionPatch = {};
            if (v.target !== entity && typeof v.target === "string") patch.entity = v.target;
            if (v.name !== a.name) patch.name = v.name as string;
            if (v.icon !== a.icon) patch.icon = (v.icon as string | undefined) ?? "";
            if (v.section !== a.section) patch.section = (v.section as string | undefined) ?? "";
            if (scene && v.transition !== transition) patch.transition = typeof v.transition === "number" ? v.transition : undefined;
            if (Object.keys(patch).length) set(i, patch);
          },
        )}
      </div>`;
    });
    return html`${areaForm}
      ${rows.length ? nothing : html`<p class="help">${this.t(area ? "editor.no_scenes_area" : "editor.no_scenes")}</p>`}
      ${items}
      ${others ? html`<p class="help">${others === 1 ? this.t("editor.view_actions_one") : this.t("editor.view_actions_other", { n: others })}</p>` : nothing}
      ${this.addSceneForm()}
      ${area
        ? html`<div class="row-actions">
            <button class="btn ghost" @click=${() => this.emit(automatic(this._raw))}>${this.t("editor.automatic")}</button>
          </div>
          <p class="help">${this.t("editor.automatic_help", { area: areaName(this._hass, area) })}</p>`
        : nothing}`;
  }

  /** «Agregar una escena»: a scene or script at the end of `actions` (starting the list when it is omitted). */
  private addSceneForm(): TemplateResult {
    return html`<div class="add">
      ${this.form([{ name: "add_action", selector: { entity: { domain: SCENE_DOMAINS } } }], { add_action: undefined }, (v) => {
        if (typeof v.add_action === "string" && v.add_action) this.emit(addAction(this._raw, v.add_action, this._hass));
      })}
    </div>`;
  }

  /** TV: the real TV, the camera shown on the 3D TV and the real lights that follow the 3D TV (only rooms with a TV). */
  private renderTv(): TemplateResult {
    const tv = this._raw.tv;
    const entity = tv && typeof tv === "object" ? (tv as { entity?: string }).entity : undefined;
    const cam = this._raw.camera;
    const camera = typeof cam === "string" ? cam : cam && typeof cam === "object" ? (cam as { entity?: string }).entity : undefined;
    return html`${this.form(
        [
          { name: "tv", selector: { entity: { domain: "media_player" } } },
          { name: "camera", selector: { entity: { domain: "camera" } } },
          { name: "tv_lights", selector: { entity: { domain: "light", multiple: true } } },
        ],
        { tv: entity, camera, tv_lights: Array.isArray(this._raw.tv_lights) ? this._raw.tv_lights : undefined },
        (v) => {
          const next = { ...this._raw };
          if (typeof v.tv === "string" && v.tv) next.tv = { ...(tv && typeof tv === "object" ? tv : {}), entity: v.tv };
          else delete next.tv;
          // a camera written as { entity, name } keeps its name
          if (typeof v.camera === "string" && v.camera) next.camera = cam && typeof cam === "object" ? { ...(cam as object), entity: v.camera } : v.camera;
          else delete next.camera;
          const lights = Array.isArray(v.tv_lights) ? (v.tv_lights as unknown[]).filter((x): x is string => typeof x === "string" && x.startsWith("light.")) : [];
          if (lights.length) next.tv_lights = lights;
          else delete next.tv_lights;
          this.emit(next);
        },
      )}
      <p class="help">${this.t("editor.tv_help")}</p>`;
  }

  /**
   * Dispositivos: blinds (covers), doors and windows (openings), climate and switches, one list each. A row has
   * its entity, where it is (a window or door of the room, a piece of furniture, or a point) and its one option
   * (a blind's type, the climate unit, what a tap on a switch does); every other key stays as written.
   */
  private renderDevices(): TemplateResult {
    const room = roomOf(this._raw);
    const t = this.t;
    const wall = (w: string) => {
      const [name, n] = w.split(":");
      return `${t(`wall.${name}` as Key)}${n ? ` ${n}` : ""}`;
    };
    const placeLabel = (v: string) => {
      const [kind, ...rest] = v.split(":");
      const name = rest.join(":");
      if (kind === "window") return t("editor.place_window", { wall: wall(name) });
      if (kind === "door") return t("editor.place_door", { wall: wall(name) });
      if (kind === "furniture") return t("editor.place_furniture", { name });
      return t("editor.place_position");
    };
    // what `room.opens` says for a window or a door ("door:south" → the room's doors)
    const roomOpens = (place: string) => room.opens?.[place.startsWith("door:") ? "door" : "window"] ?? "swing";
    const pos = (axis: "x" | "y" | "z", max: number): FieldSchema => ({ name: axis, selector: { number: { min: 0, max, step: 0.01, mode: "box", unit_of_measurement: "m" } } });
    const error = devicesError(this._raw);
    const groups = DEVICE_KEY_LIST.map((key: DeviceKey) => {
      const { domains } = DEVICE_KEYS[key];
      const options = placementOptions(room, key);
      const rows = editorDevices(this._raw, key).map((d, i) => {
        const entity = typeof d.entity === "string" ? d.entity : "";
        // a virtual cover (3D only) has a name instead of an entity
        const virtual = key === "covers" && d.virtual === true;
        const place = placementOf(d);
        // lights along a window go on one of the room's windows
        const onWindow = key === "switches" && d.style === "xmas_window";
        const rowOptions = onWindow ? placementOptions(room, "covers") : options;
        const extra: FieldSchema[] =
          key === "covers"
            ? [{ name: "style", selector: { select: { mode: "dropdown", options: [{ value: "blind", label: t("editor.style_blind") }, { value: "curtain", label: t("editor.style_curtain") }] } } }]
            : key === "climate"
              ? [{ name: "type", selector: { select: { mode: "dropdown", options: [{ value: "auto", label: t("editor.unit_auto") }, { value: "ac", label: t("editor.unit_ac") }, { value: "heater", label: t("editor.unit_heater") }] } } }]
              : key === "switches"
                ? [
                    { name: "device_tap", selector: { select: { mode: "dropdown", options: [{ value: "default", label: t("editor.tap_default") }, { value: "panel", label: t("editor.tap_panel") }, { value: "toggle", label: t("editor.tap_toggle") }] } } },
                    ...(entity.startsWith("fan.")
                      ? []
                      : [{ name: "switch_style", selector: { select: { mode: "dropdown", options: [{ value: "plug", label: t("editor.style_plug") }, { value: "xmas_tree", label: t("editor.style_xmas_tree") }, { value: "xmas_lights", label: t("editor.style_xmas_lights") }, { value: "xmas_window", label: t("editor.style_xmas_window") }] } } } as FieldSchema]),
                  ]
                : key === "openings"
                  ? [
                      {
                        name: "opening_style",
                        selector: {
                          select: {
                            mode: "dropdown",
                            options: [
                              { value: "default", label: t("editor.opening_room", { style: t(roomOpens(place) === "slide" ? "editor.opening_slide" : "editor.opening_swing") }) },
                              { value: "swing", label: t("editor.opening_swing") },
                              { value: "slide", label: t("editor.opening_slide") },
                            ],
                          },
                        },
                      },
                      ...(entity.startsWith("binary_sensor.") ? [{ name: "open_amount", selector: { number: { min: 0.05, max: 1, step: 0.05, mode: "slider" } } } as FieldSchema] : []),
                    ]
                  : [];
        const placeOptions = (rowOptions.includes(place) ? rowOptions : [place, ...rowOptions]).map((v) => ({ value: v, label: placeLabel(v) }));
        const name = virtual
          ? typeof d.name === "string" && d.name
            ? d.name
            : t(d.style === "curtain" ? "cover.virtual_curtain" : "cover.virtual_blind")
          : entity
            ? this.nameOf(entity)
            : key;
        const p = Array.isArray(d.position) ? (d.position as number[]) : undefined;
        // Christmas lights outside the house: walls, stars and reindeer are written in YAML
        const outside = key === "switches" && d.style === "xmas_lights";
        return html`<div class="light device-row">
          <div class="light-head">
            <span class="lname"><b>${name}</b><small>${outside ? t("editor.place_outside", { walls: (Array.isArray(d.walls) ? (d.walls as string[]) : []).map(wall).join(", ") }) : placeLabel(place)}${virtual ? ` · ${t("editor.virtual_only")}` : ""}</small></span>
            <button class="btn ghost" aria-label=${t("editor.remove_x", { name })} @click=${() => this.emit(removeDevice(this._raw, key, i))}>${t("editor.remove")}</button>
          </div>
          ${this.form(
            [
              virtual ? { name: "virtual_name", selector: { text: {} } } : { name: "device_entity", selector: { entity: { domain: [...domains] } }, required: true },
              ...(outside ? [] : [{ name: "place", selector: { select: { mode: "dropdown", options: placeOptions } } } as FieldSchema]),
              ...extra,
            ],
            {
              ...(virtual ? { virtual_name: typeof d.name === "string" ? d.name : "" } : { device_entity: entity }),
              place,
              ...(key === "covers" ? { style: d.style ?? "blind" } : {}),
              ...(key === "climate" ? { type: d.type ?? "auto" } : {}),
              ...(key === "switches" ? { device_tap: d.tap_action ?? "default", switch_style: d.style === "xmas_tree" || d.style === "xmas_lights" || d.style === "xmas_window" ? d.style : "plug" } : {}),
              ...(key === "openings" ? { opening_style: d.style ?? "default", open_amount: typeof d.open_amount === "number" ? d.open_amount : 1 } : {}),
            },
            (v) => {
              const patch: { place?: string } & Record<string, unknown> = {};
              if (!virtual && typeof v.device_entity === "string" && v.device_entity && v.device_entity !== entity) patch.entity = v.device_entity;
              if (virtual && typeof v.virtual_name === "string" && v.virtual_name !== (typeof d.name === "string" ? d.name : "")) patch.name = v.virtual_name.trim() ? v.virtual_name : undefined;
              if (typeof v.place === "string" && v.place !== place) patch.place = v.place;
              if (key === "covers" && v.style !== (d.style ?? "blind")) patch.style = v.style === "curtain" ? "curtain" : undefined;
              if (key === "climate" && v.type !== (d.type ?? "auto")) patch.type = v.type === "ac" || v.type === "heater" ? v.type : undefined;
              if (key === "switches" && v.device_tap !== (d.tap_action ?? "default")) patch.tap_action = v.device_tap === "panel" || v.device_tap === "toggle" ? v.device_tap : undefined;
              const style = d.style === "xmas_tree" || d.style === "xmas_lights" || d.style === "xmas_window" ? d.style : "plug";
              if (key === "switches" && v.switch_style !== undefined && v.switch_style !== style) {
                const firstWindow = placementOptions(room, "covers")[0]?.slice("window:".length);
                delete patch.place;
                if (v.switch_style !== "xmas_tree") patch.size = undefined; // only a tree has a size
                if (v.switch_style === "xmas_lights") Object.assign(patch, { style: "xmas_lights", walls: ["south"], window: undefined, position: undefined, furniture: undefined });
                else if (v.switch_style === "xmas_window" && firstWindow) Object.assign(patch, { style: "xmas_window", window: firstWindow, walls: undefined, stars: undefined, reindeer: undefined, position: undefined, furniture: undefined });
                else if (v.switch_style === "xmas_window") return; // a room without windows: nothing to hang them on
                else {
                  patch.style = v.switch_style === "xmas_tree" ? "xmas_tree" : undefined;
                  // back inside the room from the eaves: a point in the middle of the floor
                  if (style === "xmas_lights") Object.assign(patch, { walls: undefined, stars: undefined, reindeer: undefined, position: [round2(room.size.length / 2), round2(room.size.depth / 2), 0] });
                  if (style === "xmas_window") Object.assign(patch, { window: undefined, position: [round2(room.size.length / 2), round2(room.size.depth / 2), 0] });
                }
              }
              if (key === "openings" && v.opening_style !== (d.style ?? "default")) patch.style = v.opening_style === "swing" || v.opening_style === "slide" ? v.opening_style : undefined;
              if (key === "openings" && entity.startsWith("binary_sensor.") && typeof v.open_amount === "number" && v.open_amount !== (d.open_amount ?? 1)) patch.open_amount = v.open_amount >= 1 ? undefined : v.open_amount;
              if (Object.keys(patch).length) this.emit(updateDevice(this._raw, key, i, patch, room));
            },
          )}
          ${p
            ? html`<div class="xyz">
                ${this.form([pos("x", room.size.length), pos("y", room.size.depth), pos("z", room.size.height)], { x: p[0], y: p[1], z: p[2] }, (v) =>
                  this.emit(updateDevice(this._raw, key, i, { position: [Number(v.x ?? p[0]), Number(v.y ?? p[1]), Number(v.z ?? p[2])] }, room)),
                true)}
              </div>`
            : nothing}
        </div>`;
      });
      const canAdd = options.length > 0;
      return html`<p class="subhead">${t(`devices.${key}` as Key)}</p>
        ${rows}
        ${canAdd
          ? html`<div class="add">
              ${this.form([{ name: `add_${key}`, selector: { entity: { domain: [...domains] } } }], { [`add_${key}`]: undefined }, (v) => {
                const id = v[`add_${key}`];
                if (typeof id === "string" && domains.includes(id.split(".")[0] as never)) this.emit(addDevice(this._raw, key, id, room));
              })}
            </div>
            ${key === "covers"
              ? html`<div class="add"><button class="btn outline" @click=${() => this.emit(addVirtualCover(this._raw, room))}>${t("editor.add_virtual_cover")}</button></div>
                  <p class="help">${t("editor.virtual_help")}</p>`
              : nothing}`
          : html`<p class="help">${t("editor.no_windows")}</p>`}`;
    });
    return html`<p class="help">${t("editor.devices_help")}</p>
      ${groups} ${error ? html`<p class="error">${error}</p>` : nothing}`;
  }

  /** Sensores: presence and readings are written in YAML; this says how many there are. */
  private renderSensors(): TemplateResult {
    const n = sensorCounts(this._raw);
    return html`<p class="count">${this.t("editor.sensors_count", { presence: n.presence, readings: n.readings })}</p>
      <p class="help">${this.t("editor.sensors_help")}</p>`;
  }

  /** Menús: which parts of the menus are offered (`menu:`) and what tapping a lamp does (`tap_action:`). */
  private renderMenus(): TemplateResult {
    const menu = editorMenu(this._raw);
    const tap = this._raw.tap_action === "toggle" ? "toggle" : "panel";
    const pos = this._raw.panel_position === "side" ? "side" : "anchored";
    return html`${this.form(
        MENU_KEYS.map((k) => ({ name: `menu_${k}`, selector: { boolean: {} } })),
        Object.fromEntries(MENU_KEYS.map((k) => [`menu_${k}`, menu[k]])),
        (v) => {
          let next = this._raw;
          for (const k of MENU_KEYS) if (v[`menu_${k}`] !== menu[k]) next = setMenuPart(next, k as MenuKey, v[`menu_${k}`] !== false);
          if (next !== this._raw) this.emit(next);
        },
      )}
      <p class="help">${this.t("editor.menus_help")}</p>
      ${this.form(
        [
          {
            name: "tap_action",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "panel", label: this.t("editor.tap_panel") },
                  { value: "toggle", label: this.t("editor.tap_toggle") },
                ],
              },
            },
          },
        ],
        { tap_action: tap },
        (v) => v.tap_action !== tap && this.emit(setTapAction(this._raw, v.tap_action === "toggle" ? "toggle" : "panel")),
      )}
      <p class="help">${this.t("editor.tap_help")}</p>
      ${this.form(
        [
          {
            name: "panel_position",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "anchored", label: this.t("editor.panel_anchored") },
                  { value: "side", label: this.t("editor.panel_side") },
                ],
              },
            },
          },
        ],
        { panel_position: pos },
        (v) => v.panel_position !== pos && this.emit(setPanelPosition(this._raw, v.panel_position === "side" ? "side" : "anchored")),
      )}
      <p class="help">${this.t("editor.panel_position_help")}</p>`;
  }

  private renderSettings(): TemplateResult {
    const raw = this._raw.height;
    const height = raw === undefined ? undefined : typeof raw === "number" ? raw : Number.parseInt(String(raw), 10) || undefined;
    return html`${this.form(
        [
          { name: "title", selector: { text: {} } },
          { name: "height", selector: { number: { min: 240, max: 1200, step: 10, mode: "box", unit_of_measurement: "px" } } },
        ],
        { title: this._raw.title, height },
        (v) => {
          const next = { ...this._raw };
          if (v.title) next.title = v.title;
          else delete next.title;
          if (typeof v.height === "number") next.height = v.height;
          else if (typeof this._raw.height !== "string" || /^\d+(px)?$/.test(this._raw.height)) delete next.height; // keeps a CSS height like "60vh" the number box can't show
          this.emit(next);
        },
      )}
      <p class="help">${this.t("editor.height_help")}</p>
      ${this.form(
        [{ name: "card_style", selector: { select: { mode: "dropdown", options: STYLES.map((v) => ({ value: v, label: this.t(`style.${v}`) })) } } }],
        { card_style: styleField(this._raw) },
        (v) => this.emit(setStyleField(this._raw, v.card_style)),
      )}
      <p class="help">${this.t("editor.style_help")}</p>
      ${this.form(
        [{ name: "view_mode", selector: { select: { mode: "dropdown", options: VIEW_MODES.map((v) => ({ value: v, label: this.t(`viewmode.${v}_title`) })) } } }],
        { view_mode: viewModeField(this._raw) },
        (v) => this.emit(setViewModeField(this._raw, v.view_mode)),
      )}
      <p class="help">${this.t("editor.view_mode_help")}</p>
      ${this.form(
        [
          { name: "weather", selector: { entity: { domain: "weather" } } },
          { name: "sun_on", selector: { boolean: {} } },
          { name: "sun_orientation", selector: { number: { min: -180, max: 360, step: 5, mode: "box", unit_of_measurement: "°" } } },
        ],
        outsideFields(this._raw),
        (v) => this.emit(setOutside(this._raw, v as Parameters<typeof setOutside>[1])),
      )}
      <p class="help">${this.t("editor.outside_help")}</p>
      ${this.form([{ name: "timer_script", selector: { entity: { domain: "script" } } }], timerFields(this._raw), (v) => this.emit(setTimerScript(this._raw, v as { timer_script?: string })))}
      <p class="help">${this.t("editor.timer_help")}</p>
      ${this.renderFun()}
      <p class="help">${this.t("editor.yaml_help")}</p>`;
  }

  /** Opciones › Lo lúdico: one switch for all of it, then the residents, the card's roulette and the season. */
  private renderFun(): TemplateResult {
    const t = this.t;
    const f = funFields(this._raw);
    const seasons = [{ value: "auto", label: t("editor.seasonal_auto") }, { value: "off", label: t("editor.seasonal_off") }, ...SEASONS.map((s) => ({ value: s, label: t(`season.${s}`) }))];
    const roulette = [{ value: "auto", label: t("editor.roulette_auto") }, { value: "on", label: t("editor.roulette_on") }, { value: "off", label: t("editor.roulette_off") }];
    return html`<p class="subhead">${t("editor.fun_title")}</p>
      ${this.form(
        [
          { name: "fun", selector: { boolean: {} } },
          ...(f.fun
            ? [
                { name: "residents", selector: { boolean: {} } },
                { name: "roulette", selector: { select: { mode: "dropdown", options: roulette } } },
                { name: "seasonal", selector: { select: { mode: "dropdown", options: seasons } } },
              ]
            : []),
        ],
        f,
        (v) => this.emit(setFun(this._raw, v as Parameters<typeof setFun>[1])),
      )}
      <p class="help">${t(f.fun ? "editor.fun_help" : "editor.fun_off_help")}</p>`;
  }

  /** One folding section: HA's ha-expansion-panel when it is loaded, a <details> otherwise. Open state kept here. */
  private section(id: SectionId, title: string, content: TemplateResult): TemplateResult {
    const open = !!this._open[id];
    const set = (v: boolean) => v !== open && (this._open = { ...this._open, [id]: v });
    if (this._panels) {
      return html`<ha-expansion-panel
        class="sec"
        outlined
        .header=${title}
        .expanded=${open}
        @expanded-changed=${(e: CustomEvent<{ expanded: boolean }>) => {
          if (e.target !== e.currentTarget) return;
          e.stopPropagation();
          set(!!e.detail?.expanded);
        }}
        ><div class="content">${content}</div></ha-expansion-panel
      >`;
    }
    return html`<details class="sec" .open=${open} @toggle=${(e: Event) => set((e.target as HTMLDetailsElement).open)}>
      <summary>${title}</summary>
      <div class="content">${content}</div>
    </details>`;
  }

  render() {
    if (this._form === "loading") return html`<p class="help">${this.t("editor.loading")}</p>`;
    const tv = roomSupports(roomOf(this._raw), "tv");
    return html`${this.section("room", this.t("editor.room"), this.renderRoom())}
      ${this.section("lights", this.t("editor.lights"), this.renderLights())}
      ${tv ? this.section("tv", this.t("editor.tv"), this.renderTv()) : nothing}
      ${this.section("devices", this.t("editor.devices"), this.renderDevices())}
      ${this.section("sensors", this.t("editor.sensors"), this.renderSensors())}
      ${this.section("scenes", this.t("editor.scenes"), this.renderScenes())}
      ${this.section("menus", this.t("editor.menus"), this.renderMenus())}
      ${this.section("options", this.t("editor.options"), this.renderSettings())}
      ${this._form === "ready" && !this._panels
        ? html`<ha-form hidden .hass=${this._hass} .data=${{}} .schema=${[{ type: "expandable", name: "", title: "", schema: [] }]}></ha-form>`
        : nothing}`;
  }

  static styles = css`
    :host {
      display: block;
    }
    .sec {
      display: block;
      margin: 0 0 8px;
    }
    .content {
      padding: 4px 12px 12px;
    }
    /* <details> fallback (HA's ha-expansion-panel not loaded): the same outlined look */
    details.sec {
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
      border-radius: 12px;
    }
    details.sec > summary {
      min-height: 48px;
      display: flex;
      align-items: center;
      padding: 0 12px;
      font-weight: 500;
      cursor: pointer;
      list-style: none;
    }
    details.sec > summary::-webkit-details-marker {
      display: none;
    }
    details.sec > summary::after {
      content: "";
      margin-left: auto;
      width: 8px;
      height: 8px;
      border-right: 2px solid currentColor;
      border-bottom: 2px solid currentColor;
      transform: rotate(45deg);
      opacity: 0.6;
    }
    details.sec[open] > summary::after {
      transform: rotate(225deg);
    }
    .subhead {
      margin: 14px 0 4px;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--secondary-text-color, #888);
    }
    .count {
      margin: 6px 0;
      font-weight: 500;
    }
    .ihead {
      margin: 18px 0 4px;
      font-size: 15px;
      font-weight: 600;
      line-height: 1.3;
    }
    fieldset.pick {
      border: 0;
      margin: 14px 0 0;
      padding: 0;
      min-width: 0;
    }
    fieldset.pick legend {
      padding: 0;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 44px;
      font-weight: 600;
      font-size: 14px;
    }
    fieldset.pick legend small {
      white-space: nowrap;
      font-weight: 400;
      font-variant-numeric: tabular-nums;
    }
    .linkish {
      white-space: nowrap;
      flex: none;
      appearance: none;
      background: none;
      border: 0;
      padding: 10px 0 10px 12px;
      min-height: 44px;
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      color: var(--primary-color, #03a9f4);
      cursor: pointer;
    }
    fieldset.pick .check {
      min-height: 44px;
      line-height: 1.3;
      align-items: flex-start;
      padding: 6px 0;
    }
    fieldset.pick .check input {
      margin-top: 1px;
    }
    fieldset.pick .what {
      display: grid;
      gap: 2px;
    }
    fieldset.pick .what small {
      font-size: 12.5px;
    }
    .import-bar {
      position: sticky;
      bottom: 0;
      z-index: 1;
      margin: 10px -4px 0;
      padding: 10px 4px;
      background: var(--card-background-color, var(--ha-card-background, #1c1c1c));
    }
    .import-bar .btn {
      min-width: 140px;
      font-weight: 600;
    }
    .import-bar .btn[disabled] {
      opacity: 1;
      background: none;
      color: var(--secondary-text-color, #888);
      border-color: var(--divider-color, rgba(127, 127, 127, 0.4));
    }
    fieldset.pick .check input {
      width: 18px;
      height: 18px;
      flex: none;
      accent-color: var(--primary-color, #03a9f4);
    }
    fieldset.pick small {
      color: var(--secondary-text-color, #888);
    }
    fieldset.pick .blocked .nm {
      color: var(--secondary-text-color, #888);
      text-decoration: line-through;
      text-decoration-thickness: 1px;
    }
    .imported {
      margin: 10px 0;
      padding: 8px 12px;
      border-radius: 10px;
      border: 1px solid color-mix(in srgb, var(--primary-color, #03a9f4) 35%, transparent);
      background: color-mix(in srgb, var(--primary-color, #03a9f4) 8%, transparent);
    }
    .imported p {
      margin: 4px 0;
    }
    .help {
      margin: 6px 0;
      color: var(--secondary-text-color, #888);
      font-size: 0.875em;
    }
    .help.strong {
      color: var(--primary-color, #03a9f4);
    }
    .error {
      margin: 6px 0;
      color: var(--error-color, #db4437);
      font-size: 0.875em;
    }
    .light {
      margin: 10px 0;
      padding: 10px 12px;
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
      border-radius: 10px;
    }
    .light.placing {
      border-color: var(--primary-color, #03a9f4);
    }
    .light-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .light {
      padding: 4px 8px 4px 4px;
    }
    .light.open {
      padding-bottom: 10px;
    }
    /* the row itself is the button that unfolds the light's fields (44 px tall at least) */
    .lrow {
      flex: 1;
      min-width: 0;
      min-height: 44px;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 4px;
      border: none;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      border-radius: 8px;
    }
    .lrow:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
    }
    .chev {
      flex: none;
      width: 20px;
      height: 20px;
      fill: currentColor;
      opacity: 0.6;
      transition: transform 0.15s ease;
    }
    .lrow[aria-expanded="true"] .chev {
      transform: rotate(90deg);
    }
    .lname {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .lname b,
    .lname small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .lname small {
      color: var(--secondary-text-color, #888);
    }
    .light-body {
      padding: 4px 4px 0 30px;
    }
    .light-body .help.strong {
      margin-left: 0;
    }
    .check {
      display: flex !important;
      align-items: center;
      gap: 8px;
      min-height: 32px;
    }
    .actions {
      display: flex;
      gap: 6px;
    }
    .btn {
      min-height: 44px;
      padding: 6px 12px;
      border-radius: 16px;
      border: 1px solid var(--primary-color, #03a9f4);
      background: var(--primary-color, #03a9f4);
      color: var(--text-primary-color, #fff);
      font: inherit;
      font-size: 0.875em;
      cursor: pointer;
    }
    .btn.outline {
      background: none;
      color: var(--primary-color, #03a9f4);
    }
    .btn.ghost {
      background: none;
      color: var(--primary-text-color, inherit);
      border-color: var(--divider-color, rgba(127, 127, 127, 0.4));
    }
    .row-actions {
      display: flex;
      gap: 6px;
      margin: 8px 0 4px;
    }
    .btn[disabled] {
      opacity: 0.4;
      cursor: default;
    }
    .fallback {
      display: grid;
      gap: 6px;
    }
    .fallback label {
      display: grid;
      gap: 2px;
      font-size: 0.875em;
    }
    .fallback input:not([type="checkbox"]),
    .fallback select,
    .fallback textarea {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      min-height: 40px;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.4));
      background: var(--input-fill-color, var(--card-background-color, transparent));
      color: var(--primary-text-color, inherit);
      font: inherit;
    }
    .fallback.grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    textarea {
      font-family: var(--code-font-family, monospace);
    }
  `;
}

export function defineEditor() {
  if (!customElements.get("ha-plano-3d-card-editor")) customElements.define("ha-plano-3d-card-editor", SalonCardEditor);
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-plano-3d-card-editor": SalonCardEditor;
  }
}
