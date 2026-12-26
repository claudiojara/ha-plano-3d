/**
 * custom:ha-plano-3d-card — 3D living + dining room with live lights.
 * Uses only the `hass` object Lovelace passes in (hass.states / hass.callService); no tokens.
 */
import { elementFileLoaded, loadElementFile } from "./elements";
import { frameEnergy, PulseMeter, pulseMode } from "./pulse";
import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { live } from "lit/directives/live.js";
import { controlsFor } from "./capabilities";
import { frameColor, haloDisplay, stripDark, XMAS_COLORS, XMAS_STRIP_EFFECT } from "./xmas-halos";
import { LIVE_FADE_MS, liveColors, liveSampleFor, type LiveSample } from "./live-color";
import { closeBlocked } from "./close-up";
import { displayColor, hsToRgb, kelvinToRgb, rgbCss, rgbToHs, type DisplayColor } from "./color";
import { debounce, type Debounced } from "./debounce";
import { resolveConfig, type ResolvedConfig } from "./layout";
import { brightnessCall, colorCall, colorTempCall, effectCall, toggleCall } from "./payload";
import { segmentsFor, type MarkerPosition, type SalonScene } from "./scene";
import { shouldPulse } from "./feedback";
import { litWindows, MIN_ELEVATION, sunColor, sunDirection, sunKey, sunPatches, sunThrough, type WindowShades } from "./sun-patch";
import { loadVirtualCovers, saveVirtualCovers, virtualCoverCall, virtualCoverStates, virtualTarget } from "./virtual-covers";
import { SKY_COLOR, skyKey, skyRamp, skyThrough, windowGlows } from "./window-light";
import { weatherIcon, weatherKind, windowEffects, type WindowWeather } from "./weather";
import { renderEffect, resolveEffect, type ResolvedEffect } from "./effects";
import { DEFAULT_SECTION, MODES, PROGRAMS, ZONES_TOGGLE, actionRunning, areaActions, groupActions, withViewToggles, type Action, type ActionSection, type ServiceAction } from "./actions";
import { floorZones, isFaint, sinceTime, zoneLabel, zoneStatus } from "./presence";
import { DICTIONARIES, langOf, numberLocale, percent, timeZoneOf, translator, type Key, type Lang, type T } from "./i18n";
import { detectResult, nextPhase, playerRange, players, rouletteFor, startCalls, type Phase, type Player, type Roulette } from "./starting-player";
import type { CardConfig, Hass, HassEntity, Rgb, ServiceCall } from "./types";
import { DEFAULT_GAMMA, WLED_GAMMA, lightOutput } from "./brightness";
import { Simulator, mergeStates, routeCall, seedOverlay } from "./simulation";
import { funParts, type FunParts } from "./fun";
import { residentGoal, spotFor, type Goal } from "./residents";
import { actsFor, MANUAL_HOLD_MS, MAX_STEPS, parseProgram, ProgramRunner, residentPlaces, runStep, type Place, type Step } from "./resident-actions";
import { residentOfPick, residentPickId } from "./residents-scene";
import { canPaint, restoreCalls, RouletteRun, snapshotLights, spinPlan, type LightSnapshot, type RouletteView } from "./roulette";
import { seasonShown } from "./season";
import { awaitingMoment, countdown, dayKey, FINALE_K, formatClock, giftsDuringMoment, giftsFor, SLEIGH_MS, xmasOn, type Countdown, countdownLive, momentFired, musicNow, musicPlaying } from "./xmas";
import { shouldPreload } from "./sleigh-model";
import { SIMON_COLORS, SimonGame, SimonRunner, simonPads } from "./simon";
import type { SimCall } from "./simulation";
import { fadeMsFor, sampleFade, startFade, type Fade } from "./light-fade";
import { prepareFor, runningScripts, stopCall, waitForStates } from "./exclusive";
import { LONG_PRESS_MS, tapActionOf, type MenuKey } from "./menu-config";
import { sceneCalls, scriptLightsOff } from "./sim-scenes";
import type { ViewPreset } from "./views";
import { FIGURES } from "./printer";
import { TV_SHOWS, tvLightCall } from "./tv-shows";
import { CAMERA_TV_ID, CameraFeed, cameraName, openCameraStream, selectTv, type CameraStatus } from "./tv-camera";
import { REAL_TV_ID, drawNowPlaying, hasRemote, keyToRemote, mediaCall, mediaControls, nowPlaying, powerOnCall, remoteCall, type MediaAction, type RemoteKey } from "./tv-media";
import { formatNumber, formatValue, readingView } from "./readings";
import { isServiceQuick, nowPlaying as quickSong, quickActive, quickFits, quickTap, quickTarget, quickVisible, type NowPlaying, type QuickAction } from "./quick-actions";
import { panelFit, stageStyle, type PanelFit } from "./panel-fit";
import { GENERIC_ROOM, eventSupported, roomSupports } from "./room-config";
import { LiveScheduler, liveBlocked, liveEvents, liveIcon, type LiveContext, type LiveEvent } from "./live-mode";
import { seeded } from "./rain-glass";
import { loadPowerSaving, powerProfile, savePowerSaving } from "./throttle";
import { fillFor, isNight, loadDayNight, saveDayNight, type DayNight } from "./daylight";
import { drawnStyle, loadStyle, saveStyle, STYLES, type CardStyle } from "./blueprint";
import { compassRotation, loadViewMode, saveViewMode, VIEW_MODES, type ViewMode } from "./top-view";
import { AMBIENCE_ICONS, AMBIENCE_KEYS, NO_AMBIENCE, loadAmbience, saveAmbience, type Ambience, type AmbienceKey } from "./ambience";
import { activeTab, lightSections, offeredSections, loadMenuTab, menuTabs, saveMenuTab, tabFromKey, viewActions, type MenuTab, type MenuTabId } from "./menu-tabs";
import { addressableChanged, companionEntities, liveUrl, resample, wledParams, WledLive, wledSwatch, type LiveFrame, type WledParams } from "./wled";
import { placeLight, stubConfig } from "./editor-model";
import { coverPosition, deviceVisual, isVirtualEntity, sameVisual, switchCall, tapActionOfDevice, type DeviceCall, type DeviceConfig, type DeviceKind, type DeviceVisual } from "./devices";
import { deviceIcon, deviceOn, deviceState, renderDevicePanel } from "./device-panels";
import { renderPanelHeader, type PanelHeader } from "./panel-header";
import { snapshotFor, undoable, undoCalls, type UndoSnap } from "./undo";
import { HistoryCache } from "./history";
import { msToMidnight, windowSunToday, windowSunny, type WindowSun } from "./solar";
import { dayAround, skySpans, sunSpans, sunSummary, sunriseSunset, type Span } from "./window-sun";
import { windowSunBlock } from "./window-view";
import { ANCHOR_MIN_WIDTH, placePopover, type PopoverSide } from "./popover";
import { dragPct } from "./gestures";
import { groupBrightness, groupCalls, groupCapabilities, toggleMember, type GroupChange } from "./group";
import { throttle } from "./debounce";
import { facing, roomWindows, windowById, windowOfDevice, type RoomWindow } from "./windows";
import { historyChart, openingHistory, type HistoryViewContext } from "./history-view";
import { agoText } from "./panel-header";
import { TIMER_MINUTES, isOn as timerOn, liveTimers, loadTimers, offCall, saveTimers, timerCall, timerFits, type Timers } from "./off-timer";
import { PLACE_CANCEL_EVENT, PLACE_EVENT, PLACED_EVENT, type PlaceRequest, inEditorPreview } from "./placement";
import { alertMotion, rainAlerts, type RainAlert } from "./rain-alert";
import { formatWatts, POWER_SHOWN_KEY, powerColor, powerLevel, totalWatts, watts } from "./power";
import { hasTempReadings, TEMP_SHOWN_KEY, tempGrid, tempKey, tempLegend, tempPixels, tempSources } from "./temp-field";
import { buildDayFile, dayDuration, dayFileName, dayTimeAt, replayFromFile, type DayFile } from "./day-file";
import { canRecord, DayRecorder, downloadBlob, opaqueColor, overlayText } from "./day-video";
import { parseTracks, PLAY_TICK_MS, PLAY_TICK_REDUCED_MS, playNext, REPLAY_HOURS, REPLAY_STEP_MS, replayRequests, ReplayStates, snapTime, sunAt, trackRows } from "./replay";

import { VERSION } from "./version";
/** every text key (to check a computed key such as `weather.<state>` exists) */
const TEXT_KEYS = DICTIONARIES.es;
/** how long «Deshacer» stays up after a scene or a change from a panel (paused while pointed at or focused) */
const UNDO_MS = 5000;
// mdi:timer-outline
const TIMER_ICON = "M12 20a7 7 0 0 1-7-7 7 7 0 0 1 7-7 7 7 0 0 1 7 7 7 7 0 0 1-7 7m7-12.97 1.42-1.42c-.45-.51-.9-.97-1.41-1.41L17.6 5.62C16.05 4.38 14.1 3.63 12 3.63a9 9 0 0 0-9 9 9 9 0 0 0 9 9c5 0 9-4.03 9-9 0-2.11-.74-4.06-1.97-5.6zM11 14h2V8h-2zm4-13H9v2h6z";
const SWATCHES: [number, number][] = [
  [0, 100],
  [25, 100],
  [45, 100],
  [120, 100],
  [175, 100],
  [215, 100],
  [265, 100],
  [300, 100],
  [330, 70],
  [35, 45],
];

/** Runtime state of an addressable light (WLED / ESPHome strip). */
interface Addressable {
  segs: number;
  params: WledParams;
  fx: ResolvedEffect | null;
  effect?: string;
  on: boolean;
  level: number;
  /** perceived brightness 0..1 (WLED live frames and simulations are pre-brightness colors) */
  perceived: number;
  rgb: Rgb;
  live?: WledLive;
  isLive: boolean;
  frame?: LiveFrame;
  /** the last live frame was black (LedFx's DDP may not reach the live view) */
  dark?: boolean;
  /** an `xmas.halos` strip drawn on while the music plays although HA reports it off (xmas-halos.ts) */
  forced?: boolean;
  /** the strip drawn from the `xmas.live_color` sensor: a fade toward its latest sample (live-color.ts) */
  sensorFade?: Fade;
  buf: Float32Array;
  dirty: boolean;
}

/**
 * The video mode (a day file drawn frame by frame for a video, see loadDay): every animation that runs on the wall
 * clock (fades, sway, pulses, moves, effects) is off, as with reduced motion, so a frame depends only on its time.
 */
/**
 * The video mode's per-frame choices (videoSeek): `day`, the replayed time (ms since the epoch; default: the video's
 * time at one hour per 2 s), and `shot`, the camera (top view, or the home framing turned, tilted and pulled toward
 * some lights or devices; camera-path.ts shotPose). With either, `ms` is only the animations' clock and may run past
 * duration().
 */
export interface VideoFrame {
  day?: number;
  shot?: { mode?: "3d" | "top"; angle?: number; tilt?: number; zoom?: number; focus?: string[] };
}

let videoMode = false;
/** «Title · Artist» of the song playing. */
const trackText = (n: NowPlaying) => (n.artist ? `${n.title} · ${n.artist}` : n.title);

/** a click this soon (ms) after a tap in the room is that same tap */
const GHOST_CLICK_MS = 350;
const reducedMotion = () => videoMode || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

interface Sheet {
  roulette: Roulette;
  n: number;
  phase: Phase;
  since?: number;
  result?: Player;
  /** the card's own roulette (no script): its colours (names or an input_select) and where the camera goes */
  own?: { colors: string[] | string; view: RouletteView };
  /** the card plays this spin (own roulette, or a script roulette while simulating) */
  run?: RouletteRun;
  /** the lights before the first spin of this sheet, and where they were read (the simulator or HA) */
  snapshot?: LightSnapshot[];
  sink?: Simulator | null;
  restored?: boolean;
}

/** Simon (simulation only): the lamps in play, the runner, the lit pad. */
interface SimonState {
  pads: string[];
  runner?: SimonRunner;
}

const LAST_PLAYERS_KEY = "ha-plano-3d:jugadores";
function readLastPlayers(): number | null {
  try {
    const v = Number(localStorage.getItem(LAST_PLAYERS_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}
/** localStorage, or null where even touching it throws (sandboxed iframes, some private modes). */
function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
/** sessionStorage (the last Escenas tab lasts the browser session), or null where touching it throws. */
function sessionStore(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}
const TV_LIGHTS_KEY = "ha-plano-3d:tv-luces";
/** "1" = this browser hid the readings strip (they show by default) */
const READINGS_HIDDEN_KEY = "ha-plano-3d:lecturas-ocultas";
const LIVE_KEY = "ha-plano-3d:vivo";
/** + a resident's id: the program its panel built in this browser (JSON) */
const RESIDENT_PROGRAM_KEY = "ha-plano-3d:programa-residente:";
const LIVE_LIGHTS_KEY = "ha-plano-3d:vivo-luces";
/** "1" = this browser already interacted with the card (the drag help is not shown again) */
const HINT_SEEN_KEY = "ha-plano-3d:ayuda-vista";
const flagOn = (k: string) => {
  try {
    return browserStorage()?.getItem(k) === "1";
  } catch {
    return false;
  }
};
const setFlag = (k: string, on: boolean) => {
  try {
    browserStorage()?.setItem(k, on ? "1" : "0");
  } catch {
    /* private mode: ignore */
  }
};

function writeLastPlayers(n: number) {
  try {
    localStorage.setItem(LAST_PLAYERS_KEY, String(n));
  } catch {
    /* private mode: ignore */
  }
}

type MenuKind = "scenes" | "lights" | "view";

type Pending = { brightness?: number; kelvin?: number; hue?: number; sat?: number; until: number };

export class HaSalon3dCard extends LitElement {
  static properties = {
    _config: { state: true },
    _selected: { state: true },
    _close: { state: true },
    _multi: { state: true },
    _tick: { state: true },
    _error: { state: true },
    _undo: { state: true },
    _orbit: { state: true },
    _zonesShown: { state: true },
    _readingsShown: { state: true },
    _placing: { state: true },
    _menu: { state: true },
    _night: { state: true },
    _compact: { state: true },
    _stageW: { state: true },
    _flash: { state: true },
    _sheet: { state: true },
    _simon: { state: true },
    _sim: { state: true },
    _showAll: { state: true },
    _print: { state: true },
    _ahorro: { state: true },
    _dayNight: { state: true },
    _style: { state: true },
    _viewMode: { state: true },
    _tv: { state: true },
    _tvLights: { state: true },
    _camStatus: { state: true },
    _live: { state: true },
    _liveEvent: { state: true },
    _liveLights: { state: true },
    _printPct: { state: true },
    _ambience: { state: true },
    _menuTab: { state: true },
    _away: { state: true },
    _sheetFull: { state: true },
    _hintSeen: { state: true },
    _fit: { state: true },
    _powerShown: { state: true },
    _tempShown: { state: true },
    _replay: { state: true },
    _rec: { state: true },
    _recOrbit: { state: true },
    _notice: { state: true },
    layout: { attribute: false },
    preview: { attribute: false },
  };

  /** Set by Home Assistant: "panel" in a panel view. */
  declare layout?: string;
  /** Set by Home Assistant: true while the dashboard is being edited. */
  declare preview?: boolean;
  declare _fit: PanelFit;
  /** `height` was written in the config (a panel view fills the window when it was not). */
  private heightSet = false;

  declare _config?: ResolvedConfig;
  declare _selected?: string;
  /** «Ver de cerca»: the resident the camera is beside */
  declare _close?: string;
  /** a multiple selection of lamps (group.ts): set while selecting, the group panel's id is "group" */
  declare _multi?: string[];
  declare _tick: number;
  declare _error?: string;
  /** the «Deshacer» notice: what was just done (and whether it is the «done» confirmation, without a button) */
  declare _undo?: { label: string; done?: boolean };
  private undoSnaps: UndoSnap[] = [];
  private undoKey = "";
  private undoTimer?: ReturnType<typeof setTimeout>;
  declare _orbit: boolean;
  declare _zonesShown: boolean;
  declare _readingsShown: boolean;
  /** the editor's "Ubicar": which light the next tap places (only in the editor's preview) */
  declare _placing?: PlaceRequest;
  /** open menu of the bar: Escenas, Luces or Vista (popover on desktop, bottom sheet on the phone) */
  declare _menu?: MenuKind;
  /** the camera left its home framing: the «Centrar» button shows */
  declare _away: boolean;
  /** phone: the menu sheet at full height (else about half) */
  declare _sheetFull: boolean;
  /** Vista › Mostrar › Consumo / Temperatura (off by default, remembered in this browser) */
  declare _powerShown: boolean;
  declare _tempShown: boolean;
  /** «Repetir el día»: loading the history, or showing time `t` (read-only overlay on the states), see replay.ts */
  declare _replay?: { status: "loading" | "ready" | "error"; t: number; start: number; end: number; playing: boolean; rows?: number };
  private replayStates?: ReplayStates;
  private replaySnap?: Record<string, HassEntity>;
  private replayTimer?: ReturnType<typeof setInterval>;
  /** «Grabar video»: recording the replay (progress 0..1), see day-video.ts */
  declare _rec?: { pct: number };
  /** «Girar cámara» while recording (default on, off with reduced motion) */
  declare _recOrbit: boolean;
  /** a short neutral notice (role=status), e.g. «Video descargado» */
  declare _notice?: string;
  private recorder?: { rec: DayRecorder; raf: number; last: number; elapsed: number; duration: number; orbitBefore: boolean; onVis: () => void };
  /** the video mode: the day file it draws (see loadDay) */
  private videoDay?: DayFile;
  /** openings open in the rain now, and what the room-info layers last drew (signatures) */
  private alertList: RainAlert[] = [];
  private infoSig = "";
  private tempSig = "";
  private powerSig = "";
  /** this browser already touched the view, a marker or a menu: the «Arrastra para girar…» help is not shown */
  declare _hintSeen: boolean;
  private gripY?: number;
  private gripDragged = false;
  declare _night: boolean;
  declare _compact: boolean;
  /** service action just sent (scenes have no running state) */
  declare _flash?: string;
  declare _sheet?: Sheet;
  declare _simon?: SimonState;
  /** Simulation mode: nothing is sent to HA; kept in memory only (off on every load) */
  declare _sim: boolean;
  /** "Mostrar luces": every marker visible (and focusable) regardless of the camera */
  declare _showAll: boolean;
  /** "Impresora": figure being printed (display only) and its progress */
  declare _print?: string;
  declare _printPct: number;
  /** "Modo ahorro": 30 fps, pixel ratio 1, no orbit, sway or decorative animation */
  declare _ahorro: boolean;
  /** the stage's width in px (0 until measured): lays out the quick_actions row on a phone */
  declare _stageW: number;
  /** Day / night choice: auto (sun.sun), day or night; YAML default, per-browser override */
  declare _dayNight: DayNight;
  /** style chosen in this browser (or the YAML's), see blueprint.ts; what is drawn also depends on day/night */
  declare _style: CardStyle;
  /** 3D (orbiting) or top (straight down, like a plan), see top-view.ts */
  declare _viewMode: ViewMode;
  /** fill light (intensity|cool) last sent to the scene */
  private fill?: string;
  /** show playing on the 3D TV, and "Luces reales siguen la TV" (off by default, per browser) */
  declare _tv?: string;
  declare _tvLights: boolean;
  private tvThrottle = { last: -Infinity };
  /** security camera on the TV: what was on before it, the MJPEG feed (only while shown) and its status */
  private tvBefore?: string;
  private camFeed?: CameraFeed;
  /** real TV on the 3D screen: what was last drawn, and the panel-relevant state signature */
  private realTvKey?: string;
  private realTvSig?: string;
  private readingsSig?: string;
  private tvStartingUntil = 0;
  private volumeFlush = false;
  declare _camStatus?: CameraStatus;
  /** "Modo vivo" (random 3D events) and "Modo vivo → luces reales"; both off by default, per browser */
  declare _live: boolean;
  /** the "Modo vivo" event playing now (random or from "Lanzar evento") */
  declare _liveEvent?: string;
  declare _liveLights: boolean;
  private liveSched?: LiveScheduler;
  private liveTimer?: ReturnType<typeof setInterval>;
  private liveRng = seeded(Date.now() % 2147483647);
  /** last user action (mode, view, panel, drag): events wait 60 s after it */
  private lastUser = 0;
  /** last call the card sent (to HA or its simulator), and when each lamp last pulsed (feedback.ts) */
  private lastOwn = 0;
  private lastPulse = new Map<string, number>();
  private lastMarkers: MarkerPosition[] = [];
  private simulator?: Simulator;
  /** "Ambiente" toggles: YAML defaults, overridden per browser */
  declare _ambience: Ambience;
  /** last tab of the Escenas menu (remembered for the browser session) */
  declare _menuTab: MenuTabId;
  private merged?: Record<string, HassEntity>;
  /** callbacks run after every (real or simulated) state update */
  private stateListeners = new Set<() => void>();
  private actionSig = "";

  private _hass?: Hass;
  private scene?: SalonScene;
  private sceneLoading = false;
  private seen = new Map<string, HassEntity | undefined>();
  private pending = new Map<string, Pending>();
  private senders = new Map<string, Debounced<[ServiceCall | SimCall]>>();
  private resizeObs?: ResizeObserver;
  private interObs?: IntersectionObserver;
  private onVis = () => {
    const v = this.isShown();
    this.scene?.setVisible(v);
    for (const id of this.addr.keys()) this.updateLive(id);
    this.kickFx();
    this.syncCamera();
  };
  private addr = new Map<string, Addressable>();
  /** what each stage 3 device last showed in 3D, and values just chosen in its panel (slider, ±) */
  private devVisual = new Map<string, DeviceVisual>();
  private devPending = new Map<string, { v: number; until: number }>();
  private zoneSeen = new Map<string, string | undefined>();
  private fxRaf = 0;
  private fxLast = 0;
  private inView = true;
  private returnFocus?: string;

  constructor() {
    super();
    this._tick = 0;
    this._orbit = false;
    this._recOrbit = !reducedMotion();
    this._zonesShown = true;
    this._readingsShown = true;
    this._night = true; // until the first states arrive: night, the real lights pop
    this._dayNight = "auto";
    this._style = "normal";
    this._viewMode = "3d";
    this._compact = false;
    this._stageW = 0;
    this._sim = false;
    this._showAll = false;
    this._ambience = { ...NO_AMBIENCE };
    this._menuTab = loadMenuTab(sessionStore()) ?? "luces";
    this._ahorro = false;
    this._tvLights = false;
    this._fit = {};
    this._away = false;
    this._sheetFull = false;
    this._hintSeen = flagOn(HINT_SEEN_KEY);
    this._powerShown = false;
    this._tempShown = false;
  }

  // ---------- language ----------

  /** Home Assistant's language: es* Spanish, anything else English. */
  private get uiLang(): Lang {
    return langOf(this._hass);
  }

  /** Texts in Home Assistant's language. */
  private get t(): T {
    return translator(this.uiLang);
  }

  /** A text with one value in bold (e.g. «Toca donde está **Lámpara**…»). */
  private bold(key: Key, name: string, value: string) {
    const [before, after = ""] = this.t(key, { [name]: "\u0000" }).split("\u0000");
    return html`${before}<strong>${value}</strong>${after}`;
  }

  private pct(n: number) {
    return percent(this.uiLang, n);
  }

  /** Number format and weather words for the readings strip (HA's regional settings). */
  private get fmt() {
    const t = this.t;
    return { locale: numberLocale(this._hass), condition: (state: string) => (`weather.${state}` in TEXT_KEYS ? t(`weather.${state}` as Key) : undefined) };
  }

  private colorLabel = (color: string) => (`color.${color}` in TEXT_KEYS ? this.t(`color.${color}` as Key) : undefined);

  // ---------- Lovelace API ----------

  setConfig(config: CardConfig) {
    if (this.videoDay) return; // the video mode draws its file's config
    this.applyConfig(resolveConfig(config), config.height !== undefined); // throws -> HA shows an error card
    this.rawConfig = config;
    // own element files (room.element_files): fetched once per page; the room is rebuilt when they arrive
    for (const url of this._config?.room.elementFiles ?? []) {
      if (elementFileLoaded(url)) continue;
      void loadElementFile(url).then(() => {
        if (this.rawConfig !== config) return;
        try {
          this.applyConfig(resolveConfig(config), config.height !== undefined);
        } catch (e) {
          console.warn("ha-plano-3d:", (e as Error).message);
        }
      });
    }
  }
  /** the last YAML (to re-apply when an element file arrives) */
  private rawConfig?: CardConfig;

  /** A resolved config (from setConfig, or a day file's in the video mode) applied. */
  private applyConfig(resolved: ResolvedConfig, heightSet: boolean) {
    this._config = resolved;
    // virtual covers (3D only): their positions as this browser left them
    this.virtualPos = loadVirtualCovers(browserStorage());
    this.virtualStates = virtualCoverStates(this._config.devices, this.virtualPos, (d) => d.name ?? "");
    this.heightSet = heightSet;
    // a selected light or device the new config no longer has: its panel closes (it would fall through to a light's)
    const sel = this._selected;
    if (sel?.includes(".") && !this._config.lights.some((l) => l.entity === sel) && !this.deviceOf(sel)) this._selected = undefined;
    const resident = residentOfPick(sel);
    if (resident && !this._config.residents.some((r) => r.id === resident)) this._selected = undefined;
    if (this._close && !this._config.residents.some((r) => r.id === this._close)) this.leaveClose();
    // with the Vista menu hidden nobody can change the view options: the YAML defaults apply, not this browser's
    const viewStore = this._config.menu.view ? browserStorage() : null;
    this._ambience = loadAmbience(this._config.ambience, browserStorage());
    if (!viewStore) this._ambience.vignette = this._config.ambience.vignette;
    this._ahorro = loadPowerSaving(this._config.powerSaving, viewStore);
    this._dayNight = loadDayNight(this._config.dayNight, viewStore);
    this._style = loadStyle(this._config.style, viewStore);
    this._viewMode = loadViewMode(this._config.viewMode, viewStore);
    const flag = (k: string) => {
      try {
        return browserStorage()?.getItem(k) === "1";
      } catch {
        return false;
      }
    };
    // a hidden switch is off (its stored value is kept for when it comes back)
    this._tvLights = this.offered("scenes") && flag(TV_LIGHTS_KEY);
    this._readingsShown = !this._config.menu.view || !flag(READINGS_HIDDEN_KEY);
    this._powerShown = !!this._config.menu.view && flag(POWER_SHOWN_KEY);
    this._tempShown = !!this._config.menu.view && flag(TEMP_SHOWN_KEY);
    this.infoSig = this.tempSig = this.powerSig = "";
    this._live = this.offered("live") && flag(LIVE_KEY);
    this._liveLights = this.offered("live") && flag(LIVE_LIGHTS_KEY);
    if (!this.offered("simulation") && this._sim) this.setSimulation(false);
    const rkey = JSON.stringify(this._config.residents);
    if (rkey !== this.residentsKey) {
      this.residentsKey = rkey;
      this.residentsShown = false;
      this.residentGoalNow = undefined;
    }
    this.syncLiveTimer();
    this.applyPower();
    this.applyAmbience();
    if (this.scene && JSON.stringify(this.scene.room) !== JSON.stringify(this._config.room)) {
      // another room: the scene is rebuilt from scratch (walls, furniture and spots are built once)
      this.dropScene();
      void this.updateComplete.then(() => this.initScene());
    } else if (this.scene) {
      this.applyViewMode(true);
      this.scene.setPixelStyle(this._config.experimentalStyle === "pixel");
      this.applyStyle();
      this.scene.setLights(this._config.lights);
      this.scene.setSensors(this._config.presence);
      this.scene.setDevices(this._config.devices);
      this.scene.setWindows(this.windows.map((w) => ({ id: w.id, wall: w.ref.wall, index: w.ref.index })));
      this.devVisual.clear();
      this.applyTvAndReadings();
      for (const a of this.addr.values()) a.live?.stop();
      this.addr.clear();
      this.seen.clear();
      this.zoneSeen.clear();
      this.syncScene();
      // the editor's preview: residents, `fun` and `seasonal` apply at once, not on the next state change
      this.syncResidents();
      this.syncSeason();
    }
  }

  set hass(hass: Hass) {
    const lang = langOf(this._hass);
    this._hass = hass;
    if (langOf(hass) !== lang) this.requestUpdate(); // the language changed in the user's profile
    if (this.simulator) this.merged = mergeStates(hass.states, this.simulator.states);
    this.onStates();
  }

  /** Real or simulated states changed: sync the scene, running indicators and the roulette panel. */
  private onStates() {
    // re-render when the scenes' scripts start/stop (running indicators)
    // and the quick buttons' scripts and `active` entities (lit while running or playing)
    const quick = this._config?.quickActions?.items ?? [];
    const sig = [...this.actions(), ...quick]
      .map((a) => (a.kind === "service" ? this.states[a.target.entity_id]?.state : ""))
      .concat(quick.map((q) => (q.active ? this.states[q.active]?.state : "")))
      .join("|");
    const actionsChanged = sig !== this.actionSig;
    this.actionSig = sig;
    this.applyDayNight();
    if (this.syncScene() || actionsChanged) this._tick++;
    this.syncPulse();
    this.checkMoment();
    if (this.syncRealTv()) this._tick++;
    // readings strip: re-render only when a shown value changes
    const rsig = this._config ? this._config.readings.map((r) => readingView(r, this.states, this.fmt).text).join("|") : "";
    if (rsig !== this.readingsSig) {
      this.readingsSig = rsig;
      this._tick++;
    }
    if (this.syncRoomInfo()) this._tick++;
    if (this._sheet) this.updateSheet();
    this.syncResidents();
    this.syncSeason();
    this.stateListeners.forEach((fn) => fn());
  }

  get hass(): Hass | undefined {
    return this._hass;
  }

  /** virtual covers (3D only): positions by made-up entity id, and their entities (undefined when there are none) */
  private virtualPos: Record<string, number> = {};
  private virtualStates?: Record<string, HassEntity>;
  private statesMemo?: { base: Record<string, HassEntity>; virt?: Record<string, HassEntity>; snap?: Record<string, HassEntity>; out: Record<string, HassEntity> };

  /** What the card shows: the real states, or the simulated overlay on top of them; plus the virtual covers. */
  private get states(): Record<string, HassEntity> {
    const base = (this.simulator ? this.merged : this._hass?.states) ?? {};
    const virt = this.virtualStates;
    const snap = this.replaySnap;
    if (!virt && !snap) return base;
    const m = this.statesMemo;
    if (m && m.base === base && m.virt === virt && m.snap === snap) return m.out;
    // «Repetir el día»: the replayed states on top of everything (live changes do not show through)
    const out = { ...base, ...virt, ...snap };
    this.statesMemo = { base, virt, snap, out };
    return out;
  }

  /**
   * A call for a virtual cover: moved here (and remembered in this browser), never sent to Home Assistant nor to
   * the simulator. Returns false for any other call.
   */
  private virtualCall(call: SimCall): boolean {
    const id = virtualTarget(call);
    if (!id) return false;
    const st = this.virtualStates?.[id];
    if (!st) return true; // a virtual id the config no longer has: nothing to move, nothing to send
    const pos = virtualCoverCall(st, call);
    if (pos === undefined) return true;
    this.virtualPos = { ...this.virtualPos, [id]: pos };
    saveVirtualCovers(this.virtualPos, browserStorage());
    this.virtualStates = { ...this.virtualStates, ...virtualCoverStates(this._config?.devices.filter((d) => d.entity === id) ?? [], this.virtualPos, (d) => d.name ?? "") };
    this.onStates();
    this._tick++;
    return true;
  }

  getCardSize() {
    const px = parseInt(this._config?.height ?? "420", 10);
    return Math.max(4, Math.round((Number.isFinite(px) ? px : 420) / 50));
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: 8, min_rows: 5 };
  }

  /** "Add card": the generic room with no lights (lights, sensors and TV are added in the editor or YAML). */
  static getStubConfig() {
    return stubConfig();
  }

  /** Home Assistant's visual editor for this card (defined on first use; same bundle). */
  static async getConfigElement() {
    const { defineEditor } = await import("./editor");
    defineEditor();
    return document.createElement("ha-plano-3d-card-editor");
  }

  // ---------- lifecycle ----------

  // ---------- "Modo vivo" ----------

  private toggleLive() {
    this._live = !this._live;
    setFlag(LIVE_KEY, this._live);
    if (!this._live) this.liveSched?.end(Date.now()); // off ends any event, launched ones too
    this.syncLiveTimer();
  }

  private toggleLiveLights() {
    this._liveLights = !this._liveLights;
    setFlag(LIVE_LIGHTS_KEY, this._liveLights);
  }

  /**
   * The 1 s scheduler tick exists while the card is connected and Modo vivo is on or a launched event
   * plays (with Modo vivo off it stops when that event ends).
   */
  private syncLiveTimer() {
    const want = this.isConnected && (this._live || !!this.liveSched?.current);
    if (want && !this.liveTimer) {
      this.liveSched ??= new LiveScheduler(this.liveRng, Date.now());
      this.liveTimer = setInterval(() => this.liveTick(), 1000);
    } else if (!want) {
      if (this.liveTimer) clearInterval(this.liveTimer);
      this.liveTimer = undefined;
      this.liveSched = undefined;
      this._liveEvent = undefined;
      this.scene?.stopLiveEvent(true);
    }
  }

  private liveContext(now = Date.now()): LiveContext {
    return {
      simulating: !!this.simulator,
      // a script action is running (stop_with scripts, which only stop others, do not count)
      busy: runningScripts(this.actions(), this.states).length > 0 || !!this._sheet?.run?.running,
      sinceUserMs: now - this.lastUser,
      printing: !!this._print,
      hidden: !this.isShown(),
      powerSaving: !this.profile.decorativeMotion,
      tvOn: !!this._tv,
      auto: this._live,
      supported: this.roomEvents(),
    };
  }

  private liveTick() {
    const sched = this.liveSched;
    if (!sched || !this.scene) return;
    const now = Date.now();
    const action = sched.tick(now, this.liveContext(now));
    if (action?.stop) {
      this.scene.stopLiveEvent();
      this._liveEvent = undefined;
      this.syncLiveTimer();
    }
    if (action?.start) this.startLiveEvent(action.start.id, action.start.durationMs);
  }

  /** Modo vivo events this room has a place for (a room without a table has no board games…). */
  private liveList(): LiveEvent[] {
    const cfg = this._config;
    // the residents live in the room: no pet walks in and out on top of them
    const pets = !this.funParts().residents;
    return cfg ? liveEvents(cfg.live).filter((ev) => eventSupported(cfg.room, ev) && (pets || ev.kind !== "pet")) : [];
  }

  private roomEvents(): string[] {
    return this.liveList().map((e) => e.id);
  }

  /** An event's menu name: the configured one, else the built-in name in HA's language. */
  private liveName(ev: LiveEvent): string {
    if (ev.name) return ev.name;
    if (ev.kind === "game") return this.t("live.game");
    if (ev.kind === "pet") return this.t(`live.${ev.model}`);
    return `live.${ev.id}` in TEXT_KEYS ? this.t(`live.${ev.id}` as Key) : ev.id;
  }

  private roomHas(extra: string): boolean {
    return !!this._config && roomSupports(this._config.room, extra);
  }

  /** One compact menu tile: icon left of a label of at most two lines, plus an optional small status line. */
  private tile(o: { icon?: string; name: string; label?: string; tag?: unknown; cls?: string; pressed?: boolean; busy?: boolean; disabled?: boolean; onClick: () => void }) {
    return html`<button
      class="mi ${o.cls ?? ""}"
      title=${o.label ?? o.name}
      aria-label=${o.label ?? nothing}
      aria-pressed=${o.pressed === undefined ? nothing : o.pressed ? "true" : "false"}
      aria-busy=${o.busy === undefined ? nothing : o.busy ? "true" : "false"}
      ?disabled=${!!o.disabled}
      @click=${o.onClick}
    >
      ${o.icon ? html`<ha-icon class="micon" .icon=${o.icon} aria-hidden="true"></ha-icon>` : nothing}
      <span class="mtext"><span class="mname">${o.name}</span>${o.tag ? html`<span class="mtag">${o.tag}</span>` : nothing}</span>
    </button>`;
  }

  /** An on/off setting: "Activado"/"Apagado" and amber when on; `sub` marks one that depends on the tile before it. */
  private toggleTile(icon: string, name: string, on: boolean, onClick: () => void, o: { disabled?: boolean; sub?: boolean; title?: string } = {}) {
    return this.tile({ icon, name, cls: `visual amb ${o.sub ? "dep" : ""} ${on ? "on" : ""}`, pressed: on, disabled: o.disabled, tag: on ? this.t("card.on") : this.t("card.off"), onClick });
  }

  /** A real HA script/scene or a view action: no status line, only "En curso" while a script runs. */
  private actionTile(a: Action) {
    const run = actionRunning(a, this.states) || this._flash === a.name;
    return this.tile({
      icon: a.icon,
      name: a.name,
      cls: `${a.kind} ${run ? "running" : ""}`,
      busy: run,
      tag: run ? html`<span class="spin" aria-hidden="true"></span>${this.t("card.running")}` : undefined,
      onClick: () => this.runAction(a),
    });
  }

  /** A headed group of tiles inside a menu panel. */
  private menuSection(id: string, title: string, tiles: unknown, lead: unknown = nothing) {
    return html`<div class="msec" role="group" aria-labelledby="sec-${id}">
      <p class="mh" id="sec-${id}">${title}</p>
      ${lead}
      <div class="mgrid">${tiles}</div>
    </div>`;
  }

  private onTabKey(e: KeyboardEvent, current: MenuTabId, tabs: readonly MenuTab[]) {
    const next = tabFromKey(current, e.key, tabs);
    if (!next) return;
    e.preventDefault();
    this.selectTab(next);
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`#tab-${next}`)?.focus());
  }

  /** Switches the Escenas tab (remembered for the browser session) and shows the new list from its top. */
  private selectTab(id: MenuTabId) {
    this._menuTab = id;
    saveMenuTab(id, sessionStore());
    void this.updateComplete.then(() => {
      const panel = this.renderRoot.querySelector<HTMLElement>(".mpanel");
      if (panel) panel.scrollTop = 0;
    });
  }

  /** The 3D ambience toggles this room has a place for (the vignette is a view option, in Vista). */
  private ambienceKeys(): AmbienceKey[] {
    return this.offered("ambience") ? AMBIENCE_KEYS.filter((k) => k !== "vignette" && this.roomHas(k)) : [];
  }

  /**
   * Escenas › 3D: only the drawing changes. Pantalla 3D (shortcut to the TV panel), Modo vivo (its switch, then «Lanzar ahora» with its events,
   * disabled where they could not run) and Ambiente (pumpkin, rain). The TV shows are in the TV's panel and
   * the figures in the printer's; the switches that drive real lights from the 3D are in the Luces tab.
   */
  private render3d() {
    const ctx = this.liveContext();
    const live = this.offered("live");
    const amb = this.ambienceKeys();
    return html`${this.roomHas("tv") ? this.menuSection("pantalla3d", this.t("tv.screen3d"), this.screenShortcut()) : nothing}
    ${live
      ? html`${this.menuSection("vivo", this.t("menu.live"), this.toggleTile("mdi:home-heart", this.t("menu.live"), this._live, () => this.toggleLive()))}
        ${this.liveList().length
          ? this.menuSection(
              "lanzar",
              this.t("menu.launch"),
              this.liveList().map((ev) => {
                const on = this._liveEvent === ev.id;
                return this.tile({
                  icon: liveIcon(ev),
                  name: this.liveName(ev),
                  cls: `visual ${on ? "on running" : ""}`,
                  pressed: on,
                  disabled: !on && liveBlocked(ev.id, ctx),
                  tag: on ? this.t("card.running") : undefined,
                  onClick: () => this.launchLive(ev.id),
                });
              }),
            )
          : nothing}`
      : nothing}
    ${amb.length ? this.menuSection("ambiente", this.t("menu.ambience"), amb.map((k) => this.toggleTile(AMBIENCE_ICONS[k], this.t(`ambience.${k}`), this._ambience[k], () => this.toggleAmbience(k)))) : nothing}
    ${this.funParts().simon ? this.menuSection("juegos3d", this.t("menu.games"), this.tile({ icon: "mdi:lightbulb-on", name: this.t("simon.tile"), cls: `visual ${this._simon ? "on running" : ""}`, pressed: !!this._simon, onClick: () => this.openSimon() })) : nothing}`;
  }

  /** Escenas › 3D › Pantalla 3D: a shortcut to the TV's panel, where the shows and the camera are. */
  private screenShortcut() {
    const screen = this.screenName();
    return this.tile({
      icon: "mdi:television-play",
      name: this.t("tv.screen3d_open"),
      cls: `visual ${screen ? "on running" : ""}`,
      tag: screen ?? undefined,
      onClick: () => {
        this._menu = undefined;
        this.userActed();
        this.select("tv");
      },
    });
  }

  /** Tiles in the 3D tab (it is hidden with none). */
  private count3d(): number {
    return (this.offered("live") ? 1 + this.liveList().length : 0) + this.ambienceKeys().length + (this.funParts().simon ? 1 : 0) + (this.roomHas("tv") ? 1 : 0);
  }

  /** «Siguen al 3D»: the switches that let the 3D drive real lights (they live with the real lights, never among the 3D-only ones). */
  private followTiles() {
    const out = [];
    if (this.offered("live") && this.hasLiveScenes()) {
      out.push(
        this.tile({
          icon: "mdi:lightbulb-group",
          name: this.t("menu.live_lights"),
          cls: `visual amb dep ${this._liveLights ? "on" : ""}`,
          pressed: this._liveLights,
          disabled: !this._live,
          tag: !this._live ? this.t("menu.needs_live") : this._liveLights ? this.t("card.on") : this.t("card.off"),
          onClick: () => this.toggleLiveLights(),
        }),
      );
    }
    if (this._config?.tvLights.length && this.roomHas("tv")) out.push(this.toggleTile("mdi:lightbulb-auto", this.t("menu.tv_lights"), this._tvLights, () => this.toggleTvLights()));
    return out;
  }

  /** The 3D screen of the TV (display only): the shows, the configured camera, and back to the real TV or off. */
  private renderScreen3d() {
    const tv = this._tv;
    const cam = this._config?.camera;
    const running = (on: boolean) => (on ? this.t("card.running") : undefined);
    return html`<div class="msec" role="group" aria-labelledby="sec-pantalla">
      <p class="mh" id="sec-pantalla">${this.t("tv.screen3d")}</p>
      <div class="mgrid">
        ${TV_SHOWS.map((sh) =>
          this.tile({ icon: "mdi:television-play", name: this.t(`tvshow.${sh.id}` as Key), cls: `visual ${tv === sh.id ? "on running" : ""}`, pressed: tv === sh.id, tag: running(tv === sh.id), onClick: () => this.startTv(sh.id) }),
        )}
        ${cam && this.states[cam.entity]
          ? this.tile({
              icon: "mdi:cctv",
              name: cameraName(cam, this.states, this.t("camera.default_name")),
              cls: `visual ${tv === CAMERA_TV_ID ? "on running" : ""}`,
              pressed: tv === CAMERA_TV_ID,
              tag: tv === CAMERA_TV_ID ? html`<span role="status">${this._camStatus ? this.t(`camera.${this._camStatus}`) : this.t("card.running")}</span>` : undefined,
              onClick: () => this.startTv(CAMERA_TV_ID),
            })
          : nothing}
        ${this._config?.tv && tv && nowPlaying(this.states, this._config.tv)
          ? this.tile({ icon: "mdi:television", name: this.t("menu.show_real_tv"), cls: "visual", onClick: () => this.stopTv() })
          : this.tile({ icon: "mdi:television-off", name: this.t("menu.tv_off"), cls: "visual", disabled: !tv, onClick: () => this.stopTv() })}
      </div>
      ${this._config?.tv ? html`<p class="fxhint">${this.t("tv.screen_help")}</p>` : nothing}
    </div>`;
  }

  /** The name of what the 3D screen shows (a show, the camera), for the TV's panel. */
  private screenName(): string | undefined {
    const tv = this._tv;
    if (!tv) return undefined;
    if (tv === CAMERA_TV_ID) return this.cameraLabel();
    return `tvshow.${tv}` in TEXT_KEYS ? this.t(`tvshow.${tv}` as Key) : tv;
  }

  /** The printer's panel: figures to print in 3D only (the real printer and its light are not touched). */
  private renderPrinterPanel() {
    return html`
      <section class="panel" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
        ${this.header({
          icon: "mdi:printer-3d",
          color: "#c9d3e0",
          name: this.t("printer.title"),
          state: this._print ? (this._printPct >= 100 ? this.t("print.done") : this.t("print.progress", { pct: this.pct(this._printPct) })) : this.t("printer.idle"),
        })}
        <div class="msec" role="group" aria-labelledby="sec-figuras">
          <p class="mh" id="sec-figuras">${this.t("printer.figures")}</p>
          <div class="mgrid">
            ${FIGURES.map((f) =>
              this.tile({ icon: "mdi:printer-3d-nozzle", name: f.name, cls: `visual ${this._print === f.id ? "on running" : ""}`, pressed: this._print === f.id, tag: this._print === f.id ? this.t("card.running") : undefined, onClick: () => this.startPrint(f.id) }),
            )}
          </div>
        </div>
        <p class="fxhint">${this.t("printer.help")}</p>
      </section>
    `;
  }

  /** "Luces": everything that changes the real lights, under Modos, Programas and any custom heading. */
  private renderLights(sections: ActionSection[]) {
    const running = runningScripts(this.actions(), this.states);
    const follow = this.followTiles();
    return html`${running.length
      ? this.menuSection(
          "encurso",
          this.t("menu.running"),
          running.map(
            (a) => html`${this.actionTile(a)}${this.tile({ icon: "mdi:stop", name: this.t("menu.stop"), cls: "visual stop", label: this.t("menu.stop_x", { name: a.name }), onClick: () => this.stopAction(a) })}`,
          ),
        )
      : nothing}
    ${sections.map((g, i) => this.menuSection(`l${i}`, this.sectionTitle(g.title), g.items.map((a) => this.actionTile(a))))}
    ${follow.length ? this.menuSection("siguen", this.t("menu.follow_3d"), follow) : nothing}
    ${this.funParts().roulette ? this.menuSection("juegos", this.t("menu.games"), this.tile({ icon: "mdi:dice-multiple", name: this.t("roulette.title"), cls: "service", onClick: () => this.openOwnRoulette() })) : nothing}`;
  }

  /** «Detener» under En curso: the program's `stop_with` script, else script.turn_off (scripts are not simulated). */
  private stopAction(a: ServiceAction) {
    this.userActed();
    if (this.simulator) return this.showError(this.t("card.not_simulated"));
    this.callHa(stopCall(a)).catch((e: Error) => this.showError(this.t("card.ha_rejected", { error: String(e?.message ?? e) })));
  }

  /** The built-in section titles in HA's language; the config's own titles as written. */
  private sectionTitle(title: string): string {
    const builtIn: Record<string, Key> = { [MODES]: "menu.modes", [PROGRAMS]: "menu.programs", [DEFAULT_SECTION]: "menu.actions" };
    return builtIn[title] ? this.t(builtIn[title]) : title;
  }

  /**
   * Vista: Cámara (the saved views, centrar, órbita, the config's focus actions), Mostrar (presence zones,
   * readings), Aspecto (day / night as a segmented control, vignette) and Avanzado (Modo ahorro, Simulación).
   */
  private renderView(actions: Action[]) {
    const zones = actions.filter((a) => a.kind === "visual" && a.effect === "zones");
    const others = actions.filter((a) => !zones.includes(a));
    const show = [
      ...zones.map((a) => this.toggleTile(a.icon ?? "mdi:map-marker-radius", a === ZONES_TOGGLE ? this.t("view.zones") : a.name, this._zonesShown, () => this.runAction(a))),
      ...(this.hasReadings() ? [this.toggleTile("mdi:thermometer", this.t("view.readings"), this._readingsShown, () => this.toggleReadings())] : []),
      ...(this.powerSensors().length ? [this.toggleTile("mdi:flash-outline", this.t("view.power"), this._powerShown, () => this.togglePower())] : []),
      ...(hasTempReadings(this._config!.readings) ? [this.toggleTile("mdi:thermometer-lines", this.t("view.temperature"), this._tempShown, () => this.toggleTemp())] : []),
    ];
    const views = this.offered("views") ? this._config!.room.views : [];
    return html`${this.menuSection(
      "camara",
      this.t("view.camera"),
      html`${views.map((v) => this.tile({ icon: "mdi:camera-outline", name: this.viewName(v), cls: "visual view", onClick: () => this.goView(v) }))}
      ${this.tile({ icon: "mdi:image-filter-center-focus", name: this.t("card.center"), cls: "visual center", onClick: () => this.recenter() })}
      ${this.tile({
        icon: "mdi:rotate-3d-variant",
        name: this.t("view.orbit"),
        cls: `visual amb ${this._orbit ? "on" : ""}`,
        pressed: this._orbit,
        disabled: !this.profile.orbit || this._viewMode === "top",
        tag: this._orbit ? this.t("card.on") : this.t("card.off"),
        onClick: () => this.profile.orbit && this._viewMode !== "top" && this.setOrbit(!this._orbit),
      })}
      ${others.map((a) => this.actionTile(a))}`,
      this.renderViewMode(),
    )}
    ${show.length ? this.menuSection("mostrar", this.t("view.show"), show) : nothing}
    <div class="msec" role="group" aria-labelledby="sec-aspecto">
      <p class="mh" id="sec-aspecto">${this.t("view.look")}</p>
      ${this.renderDayNight()} ${this.renderStyle()}
      <div class="mgrid">${this.toggleTile(AMBIENCE_ICONS.vignette, this.t("ambience.vignette"), this._ambience.vignette, () => this.toggleAmbience("vignette"))}</div>
    </div>
    ${this.menuSection(
      "avanzado",
      this.t("view.advanced"),
      html`${this.toggleTile("mdi:leaf", this.t("view.power_saving"), this._ahorro, () => this.toggleAhorro())}
      ${this.canReplay() ? this.tile({ icon: "mdi:history", name: this.t("replay.title"), cls: "visual replay", tag: this.t("replay.tag"), onClick: () => void this.startReplay() }) : nothing}
      ${this.offered("simulation")
        ? this.tile({
            icon: "mdi:flask-outline",
            name: this.t("view.simulation"),
            cls: `visual amb sim ${this._sim ? "on" : ""}`,
            pressed: this._sim,
            tag: this._sim ? this.t("view.simulation_tag_on") : this.t("card.off"),
            onClick: () => this.setSimulation(!this._sim),
          })
        : nothing}`,
    )}`;
  }

  /** 3D / Desde arriba as a segmented control (the first thing under Cámara). */
  private renderViewMode() {
    return this.segmented<ViewMode>({
      id: "viewmode",
      modes: [...VIEW_MODES],
      current: this._viewMode,
      aria: this.t("view.mode"),
      label: (m) => this.t(`viewmode.${m}`),
      title: (m) => this.t(`viewmode.${m}_title`),
      set: (m) => this.setViewMode(m),
    });
  }

  /** Día / Noche as a segmented control. */
  private renderDayNight() {
    return this.segmented<DayNight>({
      id: "daynight",
      modes: ["auto", "day", "night"],
      current: this._dayNight,
      aria: this.t("view.day_night"),
      label: (m) => (m === "auto" ? this.t("daynight.auto_short") : this.t(`daynight.${m}`)),
      title: (m) => this.t(`daynight.${m}`),
      set: (m) => this.setDayNight(m),
    });
  }

  /** Estilo (normal, Plano técnico, Plano de noche) as a segmented control; not offered with the pixel style (it wins). */
  private renderStyle() {
    if (this._config?.experimentalStyle === "pixel") return nothing;
    return this.segmented<CardStyle>({
      id: "style",
      modes: [...STYLES],
      current: this._style,
      aria: this.t("view.style"),
      label: (m) => this.t(`style.${m}`),
      title: (m) => this.t(`style.${m}_title`),
      set: (m) => this.setStyle(m),
    });
  }

  /** A segmented control (a radio group: arrows move and choose, like any radio group). */
  private segmented<M extends string>(o: { id: string; modes: M[]; current: M; aria: string; label: (m: M) => string; title: (m: M) => string; set: (m: M) => void }) {
    const { modes } = o;
    const n = modes.length;
    const onKey = (e: KeyboardEvent) => {
      const i = modes.indexOf(o.current);
      const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? modes[(i + 1) % n] : e.key === "ArrowLeft" || e.key === "ArrowUp" ? modes[(i + n - 1) % n] : e.key === "Home" ? modes[0] : e.key === "End" ? modes[n - 1] : undefined;
      if (!next) return;
      e.preventDefault();
      o.set(next);
      void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`.seg[data-seg="${o.id}"] [data-mode="${next}"]`)?.focus());
    };
    return html`<div class="seg" data-seg=${o.id} role="radiogroup" aria-label=${o.aria} @keydown=${onKey}>
      ${modes.map(
        (m) => html`<button
          role="radio"
          data-mode=${m}
          class=${o.current === m ? "on" : ""}
          aria-checked=${o.current === m ? "true" : "false"}
          tabindex=${o.current === m ? "0" : "-1"}
          title=${o.title(m)}
          @click=${() => o.set(m)}
        >
          ${o.label(m)}
        </button>`,
      )}
    </div>`;
  }

  /** Luces: show every marker in the view, then the card's lights (plus TV and presence sensors); a tap opens its controls. */
  private renderLightsMenu() {
    const states = this.states;
    const open = (id: string) => {
      this._menu = undefined;
      this.userActed();
      this.select(id);
    };
    const lights = this._config!.lights.map((l) => {
      const st = states[l.entity];
      const c = controlsFor(st);
      const d = displayColor(st);
      const tag = !c.available ? this.t("presence.unavailable") : d.lit ? this.pct(Math.round(d.level * 100)) : this.t("light.state_off");
      return this.tile({
        icon: !c.available ? "mdi:lightbulb-alert-outline" : d.lit ? "mdi:lightbulb-on" : "mdi:lightbulb-outline",
        name: this.nameOf(l.entity),
        cls: `visual ${d.lit ? "on" : ""}`,
        tag,
        onClick: () => open(l.entity),
      });
    });
    // the TV (real, or only its 3D screen) and the printer open their panels from here too (keyboard users)
    const tvSt = this._config!.tv && states[this._config!.tv.entity];
    const screen = this.screenName();
    const tv = this.roomHas("tv")
      ? this.tile({
          icon: "mdi:television",
          name: tvSt?.attributes.friendly_name ?? this.t("tv.default_name"),
          cls: `visual ${screen ? "on" : ""}`,
          tag: tvSt ? (mediaControls(tvSt).on ? this.t("tv.state_on") : this.t("tv.state_off")) : screen ?? this.t("tv.screen_idle"),
          onClick: () => open("tv"),
        })
      : nothing;
    const printer = this.roomHas("printer")
      ? this.tile({ icon: "mdi:printer-3d-nozzle", name: this.t("printer.title"), cls: `visual ${this._print ? "on" : ""}`, tag: this._print ? this.t("card.running") : this.t("printer.idle"), onClick: () => open("printer") })
      : nothing;
    const sensors = this._config!.presence.map((p, i) => this.tile({ icon: "mdi:motion-sensor", name: p.name, cls: "visual", onClick: () => open(`sensor:${i}`) }));
    const any = lights.length || this.roomHas("tv") || this.roomHas("printer") || sensors.length;
    // stage 3 devices, one section per kind (`menu: { devices: false }` leaves them in 3D only)
    const devices = this.offered("devices") ? this._config!.devices : [];
    const kinds: [DeviceKind, Key][] = [
      ["cover", "devices.covers"],
      ["opening", "devices.openings"],
      ["climate", "devices.climate"],
      ["switch", "devices.switches"],
    ];
    const deviceSections = kinds.map(([kind, title]) => {
      const items = devices.filter((d) => d.kind === kind);
      if (!items.length) return nothing;
      return this.menuSection(
        `dev-${kind}`,
        this.t(title),
        items.map((d) => {
          const st = states[d.entity];
          return this.tile({ icon: deviceIcon(d, st), name: this.nameOf(d.entity), cls: `visual ${deviceOn(d, st) ? "on" : ""}`, tag: deviceState(d, st, this.t, (n) => this.pct(n), this.tempFmt()), onClick: () => open(d.entity) });
        }),
      );
    });
    // windows without a contact sensor (those with one are listed under «Puertas y ventanas» and open the same panel)
    const bare = this.offered("devices") ? this.windows.filter((w) => !w.sensor) : [];
    const windowSection = bare.length
      ? this.menuSection(
          "dev-window",
          this.t("devices.windows"),
          bare.map((w) => this.tile({ icon: "mdi:window-closed-variant", name: this.windowName(w), cls: "visual", tag: this.windowTag(w), onClick: () => open(w.id) })),
        )
      : nothing;
    return html`<div class="mgrid">
        ${this.toggleTile("mdi:map-marker-multiple", this.t("lights.show_all"), this._showAll, () => this.setShowAll(!this._showAll))}
        ${this._config!.lights.length > 1 ? this.toggleTile("mdi:checkbox-multiple-marked-outline", this.t("group.select"), !!this._multi, () => (this._multi ? this.select(undefined) : this.startGroup())) : nothing}
      </div>
      ${lights.length || devices.length ? nothing : html`<p class="mempty">${this.t("card.empty")}</p>`}
      ${any ? this.menuSection("lista", this.t("lights.list"), html`${lights} ${tv} ${printer} ${sensors}`) : nothing}
      ${deviceSections} ${windowSection}`;
  }

  /** "Lanzar evento": runs it now, Modo vivo on or off (replacing the running one); tapping it again ends it. */
  private launchLive(id: string) {
    const now = Date.now();
    if (this._liveEvent === id) {
      this.liveSched?.end(now);
      this._liveEvent = undefined;
      this.scene?.stopLiveEvent();
      this.syncLiveTimer();
      return;
    }
    const sched = this.liveSched ?? new LiveScheduler(this.liveRng, now);
    const action = sched.launch(id, now, this.liveContext(now));
    if (!action?.start) return;
    this.liveSched = sched;
    if (action.stop) this.scene?.stopLiveEvent(true);
    this.startLiveEvent(action.start.id, action.start.durationMs);
    this.syncLiveTimer();
  }

  private startLiveEvent(id: string, ms: number) {
    const ev = this.liveList().find((e) => e.id === id);
    if (!ev) return;
    this._liveEvent = id;
    this.scene?.startLiveEvent(ev, ms, this.liveRng());
    // optional: the matching real scene (through the gate: nothing leaves the card while simulating)
    const sc = this._config?.liveScenes[id];
    if (this._liveLights && sc && this.states[sc]) this.callHa({ domain: "scene", service: "turn_on", data: { entity_id: sc } }).catch(() => {});
  }

  /** Any user action: the running event fades out, and none starts for 60 s. */
  private userActed() {
    this.lastUser = Date.now();
    if (this.liveSched?.interrupt(this.lastUser)) {
      this.scene?.stopLiveEvent();
      this._liveEvent = undefined;
    }
  }

  /** Harness/debug: start an event now. */
  debugLiveEvent(id: string, ms = 90_000) {
    this.startLiveEvent(id, ms);
  }

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener("visibilitychange", this.onVis);
    document.addEventListener("keydown", this.onDocKey);
    window.addEventListener(PLACE_EVENT, this.onPlaceRequest);
    window.addEventListener("resize", this.queueFit);
    this.queueFit();
    if (this.hasUpdated) void this.initScene();
    this.syncLiveTimer();
    this.syncXmasTimer();
  }

  /** Frees the 3D scene and what hangs on it (print job, TV, camera feed, WLED streams, observers). */
  private dropScene() {
    this._close = undefined;
    this._print = undefined;
    this._tv = undefined;
    this.syncCamera();
    this.resizeObs?.disconnect();
    this.interObs?.disconnect();
    for (const a of this.addr.values()) a.live?.stop();
    this.addr.clear();
    this.scene?.dispose();
    this.scene = undefined;
    this.seen.clear();
    this.zoneSeen.clear();
    this.devVisual.clear();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.cancelRecording();
    this.pauseReplay();
    clearTimeout(this.xmasTimer);
    clearTimeout(this.finaleTimer);
    this.xmasTimer = undefined;
    this.syncPanelClock();
    this.stopResidents();
    this.dropUndo();
    this._close = undefined; // its camera goes with the scene
    this._print = undefined; // the scene's dispose frees the print job (and the TV)
    this._tv = undefined;
    this.syncCamera();
    document.removeEventListener("visibilitychange", this.onVis);
    document.removeEventListener("keydown", this.onDocKey);
    window.removeEventListener(PLACE_EVENT, this.onPlaceRequest);
    window.removeEventListener("resize", this.queueFit);
    if (this.fitRaf) cancelAnimationFrame(this.fitRaf);
    this.fitRaf = 0;
    this.fitObs?.disconnect();
    this.fitWatched = [];
    this._placing = undefined;
    this.resizeObs?.disconnect();
    this.interObs?.disconnect();
    for (const a of this.addr.values()) a.live?.stop();
    this.addr.clear();
    if (this.fxRaf) cancelAnimationFrame(this.fxRaf);
    this.fxRaf = 0;
    this.scene?.dispose();
    this.scene = undefined;
    this.seen.clear();
    this.zoneSeen.clear();
    this.devVisual.clear();
    this.senders.forEach((s) => s.flush());
    this.senders.clear();
    if (this._sheet?.run?.running) this.restoreRoulette(true); // the card goes away mid-spin: lights back
    this._sheet?.run?.abort();
    this.closeSimon();
    this.setSimulation(false);
    this.syncLiveTimer();
  }

  protected firstUpdated() {
    void this.initScene();
  }

  private fitRaf = 0;
  private settleUntil = 0;
  private fitObs?: ResizeObserver;
  private fitWatched: Element[] = [];
  /**
   * Re-measures every frame for a while: entering or leaving edit mode, HA moves the card into
   * hui-card-options and its header grows (animated), so one measurement right away is too early.
   */
  private queueFit = () => {
    this.settleUntil = performance.now() + 1500;
    if (this.fitRaf) return;
    const step = () => {
      this.fitRaf = 0;
      this.fitPanel();
      if (performance.now() < this.settleUntil) this.fitRaf = requestAnimationFrame(step);
    };
    this.fitRaf = requestAnimationFrame(step);
  };

  /** Watches the view and the edit wrapper: they resize when the header or the «Editar» bar come and go. */
  private watchFit() {
    const targets = this.layout === "panel" ? ["hui-panel-view", "hui-card-options"].map((t) => closestAcrossShadow(this, t)).filter((e): e is HTMLElement => !!e) : [];
    if (targets.length === this.fitWatched.length && targets.every((t, i) => t === this.fitWatched[i])) return;
    this.fitObs?.disconnect();
    this.fitWatched = targets;
    if (!targets.length) return;
    this.fitObs ??= new ResizeObserver(() => this.queueFit());
    for (const t of targets) this.fitObs.observe(t);
  }

  /** Panel views: fill the window, and while editing leave the «Editar» bar on screen (see panel-fit). */
  private fitPanel() {
    const stage = this.renderRoot?.querySelector<HTMLElement>(".stage");
    if (!stage || !this._config || !this.isConnected) return;
    this.watchFit();
    let editBar: number | undefined;
    let slotBottom: number | undefined;
    let editing = false;
    if (this.preview && this.layout === "panel") {
      // measure the bar itself: hui-card-options may fill the view, so "its bottom minus ours" would also count
      // the gap our own shrinking leaves, and each pass would shrink the stage further (down to the minimum)
      const options = closestAcrossShadow(this, "hui-card-options");
      editBar = options ? editBarHeight(options) : undefined;
      const slot = options?.shadowRoot?.querySelector<HTMLElement>(".card");
      if (slot) slotBottom = slot.getBoundingClientRect().bottom + window.scrollY;
      editing = !!options;
    }
    this.scene?.setEditing(editing);
    const next = panelFit({
      layout: this.layout,
      preview: !!this.preview,
      heightSet: this.heightSet,
      viewport: window.innerHeight,
      stageTop: stage.getBoundingClientRect().top + window.scrollY,
      editBar,
      slotBottom,
    });
    if (next.height !== this._fit.height || next.max !== this._fit.max) this._fit = next;
  }

  protected updated(changed: PropertyValues) {
    if (this._close && this.closeTaken()) this.leaveClose(true);
    if (changed.has("layout") || changed.has("preview") || changed.has("_config") || changed.has("_fit")) this.queueFit();
    if (changed.has("_selected") || changed.has("_multi")) {
      this.placeMarkers(this.lastMarkers);
      this.syncOutline();
      this.scene?.setDeviceSpin(this.deviceOf(this._selected)?.entity);
    }
    if (changed.has("_selected") && this._selected) {
      const panel = this.renderRoot.querySelector<HTMLElement>(".panel");
      panel?.focus();
    }
    this.placePanel();
    this.syncFrame();
    this.syncMoreEdge();
    this.syncPanelEdge();
    this.syncPanelClock();
  }

  /** While a panel is open its «hace 5 min» is redrawn once a minute (no timer at all with every panel closed). */
  private panelClock?: ReturnType<typeof setInterval>;
  private syncPanelClock() {
    const want = !!this._selected && this.isConnected;
    if (want && !this.panelClock) this.panelClock = setInterval(() => this._tick++, 60_000);
    else if (!want && this.panelClock) {
      clearInterval(this.panelClock);
      this.panelClock = undefined;
    }
  }

  /** The selected lamp is outlined in 3D, in the theme's accent color. */
  private syncOutline() {
    const sel = this._selected;
    const isLamp = !!sel && (!!this._config?.lights.some((l) => l.entity === sel) || !!this.deviceOf(sel));
    const accent = getComputedStyle(this).getPropertyValue("--primary-color").trim();
    const color = /^#[0-9a-f]{3,8}$|^rgba?\(/i.test(accent) ? accent : "#ffb53d";
    this.scene?.setSelected(isLamp ? sel! : null, color);
    this.scene?.setMultiSelected(this._multi ?? [], color);
  }

  // ---------- several lamps at once (group.ts) ----------

  /** «Seleccionar» (Luces menu): the group panel opens empty and every marker shows, so lamps can be tapped in. */
  /** «Seleccionar varias» showed every marker: the selection's end hides them again. */
  private groupShowedAll = false;

  private startGroup(first?: string) {
    this._menu = undefined;
    this.userActed();
    this._multi = first ? [first] : [];
    // every lamp's marker shows while picking (which ones can join), however the selection began
    if (!this._showAll) {
      this.setShowAll(true);
      this.groupShowedAll = true; // put back when the selection ends
    }
    this.select("group");
  }

  /**
   * A lamp tapped while selecting joins or leaves the group; Shift/⌘/Ctrl + click starts a selection (with the lamp
   * whose panel is open, if any). True when the tap was taken for that.
   */
  private pickForGroup(entity: string, multi: boolean): boolean {
    const isLight = !!this._config?.lights.some((l) => l.entity === entity);
    if (this._multi) {
      if (isLight) this._multi = toggleMember(this._multi, entity);
      return true;
    }
    if (!multi || !isLight) return false;
    const open = this._selected && this._config?.lights.some((l) => l.entity === this._selected) && this._selected !== entity ? this._selected : undefined;
    this.startGroup(open);
    if (open) this._multi = [open, entity];
    else this._multi = [entity];
    return true;
  }

  /** One change for the whole group, each lamp that has the control; one «Deshacer» for all of them. */
  private groupChange(change: GroupChange, flush = true) {
    const list = this._multi ?? [];
    if (!list.length) return;
    this.userActed();
    this.armUndo(list, this.t("undo.group", { n: list.length }), `panel:group:${[...list].sort().join(",")}`);
    for (const c of groupCalls(this.states, list, change)) {
      const e = String(c.data.entity_id);
      if ("on" in change) this.send(c);
      else this.sendDebounced(`${e}:${"brightness" in change ? "bri" : "hue" in change ? "color" : "ct"}`, c, flush);
      if ("brightness" in change) this.setPending(e, { brightness: change.brightness });
    }
    if ("brightness" in change) this.groupBri = { v: change.brightness, until: Date.now() + 2500 };
    this._tick++;
  }

  private groupBri?: { v: number; until: number };

  private renderGroupPanel() {
    const t = this.t;
    const list = this._multi ?? [];
    const caps = groupCapabilities(this.states, list);
    const on = list.filter((e) => this.states[e]?.state === "on").length;
    const bri = this.groupBri && Date.now() <= this.groupBri.until ? this.groupBri.v : groupBrightness(this.states, list);
    // «Brillo (2 de 3)» when only some lamps have it (it acts on those)
    const some = (n: number) => (n < caps.online ? html` <small>${t("group.some", { n, total: caps.online })}</small>` : nothing);
    const disabled = !caps.online;
    return html`<section class="panel group" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
      ${this.header({
        icon: "mdi:lightbulb-group",
        color: on ? "#ffc75a" : "#8a8f99",
        name: list.length ? t("group.title", { n: list.length }) : t("group.title_empty"),
        state: list.length ? t("group.state", { on, n: list.length }) : t("group.pick"),
        // «Listo» ends the selection (in reach on a phone's sheet too, not under the controls)
        extra: html`<button class="chip gdone" @click=${() => this.select(undefined)}>${t("group.done")}</button>`,
      })}
      ${list.length
        ? html`<p class="gnames">${list.map((e) => this.nameOf(e)).join(" · ")}</p>
            <div class="mrow">
              <button class="chip gbtn" ?disabled=${disabled} @click=${() => this.groupChange({ on: true })}>${t("group.on")}</button>
              <button class="chip gbtn" ?disabled=${disabled} @click=${() => this.groupChange({ on: false })}>${t("group.off")}</button>
            </div>
            ${caps.brightness
              ? html`<label class="row">
                  <span>${t("light.brightness")}${some(caps.brightness)} <output>${this.pct(bri)}</output></span>
                  <input
                    type="range"
                    min="1"
                    max="100"
                    .value=${live(String(Math.max(1, bri)))}
                    aria-label=${t("group.brightness")}
                    @input=${(e: Event) => this.groupChange({ brightness: Number((e.target as HTMLInputElement).value) }, false)}
                    @change=${(e: Event) => this.groupChange({ brightness: Number((e.target as HTMLInputElement).value) })}
                  />
                </label>`
              : nothing}
            ${caps.color
              ? html`<div class="row">
                  <span>${t("light.color")}${some(caps.color)}</span>
                  <div class="swatches" role="group" aria-label=${t("group.color")}>
                    ${SWATCHES.map(([h, sat]) => html`<button class="sw" style="--c:${rgbCss(hsToRgb(h, sat))}" aria-label=${t("light.swatch", { hue: Math.round(h), sat: this.pct(sat) })} @click=${() => this.groupChange({ hue: h, sat })}></button>`)}
                  </div>
                </div>`
              : nothing}
            ${caps.colorTemp
              ? html`<label class="row">
                  <span>${t("light.ct")}${some(caps.colorTemp.count)}</span>
                  <input
                    class="ct"
                    style="--warm:${rgbCss(kelvinToRgb(caps.colorTemp.min))};--cool:${rgbCss(kelvinToRgb(caps.colorTemp.max))}"
                    type="range"
                    min=${caps.colorTemp.min}
                    max=${caps.colorTemp.max}
                    step="50"
                    .value=${live(String(Math.round((caps.colorTemp.min + caps.colorTemp.max) / 2 / 50) * 50))}
                    aria-label=${t("group.ct")}
                    @change=${(e: Event) => this.groupChange({ kelvin: Number((e.target as HTMLInputElement).value) })}
                  />
                </label>`
              : nothing}`
        : html`<p class="fxhint">${t("group.hint")}</p>`}
    </section>`;
  }

  // ---------- brightness drag on a lamp (gestures.ts; the scene classifies the gesture) ----------

  private drag?: { entity: string; start: number; pct: number; snaps: UndoSnap[] };

  /** A vertical drag on this lamp sets its brightness: a configured light that has it, while nothing else holds taps. */
  private canDragBrightness(entity: string): boolean {
    if (this._replay || this._placing || this._multi || this._simon?.pads.includes(entity)) return false;
    if (!this._config?.lights.some((l) => l.entity === entity)) return false;
    const c = controlsFor(this.states[entity]);
    return c.available && c.brightness;
  }

  /**
   * The brightness follows the finger: the 3D lamp at once, Home Assistant (or the simulator) at most every 300 ms
   * and the last value on release, with a «65 %» meter beside the lamp. One «Deshacer» at the end, with the photo
   * taken when the drag began.
   */
  private onDragBrightness(entity: string, phase: "start" | "move" | "end", dy: number) {
    const st = this.states[entity];
    if (phase === "start") {
      // dragging another lamp: the open panel (of something else) gets out of the way
      if (this._selected && this._selected !== entity) this.select(undefined);
      const start = st?.state === "on" && typeof st.attributes.brightness === "number" ? Math.round((st.attributes.brightness / 255) * 100) : 0;
      this.drag = { entity, start, pct: start, snaps: snapshotFor(this.states, [entity]) };
      this.markInteracted();
      this.userActed();
      this.showDragMeter(entity, start);
      return;
    }
    const d = this.drag;
    if (!d || d.entity !== entity) return;
    const stage = this.renderRoot.querySelector<HTMLElement>(".stage");
    const pct = phase === "end" && dy === 0 && d.pct !== d.start ? d.pct : dragPct(d.start, dy, stage?.clientHeight ?? 400);
    if (pct !== d.pct) {
      d.pct = pct;
      this.setPending(entity, { brightness: pct });
      if (st) {
        const preview: HassEntity = { ...st, state: pct > 0 ? "on" : "off", attributes: { ...st.attributes, brightness: pct > 0 ? Math.round(pct * 2.55) : null } };
        this.scene?.updateLight(entity, displayColor(preview), true, this.gammaFor(entity), 0);
      }
      let t = this.senders.get(`${entity}:drag`);
      if (!t) {
        t = throttle((c: ServiceCall | SimCall) => this.send(c), 300);
        this.senders.set(`${entity}:drag`, t);
      }
      t(brightnessCall(entity, pct));
    }
    this.showDragMeter(entity, d.pct);
    if (phase !== "end") return;
    this.senders.get(`${entity}:drag`)?.flush();
    this.drag = undefined;
    setTimeout(() => !this.drag && this.showDragMeter(undefined, 0), reducedMotion() ? 0 : 600);
    if (d.pct !== d.start) this.armUndo([entity], this.t("undo.change", { name: this.nameOf(entity) }), `panel:${entity}`, d.snaps);
    this._tick++;
  }

  /** The «65 %» meter beside the dragged lamp (moved directly, no re-render per pointer move); undefined hides it. */
  private showDragMeter(entity: string | undefined, pct: number) {
    const el = this.renderRoot.querySelector<HTMLElement>(".dragbri");
    if (!el) return;
    const m = entity ? this.lastMarkers.find((x) => x.entity === entity) : undefined;
    el.hidden = !entity;
    if (!entity) return;
    el.querySelector("output")!.textContent = this.pct(pct);
    el.querySelector<HTMLElement>(".dfill")!.style.height = `${pct}%`;
    const stage = this.renderRoot.querySelector<HTMLElement>(".stage");
    const x = m ? m.x : (stage?.clientWidth ?? 0) / 2;
    const y = m ? m.y : (stage?.clientHeight ?? 0) / 2;
    el.style.transform = `translate(${Math.round(x + 22)}px, ${Math.round(y)}px) translateY(-50%)`;
  }

  // ---------- «Panel pegado al objeto» (popover.ts) ----------

  private popSide?: PopoverSide;

  /** What the open panel points at in 3D (its marker id), or undefined when it stays docked. */
  private panelAnchor(): string | undefined {
    const sel = this._selected;
    if (!sel || this._config?.panelPosition !== "anchored" || this._compact) return undefined;
    if (sel.startsWith("reading:") || sel === "group") return undefined;
    return sel;
  }

  /**
   * On a wide card (ANCHOR_MIN_WIDTH) with `panel_position: anchored`, the panel sits next to its object with a
   * pointer, and follows it on every camera frame (the scene calls placeMarkers only when it draws). Anything
   * without a 3D anchor, a narrow card or a phone keeps the docked panel / bottom sheet.
   */
  private placePanel() {
    const panel = this.renderRoot?.querySelector<HTMLElement>(".panel");
    const point = this.renderRoot?.querySelector<HTMLElement>(".ppoint");
    const stage = this.renderRoot?.querySelector<HTMLElement>(".stage");
    const id = this.panelAnchor();
    const m = id && stage && stage.clientWidth >= ANCHOR_MIN_WIDTH ? this.lastMarkers.find((x) => x.entity === id) : undefined;
    if (!panel || !stage || !m) {
      if (panel?.classList.contains("anchored")) {
        panel.classList.remove("anchored");
        panel.style.left = panel.style.top = "";
      }
      if (point) point.hidden = true;
      this.popSide = undefined;
      return;
    }
    panel.classList.add("anchored");
    const p = placePopover({ ax: m.x, ay: m.y, visible: m.visible, w: panel.offsetWidth, h: panel.offsetHeight, W: stage.clientWidth, H: stage.clientHeight, top: 62, bottom: 10, prev: this.popSide });
    this.popSide = p.side;
    panel.style.left = `${Math.round(p.left)}px`;
    panel.style.top = `${Math.round(p.top)}px`;
    if (!point) return;
    point.hidden = p.pointer === null;
    if (p.pointer === null) return;
    point.className = `ppoint ${p.side}`;
    // on the panel's edge facing the object (the panel covers the inner half)
    point.style.left = `${Math.round(p.side === "right" ? p.left : p.left + panel.offsetWidth)}px`;
    point.style.top = `${Math.round(p.top + p.pointer)}px`;
  }

  /**
   * Keeps the room visible beside what covers it: the phone's bar, an open menu or sheet, a light's panel. The
   * covered side is the one that leaves the larger free area (a desktop popover: the right; a phone sheet: the
   * bottom); the scene shifts and zooms its projection into what is left (see SalonScene.setFrameInsets).
   */
  private syncFrame() {
    const stage = this.renderRoot.querySelector<HTMLElement>(".stage");
    if (!this.scene || !stage) return;
    const sr = stage.getBoundingClientRect();
    const ins = { top: 0, right: 0, bottom: 0, left: 0 };
    if (this._compact) ins.bottom = this.renderRoot.querySelector<HTMLElement>(".toolbar.bottom")?.offsetHeight ?? 0;
    // a popover next to its object floats over the room: no reframing for it (the object would move under it)
    const over = this.renderRoot.querySelector<HTMLElement>(".menu, .panel:not(.anchored), .sheet.bottom, .sheet.aside");
    const bar = this.renderRoot.querySelector<HTMLElement>(".closebar");
    if (bar) ins.bottom = Math.max(0, sr.bottom - bar.getBoundingClientRect().top);
    else if (over) {
      const r = over.getBoundingClientRect();
      if ((r.top - sr.top) * sr.width >= (r.left - sr.left) * sr.height) ins.bottom = Math.max(ins.bottom, sr.bottom - r.top);
      else ins.right = Math.max(0, sr.right - r.left);
    }
    this.scene.setFrameInsets(ins, reducedMotion());
  }

  /** A soft fade at the bottom of a menu list while more of it is below (it scrolls). */
  private syncMoreEdge = () => {
    const p = this.renderRoot.querySelector<HTMLElement>(".mpanel");
    if (!p) return;
    const more = p.scrollHeight - p.scrollTop - p.clientHeight > 4;
    p.classList.toggle("more", more);
    p.classList.toggle("less", p.scrollTop > 4);
    // the menu shows a «more below» arrow too: a cut at a section boundary would otherwise look like the end
    p.parentElement?.classList.toggle("more", more);
  };

  /** A lamp's (or the TV's) panel taller than the card fades its bottom edge while it scrolls (overlay scrollbars hide). */
  private syncPanelEdge = () => {
    const p = this.renderRoot.querySelector<HTMLElement>(".panel");
    if (p) p.classList.toggle("more", p.scrollHeight - p.scrollTop - p.clientHeight > 4);
  };
  /**
   * A tap in the room opens a panel while the finger is still being lifted: the click that follows it lands on
   * whatever the panel has put there (Safari). It was not meant for it.
   */
  private roomTapAt = -Infinity;
  private onStageClick = {
    handleEvent: (e: MouseEvent) => {
      if (performance.now() - this.roomTapAt > GHOST_CLICK_MS || e.detail === 0 || (e.target as Element | null)?.localName === "canvas") return;
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    capture: true,
  };
  private onStageScroll = { handleEvent: () => (this.syncMoreEdge(), this.syncPanelEdge()), capture: true };

  /** The «more below» arrow: one screenful further (mouse users; touch and keyboard scroll the list itself). */
  private scrollMenuDown = () => {
    const p = this.renderRoot.querySelector<HTMLElement>(".mpanel");
    p?.scrollBy({ top: p.clientHeight * 0.8, behavior: reducedMotion() ? "auto" : "smooth" });
  };

  /** The phone sheet's handle: a tap toggles half / full height; a drag up opens it fully, down lowers or closes it. */
  private onGripDown = (e: PointerEvent) => {
    this.gripY = e.clientY;
    this.gripDragged = false;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  private onGripUp = (e: PointerEvent) => {
    if (this.gripY === undefined) return;
    const dy = e.clientY - this.gripY;
    this.gripY = undefined;
    if (Math.abs(dy) < 24) return; // a tap: the click toggles
    this.gripDragged = true;
    if (dy < 0) this._sheetFull = true;
    else if (this._sheetFull) this._sheetFull = false;
    else this.closeMenu();
  };

  private onGripClick = () => {
    if (this.gripDragged) {
      this.gripDragged = false;
      return;
    }
    this._sheetFull = !this._sheetFull;
  };

  private async initScene() {
    if (this.scene || this.sceneLoading || !this._config) return;
    const host = this.renderRoot.querySelector<HTMLElement>(".gl");
    if (!host) return;
    this.sceneLoading = true;
    try {
      const { SalonScene } = await import("./scene");
      if (!this.isConnected) return;
      const scene = new SalonScene(host, this._config.room, { preserveDrawingBuffer: videoMode });
      this.scene = scene;
      if (videoMode) scene.setClock(() => this.videoClock);
      scene.onPick = (entity, long, multi) => {
        this.roomTapAt = performance.now();
        this.onFixtureTap(entity, long, multi);
      };
      scene.dragTarget = (entity) => this.canDragBrightness(entity);
      scene.onDragBrightness = (entity, phase, dy) => this.onDragBrightness(entity, phase, dy);
      scene.onTap = (x, y) => this.placeAt(x, y);
      scene.onEmptyTap = () => this.tapOutside();
      scene.onFrame = (m) => this.placeMarkers(m);
      scene.onPrintProgress = (pct) => pct !== this._printPct && (this._printPct = pct);
      scene.onTvColor = (rgb) => this.followTv(rgb);
      scene.onAwayChange = (away) => (this._away = away);
      scene.onUserInteract = () => this.markInteracted();
      scene.onCloseEnd = () => this.closeEnded();
      scene.setZonesShown(this._zonesShown);
      this.fill = undefined;
      this.sunSig = ""; // a new scene: draw the sunlight and the window daylight again
      this.skySig = "";
      this.applyDayNight();
      this.applyAmbience();
      scene.setPowerSaving(this._ahorro);
      scene.setPixelStyle(this._config.experimentalStyle === "pixel");
      this.applyStyle();
      this.applyViewMode(true);
      if (this._orbit && this.profile.orbit) scene.setAutoRotate(true, reducedMotion());
      scene.setLights(this._config.lights);
      scene.setSensors(this._config.presence);
      scene.setDevices(this._config.devices);
      // every window opens its panel («Sol hoy»; with a contact sensor, the sensor's id: its leaf opens the same panel)
      scene.setWindows(this.windows.map((w) => ({ id: w.id, wall: w.ref.wall, index: w.ref.index })));
      scene.setDeviceMotion(this.profile.decorativeMotion, !reducedMotion());
      this.residentsShown = false;
      this.seasonShown = undefined;
      this.devVisual.clear();
      this.applyTvAndReadings();
      this.seen.clear();
      this.zoneSeen.clear();
      this.syncScene();
      this.infoSig = this.powerSig = this.tempSig = "";
      this.syncRoomInfo();
      this.syncResidents();
      this.syncSeason();
      const stage = this.renderRoot.querySelector<HTMLElement>(".stage")!;
      this.resizeObs = new ResizeObserver(() => {
        scene.setSize(stage.clientWidth, stage.clientHeight);
        this._compact = stage.clientWidth < 520;
        this._stageW = stage.clientWidth;
        this.placePanel();
      });
      this.resizeObs.observe(stage);
      scene.setSize(stage.clientWidth, stage.clientHeight);
      this.queueFit(); // applies the edit-mode state to the new scene
      this.interObs = new IntersectionObserver((entries) => {
        this.inView = entries.some((e) => e.isIntersecting);
        this.onVis();
      });
      this.interObs.observe(stage);
    } catch (e) {
      this._error = this.t("card.scene_failed", { error: (e as Error).message });
    } finally {
      this.sceneLoading = false;
    }
  }

  /** Brightness gamma: per light, then card, then WLED (gamma-corrected brightness) 2.8, else 2.2. */
  private gammaFor(entity: string): number {
    const cfg = this._config?.lights.find((l) => l.entity === entity);
    if (cfg?.brightness_gamma) return cfg.brightness_gamma;
    if (this._config?.brightnessGamma) return this._config.brightnessGamma;
    return this.states[companionEntities(entity).intensity] ? WLED_GAMMA : DEFAULT_GAMMA;
  }

  private isShown() {
    return !document.hidden && this.inView && this.isConnected;
  }

  /** Pushes changed entities to the scene. Returns true if any configured entity changed. */
  private syncScene(): boolean {
    if (!this._hass || !this._config) return false;
    let changed = false;
    const states = this.states;
    // the halo lights LedFx drives (off in HA) are drawn on while the music plays: re-push them when that flips
    const playing = this.haloPlaying();
    if (playing !== this.halosPlaying) {
      this.halosPlaying = playing;
      if (!playing) this.liveHaloRgb = null;
      for (const h of this._config.xmas?.halos ?? []) this.seen.delete(h);
    }
    // the `xmas.live_color` sensor: the halo lights' real colors (a few updates a second while the music plays)
    const lcId = this._config.xmas?.live_color;
    const lc = lcId ? states[lcId] : undefined;
    let liveChanged = false;
    if (lc !== this.liveSeen) {
      this.liveSeen = lc;
      const was = this.liveMap;
      this.liveMap = liveColors(lc);
      // with Modo ahorro or reduced motion: no fades, at most one update every 2 s (the pulse's rule)
      const still = !this.profile.decorativeMotion || reducedMotion();
      const now = Date.now();
      liveChanged = !!was !== !!this.liveMap || !still || now - this.livePushAt >= 2000;
      if (liveChanged) this.livePushAt = now;
    }
    // fade like the real bulbs: the `fade` the running script action declares (default 0.3 s)
    let fadeMs: number | undefined;
    const fade = () => (fadeMs ??= fadeMsFor(this.actions(), states));
    for (const l of this._config.lights) {
      const st = states[l.entity];
      if (this.scene) changed = this.syncAddressable(l.entity, st) || changed;
      if (this.seen.has(l.entity) && this.seen.get(l.entity) === st) continue;
      changed = true;
      if (!this.scene) continue;
      // first sight snaps; addressable strips draw their own pixels (and WLED live frames) as before
      // (a replayed day jumps: no fades while scrubbing)
      const ms = this.seen.has(l.entity) && !this.addr.has(l.entity) && !this._replay ? fade() : 0;
      const prev = this.seen.get(l.entity);
      if (this.seen.has(l.entity)) this.maybePulse(l.entity, prev, st);
      this.seen.set(l.entity, st);
      this.scene.updateLight(l.entity, this.haloDisplayFor(l.entity, st), controlsFor(st).available, this.gammaFor(l.entity), ms);
      const p = this.pending.get(l.entity);
      if (p && Date.now() > p.until) this.pending.delete(l.entity);
    }
    if (liveChanged) this.pushHalos(!this.profile.decorativeMotion || reducedMotion() ? 0 : LIVE_FADE_MS);
    for (const sensor of this._config.presence) {
      // a general zone is not drawn while one of its subzones is occupied (see floorZones)
      const lit = floorZones(sensor, states);
      for (const z of sensor.zones) {
        const st = zoneStatus(z, states);
        const shown = st === "occupied" && !lit.has(z.entity) ? "clear" : st;
        const key = `${states[z.entity]?.state}|${shown}`;
        if (this.zoneSeen.has(z.entity) && this.zoneSeen.get(z.entity) === key) continue;
        changed = true;
        if (!this.scene) continue;
        this.zoneSeen.set(z.entity, key);
        this.scene.setZone(z.entity, shown);
      }
    }
    // stage 3 devices: only a new state object counts; the 3D only hears about a visible change
    for (const d of this._config.devices) {
      const st = states[d.entity];
      if (this.seen.has(d.entity) && this.seen.get(d.entity) === st) continue;
      changed = true;
      if (!this.scene) continue;
      const first = !this.seen.has(d.entity);
      this.seen.set(d.entity, st);
      const v = deviceVisual(d, st);
      if (!first && sameVisual(this.devVisual.get(d.entity), v)) continue;
      this.devVisual.set(d.entity, v);
      // first sight snaps (load, a new config); later changes move or spin briefly
      this.scene.updateDevice(d.entity, v, !first && !reducedMotion());
    }
    return changed;
  }

  /** A lamp changed from outside the card (another app, a switch, an automation): a short ring around it. */
  private maybePulse(entity: string, prev: HassEntity | undefined, st: HassEntity | undefined) {
    if (!this.scene || reducedMotion() || this._replay) return;
    const now = Date.now();
    const pulse = shouldPulse({
      before: displayColor(prev),
      after: displayColor(st),
      available: controlsFor(st).available,
      wasAvailable: controlsFor(prev).available,
      lastOwn: Math.max(this.lastOwn, this.lastUser),
      now,
      simulating: !!this.simulator,
      scriptsRunning: runningScripts(this.actions(), this.states).length > 0,
      addressable: this.addr.has(entity),
      lastPulse: this.lastPulse.get(entity),
    });
    if (!pulse) return;
    this.lastPulse.set(entity, now);
    const after = displayColor(st);
    this.scene.pulse(entity, after.lit ? after.rgb : null);
  }

  /** Tracks addressable lights: LED count, effect, live stream. Returns true if the panel should re-render. */
  private syncAddressable(entity: string, st: HassEntity | undefined): boolean {
    const cfg = this._config!.lights.find((l) => l.entity === entity)!;
    const params = wledParams(entity, this.states, cfg);
    let a = this.addr.get(entity);
    if (!params.leds) {
      if (a) {
        a.live?.stop();
        this.addr.delete(entity);
        this.scene!.setAddressable(entity, 0);
        return true;
      }
      return false;
    }
    const segs = segmentsFor(params.leds);
    if (!a || a.segs !== segs) {
      a?.live?.stop();
      a = { segs, params, fx: null, on: false, level: 0, perceived: 0, rgb: [0, 0, 0], isLive: false, buf: new Float32Array(segs * 3), dirty: true };
      this.addr.set(entity, a);
      this.scene!.setAddressable(entity, segs);
    }
    const d = this.haloDisplayFor(entity, st);
    // the live color sensor's sample: the strip fades toward it (over any HA state, live frame or chase)
    const sample = this.liveSample(entity);
    if (!sample) a.sensorFade = undefined;
    else {
      const f = a.sensorFade;
      if (!f || f.target.lit !== d.lit || f.target.level !== d.level || f.target.rgb.some((c, i) => c !== d.rgb[i])) {
        const now = performance.now();
        const still = !this.profile.decorativeMotion || reducedMotion();
        a.sensorFade = startFade(f ? sampleFade(f, now).color : d, d, now, still ? 0 : LIVE_FADE_MS);
        a.dirty = true;
      }
    }
    // a halo strip LedFx feeds (off in HA) while the music plays: its live frame, else a Christmas chase
    const forced = d.lit && st?.state !== "on";
    const effect = forced ? XMAS_STRIP_EFFECT : (st?.attributes.effect as string | undefined);
    const on = st?.state === "on" || forced || !!sample;
    const changed = addressableChanged(a, { effect, on, params });
    if (a.live && a.live.url !== liveUrl(params, location.protocol)) {
      a.live.stop();
      a.live = undefined;
    }
    a.params = params;
    a.effect = effect;
    a.fx = resolveEffect(effect);
    a.forced = forced;
    a.on = on;
    a.level = d.lit ? d.level : 0;
    a.perceived = lightOutput({ lit: d.lit, brightness: d.level * 255, max: 1, gamma: this.gammaFor(entity) }).perceived;
    a.rgb = d.rgb;
    a.dirty = true;
    this.updateLive(entity);
    this.kickFx();
    return changed;
  }

  /** Opens the WLED live view only while visible, on and reachable (on https pages only through wled_secure_host). */
  private updateLive(entity: string) {
    const a = this.addr.get(entity);
    if (!a) return;
    const url = liveUrl(a.params, location.protocol);
    const want = !this.simulator && !this._replay && a.on && !!url && this.isShown();
    if (want) {
      if (!a.live) {
        const live = new WledLive(url!);
        live.onFrame = (f) => {
          a.frame = f;
          a.dirty = true;
          const dark = stripDark(f.rgb, f.count);
          if (dark !== a.dark) {
            a.dark = dark;
            this.syncPulse();
          }
          this.kickFx();
        };
        live.onStatus = (isLive) => {
          a.isLive = isLive;
          a.dirty = true;
          if (!isLive) a.frame = undefined;
          this.kickFx();
          this.syncPulse();
          if (this._selected === entity) this._tick++;
        };
        a.live = live;
      }
      a.live.start();
    } else if (a.live) {
      a.live.stop();
      a.live = undefined;
      a.isLive = false;
      a.frame = undefined;
    }
  }

  /** Effect loop: runs only while an addressable light needs animation and the card is visible (~30 fps). */
  private kickFx() {
    if (!this.fxRaf && this.scene && this.addr.size) this.fxRaf = requestAnimationFrame(this.fxTick);
  }

  private fxTick = (rafNow: number) => {
    // the video mode: the effect's frame for the seek time, not the wall clock's
    const now = videoMode ? this.videoClock : rafNow;
    this.fxRaf = 0;
    if (!this.scene || !this.isShown()) return;
    // a simulated WLED effect is continuous motion: one frame every 2 s with reduced motion or Modo ahorro
    const still = !this.profile.decorativeMotion;
    const minDt = still ? 2000 : 33;
    let animating = false;
    const due = now - this.fxLast >= minDt;
    for (const [entity, a] of this.addr) {
      // a strip fed by the live color sensor: one color, faded between its updates (every 2 s when still)
      if (a.sensorFade) {
        animating = true;
        if (!due && !(a.dirty && !still)) continue;
        const c = sampleFade(a.sensorFade, now).color;
        const k = c.lit ? lightOutput({ lit: true, brightness: c.level * 255, max: 1, gamma: this.gammaFor(entity) }).perceived : 0;
        for (let i = 0; i < a.segs; i++) {
          a.buf[i * 3] = (c.rgb[0] / 255) * k;
          a.buf[i * 3 + 1] = (c.rgb[1] / 255) * k;
          a.buf[i * 3 + 2] = (c.rgb[2] / 255) * k;
        }
        this.scene.setPixels(entity, a.buf);
        a.dirty = false;
        continue;
      }
      // a forced halo strip whose live frame is black is simulated instead (the Christmas chase)
      const live = a.isLive && !(a.forced && a.dark);
      const simulate = a.on && !live && !!a.fx;
      if (simulate) animating = true;
      if (live && a.on) animating = true;
      if (!due && !(a.dirty && !live && !simulate)) continue;
      if (!a.on) {
        if (a.dirty) {
          a.buf.fill(0);
          this.scene.setPixels(entity, a.buf);
        }
      } else if (live && a.frame) {
        if (a.dirty) {
          // live frames are pre-master-brightness (verified: max 255 at bri 110): apply it here
          resample(a.frame.rgb, a.frame.count, a.segs, a.buf);
          for (let i = 0; i < a.buf.length; i++) a.buf[i] *= a.perceived;
          this.scene.setPixels(entity, a.buf);
          // Christmas pulse: the beat from this live frame (pulse.ts), from one strip only
          if (entity === this.pulseSource) {
            this.scene.setPulseEnergy(this.pulseMeter.push(frameEnergy(a.frame.rgb, a.frame.count), now));
            this.trackHaloColor(a.frame, now);
          }
        }
      } else if (simulate) {
        const t = still ? Math.floor(now / 2000) * 0.5 : now / 1000;
        const colors: [Rgb, Rgb, Rgb] = a.forced ? [XMAS_COLORS[0], XMAS_COLORS[2], XMAS_COLORS[1]] : [a.rgb, [0, 0, 0], [0, 0, 0]];
        renderEffect(a.effect!, { n: a.segs, t, speed: a.params.speed, intensity: a.params.intensity, colors, palette: a.forced ? undefined : a.params.palette, seed: 7 }, a.buf);
        const k = a.perceived;
        for (let i = 0; i < a.buf.length; i++) a.buf[i] *= k;
        this.scene.setPixels(entity, a.buf);
      } else if (a.dirty) {
        const k = a.perceived;
        for (let i = 0; i < a.segs; i++) {
          a.buf[i * 3] = (a.rgb[0] / 255) * k;
          a.buf[i * 3 + 1] = (a.rgb[1] / 255) * k;
          a.buf[i * 3 + 2] = (a.rgb[2] / 255) * k;
        }
        this.scene.setPixels(entity, a.buf);
      }
      a.dirty = false;
    }
    if (due) this.fxLast = now;
    if (animating) this.fxRaf = requestAnimationFrame(this.fxTick);
  };

  /** Positions markers each rendered frame; they fade with camera proximity unless "Mostrar luces" is on. */
  private placeMarkers(markers: MarkerPosition[]) {
    this.lastMarkers = markers;
    this.placePanel();
    for (const m of markers) {
      const el = this.renderRoot.querySelector<HTMLElement>(`.markers [data-entity="${m.entity}"]`);
      if (!el) continue;
      // a window open in the rain keeps its marker (and its warning) in sight
      const op = this._showAll || this._selected === m.entity || this.alertList.some((a) => a.entity === m.entity) ? 1 : m.opacity;
      el.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px) translate(-50%, -50%)`;
      el.style.opacity = op.toFixed(2);
      // hidden markers are neither visible nor focusable (the badge lives inside the marker)
      el.style.visibility = m.visible && op > 0.03 ? "visible" : "hidden";
    }
    // Consumo: the W chips under each light or device, whether its marker shows or not
    for (const chip of this.renderRoot.querySelectorAll<HTMLElement>(".wchips [data-chip]")) {
      const m = markers.find((x) => x.entity === chip.dataset.chip);
      if (!m) continue;
      chip.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px) translate(-50%, 14px)`;
      chip.style.visibility = m.visible ? "visible" : "hidden";
    }
  }

  private setShowAll(on: boolean) {
    this._showAll = on;
    void this.updateComplete.then(() => this.placeMarkers(this.lastMarkers));
  }

  // ---------- actions ----------

  private select(entity: string | undefined) {
    if (entity) this.markInteracted();
    if (entity !== "group" && this._multi) {
      this._multi = undefined; // closing the group panel ends the selection
      if (this.groupShowedAll) this.setShowAll(false);
    }
    if (entity !== "group") this.groupShowedAll = false;
    if (!entity && this._selected) this.returnFocus = this._selected;
    this._selected = entity;
    if (!entity && this.returnFocus) {
      const id = this.returnFocus;
      this.returnFocus = undefined;
      void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`.marker[data-entity="${id}"], .reading[data-entity="${id}"]`)?.focus());
    }
  }

  /**
   * A tap in the room on nothing tappable closes the open panel (like a click outside a popover). Not while
   * picking several lamps, placing a light or playing Simon: there the taps belong to that mode.
   */
  private tapOutside() {
    if (!this._selected || this._multi || this._placing || this._simon) return;
    this.select(undefined);
  }

  // ---------- tap_action: panel | toggle ----------

  /** A tap on this lamp turns it on/off (`tap_action: toggle`, and it can be): else it opens the panel. */
  private tapToggles(entity: string): boolean {
    const d = this.deviceOf(entity);
    if (d) return tapActionOfDevice(d, this._config!.tapAction) === "toggle" && !!this.states[entity] && !["unavailable", "unknown"].includes(this.states[entity].state);
    const l = this._config?.lights.find((x) => x.entity === entity);
    return !!l && tapActionOf(l, this._config!.tapAction) === "toggle" && controlsFor(this.states[entity]).available;
  }

  /** The stage 3 device with this entity (a blind, a door sensor, a climate unit, a switch…), if the card has it. */
  private deviceOf(entity: string | undefined): DeviceConfig | undefined {
    return entity ? this._config?.devices.find((d) => d.entity === entity) : undefined;
  }

  /** On/off from a tap (simulation-aware, through send); the panel stays as it is. */
  private toggleLight(entity: string) {
    const st = this.states[entity];
    if (!st) return;
    this.markInteracted();
    this.userActed();
    this.send(this.deviceOf(entity) ? switchCall(entity, st.state !== "on") : toggleCall(st, st.state !== "on"));
  }

  /** A tap (or long press) on a fixture in 3D: lights follow their tap_action; TV, printer and sensors open their panel. */
  private onFixtureTap(entity: string, long: boolean, multi = false) {
    if (this.simonTap(entity)) return;
    if (this.pickForGroup(entity, multi)) return;
    this.bounce(entity);
    if (!long && this.tapToggles(entity)) return this.toggleLight(entity);
    this.select(entity);
  }

  /** The tapped lamp's shade pops a little (not with reduced motion). */
  private bounce(entity: string) {
    if (!reducedMotion()) this.scene?.bounce(entity);
  }

  private markerHold?: { timer: ReturnType<typeof setTimeout>; fired: boolean; entity: string };

  private onMarkerClick(entity: string, multi = false) {
    const hold = this.markerHold;
    this.markerHold = undefined;
    if (hold?.fired && hold.entity === entity) return; // the long press already opened the panel
    if (this.simonTap(entity)) return;
    if (this.pickForGroup(entity, multi)) return;
    this.bounce(entity);
    if (this.tapToggles(entity)) return this.toggleLight(entity);
    this.select(this._selected === entity ? undefined : entity);
  }

  /** Right click, the context-menu key (Shift+F10) or a long press on a phone: the panel, whatever the tap does. */
  private onMarkerMenu(e: Event, entity: string) {
    if (!this.tapToggles(entity)) return;
    e.preventDefault();
    this.select(entity);
  }

  private onMarkerDown(e: PointerEvent, entity: string) {
    this.clearMarkerHold();
    this.markerHold = undefined; // a long press that opened the panel with no click after it
    // a shown marker sits on its lamp: a press on it is the lamp's gesture (tap, long press, brightness drag); the
    // canvas captures the pointer, so the marker gets no click and the scene reports the tap itself
    if (!this._multi && this.canDragBrightness(entity) && this.scene?.beginGesture(e, entity)) {
      e.preventDefault();
      return;
    }
    if (!this.tapToggles(entity) || e.button > 0) return;
    const hold = { fired: false, entity, timer: setTimeout(() => {
      hold.fired = true;
      this.select(entity);
    }, LONG_PRESS_MS) };
    this.markerHold = hold;
  }

  private clearMarkerHold = () => {
    const h = this.markerHold;
    if (h && !h.fired) {
      clearTimeout(h.timer);
      this.markerHold = undefined;
    }
  };

  /** The only way out to Home Assistant; while simulating, calls go to the local simulator instead. */
  private callHa(call: SimCall): Promise<unknown> {
    // «Repetir el día» is read-only: nothing leaves the card (the virtual covers neither move)
    if (this._replay) {
      this.showError(this.t("replay.read_only"));
      return Promise.resolve();
    }
    if (this.virtualCall(call)) return Promise.resolve();
    this.lastOwn = Date.now(); // light changes in the next seconds are the card's own (no «outside» pulse)
    return routeCall(this.simulator, this._hass, call);
  }

  private send(call: ServiceCall | SimCall) {
    if (isVirtualEntity(call.data.entity_id)) return void this.callHa(call);
    if (!this._hass) return;
    this.callHa(call).catch((e: Error) => {
      this._error = this.t("card.ha_rejected", { error: String(e?.message ?? e) });
      setTimeout(() => (this._error = undefined), 5000);
    });
  }

  /** One debounced sender per entity+control so sliders do not flood HA. */
  private sendDebounced(key: string, call: ServiceCall | SimCall, flush = false) {
    let d = this.senders.get(key);
    if (!d) {
      d = debounce((c: ServiceCall | SimCall) => this.send(c), 250);
      this.senders.set(key, d);
    }
    d(call);
    if (flush) d.flush();
  }

  private setPending(entity: string, patch: Omit<Pending, "until">) {
    const p = this.pending.get(entity) ?? { until: 0 };
    this.pending.set(entity, { ...p, ...patch, until: Date.now() + 2500 });
  }

  private pend(entity: string): Pending | undefined {
    const p = this.pending.get(entity);
    return p && Date.now() <= p.until ? p : undefined;
  }

  // ---------- «Deshacer» (undo.ts) ----------

  /**
   * A photo of these entities just before the person changes them (a scene or mode, a panel's switch or slider),
   * and the «Deshacer» notice for UNDO_MS. The same `key` again while the notice is up (a slider drag, several
   * steps on one lamp) keeps the first photo; anything else replaces the notice.
   */
  private armUndo(entities: string[], label: string, key: string, taken?: UndoSnap[]) {
    if (this._undo && !this._undo.done && this.undoKey === key) return this.holdUndo(false);
    const snaps = taken ?? snapshotFor(this.states, entities.filter(undoable));
    if (!snaps.length) return;
    this.undoSnaps = snaps;
    this.undoKey = key;
    this._undo = { label };
    this.holdUndo(false);
  }

  /** A change from a panel: one notice per entity while it is being changed. */
  private panelChanged(entity: string) {
    this.armUndo([entity], this.t("undo.change", { name: this.nameOf(entity) }), `panel:${entity}`);
  }

  /** The notice waits while the pointer or the focus is on it, and goes UNDO_MS after it leaves. */
  private holdUndo(hold: boolean) {
    clearTimeout(this.undoTimer);
    if (!hold && this._undo) this.undoTimer = setTimeout(() => this.dropUndo(), this._undo.done ? 2500 : UNDO_MS);
  }

  private dropUndo() {
    clearTimeout(this.undoTimer);
    this._undo = undefined;
    this.undoSnaps = [];
    this.undoKey = "";
  }

  /** Puts back what the photo shows (only what still differs), dropping any slider value still on its way. */
  private doUndo() {
    const snaps = this.undoSnaps;
    const force = this.undoKey.startsWith("panel:");
    this.dropUndo();
    for (const sn of snaps) {
      for (const [k, d] of this.senders) if (k.startsWith(`${sn.entity}:`)) d.cancel();
      this.pending.delete(sn.entity);
      for (const k of [...this.devPending.keys()]) if (k.startsWith(`${sn.entity}:`)) this.devPending.delete(k);
    }
    const tv = this._config?.tv;
    const calls = undoCalls(snaps, this.states, {
      force,
      mediaOn: (id) => (this.simulator || tv?.entity !== id ? mediaCall(id, "turn_on") : powerOnCall(tv, this.states)),
    });
    this.userActed();
    this._tick++;
    if (!calls.length) return; // already as it was: nothing to send, nothing to confirm
    Promise.all(calls.map((c) => this.callHa(c)))
      .then(() => {
        // «Listo» only once HA took every call, and only if no newer notice took the place
        if (this._undo) return;
        this._undo = { label: this.t("undo.done"), done: true };
        this.holdUndo(false);
      })
      .catch((e: Error) => this.showError(this.t("card.ha_rejected", { error: String(e?.message ?? e) })));
  }

  private renderUndo() {
    const u = this._undo;
    // an error says more (and sits in the same place)
    if (!u || this._error) return nothing;
    return html`<div
      class="toast ${u.done ? "done" : ""}"
      role="status"
      @pointerenter=${() => this.holdUndo(true)}
      @pointerleave=${() => this.holdUndo(false)}
      @focusin=${() => this.holdUndo(true)}
      @focusout=${() => this.holdUndo(false)}
    >
      <span class="tlabel">${u.label}</span>
      ${u.done ? nothing : html`<button class="tundo" aria-keyshortcuts="Control+Z" title=${this.t("undo.shortcut")} @click=${() => this.doUndo()}>${this.t("undo.button")}</button>`}
    </div>`;
  }

  // ---------- «Apagar en…» (off-timer.ts) ----------

  /** timers this browser started through `timer_script` (entity → end, epoch ms), remembered per browser */
  private timers: Timers = loadTimers(browserStorage(), Date.now());
  /** while simulating the timer runs here (memory only, like the simulation) */
  private simTimers = new Map<string, { end: number; handle: ReturnType<typeof setTimeout> }>();

  private clearSimTimer(entity: string) {
    clearTimeout(this.simTimers.get(entity)?.handle);
    this.simTimers.delete(entity);
  }

  /** When this entity's timer ends (undefined: none). One that ran out, or whose entity went off, is forgotten. */
  private timerEnd(entity: string): number | undefined {
    const now = Date.now();
    if (this.simulator) {
      const t = this.simTimers.get(entity);
      if (t && (t.end <= now || !timerOn(this.states[entity]))) this.clearSimTimer(entity);
      return this.simTimers.get(entity)?.end;
    }
    const live = liveTimers(this.timers, this.states, now);
    if (live !== this.timers) {
      this.timers = live;
      saveTimers(live, browserStorage());
    }
    return live[entity];
  }

  private startTimer(entity: string, minutes: number) {
    const script = this._config?.timerScript;
    if (!script) return;
    this.userActed();
    const end = Date.now() + minutes * 60_000;
    if (this.simulator) {
      this.clearSimTimer(entity);
      const handle = setTimeout(() => {
        this.simTimers.delete(entity);
        if (this.simulator) this.callHa(offCall(entity)).catch(() => {});
        this._tick++;
      }, minutes * 60_000);
      this.simTimers.set(entity, { end, handle });
      this._tick++;
      return;
    }
    this.callHa(timerCall(script, entity, minutes))
      .then(() => {
        this.timers = { ...this.timers, [entity]: end };
        saveTimers(this.timers, browserStorage());
        this._tick++;
      })
      .catch((e: Error) => this.showError(this.t("timer.failed", { error: String(e?.message ?? e) })));
  }

  private cancelTimer(entity: string) {
    const script = this._config?.timerScript;
    this.userActed();
    if (this.simulator) {
      this.clearSimTimer(entity);
      this._tick++;
      return;
    }
    if (!script) return;
    this.callHa(timerCall(script, entity, 0))
      .then(() => {
        const { [entity]: _gone, ...rest } = this.timers;
        this.timers = rest;
        saveTimers(this.timers, browserStorage());
        this._tick++;
      })
      .catch((e: Error) => this.showError(this.t("timer.failed", { error: String(e?.message ?? e) })));
  }

  /** «Apagar en 15 min · 30 min · 1 h», or «Se apaga a las 22:45 · Cancelar» (only with `timer_script`, only while on). */
  private renderTimer(entity: string, name: string) {
    // the script must exist in this HA (a config written before the script was created offers nothing)
    const script = this._config?.timerScript;
    if (!script || !this.states[script] || !timerFits(entity) || !timerOn(this.states[entity])) return nothing;
    const t = this.t;
    const end = this.timerEnd(entity);
    if (end)
      return html`<div class="row timer on">
        <span class="tat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${TIMER_ICON} /></svg>${t("timer.at", { time: sinceTime(new Date(end).toISOString(), numberLocale(this._hass), timeZoneOf(this._hass)) })}</span>
        <button class="chip" aria-label=${t("timer.cancel_of", { name })} @click=${() => this.cancelTimer(entity)}>${t("timer.cancel")}</button>
      </div>`;
    return html`<div class="row timer">
      <span id="timer-label">${t("timer.label")}</span>
      <div class="mrow" role="group" aria-labelledby="timer-label">
        ${TIMER_MINUTES.map((m) => html`<button class="chip" aria-label=${t("timer.in_of", { name, n: m })} @click=${() => this.startTimer(entity, m)}>${m < 60 ? t("timer.min", { n: m }) : t("timer.hour")}</button>`)}
      </div>
    </div>`;
  }

  // ---------- render ----------

  protected render() {
    if (!this._config) return nothing;
    const lights = this._config.lights;
    // lang: the card's texts are in HA's language (also lets long tile names hyphenate, «Tempera-tura»)
    return html`
      <ha-card lang=${this.uiLang}>
        ${this._config.title ? html`<h1 class="title">${this._config.title}</h1>` : nothing}
        <div class="stage ${this._night ? "night" : ""} ${this._ahorro ? "saving" : ""} ${this._sim ? "sim" : ""} ${this._compact ? "compact" : ""} ${this.hasBar() ? "" : "nobar"} ${this._config.quickActions ? "hasquick" : ""} ${this.quickNow() ? "hasnow" : ""} ${this._close ? "closeup" : ""}" @gesturestart=${this.noPageZoom} @click=${this.onStageClick} style=${stageStyle(this._config.height, this._fit)} @scroll=${this.onStageScroll}>
          <div class="gl"></div>
          ${this._ambience.vignette ? html`<div class="vignette" aria-hidden="true"></div>` : nothing}
          <div class="markers" role="group" aria-label=${this.t("card.lights_group")}>
            ${this.zoneLabelEls()}
            ${lights.map((l) => {
              const st = this.states[l.entity];
              const c = controlsFor(st);
              const d = wledSwatch(l.entity, this.states, displayColor(st));
              const name = this.nameOf(l.entity);
              const stateTxt = !c.available ? this.t("light.offline") : d.lit ? this.t("light.on_level", { pct: this.pct(Math.round(d.level * 100)) }) : this.t("light.off");
              const toggles = this.tapToggles(l.entity);
              return html`<button
                class="marker ${d.lit ? "on" : "off"} ${c.available ? "" : "unavailable"} ${this._selected === l.entity || this._multi?.includes(l.entity) ? "selected" : ""}"
                data-entity=${l.entity}
                style="--c:${d.lit ? rgbCss(d.rgb) : "transparent"}"
                aria-label="${name}: ${stateTxt}${toggles ? `; ${this.t("light.tap_toggle")}` : ""}"
                aria-pressed=${this._multi ? (this._multi.includes(l.entity) ? "true" : "false") : toggles ? nothing : this._selected === l.entity ? "true" : "false"}
                @click=${(e: MouseEvent) => this.onMarkerClick(l.entity, e.shiftKey || e.metaKey || e.ctrlKey)}
                @contextmenu=${(e: Event) => this.onMarkerMenu(e, l.entity)}
                @pointerdown=${(e: PointerEvent) => this.onMarkerDown(e, l.entity)}
                @pointerup=${this.clearMarkerHold}
                @pointerleave=${this.clearMarkerHold}
                @pointercancel=${this.clearMarkerHold}
              >
                <span class="dot"></span>${c.available ? nothing : html`<span class="badge" aria-hidden="true">!</span>`}
                <span class="tip" aria-hidden="true">${name}</span>
              </button>`;
            })}
            ${this._config.presence.map((p, i) => {
              const id = `sensor:${i}`;
              const occ = p.zones.filter((z) => this._hass && zoneStatus(z, this.states) === "occupied").length;
              const avail = p.zones.some((z) => this._hass && zoneStatus(z, this.states) !== "unavailable");
              const txt = !avail ? this.t("light.offline") : occ ? this.t(occ > 1 ? "presence.zones_other" : "presence.zones_one", { n: occ }) : this.t("presence.none");
              return html`<button
                class="marker sensor ${occ ? "occupied" : ""} ${avail ? "" : "unavailable"} ${this._selected === id ? "selected" : ""}"
                data-entity=${id}
                aria-label="${p.name}: ${txt}"
                aria-pressed=${this._selected === id ? "true" : "false"}
                @click=${() => this.select(this._selected === id ? undefined : id)}
              >
                <span class="dot"></span>${avail ? nothing : html`<span class="badge" aria-hidden="true">!</span>`}
                <span class="tip" aria-hidden="true">${p.name}</span>
              </button>`;
            })}
            ${this.renderTvMarker()} ${this.renderDeviceMarkers()}
          </div>
          ${this.renderPowerChips()}
          ${this._replay ? this.renderReplayBar() : this._print || (this._compact && this._selected) ? nothing : this.renderReadings()}
          ${this._replay || (this._compact && this._selected) ? nothing : this.renderTempLegend()}
          ${this.renderToolbar()} ${this.renderLegend()} ${this.renderQuick()} ${this.renderXmasChip()}
          ${this._sim
            ? html`<div class="simbadge">
                <p role="status"><span class="simdot" aria-hidden="true"></span>${this.t("card.sim_badge")}${this._compact ? nothing : html`<small> · ${this.t("card.sim_badge_more")}</small>`}</p>
                <button class="simexit" aria-label=${this.t("card.sim_exit_label")} @click=${() => this.setSimulation(false)}>${this.t("card.sim_exit")}</button>
              </div>`
            : nothing}

          ${this._selected || this._replay
            ? nothing
            : this._print
              ? this.renderPrintBar()
              : this.renderHint()}
          ${this.renderRecenter()} ${this.renderCompass()} ${this.renderCloseBar()}
          ${this._selected ? this.renderPanel(this._selected) : nothing}
          <div class="ppoint" aria-hidden="true" hidden></div>
          <div class="dragbri" aria-hidden="true" hidden><span class="dbar"><span class="dfill"></span></span><output></output></div>
          ${this.renderSheet()} ${this.renderSimon()} ${this.renderUndo()}
          ${this.residentsShown
            ? html`<p class="sr">${this.residentsText()}</p>
                ${this._config!.residents.map((r) => html`<button class="sr" data-resident=${r.id} @click=${() => this.select(residentPickId(r.id))}>${this.t("resident.open", { name: this.residentName(r.id) })}</button>`)}`
            : nothing}
          ${this._placing
            ? html`<p class="placing" role="status">
                <span>${this.bold("card.placing", "name", this._placing.name)}</span>
                <button class="chip" @click=${() => this.cancelPlacing()}>${this.t("card.cancel")}</button>
              </p>`
            : nothing}
          ${this._error ? html`<p class="error" role="alert">${this._error}</p>` : nothing}
          ${this._notice ? html`<p class="notice" role="status">${this._notice}</p>` : nothing}
        </div>
      </ha-card>
    `;
  }

  private nameOf(entity: string): string {
    const win = windowById(this.windows, entity);
    if (win) return this.windowName(win);
    const cfg = this._config?.lights.find((l) => l.entity === entity) ?? this.deviceOf(entity);
    // a virtual cover without a name: «Cortina 3D» / «Persiana 3D»
    if (cfg && "virtual" in cfg && cfg.virtual && !cfg.name) return this.t(cfg.style === "curtain" ? "cover.virtual_curtain" : "cover.virtual_blind");
    return cfg?.name ?? this.states[entity]?.attributes.friendly_name ?? entity;
  }

  /** One marker per stage 3 device (a tap follows its tap action: switches may toggle, the rest open the panel). */
  private renderDeviceMarkers() {
    const devices = this._config?.devices ?? [];
    return devices.map((d) => {
      const st = this.states[d.entity];
      const name = this.nameOf(d.entity);
      const on = deviceOn(d, st);
      const off = !st || st.state === "unavailable" || st.state === "unknown";
      const toggles = this.tapToggles(d.entity);
      const v = this.devVisual.get(d.entity);
      const look = d.kind === "climate" && v?.look ? v.look : "";
      const alert = this.alertList.some((a) => a.entity === d.entity);
      const pw = this.powerText(d.entity);
      return html`<button
        class="marker device k-${d.kind} ${look} ${on ? "on" : "off"} ${off ? "unavailable" : ""} ${alert ? "alert" : ""} ${this._selected === d.entity ? "selected" : ""}"
        data-entity=${d.entity}
        aria-label="${this.t("device.marker", { name, state: deviceState(d, st, this.t, (n) => this.pct(n), this.tempFmt()) })}${pw ? ` · ${pw}` : ""}${alert ? `; ${this.t("alert.rain_open")}` : ""}${toggles ? `; ${this.t("switch.tap_toggle")}` : ""}"
        aria-pressed=${toggles ? nothing : this._selected === d.entity ? "true" : "false"}
        @click=${() => this.onMarkerClick(d.entity)}
        @contextmenu=${(e: Event) => this.onMarkerMenu(e, d.entity)}
        @pointerdown=${(e: PointerEvent) => this.onMarkerDown(e, d.entity)}
        @pointerup=${this.clearMarkerHold}
        @pointerleave=${this.clearMarkerHold}
        @pointercancel=${this.clearMarkerHold}
      >
        <span class="dot"></span>${off || alert ? html`<span class="badge ${alert ? "warn" : ""}" aria-hidden="true">!</span>` : nothing}
        <span class="tip" aria-hidden="true">${alert ? `${this.t("alert.rain_open")} · ` : ""}${name}${d.kind === "climate" && typeof st?.attributes.current_temperature === "number" ? ` · ${this.tempFmt()(st.attributes.current_temperature)}` : ""}</span>
      </button>`;
    });
  }

  /** A temperature in HA's number format and unit ("21,5 °C"). */
  private tempFmt(): (n: number) => string {
    const unit = (this._hass?.config as { unit_system?: { temperature?: string } } | undefined)?.unit_system?.temperature ?? "°C";
    const fmt = new Intl.NumberFormat(numberLocale(this._hass), { minimumFractionDigits: 0, maximumFractionDigits: 1 });
    return (n) => `${fmt.format(n)} ${unit}`;
  }

  /** A device's panel (device-panels.ts), wired to the card's sending, pending values and formats. */
  private renderDevice(d: DeviceConfig) {
    const st = this.states[d.entity];
    const locale = numberLocale(this._hass);
    return renderDevicePanel(d, {
      t: this.t,
      lang: this.uiLang,
      moreInfo: d.virtual ? undefined : () => this.moreInfo(d.entity),
      timer: this.renderTimer(d.entity, this.nameOf(d.entity)),
      sunLine: this.sunLine(d),
      // a blind or curtain: its window's own panel («Sol hoy»)
      windowLink: (() => {
        const w = d.kind === "cover" || d.kind === "opening" ? windowOfDevice(this.windows, d) : undefined;
        return w && w.id !== d.entity ? () => this.select(w.id) : undefined;
      })(),
      // a door's or window's sensor: when it was last opened, and the last 24 h
      history:
        d.kind === "opening" && d.entity.startsWith("binary_sensor.") && st && !["unavailable", "unknown"].includes(st.state)
          ? openingHistory(this.historyView(), d.entity, st.state === "on", this.history.get(this._hass, [d.entity]))
          : undefined,
      pct: (n) => this.pct(n),
      temp: this.tempFmt(),
      time: (iso) => sinceTime(iso, locale, timeZoneOf(this._hass)),
      name: this.nameOf(d.entity),
      st,
      power: this.powerText(d.entity) || undefined,
      alert: this.alertList.some((a) => a.entity === d.entity) ? this.t("alert.rain_open") : undefined,
      send: (c: DeviceCall) => {
        this.userActed();
        if (undoable(d.entity)) this.panelChanged(d.entity);
        this.send(c);
      },
      sendDebounced: (key, c, flush) => {
        this.userActed();
        if (undoable(d.entity)) this.panelChanged(d.entity);
        this.sendDebounced(key, c, flush);
      },
      pending: (key) => {
        const p = this.devPending.get(key);
        return p && Date.now() <= p.until ? p.v : undefined;
      },
      setPending: (key, v) => {
        this.devPending.set(key, { v, until: Date.now() + 2500 });
        this._tick++;
      },
      close: () => this.select(undefined),
      onKey: this.onPanelKey,
    });
  }

  private renderTvMarker() {
    const cfg = this._config?.tv;
    const st = cfg && this.states[cfg.entity];
    if (!cfg || !st) return nothing;
    const c = mediaControls(st);
    const name = st.attributes.friendly_name ?? this.t("tv.default_name");
    return html`<button
      class="marker media ${c.on ? "on" : "off"} ${this._selected === "tv" ? "selected" : ""}"
      data-entity="tv"
      aria-label="${name}: ${c.on ? (c.playing ? this.t("tv.playing") : this.t("tv.on")) : this.t("tv.off")}"
      aria-pressed=${this._selected === "tv" ? "true" : "false"}
      @click=${() => this.select(this._selected === "tv" ? undefined : "tv")}
    >
      <span class="dot"></span><span class="tip" aria-hidden="true">${name}</span>
    </button>`;
  }

  /**
   * Readings as one compact strip at the bottom left ("Sala 21,4 °C · 55 %  Afuera 15,7 °C"), out of the
   * room: calm at rest (no labels over the furniture moving with the camera); a tap opens HA's history dialog
   * for the first entity.
   */
  private renderReadings() {
    if (!this._hass || !this._config) return nothing;
    const items = this._readingsShown ? this._config.readings.map((r) => ({ r, v: readingView(r, this.states, this.fmt) })).filter((x) => !x.v.missing) : [];
    // Consumo: the room's total at the end of the strip (only the draws that are known)
    const total = this._powerShown ? totalWatts(this.powerSensors().map(([, p]) => watts(this.states[p]))) : null;
    if (!items.length && total === null) return nothing;
    const totalTxt = total === null ? "" : formatWatts(total, numberLocale(this._hass));
    return html`<div class="readings" role="group" aria-label=${this.t("view.readings")}>${items.map(({ r, v }) => {
      const id = `reading:${this._config!.readings.indexOf(r)}`;
      return html`<button
        class="reading ${v.ok ? "" : "stale"} ${this._selected === id ? "selected" : ""}"
        data-entity=${id}
        aria-pressed=${this._selected === id ? "true" : "false"}
        aria-label=${this.t("reading.aria", { name: r.name, value: v.ok ? v.text : `${v.text}, ${this.t("reading.no_data")}` })}
        title=${v.ok ? r.name : this.t("reading.stale_title", { name: r.name })}
        @click=${() => this.select(this._selected === id ? undefined : id)}
      >
        ${r.entities[0].startsWith("weather.") ? html`<ha-icon class="ricon" .icon=${weatherIcon(this.states[r.entities[0]]?.state)} aria-hidden="true"></ha-icon>` : nothing}<span class="rname">${r.name}</span> ${v.text}
      </button>`;
    })}${total === null ? nothing : html`<span class="reading total" role="note" aria-label=${this.t("power.total_aria", { value: totalTxt })}><span class="rname" aria-hidden="true">${this.t("power.total")}</span> <span aria-hidden="true">${totalTxt}</span></span>`}</div>`;
  }

  /**
   * The TV's panel: the real TV's controls (when the card has one), then «Pantalla 3D» (shows, the camera,
   * back to the real TV): what only the drawing shows, under its own heading.
   */
  private renderTvPanel() {
    const cfg = this._config?.tv;
    const st = cfg && this.states[cfg.entity];
    if (!cfg || !st) return this.roomHas("tv") ? this.renderScreenPanel() : nothing;
    const c = mediaControls(st);
    const canOn = !c.on && (!!this.simulator || !!powerOnCall(cfg, this.states));
    const np = nowPlaying(this.states, cfg);
    const name = st.attributes.friendly_name ?? this.t("tv.default_name");
    const status = !c.on ? (Date.now() < this.tvStartingUntil ? this.t("tv.starting") : c.available ? this.t("tv.state_off") : this.t("tv.state_off_offline")) : np ? (np.subtitle ? `${np.title} · ${np.subtitle}` : np.title) : this.t("tv.state_on");
    const vol = c.volume ?? 0;
    return html`
      <section class="panel" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
        ${this.header({
          icon: c.on ? "mdi:television" : "mdi:television-off",
          color: c.on ? "#8fb4ff" : "#8a8f99",
          name,
          state: status,
          since: st.last_changed,
          moreInfo: () => this.moreInfo(cfg.entity),
          extra: c.canTurnOff || canOn
            ? html`<button
                class="switch ${c.on ? "is-on" : ""}"
                role="switch"
                aria-checked=${c.on ? "true" : "false"}
                aria-label=${this.t("tv.toggle", { name })}
                @click=${() => this.media(c.on ? "turn_off" : "turn_on")}
              >
                <span></span>
              </button>`
            : nothing,
        })}
        ${!c.on && !canOn ? html`<p class="fxhint">${this.t("tv.cant_turn_on")}</p>` : nothing}
        ${c.on && hasRemote(cfg, this._hass?.entities?.[cfg.entity]?.platform) ? this.renderRemote(name) : nothing}
        ${c.canPlayPause || c.canPrevNext
          ? html`<div class="mrow" role="group" aria-label=${this.t("tv.playback")}>
              ${c.canPrevNext ? html`<button class="chip" aria-label=${this.t("tv.previous")} @click=${() => this.media("previous")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h2v12H6zM9.5 12l8.5 6V6z" /></svg></button>` : nothing}
              ${c.canPlayPause ? html`<button class="chip" aria-label=${c.playing ? this.t("tv.pause") : this.t("tv.play")} @click=${() => this.media("play_pause")}>${c.playing ? html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19h4V5H6zm8-14v14h4V5z" /></svg>` : html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>`}</button>` : nothing}
              ${c.canPrevNext ? html`<button class="chip" aria-label=${this.t("tv.next")} @click=${() => this.media("next")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" /></svg></button>` : nothing}
            </div>`
          : nothing}
        ${c.canVolume
          ? html`<label class="row">
              <span>${this.t("tv.volume")} <output>${c.muted ? this.t("tv.muted") : this.pct(vol)}</output></span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                .value=${live(String(vol))}
                aria-label=${this.t("tv.volume_of", { name })}
                @input=${(e: Event) => this.onVolume(e, false)}
                @change=${(e: Event) => this.onVolume(e, true)}
              />
            </label>`
          : nothing}
        ${c.canMute
          ? html`<div class="mrow"><button class="chip ${c.muted ? "on" : ""}" aria-pressed=${c.muted ? "true" : "false"} @click=${() => this.media("mute", !c.muted)}>${this.t("tv.mute")}</button></div>`
          : nothing}
        ${c.sources
          ? html`<label class="row">
              <span>${this.t("tv.source")}</span>
              <select aria-label=${this.t("tv.source_of", { name })} @change=${(e: Event) => this.media("source", (e.target as HTMLSelectElement).value)}>
                ${c.source && !c.sources.includes(c.source) ? html`<option selected>${c.source}</option>` : nothing}
                ${c.sources.map((src) => html`<option .value=${src} ?selected=${src === c.source}>${src}</option>`)}
              </select>
            </label>`
          : nothing}
        ${this.renderTimer(cfg.entity, name)}
        ${this._tv ? html`<p class="fxhint">${this.t(this._tv === CAMERA_TV_ID ? "tv.showing_camera" : "tv.showing_show")}</p>` : nothing}
        ${this.roomHas("tv") ? this.renderScreen3d() : nothing}
      </section>
    `;
  }

  /** The TV's panel in a card without a real TV: only its 3D screen. */
  private renderScreenPanel() {
    const screen = this.screenName();
    return html`
      <section class="panel" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
        ${this.header({ icon: "mdi:television", color: screen ? "#8fb4ff" : "#8a8f99", name: this.t("tv.default_name"), state: screen ? this.t("tv.screen_on", { name: screen }) : this.t("tv.screen_idle") })}
        ${this.renderScreen3d()}
      </section>
    `;
  }

  /** Remote: a D-pad with OK (arrow keys and Enter work while it has focus) plus Atrás, Inicio, Menú, Info. */
  private renderRemote(name: string) {
    const k = (key: RemoteKey, label: string, icon: string, cls = "") =>
      html`<button class="rk ${cls}" aria-label=${label} title=${label} @click=${() => this.remote(key)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${icon} /></svg>
      </button>`;
    const UP = "M7.4 15.4L12 10.8l4.6 4.6L18 14l-6-6-6 6z";
    const DOWN = "M7.4 8.6L12 13.2l4.6-4.6L18 10l-6 6-6-6z";
    const LEFT = "M15.4 16.6L10.8 12l4.6-4.6L14 6l-6 6 6 6z";
    const RIGHT = "M8.6 16.6L13.2 12 8.6 7.4 10 6l6 6-6 6z";
    return html`<div class="remote">
      <div class="dpad" role="group" tabindex="0" aria-label=${this.t("remote.label", { name })} @keydown=${this.onRemoteKey}>
        ${k("UP", this.t("remote.up"), UP, "up")} ${k("LEFT", this.t("remote.left"), LEFT, "left")}
        <button class="rk ok" aria-label="OK" @click=${() => this.remote("ENTER")}>OK</button>
        ${k("RIGHT", this.t("remote.right"), RIGHT, "right")} ${k("DOWN", this.t("remote.down"), DOWN, "down")}
      </div>
      <div class="rside" role="group" aria-label=${this.t("remote.keys")}>
        ${k("BACK", this.t("remote.back"), "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z")}
        ${k("HOME", this.t("remote.home"), "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z")}
        ${k("MENU", this.t("remote.menu"), "M3 18h18v-2H3zm0-5h18v-2H3zm0-7v2h18V6z")}
        ${k("INFO", this.t("remote.info"), "M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 100 20 10 10 0 000-20zm0 18a8 8 0 110-16 8 8 0 010 16z")}
      </div>
    </div>`;
  }

  private remote(key: RemoteKey) {
    const cfg = this._config?.tv;
    if (!cfg) return;
    this.userActed();
    this.send(remoteCall(cfg.entity, key));
  }

  private onRemoteKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return; // a focused button handles its own Enter/space
    const key = keyToRemote(e.key);
    if (!key) return;
    e.preventDefault();
    e.stopPropagation();
    this.remote(key);
  };

  private onVolume(e: Event, flush: boolean) {
    this.volumeFlush = flush;
    this.media("volume", Number((e.target as HTMLInputElement).value));
  }

  private renderSensorPanel(id: string) {
    const sensor = this._config!.presence[Number(id.split(":")[1])];
    if (!sensor) return nothing;
    const states = this.states;
    const label: Record<string, string> = { occupied: this.t("presence.occupied"), clear: this.t("presence.clear"), unavailable: this.t("presence.unavailable") };
    return html`
      <section class="panel" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
        ${this.header({
          icon: "mdi:motion-sensor",
          color: "#38d9c0",
          name: sensor.name,
          state: this.t("presence.sensor"),
          // the zone that changed last (any of them)
          since: sensor.zones.map((z) => states[z.entity]?.last_changed ?? "").sort().pop(),
          moreInfo: sensor.zones[0] ? () => this.moreInfo(sensor.zones[0].entity) : undefined,
        })}
        <ul class="zones">
          ${sensor.zones.map((z) => {
            const st = zoneStatus(z, states);
            const name = z.name ?? states[z.entity]?.attributes.friendly_name ?? z.entity;
            const time = st === "unavailable" ? "" : sinceTime(states[z.entity]?.last_changed, numberLocale(this._hass), timeZoneOf(this._hass));
            const since = time ? this.t("presence.since", { time }) : "";
            return html`<li class="zone ${st}"><span class="zdot" aria-hidden="true"></span><span class="zname">${zoneLabel(name, this.uiLang)}</span><span class="zstate">${label[st]}${since ? html` <small>${since}</small>` : nothing}</span></li>`;
          })}
        </ul>
        <p class="fxhint">${this.t("presence.hint")}</p>
      </section>
    `;
  }

  // ---------- presence legend and labels ----------

  private occupiedZones(): { entity: string; name: string; onFloor: boolean }[] {
    if (!this._hass || !this._config) return [];
    const st = this.states;
    // specific zones first, the general (whole-room) zone last
    return this._config.presence.flatMap((p) => {
      const lit = floorZones(p, st);
      return p.zones
        .filter((z) => zoneStatus(z, st) === "occupied")
        .sort((a, b) => Number(isFaint(a)) - Number(isFaint(b)))
        .map((z) => ({ entity: z.entity, name: zoneLabel(z.name ?? st[z.entity]?.attributes.friendly_name ?? z.entity, this.uiLang), onFloor: lit.has(z.entity) }));
    });
  }

  /** Floating "Sillón · presencia" labels, positioned with the markers each frame. */
  private zoneLabelEls() {
    if (!this._zonesShown) return nothing;
    // floating labels only for zones drawn on the floor
    return this.occupiedZones().filter((z) => z.onFloor).map((z) => html`<span class="zlabel" data-entity="zone:${z.entity}" aria-hidden="true"><span class="zpulse"></span>${this.t("presence.label", { name: z.name })}</span>`);
  }

  /**
   * Who is where, for screen readers only: the floating zone labels say it on screen (and are aria-hidden), so
   * the old «Presencia: …» chip is gone on every screen size (calm at rest); this live region keeps announcing it.
   */
  private renderLegend() {
    if (!this._zonesShown || !this._config?.presence.length) return nothing;
    const occ = this.occupiedZones();
    return html`<p class="sr" role="status" aria-live="polite">${occ.length ? this.t("presence.legend", { names: occ.map((z) => z.name).join(" · ") }) : ""}</p>`;
  }

  // ---------- toolbar: orbit, scenes, reset ----------

  /**
   * The configured actions (or, with `actions` omitted and `area` set, that area's scenes) plus the built-in
   * "Zonas de presencia" toggle when the card has presence sensors.
   */
  private actions(): Action[] {
    if (!this._config) return [];
    const base = this._config.area !== undefined ? this.areaMenu(this._config.area) : this._config.actions;
    return withViewToggles(base, this._config.presence.length > 0);
  }

  private areaMemo?: { area: string; hass: Hass; actions: Action[] };

  /** The area's scenes (real HA states and registries), recomputed once per hass update. */
  private areaMenu(area: string): Action[] {
    const h = this._hass;
    if (!h) return [];
    const m = this.areaMemo;
    if (m && m.area === area && m.hass === h) return m.actions;
    const actions = areaActions(area, h, this.uiLang);
    this.areaMemo = { area, hass: h, actions };
    return actions;
  }

  /** The roulette behind a `panel: starting_player` action (its lights default to all the card's lights). */
  private rouletteOf(a: ServiceAction): Roulette {
    return rouletteFor(a, this._config?.lights.map((l) => l.entity) ?? []);
  }

  /**
   * The bar: Escenas, Luces and Vista, each opening its menu (lit while open). Desktop: top right, with text;
   * phone: a bottom bar. A dot marks a running scene (Escenas) or the auto orbit (Vista).
   */
  private renderToolbar() {
    const I = {
      scenes: "M7.5 5.6 10 7 8.6 4.5 10 2 7.5 3.4 5 2l1.4 2.5L5 7zm12 9.8L17 14l1.4 2.5L17 19l2.5-1.4L22 19l-1.4-2.5L22 14zM22 2l-2.5 1.4L17 2l1.4 2.5L17 7l2.5-1.4L22 7l-1.4-2.5zm-7.6 5.3a1 1 0 0 0-1.4 0L1.3 18.9a1 1 0 0 0 0 1.4l2.3 2.3a1 1 0 0 0 1.4 0L16.7 11a1 1 0 0 0 0-1.4zm-1 5.5-2.1-2.1 2.4-2.4 2.1 2.1z",
      lights: "M12 2a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2zM9 20h6v1a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z",
      view: "M12 4a8 8 0 1 0 7.4 5H17a6 6 0 1 1-1.8-3.2L13 8h7V1l-2.4 2.4A8 8 0 0 0 12 4zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    };
    const running = this.actions().some((a) => actionRunning(a, this.states));
    const tb = (kind: MenuKind, label: string, aria: string, dot: boolean) =>
      html`<button
        class="tb ${kind} ${this._menu === kind ? "on" : ""}"
        aria-label=${aria}
        title=${aria}
        aria-expanded=${this._menu === kind ? "true" : "false"}
        aria-haspopup="dialog"
        @click=${() => this.toggleMenu(kind)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${I[kind]} /></svg>${dot ? html`<span class="tbdot" aria-hidden="true"></span>` : nothing}<span class="tblabel" aria-hidden="true">${label}</span>
      </button>`;
    if (!this.hasBar()) return nothing;
    return html`
      <div class="toolbar ${this._compact ? "bottom" : ""}" role="toolbar" aria-label=${this.t("bar.label")}>
        ${this.offered("scenes") ? tb("scenes", this.t("bar.scenes"), running ? this.t("bar.scenes_running") : this.t("bar.scenes"), running) : nothing}
        ${this.offered("lights") ? tb("lights", this.lightsLabel(), this.lightsLabel(), false) : nothing}
        ${this.offered("view") ? tb("view", this.t("bar.view"), this._orbit ? this.t("bar.view_orbit") : this.t("bar.view"), this._orbit) : nothing}
      </div>
      ${this._menu && this.offered(this._menu) ? this.renderMenu() : nothing}
    `;
  }

  /**
   * `quick_actions`: a row of buttons always over the room (no menu to open): top left beside the bar on a
   * desktop, along the top on a phone (its bar is at the bottom; the row scrolls sideways when it does not fit).
   * A script button is lit while it runs or its `active` entity plays, and then a tap stops it. On a phone the
   * buttons are equal cells (icon over a label of up to two lines) filling the width, without the title; when
   * there are too many for 64 px cells the row scrolls sideways (snapping, faded edges).
   */
  private renderQuick() {
    const q = this._config?.quickActions;
    if (!q || this._replay || (this._compact && this._selected)) return nothing;
    const items = q.items.filter((a) => quickVisible(a, this.states));
    if (!items.length) return nothing;
    const layout = this._compact ? (quickFits(items.length, this._stageW) ? "grid" : "grid scroll") : "";
    const now = this.quickNow();
    return html`${now ? html`<div class="qnow" role="status"><ha-icon class="qicon" icon="mdi:music-note" aria-hidden="true"></ha-icon><span class="qnowtext">${trackText(now)}</span></div>` : nothing}<div class="quick ${layout}" role="group" aria-label=${q.title ?? this.t("quick.label")}>
      ${q.title && !this._compact ? html`<span class="qtitle" aria-hidden="true">${q.icon ? html`<ha-icon class="qicon" .icon=${q.icon}></ha-icon>` : nothing}<span class="qtext">${q.title}</span></span>` : nothing}
      ${items.map((a) => this.quickButton(a))}
    </div>`;
  }

  /**
   * The song a shown track-skip button would skip; else, in Christmas mode, the song of `xmas.music` (its
   * media_title / media_artist while it plays, e.g. a mirrored binary_sensor in a house with no skip). Null: none.
   */
  private quickNow(): NowPlaying | null {
    const q = this._config?.quickActions;
    if (!q || this._replay) return null;
    for (const a of q.items) {
      const n = quickVisible(a, this.states) ? quickSong(a, this.states) : null;
      if (n) return n;
    }
    return this.xmasActive() ? musicNow(this._config?.xmas?.music, this.states) : null;
  }

  /**
   * A track skip: skips on the first of its players that is playing. Only its icon on a desktop (the row keeps
   * its width), a cell with its name on a phone; the song playing shows on a line under the row (renderQuick).
   */
  private skipButton(a: QuickAction) {
    const flash = this._flash === a.name;
    return html`<button class="qa skip ${flash ? "flash" : ""}" title=${a.name} aria-label=${a.name} aria-busy=${flash ? "true" : nothing} @click=${() => this.skipTrack(a)}>
      <span class="qico"><ha-icon class="qicon" .icon=${a.icon ?? "mdi:skip-next"} aria-hidden="true"></ha-icon></span>${this._compact ? html`<span class="qname">${a.name}</span>` : nothing}
    </button>`;
  }

  private skipTrack(a: QuickAction) {
    this.userActed();
    if (this.simulator) return this.showError(this.t("card.not_simulated"));
    this.callHa({ domain: "media_player", service: "media_next_track", data: { entity_id: quickTarget(a, this.states) } }).catch((e: Error) =>
      this.showError(this.t("card.cant_start", { name: a.name, error: String(e?.message ?? e) })),
    );
    this._flash = a.name;
    setTimeout(() => this._flash === a.name && (this._flash = undefined), 1500);
  }

  private quickButton(a: QuickAction) {
    if (!isServiceQuick(a)) return this.skipButton(a);
    const st = this.states;
    const on = quickActive(a, st);
    const stops = quickTap(a, st) === "stop";
    const flash = this._flash === a.name;
    const text = stops ? (a.stopName ?? this.t("menu.stop_x", { name: a.name })) : a.name;
    const icon = stops ? "mdi:stop" : a.icon;
    return html`<button
      class="qa ${on ? "on" : ""} ${flash && !on ? "flash" : ""}"
      title=${text}
      aria-pressed=${a.service === "script.turn_on" ? (on ? "true" : "false") : nothing}
      aria-busy=${flash ? "true" : nothing}
      @click=${() => (quickTap(a, this.states) === "stop" ? this.stopAction(a) : this.runAction(a))}
    >
      ${on || icon
        ? html`<span class="qico">${on ? html`<span class="qlive" aria-hidden="true"><i></i><i></i><i></i></span>` : nothing}${icon ? html`<ha-icon class="qicon" .icon=${icon} aria-hidden="true"></ha-icon>` : nothing}</span>`
        : nothing}<span class="qname">${text}</span>
    </button>`;
  }

  /** «Luces», or «Dispositivos» when the card also lists blinds, doors, climate or switches in that menu. */
  private lightsLabel(): string {
    return this._config?.devices.length && this.offered("devices") ? this.t("bar.devices") : this.t("bar.lights");
  }

  /** At least one of the bar's menus is offered (`menu:` can hide all three: then there is no bar). */
  private hasBar(): boolean {
    return this.offered("scenes") || this.offered("lights") || this.offered("view");
  }

  /**
   * A part of the menus is offered (`menu:`). Modo vivo and the 3D ambience live in Escenas and the saved views
   * and Simulación in Vista: hiding that menu hides them too.
   */
  private offered(key: MenuKey): boolean {
    const m = this._config?.menu;
    if (!m) return true;
    if (key === "live") return m.scenes && m.live && this._config!.fun;
    if (key === "ambience") return m.scenes && m[key];
    if (key === "views" || key === "simulation") return m.view && m[key];
    return m[key];
  }

  /** Opens a menu of the bar (switching from another one), or closes it when it is already open. */
  private toggleMenu(kind: MenuKind) {
    this.markInteracted();
    this._menu = this._menu === kind ? undefined : kind;
    this._sheetFull = false;
    if (this._menu) void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".menu .mi:not([disabled])")?.focus());
  }

  private closeMenu() {
    const from = this._menu;
    this._menu = undefined;
    if (from) void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`.tb.${from}`)?.focus());
  }

  /** Back to the home framing (Vista › Centrar and the floating button); stops the auto orbit. */
  private recenter() {
    this.userActed();
    this.setOrbit(false);
    this.scene?.resetView();
  }

  /** «Centrar»: only while the camera is away from its home framing and nothing covers the view. */
  private renderRecenter() {
    if (!this._away || this._orbit || this._menu || this._selected || this._sheet || this._placing || this._print) return nothing;
    return html`<button class="recenter" aria-label=${this.t("card.center_label")} title=${this.t("card.center_label")} @click=${() => this.recenter()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15H3v4a2 2 0 0 0 2 2h4v-2H5zM5 5h4V3H5a2 2 0 0 0-2 2v4h2zm14-2h-4v2h4v4h2V5a2 2 0 0 0-2-2zm0 16h-4v2h4a2 2 0 0 0 2-2v-4h-2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" /></svg>
    </button>`;
  }

  /**
   * The open menu: Escenas (one tab at a time: Luces, Eventos, Ambiente), Luces (the card's lights) or Vista
   * (view options by section): popover on desktop, bottom sheet above the bar on the phone.
   */
  private renderMenu() {
    const kind = this._menu!;
    const groups = groupActions(this.actions());
    // while simulating the card plays a script roulette itself (fun on): it stays offered
    const lights = offeredSections(lightSections(groups), this._sim && !this._config!.fun);
    const tabs = kind !== "scenes" ? [] : menuTabs({ luces: lights.reduce((n, g) => n + g.items.length, 0) + this.followTiles().length + (this.funParts().roulette ? 1 : 0), "3d": this.count3d() });
    const tab = activeTab(this._menuTab, tabs);
    const runs = (a: Action) => actionRunning(a, this.states) || this._flash === a.name;
    const busy: Record<MenuTabId, boolean> = {
      luces: lights.some((g) => g.items.some(runs)),
      "3d": !!this._liveEvent, // a Modo vivo event playing (the switches are settings, not something running)
    };
    const panel =
      kind === "view" ? this.renderView(viewActions(groups)) : kind === "lights" ? this.renderLightsMenu() : tab === "luces" ? this.renderLights(lights) : this.render3d();
    const title = kind === "lights" ? this.lightsLabel() : this.t(`bar.${kind}`);
    const panelId = kind === "scenes" ? tab : kind === "view" ? "vista" : "luces-lista";
    return html`${this._compact ? html`<div class="scrim" @click=${() => this.closeMenu()}></div>` : nothing}
      <section
        class="menu ${kind} ${this._compact ? `bottom ${this._sheetFull ? "full" : "half"}` : ""}"
        role="dialog"
        aria-modal=${this._compact ? "true" : "false"}
        aria-labelledby="menu-title"
        @keydown=${this.onMenuKey}
        @transitionend=${() => this.syncFrame()}
      >
        ${this._compact
          ? html`<button
              class="grip"
              aria-label=${this.t("menu.grip")}
              aria-expanded=${this._sheetFull ? "true" : "false"}
              @pointerdown=${this.onGripDown}
              @pointerup=${this.onGripUp}
              @click=${this.onGripClick}
            >
              <span aria-hidden="true"></span>
            </button>`
          : nothing}
        <header class="mhead">
          <h2 id="menu-title">${title}</h2>
          <button class="close" aria-label=${this.t("card.close_menu", { menu: title.toLowerCase() })} @click=${() => this.closeMenu()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        ${tabs.length > 1
          ? html`<div class="mtabs" role="tablist" aria-label=${this.t("menu.tabs")} @keydown=${(e: KeyboardEvent) => this.onTabKey(e, tab, tabs)}>
              ${tabs.map(
                (t) => html`<button
                  class="mtab ${t.id === tab ? "on" : ""}"
                  role="tab"
                  id="tab-${t.id}"
                  aria-selected=${t.id === tab ? "true" : "false"}
                  aria-controls="panel-${t.id}"
                  tabindex=${t.id === tab ? "0" : "-1"}
                  @click=${() => this.selectTab(t.id)}
                >
                  <span class="mtablabel">${this.t(`tab.${t.id}`)}</span>${busy[t.id] ? html`<span class="mtabdot" aria-hidden="true"></span><span class="sr">${this.t("card.running_sr")}</span>` : nothing}
                </button>`,
              )}
            </div>`
          : nothing}
        <div class="mpanel" @scroll=${this.syncMoreEdge} role=${tabs.length > 1 ? "tabpanel" : nothing} id="panel-${panelId}" aria-labelledby=${tabs.length > 1 ? `tab-${tab}` : nothing}>${panel}</div>
        <button class="mmore" tabindex="-1" aria-hidden="true" title=${this.t("menu.more_below")} @click=${this.scrollMenuDown}>
          <svg viewBox="0 0 24 24"><path d="M7.4 8.6L12 13.2l4.6-4.6L18 10l-6 6-6-6z" /></svg>
        </button>
      </section>`;
  }

  private onMenuKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      this.closeMenu();
      return;
    }
    // the bar stays reachable below the sheet: it switches menus
    if (e.key === "Tab" && this._compact) this.trapFocus(e, ".menu button, .toolbar button");
  };

  private trapFocus(e: KeyboardEvent, selector: string) {
    const items = [...this.renderRoot.querySelectorAll<HTMLElement>(`${selector}:not([disabled])`)];
    if (!items.length) return;
    const active = (this.renderRoot as ShadowRoot).activeElement;
    if (e.shiftKey && active === items[0]) {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (!e.shiftKey && active === items[items.length - 1]) {
      e.preventDefault();
      items[0].focus();
    }
  }

  /**
   * Simulation on: seed the overlay from the real states; every call then goes to the simulator.
   * Off: drop the overlay (nothing is written to HA).
   */
  private setSimulation(on: boolean) {
    if (on === !!this.simulator) return;
    // a spin in progress: its lights go back first, through the sink they were read from
    if (this._sheet?.run?.running) this.restoreRoulette(true);
    // pending slider sends belong to the mode they were made in
    if (on) this.senders.forEach((s) => s.flush());
    else this.senders.forEach((s) => s.cancel());
    this.senders.clear();
    this.pending.clear();
    // «Deshacer» and the simulated timers belong to the mode they were made in
    this.dropUndo();
    for (const id of [...this.simTimers.keys()]) this.clearSimTimer(id);
    if (on) {
      const sim = new Simulator(seedOverlay(this._hass?.states ?? {}));
      sim.onChange = () => {
        if (this.simulator !== sim) return;
        this.merged = mergeStates(this._hass?.states ?? {}, sim.states);
        this.onStates();
      };
      this.simulator = sim;
      this.merged = mergeStates(this._hass?.states ?? {}, sim.states);
    } else {
      this.simulator?.dispose();
      this.simulator = undefined;
      this.merged = undefined;
    }
    this._sim = on;
    this._sheet?.run?.abort();
    this.scene?.setPawn(null);
    this._sheet = undefined;
    this.closeSimon();
    this._flash = undefined;
    if (!this.isConnected) return;
    this.onStates();
    for (const id of this.addr.keys()) this.updateLive(id);
  }

  private toggleAmbience(key: AmbienceKey) {
    this._ambience = { ...this._ambience, [key]: !this._ambience[key] };
    saveAmbience(this._ambience, browserStorage());
    this.applyAmbience();
  }

  /** Pushes the 3D ambience options to the scene (it builds or disposes them); the vignette is CSS. */
  private applyAmbience() {
    // hidden in the menus (`menu: { ambience: false }`) means off, whatever this browser had chosen
    const a = this.offered("ambience") ? this._ambience : { ...this._ambience, pumpkin: false, window_rain: false };
    const still = !this.profile.decorativeMotion;
    // decorative motion (flicker, rain, snow) is off with reduced motion or Modo ahorro: static frames
    this.scene?.setAmbience("pumpkin", a.pumpkin, still);
    // the windows: the manual rain wins, else the real weather (`weather:`), never in Modo ahorro (weather.ts)
    const xmas = this.xmasActive();
    const w = windowEffects({ manualRain: a.window_rain, auto: this.weatherNow(), powerSaving: this._ahorro, xmas });
    this.weatherSig = this.weatherNow() ?? "";
    this.xmasSig = this.xmasSignature();
    this.scene?.setAmbience("window_rain", w.rain, still);
    this.scene?.setAmbience("window_storm", w.storm, still);
    this.scene?.setAmbience("window_snow", w.snow, still);
    this.scene?.setAmbience("window_fog", w.fog, still);
    this.scene?.setAmbience("window_clear", w.clear, still);
    this.scene?.setAmbience("window_frost", w.frost, still);
    this.syncSeason();
    this.syncXmasTimer();
    this.syncPulse();
  }

  /** The real weather's window effect (rain, storm, snow, fog, clear sky), when `weather:` is set. */
  private weatherNow(): WindowWeather | null {
    const id = this._config?.weather;
    return id ? weatherKind(this.states[id]?.state) : null;
  }

  private weatherSig = "";
  /** sunlight patch: what was last drawn, and when the sun last moved it (at most once a minute) */
  private sunSig = "";
  private sunMoved = 0;
  /** window daylight: what was last drawn */
  private skySig = "";

  /**
   * How open each window's blind or curtain is (by `${wall}:${index}`), for the light through it. An unknown or
   * unavailable cover counts as open.
   */
  private windowShades(): WindowShades {
    const out: WindowShades = {};
    for (const d of this._config?.devices ?? []) {
      if (d.kind !== "cover" || !d.opening) continue;
      const p = coverPosition(this.states[d.entity]);
      out[`${d.opening.wall}:${d.opening.index}`] = { style: d.style ?? "blind", open: p === null ? 1 : Math.round(p) / 100 };
    }
    return out;
  }

  /**
   * Sunlight through the windows (sun.sun's elevation and azimuth, the plan's `sun.orientation`): only by day
   * (Auto with the sun up, or Día while it is up), weaker or none with clouds, rain, snow or fog (`weather:`), and
   * only through the part of each window its blind or curtain leaves open. A moving sun redraws the patch at most
   * once a minute; day/night, weather and cover changes apply at once. Also the soft daylight in front of every
   * window (window-light.ts), by day whatever the weather and on every side (`sun: false` turns both off).
   */
  private applySun(night: boolean) {
    const cfg = this._config;
    if (!this.scene || !cfg) return;
    const sun = this.states["sun.sun"]?.attributes ?? {};
    const el = Number(sun.elevation);
    const az = Number(sun.azimuth);
    const condition = cfg.weather ? this.states[cfg.weather]?.state : undefined;
    // the sun in the windows' clear sky: where it is, rounded (a moving sun re-paints them a few times an hour)
    const r2 = (v: number) => Math.round(v / 2) * 2;
    this.scene.setSunDir(Number.isFinite(el) && Number.isFinite(az) ? sunDirection(r2(el), r2(az), cfg.sun ? cfg.sun.orientation : 0) : null);
    const shades = this.windowShades();
    const shadeSig = Object.entries(shades)
      .map(([k, v]) => `${k}=${v.style}:${v.open}`)
      .join(",");
    // window daylight: day only (as the fill light), static, rebuilt on a visible change
    const skyOn = !!cfg.sun && !night;
    const sky = skyOn ? skyThrough(condition) * skyRamp(sun.elevation === undefined ? Number.NaN : el) : 0;
    const skySig = skyOn ? `on|${skyKey(sun.elevation === undefined ? Number.NaN : el, skyThrough(condition))}|${shadeSig}` : "off";
    if (skySig !== this.skySig) {
      this.skySig = skySig;
      this.scene.setWindowGlow(skyOn ? windowGlows(cfg.room, litWindows(cfg.room, shades), sky) : [], SKY_COLOR);
    }
    const through = cfg.weather ? sunThrough(condition) : 1;
    const on = !!cfg.sun && !night && Number.isFinite(el) && Number.isFinite(az) && el >= MIN_ELEVATION && through > 0;
    const base = `${on}|${through}|${cfg.sun?.orientation}|${shadeSig}`;
    const sig = on ? `${base}|${sunKey(el, az, through)}` : base;
    if (sig === this.sunSig) return;
    const now = Date.now();
    // only the sun moved: not more often than once a minute (the next sun.sun update brings it up to date)
    if (on && this.sunSig.startsWith(`${base}|`) && now - this.sunMoved < 60_000) return;
    this.sunSig = sig;
    this.sunMoved = now;
    if (!on) return this.scene.setSunPatches([], [0, 0, 0], 0);
    this.scene.setSunPatches(sunPatches(cfg.room, el, az, cfg.sun!.orientation, shades), sunColor(el), through);
  }

  /** Shows the 3D printer printing a figure (3D only: the real printer and its light are not touched). */
  private startPrint(id: string) {
    this.userActed();
    if (!this.scene) return;
    this._menu = undefined;
    // from the printer's panel: it closes so the print bar (progress, other figures, Salir) shows
    if (this._selected === "printer") this._selected = undefined;
    this.setOrbit(false);
    this._print = id;
    this._printPct = 0;
    // Modo ahorro / reduced motion: the finished figure, without animating the print
    this.scene.startPrint(id, !this.profile.decorativeMotion);
  }

  private stopPrint() {
    this._print = undefined;
    this.scene?.stopPrint();
  }

  private renderPrintBar() {
    const done = this._printPct >= 100;
    return html`<div class="views printbar" role="group" aria-label=${this.t("menu.printer")}>
      <span class="pstatus" role="status">${done ? this.t("print.done") : this.t("print.progress", { pct: this.pct(this._printPct) })}</span>
      ${FIGURES.map((f) => html`<button class="chip ${this._print === f.id ? "on" : ""}" aria-pressed=${this._print === f.id ? "true" : "false"} @click=${() => this.startPrint(f.id)}>${f.name}</button>`)}
      <button class="chip exit" @click=${() => this.stopPrint()}>${this.t("print.exit")}</button>
    </div>`;
  }

  /** TV show on the 3D TV only (still frame with Modo ahorro / reduced motion); the camera toggles back to what was on. */
  private startTv(id: string) {
    this.userActed();
    this.setTv(selectTv({ tv: this._tv, before: this.tvBefore }, id));
  }

  private stopTv() {
    this.setTv(selectTv({ tv: this._tv, before: this.tvBefore }, null));
  }

  private setTv(next: { tv?: string; before?: string }) {
    if (next.tv !== this._tv) {
      this.camFeed?.stop();
      this.camFeed = undefined;
    }
    this._tv = next.tv;
    this.tvBefore = next.before;
    if (next.tv) this.scene?.startTv(next.tv, !this.profile.decorativeMotion, this.cameraLabel());
    else this.scene?.stopTv();
    this.syncCamera();
    this.syncRealTv(true);
  }

  // ---------- real TV and readings ----------

  /** Scene side of the config: the TV tap target and the readings' anchors. */
  private applyTvAndReadings() {
    if (!this.scene || !this._config) return;
    // the room's TV is tappable even without a real one (its panel has the 3D screen); the printer too
    this.scene.setTvTarget(this.roomHas("tv"));
    this.scene.setPrinterTarget(this.roomHas("printer"));
    this.realTvKey = undefined;
    this.syncRealTv(true);
  }

  /** Readings stay visible on wide cards; on a phone they fade in only when zoomed in (like the light markers). */
  /**
   * The 3D screen shows the real TV while it is on and nothing else was picked (a show, the camera or a
   * Modo vivo show win). Redraws only when what is playing changes. Returns true when the panel needs a re-render.
   */
  private syncRealTv(force = false): boolean {
    const cfg = this._config?.tv;
    const scene = this.scene;
    if (!cfg || !scene) return false;
    const st = this.states[cfg.entity];
    const sig = `${st?.state}|${st?.attributes.volume_level}|${st?.attributes.is_volume_muted}|${st?.attributes.source}`;
    const panelChanged = sig !== this.realTvSig;
    this.realTvSig = sig;
    const np = this._hass ? nowPlaying(this.states, cfg) : null;
    const shown = scene.tvShow;
    if (!np || this._tv) {
      if (shown === REAL_TV_ID) scene.stopTv();
      this.realTvKey = undefined;
      return panelChanged;
    }
    if (shown && shown !== REAL_TV_ID) return panelChanged; // a Modo vivo show is on: leave it
    if (shown !== REAL_TV_ID) {
      scene.startTv(REAL_TV_ID);
      force = true;
    }
    if (!force && np.key === this.realTvKey) return panelChanged;
    this.realTvKey = np.key;
    const draw = (art?: HTMLImageElement) => scene.drawTvFeed((g, w, h) => drawNowPlaying(g, w, h, np, art));
    draw();
    if (np.picture) {
      const key = np.key;
      const img = new Image();
      // a cross-origin picture without CORS just fails (no art) instead of tainting the screen texture
      img.crossOrigin = "anonymous";
      img.onerror = () => {};
      img.onload = () => {
        if (this.realTvKey === key && this.scene?.tvShow === REAL_TV_ID) draw(img);
      };
      img.src = this._hass?.hassUrl ? this._hass.hassUrl(np.picture) : np.picture;
    }
    return panelChanged;
  }

  private media(action: MediaAction, value?: number | boolean | string) {
    const cfg = this._config?.tv;
    if (!cfg) return;
    this.userActed();
    // turning the TV off can be undone (it turns back on); turning it on cannot: a TV that is still starting up
    // (an IR power-on takes seconds) would not take a «turn off»
    if (action === "turn_off") this.panelChanged(cfg.entity);
    if (action === "turn_on") {
      // the IR script only exists in the real HA: while simulating, turn the simulated TV on directly
      const on = this.simulator ? mediaCall(cfg.entity, "turn_on") : powerOnCall(cfg, this.states);
      if (on) {
        this.send(on);
        // webOS takes a few seconds to answer after the IR power signal
        this.tvStartingUntil = Date.now() + 30_000;
        this._tick++;
        setTimeout(() => this._tick++, 30_500);
      }
      return;
    }
    const call = mediaCall(cfg.entity, action, value);
    if (action === "volume") this.sendDebounced(`${cfg.entity}:vol`, call, value !== undefined && this.volumeFlush);
    else this.send(call);
  }

  /** Some reading has an entity in this HA (otherwise the Vista toggle is not offered). */
  private hasReadings(): boolean {
    return !!this._hass && !!this._config?.readings.some((r) => !readingView(r, this.states).missing);
  }

  /** Vista → Lecturas: show or hide the readings strip, remembered per browser. */
  private toggleReadings() {
    this._readingsShown = !this._readingsShown;
    try {
      browserStorage()?.setItem(READINGS_HIDDEN_KEY, this._readingsShown ? "0" : "1");
    } catch {
      /* private mode: ignore */
    }
  }

  /** Opens Home Assistant's own dialog for an entity (history, settings). */
  private moreInfo(entityId: string) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }

  /** Camera feed only while it is on the TV and the card is shown (stream aborted otherwise). */
  private syncCamera() {
    const cam = this._config?.camera;
    const want = this._tv === CAMERA_TV_ID && !!cam && !!this._hass && !!this.scene && this.isShown();
    if (!want) {
      this.camFeed?.stop();
      this.camFeed = undefined;
      if (this._tv !== CAMERA_TV_ID) this._camStatus = undefined;
      return;
    }
    if (this.camFeed) return;
    const feed = new CameraFeed({
      open: (signal) => openCameraStream(this._hass!, cam.entity, signal),
      decode: (jpeg) => createImageBitmap(new Blob([jpeg as BlobPart], { type: "image/jpeg" })),
      onFrame: (bmp) => {
        if (this.camFeed === feed) this.scene?.setTvFrame(bmp, bmp.width, bmp.height);
        bmp.close();
      },
      onStatus: (st) => {
        if (this.camFeed !== feed) return;
        this._camStatus = st;
        if (st !== "live") this.scene?.setTvMessage(`${this.cameraLabel()} · ${this.t(`camera.${st}`)}`);
      },
      fps: this.cameraFps(),
    });
    this.camFeed = feed;
    feed.start();
  }

  /** ~12 fps; 4 fps with Modo ahorro or reduced motion. */
  private cameraFps() {
    return this.profile.decorativeMotion ? 12 : 4;
  }

  private toggleTvLights() {
    this._tvLights = !this._tvLights;
    try {
      browserStorage()?.setItem(TV_LIGHTS_KEY, this._tvLights ? "1" : "0");
    } catch {
      /* private mode: ignore */
    }
  }

  /** The configured camera's name (tile, TV messages). */
  private cameraLabel(): string {
    const cam = this._config?.camera;
    return cam ? cameraName(cam, this.states, this.t("camera.default_name")) : this.t("camera.default_name");
  }

  /** "Modo vivo → luces reales" is offered only with `live_scenes` configured. */
  private hasLiveScenes(): boolean {
    return !!this._config && Object.keys(this._config.liveScenes).length > 0;
  }

  /**
   * "Luces reales siguen la TV" (only the configured `tv_lights`; none: nothing is ever sent): throttled
   * (1 call / 2 s), available lights only, through the HA gate.
   */
  private followTv(rgb: [number, number, number]) {
    const lights = this._config?.tvLights ?? [];
    if (!this._tvLights || !this._tv || !lights.length || this._sheet?.run?.running) return;
    const call = tvLightCall(rgb, performance.now(), this.tvThrottle, lights, this.states);
    if (call) this.callHa(call).catch(() => {});
  }

  private goView(v: ViewPreset) {
    this.userActed();
    // a saved view is a 3D view: the top view gives way to it
    if (this._viewMode === "top") this.setViewMode("3d", false);
    // the phone's sheet at full height would hide the flight: back to half, the room above it
    if (this._sheetFull) this._sheetFull = false;
    this.setOrbit(false);
    this.scene?.flyToView(v.position, v.target, reducedMotion(), this.profile.sway);
  }

  /** A view's name: the built-in generic room's ones in HA's language, a configured room's as written. */
  private viewName(v: ViewPreset): string {
    const key = `generic.view.${v.id}`;
    return this._config?.room === GENERIC_ROOM && key in TEXT_KEYS ? this.t(key as Key) : v.name;
  }

  private get profile() {
    return powerProfile(this._ahorro, reducedMotion());
  }

  private setDayNight(mode: DayNight) {
    this._dayNight = mode;
    saveDayNight(mode, browserStorage());
    this.applyDayNight();
  }

  /**
   * Night follows the choice (auto: sun.sun). The fill light is softer at night so the real lights pop, and rises
   * with a cool tint the less light the room gives (brightness-weighted), so a dark room still reads.
   */
  private applyDayNight() {
    if (!this._config) return;
    const states = this.states;
    const night = isNight(this._dayNight, states["sun.sun"]?.state);
    if (night !== this._night) this._night = night;
    this.scene?.setDay(!night);
    this.applyStyle();
    this.applySun(night);
    if ((this.weatherNow() ?? "") !== this.weatherSig || this.xmasSignature() !== this.xmasSig) this.applyAmbience();
    let output = 0;
    for (const l of this._config.lights) {
      const d = displayColor(states[l.entity]);
      if (d.lit) output += lightOutput({ lit: true, brightness: d.level * 255, max: 1, gamma: this.gammaFor(l.entity) }).perceived;
    }
    // steps of 0.05: a slider drag does not touch the scene on every value
    const fill = fillFor(night, Math.round(output * 20) / 20);
    const key = `${night}|${fill.intensity}|${fill.cool}`;
    if (this.scene && key !== this.fill) {
      this.fill = key;
      this.scene.setFill(fill.intensity, fill.cool, night);
    }
  }

  /** 3D / Desde arriba: remembered in this browser; `fly`: the camera's short move (none with reduced motion). */
  private setViewMode(mode: ViewMode, fly = true) {
    if (mode === this._viewMode) return;
    this.userActed();
    this._viewMode = mode;
    saveViewMode(mode, browserStorage());
    this.applyViewMode(!fly || reducedMotion());
  }

  private applyViewMode(instant: boolean) {
    if (!this.scene) return;
    const top = this._viewMode === "top";
    if (top && this._orbit) this.setOrbit(false);
    this.scene.setTopView(top, instant);
  }

  /** The top view's compass: real north, with the plan turned by sun.orientation (only when the sun is configured). */
  private renderCompass() {
    const sun = this._config?.sun;
    if (this._viewMode !== "top" || !sun) return nothing;
    return html`<div class="compass" role="img" aria-label=${this.t("view.compass")} title=${this.t("view.compass")}>
      <svg viewBox="0 0 40 40" aria-hidden="true" style="transform: rotate(${compassRotation(sun.orientation)}deg)">
        <path class="cn" d="M20 12 L24.5 23 L20 21 L15.5 23 Z" />
        <path class="cs" d="M20 34 L24.5 23 L20 25 L15.5 23 Z" />
        <text x="20" y="10" text-anchor="middle">N</text>
      </svg>
    </div>`;
  }

  // ---------- 6d: information about the room (rain-alert.ts, power.ts, temp-field.ts) ----------

  /** The card's power sensors: each light's and device's `power`, by the entity it belongs to. */
  private powerSensors(): [string, string][] {
    const c = this._config;
    if (!c) return [];
    return [...c.lights, ...c.devices].flatMap((x): [string, string][] => (x.power ? [[x.entity, x.power]] : []));
  }

  /** Watts now for an entity with `power:` (null: none configured, unknown or unavailable). */
  private wattsOf(entity: string): number | null {
    const p = this.powerSensors().find(([e]) => e === entity)?.[1];
    return p ? watts(this.states[p]) : null;
  }

  /** «45 W» for a panel's state line, "" without a known draw. */
  private powerText(entity: string): string {
    const w = this.wattsOf(entity);
    return w === null ? "" : formatWatts(w, numberLocale(this._hass));
  }

  /**
   * Rain alerts, power rings and the temperature tint follow the states: each is pushed to the scene only when what it
   * shows changes. Returns true when the card should re-render (markers, chips, legend, panels).
   */
  private syncRoomInfo(): boolean {
    const c = this._config;
    if (!c) return false;
    const states = this.states;
    this.alertList = rainAlerts({ enabled: c.alerts, devices: c.devices, states, weather: c.weather, rainSensor: c.rainSensor });
    const motion = alertMotion({ decorativeMotion: this.profile.decorativeMotion, reducedMotion: reducedMotion() });
    const power = this._powerShown ? this.powerSensors().map(([e, p]) => [e, watts(states[p])] as const) : [];
    const powerSig = power.map(([e, w]) => `${e}=${w === null ? "-" : w.toFixed(1)}`).join(",");
    const temps = this._tempShown ? tempSources(c.readings, states) : [];
    const tempSig = this._tempShown ? tempKey(temps) : "";
    const sig = `${this.alertList.map((a) => a.entity).join(",")}|${motion}|${powerSig}|${tempSig}`;
    if (sig === this.infoSig && this.scene) return false;
    this.infoSig = sig;
    if (this.scene) {
      this.scene.setRainAlerts(
        this.alertList.map((a) => a.ref),
        motion,
      );
      if (powerSig !== this.powerSig) {
        this.powerSig = powerSig;
        this.scene.setPowerRings(power.map(([entity, w]) => ({ entity, level: powerLevel(w) })));
      }
      if (tempSig !== this.tempSig) {
        this.tempSig = tempSig;
        if (!temps.length) this.scene.setTempField(null);
        else {
          const { length: L, depth: D } = c.room.size;
          const cols = 48;
          const rows = Math.max(4, Math.round((cols * D) / L));
          this.scene.setTempField({ cols, rows, px: tempPixels(tempGrid(temps, L, D, cols, rows), temps.length === 1) });
        }
      }
    }
    return true;
  }

  private togglePower() {
    this._powerShown = !this._powerShown;
    setFlag(POWER_SHOWN_KEY, this._powerShown);
    if (this.syncRoomInfo()) this._tick++;
  }

  private toggleTemp() {
    this._tempShown = !this._tempShown;
    setFlag(TEMP_SHOWN_KEY, this._tempShown);
    if (this.syncRoomInfo()) this._tick++;
  }

  /** The W chips over the room (Consumo on): one per light or device with a known draw. */
  private renderPowerChips() {
    if (!this._powerShown || this._replay) return nothing;
    const list = this.powerSensors().map(([e, p]) => [e, watts(this.states[p])] as const).filter(([, w]) => w !== null) as [string, number][];
    if (!list.length) return nothing;
    const locale = numberLocale(this._hass);
    return html`<div class="wchips" aria-hidden="true">
      ${list.map(([e, w]) => html`<span class="wchip" data-chip=${e} style="--wc: ${powerColor(powerLevel(w))}">${formatWatts(w, locale)}</span>`)}
    </div>`;
  }

  /** The temperature tint's legend (Temperatura on, with located sensors). */
  private renderTempLegend() {
    if (!this._tempShown || !this._config) return nothing;
    const l = tempLegend(tempSources(this._config.readings, this.states));
    if (!l) return nothing;
    const f = (v: number, unit: string) => `${formatNumber(v, 1, numberLocale(this._hass))} ${unit}`;
    const one = l.min === l.max;
    return html`<div class="tlegend" role="img" aria-label=${one ? this.t("temp.legend_one", { value: f(l.min.value, l.min.unit) }) : this.t("temp.legend", { min: f(l.min.value, l.min.unit), max: f(l.max.value, l.max.unit) })}>
      <span class="tlt" aria-hidden="true">${this.t("view.temperature")}</span>
      <span class="tlbar" aria-hidden="true" style="background: linear-gradient(90deg, ${l.from}, ${l.to})"></span>
      <span class="tlv" aria-hidden="true">${one ? f(l.min.value, l.min.unit) : html`${f(l.min.value, l.min.unit)} – ${f(l.max.value, l.max.unit)}`}</span>
    </div>`;
  }

  // ---------- «Repetir el día» (replay.ts): read-only, from HA's recorder ----------

  /** What the replay reads: the card's lights, devices (not virtual), the TV and the weather. */
  private replayEntities(): string[] {
    const c = this._config;
    if (!c) return [];
    return [...c.lights.map((l) => l.entity), ...c.devices.filter((d) => !d.virtual).map((d) => d.entity), ...(c.tv ? [c.tv.entity] : []), ...(c.weather ? [c.weather] : []), ...(c.rainSensor ? [c.rainSensor] : [])];
  }

  /** «Repetir el día» is offered where the history can be read (HA's WebSocket; the harness mocks it). */
  private canReplay(): boolean {
    return !!this._hass?.callWS && !!this._config?.lights.length;
  }

  private async startReplay() {
    const hass = this._hass;
    if (!hass?.callWS || this._replay) return;
    this.userActed();
    this._menu = undefined;
    if (this._multi) this._multi = undefined;
    this.select(undefined);
    this.setOrbit(false);
    const end = Date.now();
    // on the slider's 5-minute grid (14:30, not 14:27)
    const start = Math.ceil((end - REPLAY_HOURS * 3600_000) / REPLAY_STEP_MS) * REPLAY_STEP_MS;
    this._replay = { status: "loading", t: start, start, end, playing: false };
    const entities = this.replayEntities();
    try {
      const answers = await Promise.all(replayRequests(entities, start, end).map((m) => hass.callWS!<unknown>(m)));
      if (!this._replay || this._replay.start !== start) return; // left meanwhile
      const tracks = parseTracks(answers, entities);
      this.replayStates = new ReplayStates(tracks, start, end);
      this._replay = { status: "ready", t: start, start, end, playing: false, rows: trackRows(tracks) };
      this.showReplayAt(start);
    } catch {
      if (this._replay?.start === start) this._replay = { ...this._replay, status: "error" };
    }
  }

  /** Shows the room at `t`: the replayed states (and sun.sun for that time) overlaid, then the usual sync. */
  private showReplayAt(t: number) {
    const r = this._replay;
    const rs = this.replayStates;
    if (!r || r.status !== "ready" || !rs) return;
    const base = (this.simulator ? this.merged : this._hass?.states) ?? {};
    const snap = rs.at(t, base);
    const cfg = this._hass?.config;
    if (typeof cfg?.latitude === "number" && typeof cfg?.longitude === "number") snap["sun.sun"] = sunAt(t, cfg.latitude, cfg.longitude, base["sun.sun"]);
    this.replaySnap = snap;
    if (r.t !== t) this._replay = { ...r, t };
    // the sun may move by more than the live once-a-minute throttle allows
    this.sunSig = "";
    this.sunMoved = 0;
    this.onStates();
    this._tick++;
  }

  private onReplaySlider(e: Event) {
    const r = this._replay;
    if (!r || r.status !== "ready") return;
    if (r.playing) this.pauseReplay();
    const v = Number((e.target as HTMLInputElement).value);
    this.showReplayAt(snapTime(r.start + v * 60_000, r.start, r.end));
  }

  private playReplay() {
    const r = this._replay;
    if (!r || r.status !== "ready") return;
    const from = r.t >= r.end ? r.start : r.t;
    this._replay = { ...r, playing: true, t: from };
    const tick = reducedMotion() ? PLAY_TICK_REDUCED_MS : PLAY_TICK_MS;
    clearInterval(this.replayTimer);
    this.replayTimer = setInterval(() => {
      const cur = this._replay;
      if (!cur?.playing) return clearInterval(this.replayTimer);
      const next = playNext(cur.t, tick, cur.end);
      this.showReplayAt(next.t);
      if (next.done) this.pauseReplay();
    }, tick);
    this.showReplayAt(from);
  }

  private pauseReplay() {
    clearInterval(this.replayTimer);
    this.replayTimer = undefined;
    if (this._replay?.playing) this._replay = { ...this._replay, playing: false };
  }

  /** Back to live: the overlay goes and every entity is drawn again from its real state (no fades, no pulses). */
  private stopReplay() {
    if (!this._replay || this.videoDay) return;
    this.cancelRecording();
    clearInterval(this.replayTimer);
    this.replayTimer = undefined;
    this._replay = undefined;
    this.replayStates = undefined;
    this.replaySnap = undefined;
    this.seen.clear();
    this.devVisual.clear();
    this.zoneSeen.clear();
    this.sunSig = "";
    this.skySig = "";
    this.sunMoved = 0;
    this.onStates();
    for (const id of this.addr.keys()) this.updateLive(id);
    this._tick++;
  }

  // ---------- «Repetir el día» › Descargar / Grabar video (day-file.ts, day-video.ts) ----------

  /** «Descargar»: the replayed day as a JSON file (plano-3d-dia-YYYY-MM-DD.json), see day-file.ts. */
  private downloadDay() {
    const r = this._replay;
    const rs = this.replayStates;
    const cfg = this._config;
    if (!r || r.status !== "ready" || !rs || !cfg || this._rec) return;
    this.userActed();
    const h = this._hass;
    const file = buildDayFile({
      config: cfg,
      tracks: rs.tracks,
      start: r.start,
      end: r.end,
      states: (this.simulator ? this.merged : h?.states) ?? {},
      timeZone: h?.config?.time_zone ?? null,
      numberFormat: h?.locale?.number_format ?? null,
      language: this.uiLang,
      latitude: h?.config?.latitude,
      longitude: h?.config?.longitude,
      now: Date.now(),
    });
    const name = dayFileName(r.end, h?.config?.time_zone, "json");
    downloadBlob(new Blob([JSON.stringify(file)], { type: "application/json" }), name, this.renderRoot);
    this.notify(this.t("replay.saved", { name }));
  }

  private notify(msg: string) {
    this._notice = msg;
    setTimeout(() => this._notice === msg && (this._notice = undefined), 5000);
  }

  /** The recording's burned-in overlay for a replayed time: the time, the date, the sky and the weather. */
  private overlayAt(t: number) {
    const st = this.states;
    const w = this._config?.weather ? st[this._config.weather]?.state : undefined;
    const elev = st["sun.sun"]?.attributes.elevation;
    return overlayText({
      t,
      timeZone: timeZoneOf(this._hass),
      lang: this.uiLang,
      weather: w && `weather.${w}` in TEXT_KEYS ? this.t(`weather.${w}` as Key) : undefined,
      sunElevation: typeof elev === "number" ? elev : undefined,
    });
  }

  /**
   * «Grabar video»: plays the whole range from the start at the replay's speed (24 h → 48 s; `durationMs` shortens
   * it, for tests) while the scene renders every frame, each composited with the overlay and recorded; the file
   * downloads at the end. Cancel, Salir, a hidden card or leaving stop it cleanly (no file).
   */
  private startRecording(opts: { durationMs?: number } = {}) {
    const r = this._replay;
    const scene = this.scene;
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>(".gl canvas");
    const stage = this.renderRoot.querySelector<HTMLElement>(".stage");
    if (!r || r.status !== "ready" || !scene || !canvas || this.recorder || this.videoDay || !canRecord()) return;
    this.userActed();
    this.pauseReplay();
    let rec: DayRecorder;
    try {
      // the card's colour (--s3d-card, not the stage's computed background: it may be mid-transition)
      const cs = stage ? getComputedStyle(stage) : undefined;
      rec = new DayRecorder(canvas, opaqueColor(cs?.getPropertyValue("--s3d-card"), opaqueColor(cs?.backgroundColor)));
    } catch (e) {
      return this.showError(this.t("replay.rec_failed", { error: String((e as Error)?.message ?? e) }));
    }
    const duration = Math.max(1000, opts.durationMs ?? dayDuration(r.start, r.end));
    const orbitBefore = this._orbit;
    if (this._recOrbit && !reducedMotion() && this._viewMode !== "top" && !this._orbit) this.setOrbit(true);
    scene.onRendered = (c) => {
      const cur = this._replay;
      if (cur) rec.frame(c, this.overlayAt(cur.t));
    };
    const onVis = () => rec.pause(!this.isShown());
    document.addEventListener("visibilitychange", onVis);
    this.recorder = { rec, raf: 0, last: performance.now(), elapsed: 0, duration, orbitBefore, onVis };
    this._rec = { pct: 0 };
    this.showReplayAt(r.start);
    scene.setContinuous(true);
    rec.start();
    let shownT = r.start;
    const step = (now: number) => {
      const st = this.recorder;
      const cur = this._replay;
      if (!st || st.rec !== rec) return;
      if (!cur || cur.status !== "ready") return this.cancelRecording();
      if (rec.error) {
        this.cancelRecording();
        return this.showError(this.t("replay.rec_failed", { error: rec.error.message }));
      }
      // (a slow frame still advances the day by its real time, so the video lasts what it should; only a long
      // stall, e.g. a background tab, is cut short)
      const dt = Math.min(500, Math.max(0, now - st.last));
      st.last = now;
      // a card out of view does not render: the day waits (and the recorder pauses) until it is back
      const shown = this.isShown();
      rec.pause(!shown);
      if (shown) st.elapsed += dt;
      const k = Math.min(1, st.elapsed / st.duration);
      const t = cur.start + (cur.end - cur.start) * k;
      // a new replayed time about once per frame of the video (≥ 1 min of the day), not on every animation frame
      if (t - shownT >= 60_000 || k >= 1) {
        shownT = t;
        this.showReplayAt(t);
      }
      const pct = Math.floor(k * 100);
      if (pct !== this._rec?.pct) this._rec = { pct };
      if (k >= 1) {
        // one more frame with the last time, then the file
        st.raf = requestAnimationFrame(() => void this.finishRecording());
        return;
      }
      st.raf = requestAnimationFrame(step);
    };
    this.recorder.raf = requestAnimationFrame(step);
  }

  /** The recording's loop off: render on demand again, the orbit as it was. */
  private endRecording() {
    const st = this.recorder;
    if (!st) return undefined;
    cancelAnimationFrame(st.raf);
    document.removeEventListener("visibilitychange", st.onVis);
    if (this.scene) {
      this.scene.setContinuous(false);
      this.scene.onRendered = undefined;
    }
    if (this._orbit !== st.orbitBefore) this.setOrbit(st.orbitBefore);
    this.recorder = undefined;
    this._rec = undefined;
    return st;
  }

  private async finishRecording() {
    const st = this.endRecording();
    const r = this._replay;
    if (!st || !r) return;
    try {
      const blob = await st.rec.stop();
      if (!blob.size) throw new Error("empty");
      const name = dayFileName(r.end, this._hass?.config?.time_zone, st.rec.ext);
      downloadBlob(blob, name, this.renderRoot);
      this.notify(this.t("replay.rec_done", { name }));
    } catch (e) {
      this.showError(this.t("replay.rec_failed", { error: String((e as Error)?.message ?? e) }));
    }
  }

  /** Cancel (and Salir, leaving, a disconnected card): the recording stops, no file. */
  private cancelRecording() {
    this.endRecording()?.rec.cancel();
  }

  // ---------- video mode: a day file drawn frame by frame (video/, README «Video del día») ----------

  /** the clock every animation reads in the video mode (set by videoSeek) */
  private videoClock = 0;
  private videoCam: "3d" | "top" | "orbit" = "3d";
  private videoMs = 0;

  /**
   * The video mode: draws a day file (day-file.ts) with no Home Assistant. Read-only, nothing is sent anywhere; every
   * wall-clock animation is off; the card's controls are hidden (only the room is drawn). Call before the card is in
   * the page (or at least before its first render). Throws a clear error for a bad file.
   */
  loadDay(json: unknown): DayFile {
    const { day, replay, baseStates } = replayFromFile(json);
    videoMode = true;
    this.videoDay = day;
    this.setAttribute("video", "");
    this.applyConfig(day.config, true);
    this._ahorro = false;
    const loc = day.location;
    this.hass = {
      states: baseStates,
      callService: async () => {
        throw new Error("video mode: read-only");
      },
      language: day.language,
      locale: { language: day.language, ...(day.number_format ? { number_format: day.number_format } : {}), time_zone: day.time_zone ? "server" : "local" },
      config: { ...(day.time_zone ? { time_zone: day.time_zone } : {}), ...(loc ? { latitude: loc.latitude, longitude: loc.longitude } : {}) },
      themes: { darkMode: true },
    };
    this.replayStates = replay;
    this._replay = { status: "ready", t: day.start, start: day.start, end: day.end, playing: false, rows: trackRows(day.tracks) };
    this.showReplayAt(day.start);
    return day;
  }

  /** The video mode's length (ms): the day at the replay's speed (24 h → 48 s). */
  videoDuration(): number {
    return this.videoDay ? dayDuration(this.videoDay.start, this.videoDay.end) : 0;
  }

  /** Resolves once the 3D scene of the video mode exists (it loads after the first render). */
  async videoReady(timeoutMs = 20_000): Promise<void> {
    const until = performance.now() + timeoutMs;
    while (!this.scene) {
      if (this._error) throw new Error(this._error);
      if (performance.now() > until) throw new Error("the 3D scene did not start");
      await new Promise((r) => setTimeout(r, 16));
    }
    await this.updateComplete;
  }

  /**
   * The video mode's frame for `ms` into the video: the replayed states of that time, then a synchronous render.
   * The animations' clock is set a minute earlier while the states are applied and to the frame's time for the
   * render, so a frame is the same whatever was drawn before it (any seek order).
   */
  async videoSeek(ms: number, opts: VideoFrame = {}): Promise<void> {
    const day = this.videoDay;
    if (!day || !this._replay) throw new Error("no day loaded");
    const free = opts.day !== undefined || opts.shot !== undefined;
    const m = Math.max(0, free ? (Number.isFinite(ms) ? ms : 0) : Math.min(this.videoDuration(), Number.isFinite(ms) ? ms : 0));
    this.videoMs = m;
    const clock = 1_000_000_000 + m;
    this.videoClock = clock - 60_000;
    // the pets' spot depends on where they were: placed afresh for each frame
    this.residentGoalNow = undefined;
    this.residentsShown = false;
    const at = opts.day !== undefined && Number.isFinite(opts.day) ? Math.max(day.start, Math.min(day.end, opts.day)) : dayTimeAt(day.start, day.end, m);
    this.showReplayAt(at);
    await this.updateComplete;
    this.videoClock = clock;
    const shot = opts.shot;
    if (shot) {
      const mode = shot.mode === "top" ? "top" : "3d";
      if (this._viewMode !== mode) {
        this._viewMode = mode;
        this.applyViewMode(true);
      }
      if (mode === "3d") this.scene?.setShot(shot);
    } else if (this.videoCam === "orbit") this.scene?.setHomeAngle(this.videoAngle(m));
    if (this.addr.size) {
      this.fxLast = -Infinity;
      this.fxTick(clock);
    }
    this.scene?.renderNow();
  }

  /** «orbit»: a quarter turn around the room over the whole video (-45° → +45°). */
  private videoAngle(ms: number) {
    const d = this.videoDuration();
    return d ? -45 + (90 * ms) / d : 0;
  }

  /** The video mode's camera: 3d (the home framing), top (straight down) or orbit (3d turning with the time). */
  async videoCamera(preset: string): Promise<void> {
    if (preset !== "3d" && preset !== "top" && preset !== "orbit") throw new Error(`unknown camera preset "${preset}" (3d, top, orbit)`);
    this.videoCam = preset;
    this._viewMode = preset === "top" ? "top" : "3d";
    this.applyViewMode(true);
    if (preset !== "top") this.scene?.setHomeAngle(preset === "orbit" ? this.videoAngle(this.videoMs) : 0);
    await this.videoSeek(this.videoMs);
  }

  /** The replay's bar: «Repitiendo 14:30 · no es en vivo», play / pause, the time slider, Descargar, Grabar video and Salir. */
  private renderReplayBar() {
    const r = this._replay;
    if (!r) return nothing;
    const t = this.t;
    const time = this.timeOf(r.t);
    const span = Math.round((r.end - r.start) / 60_000);
    const rec = this._rec;
    const busy = !!rec;
    return html`<div class="replaybar ${busy ? "recording" : ""}" role="group" aria-label=${t("replay.title")}>
      <p class="rtitle" role="status" aria-live=${r.playing || busy ? "off" : "polite"}>
        <span class="rdot" aria-hidden="true"></span>
        ${r.status === "loading" ? t("replay.loading") : r.status === "error" ? t("replay.error") : html`${t("replay.at", { time })} <small>· ${t("replay.not_live")}</small>`}
      </p>
      ${r.status === "ready"
        ? html`<div class="rctl">
              <button class="rplay" ?disabled=${busy} aria-label=${r.playing ? t("replay.pause") : t("replay.play")} title=${r.playing ? t("replay.pause") : t("replay.play")} @click=${() => (r.playing ? this.pauseReplay() : this.playReplay())}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${r.playing ? "M14 19h4V5h-4M6 19h4V5H6z" : "M8 5.14v14l11-7z"} /></svg>
              </button>
              <input
                type="range"
                min="0"
                max=${span}
                step=${REPLAY_STEP_MS / 60_000}
                .value=${String(Math.round((r.t - r.start) / 60_000))}
                ?disabled=${busy}
                aria-label=${t("replay.slider")}
                aria-valuetext=${time}
                @input=${(e: Event) => this.onReplaySlider(e)}
              />
              <span class="rends" aria-hidden="true"><span>${this.timeOf(r.start)}</span><span>${t("replay.now")}</span></span>
            </div>
            ${rec
              ? html`<div class="racts">
                  <p class="rrec" aria-hidden="true"><span class="recdot"></span>${t("replay.recording", { pct: this.pct(rec.pct) })}</p>
                  <progress class="rprog" max="100" .value=${rec.pct} aria-label=${t("replay.recording", { pct: "" }).trim()}></progress>
                  <button class="chip rbtn" @click=${() => this.cancelRecording()}>${t("card.cancel")}</button>
                </div>`
              : html`<div class="racts">
                  <button class="chip rbtn" aria-label=${t("replay.download_label")} title=${t("replay.download_label")} @click=${() => this.downloadDay()}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z" /></svg>${t("replay.download")}
                  </button>
                  ${canRecord()
                    ? html`<button class="chip rbtn" aria-label=${t("replay.record_label")} title=${t("replay.record_label")} @click=${() => this.startRecording()}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6" /></svg>${t("replay.record")}
                        </button>
                        ${this._viewMode === "top"
                          ? nothing
                          : html`<label class="rcheck"><input type="checkbox" ?disabled=${reducedMotion()} .checked=${this._recOrbit && !reducedMotion()} @change=${(e: Event) => (this._recOrbit = (e.target as HTMLInputElement).checked)} />${t("replay.record_orbit")}</label>`}`
                    : nothing}
                </div>`}`
        : nothing}
      <button class="chip rexit" @click=${() => this.stopReplay()}>${t("replay.exit")}</button>
    </div>`;
  }

  private setStyle(style: CardStyle) {
    this._style = style;
    saveStyle(style, browserStorage());
    this.applyStyle();
  }

  /**
   * Draws the chosen style: blueprint_night follows the card's day/night, which is only known once HA's states
   * arrived (until then it waits as normal, so a daytime load builds nothing); experimental_style: pixel wins.
   */
  private applyStyle() {
    if (!this._config || !this.scene) return;
    const drawn = drawnStyle(this._style, this._hass ? this._night : undefined, this._config.experimentalStyle === "pixel");
    this.scene.setBlueprint(drawn === "blueprint");
  }

  private toggleAhorro() {
    this._ahorro = !this._ahorro;
    savePowerSaving(this._ahorro, browserStorage());
    this.applyPower();
  }

  /** Applies "Modo ahorro": fps and pixel-ratio caps in the scene, no orbit, static decorative effects. */
  private applyPower() {
    if (!this.profile.decorativeMotion) this.scene?.settleResidents();
    this.scene?.setPowerSaving(this._ahorro);
    this.scene?.setDeviceMotion(this.profile.decorativeMotion, !reducedMotion());
    if (!this.profile.orbit && this._orbit) this.setOrbit(false);
    this.applyAmbience();
    if (this.syncRoomInfo()) this._tick++; // the rain alert pulses or stays still
    if (this._tv === CAMERA_TV_ID) {
      if (this.camFeed) this.camFeed.fps = this.cameraFps();
    } else if (this._tv) this.scene?.startTv(this._tv, !this.profile.decorativeMotion);
  }

  private setOrbit(on: boolean) {
    this._orbit = on;
    this.scene?.setAutoRotate(on, reducedMotion());
  }

  /**
   * Stops the card's other running script actions first (each with its `stop_with`, or script.turn_off)
   * and waits until they are done; see exclusive.ts. Not while simulating: scripts are not simulated,
   * and one seeded "on" from the real states would never go off in the overlay (8 s timeout every time).
   */
  private async makeRoomFor(entity: string): Promise<void> {
    if (this.simulator) return;
    // the quick buttons' scripts count too (a quick scene stops a running program like the menu does)
    const prep = prepareFor(entity, [...this.actions(), ...(this._config?.quickActions?.items ?? []).filter(isServiceQuick)], this.states, this.uiLang);
    if (!prep) return;
    for (const c of prep.calls) await this.callHa(c);
    const listen = (fn: () => void) => {
      this.stateListeners.add(fn);
      return () => void this.stateListeners.delete(fn);
    };
    try {
      await waitForStates(() => prep.settled(this.states), listen, 8000);
    } catch {
      throw new Error(this.t("card.cant_stop", { name: prep.label }));
    }
  }

  private modeCache = new Map<string, SimCall[]>();

  /**
   * Simulation of a mode: reads the scene's (or the `mode: true` script's) stored config through the HA
   * config API (read-only, admin only; cached) and applies it to the overlay. Unreadable -> a short notice
   * (a mode script falls back to turning every card light off).
   */
  private async simulateMode(id: string) {
    const script = id.startsWith("script.");
    const sim = this.simulator;
    if (!sim) return;
    let calls = this.modeCache.get(id);
    if (!calls) {
      try {
        if (!this._hass?.callApi) throw new Error("no api");
        if (script) {
          const lights = scriptLightsOff(await this._hass.callApi("GET", `config/script/config/${id.slice("script.".length)}`));
          calls = (lights.length ? lights : this._config!.lights.map((l) => l.entity)).map((e) => ({ domain: "light", service: "turn_off", data: { entity_id: e } }));
        } else {
          const cfgId = this.states[id]?.attributes.id;
          if (cfgId === undefined) throw new Error("no config id");
          calls = sceneCalls(await this._hass.callApi("GET", `config/scene/config/${cfgId}`));
          if (!calls.length) throw new Error("empty");
        }
        this.modeCache.set(id, calls);
      } catch {
        if (script) calls = this._config!.lights.map((l) => ({ domain: "light", service: "turn_off", data: { entity_id: l.entity } }));
        else {
          if (this.undoKey.startsWith(`action:${id}:`)) this.dropUndo(); // nothing was applied
          return this.showError(this.t("card.mode_not_simulated"));
        }
      }
    }
    for (const c of calls) this.simulator?.call(c);
  }

  private showError(msg: string) {
    this._error = msg;
    setTimeout(() => this._error === msg && (this._error = undefined), 6000);
  }

  /** What a scene or mode may change: the scene's own entity list when HA gives it, else everything the card controls. */
  private sceneEntities(id: string): string[] {
    const listed = this.states[id]?.attributes.entity_id;
    if (id.startsWith("scene.") && Array.isArray(listed) && listed.length) return listed.filter((e): e is string => typeof e === "string");
    const cfg = this._config;
    if (!cfg) return [];
    return [...cfg.lights.map((l) => l.entity), ...cfg.devices.map((d) => d.entity), ...(cfg.tv ? [cfg.tv.entity] : [])];
  }

  private runAction(a: Action) {
    this.userActed();
    if (a.kind === "service" && a.panel === "starting_player") {
      this._menu = undefined;
      const roulette = this.rouletteOf(a);
      const r = playerRange(this.states, readLastPlayers(), roulette.count);
      this._sheet = { roulette, n: r.value, phase: "idle" };
      // while simulating Comenzar is disabled (the roulette is not simulated): focus the sheet instead
      void this.updateComplete.then(() => (this.renderRoot.querySelector<HTMLElement>(".sheet .start:not([disabled])") ?? this.renderRoot.querySelector<HTMLElement>(".sheet"))?.focus());
      return;
    }
    if (a.kind === "service") {
      const [domain, service] = a.service.split(".");
      const id = a.target.entity_id;
      // only scenes and `mode: true` scripts are simulated (from their HA config); other scripts are not
      if (this.simulator && !id.startsWith("scene.") && !a.mode) return this.showError(this.t("card.not_simulated"));
      // scenes and modes (not programs, which have Detener) can be undone for a few seconds
      const undoKey = `action:${id}:${Date.now()}`;
      if (id.startsWith("scene.") || a.mode) this.armUndo(this.sceneEntities(id), this.t("undo.scene", { name: a.name }), undoKey);
      this.makeRoomFor(id)
        // modes (scenes, `mode: true` scripts) are reproduced from their HA config while simulating
        .then(() => (this.simulator && (id.startsWith("scene.") || a.mode) ? this.simulateMode(id) : this.callHa({ domain, service, data: { entity_id: id, ...(a.data ?? {}) } })))
        .catch((e: Error) => {
          if (this.undoKey === undoKey) this.dropUndo(); // nothing was applied: nothing to undo
          this.showError(this.t("card.cant_start", { name: a.name, error: String(e?.message ?? e) }));
        });
      this._flash = a.name;
      setTimeout(() => this._flash === a.name && (this._flash = undefined), 2500);
      const view = a.view ? this._config?.room.views.find((v) => v.id === a.view) : undefined;
      if (view) {
        this._menu = undefined;
        this.goView(view);
      }
      return;
    }
    if (a.effect === "zones") {
      this._zonesShown = !this._zonesShown;
      this.scene?.setZonesShown(this._zonesShown);
    } else if (a.effect === "focus") {
      this._menu = undefined;
      const lit = this._config!.lights.filter((l) => this.states[l.entity]?.state === "on").map((l) => l.entity);
      if (!this.scene?.focusLights(lit)) {
        this._error = this.t("card.no_lit_lights");
        setTimeout(() => (this._error = undefined), 3000);
      }
    }
  }

  // ---------- stage 5: residents, seasonal decoration, own roulette, Simon ----------

  private residentsKey = "";
  private residentsShown = false;
  /** what the residents do now (one goal for all of them), and the sentence screen readers get */
  private residentGoalNow?: Goal;
  private seasonShown?: string | null;

  /** Which playful parts are on (`fun:`), for this config and these states. */
  private funParts(): FunParts {
    const cfg = this._config;
    if (!cfg) return { residents: false, roulette: false, simon: false, live: false };
    const own = cfg.roulette?.config.lights.length ? cfg.roulette.config.lights : cfg.lights.map((l) => l.entity);
    return funParts({
      fun: cfg.fun,
      residents: cfg.residents.length,
      roulette: cfg.roulette,
      scriptRoulette: this.actions().some((a) => a.kind === "service" && a.panel === "starting_player"),
      paintable: own.filter((id) => canPaint(this.states[id])).length,
      simulating: !!this.simulator,
      simonPads: simonPads(cfg.lights).length,
    });
  }

  /** The real TV is on or playing, or the 3D TV shows something: the residents sit in front of it. */
  private tvOnForResidents(): boolean {
    if (!this._config?.room.tv) return false;
    if (this._tv) return true;
    const tv = this._config.tv;
    const s = tv ? this.states[tv.entity]?.state : undefined;
    return !!s && !["off", "standby", "unavailable", "unknown"].includes(s);
  }

  /**
   * The residents follow the states: a new goal sends each one to its spot (a short walk, or at once without
   * motion); nothing changes otherwise, so nothing is redrawn at rest.
   */
  private syncResidents() {
    const cfg = this._config;
    const scene = this.scene;
    if (!cfg || !scene) return;
    if (!this.funParts().residents) {
      scene.setResidents([], []); // nothing to do when there are none
      this.residentsShown = false;
      this.residentGoalNow = undefined;
      this.stopResidents();
      return;
    }
    const goal = residentGoal({ tvOn: this.tvOnForResidents(), lights: cfg.lights.map((l) => l.entity), presence: cfg.presence, states: this.states }, this.residentGoalNow?.zone?.entity);
    const spots = cfg.residents.map((r, i) => spotFor(goal, cfg.room, i, r.size));
    const same = this.residentGoalNow && this.residentGoalNow.activity === goal.activity && this.residentGoalNow.zone?.entity === goal.zone?.entity;
    if (!this.residentsShown) {
      this.stopResidents(); // a new scene or list: no order carries over
      scene.setResidents(cfg.residents, spots);
      cfg.residents.forEach((r, i) => scene.moveResident(r.id, spots[i], false));
      this.residentsShown = true;
    } else if (!same) {
      const animate = this.residentAnimate();
      // one obeying its panel stays where it was sent
      cfg.residents.forEach((r, i) => !this.obeying(r.id) && scene.moveResident(r.id, spots[i], animate));
    }
    if (!same) {
      this.residentGoalNow = goal;
      this._tick++;
    }
  }

  // ---------- a resident's panel (resident-actions.ts) ----------

  /** per resident: its program, what runs now, and until when it obeys (the states do not move it) */
  private rctl = new Map<string, { runner: ProgramRunner; program: Step[]; repeat: boolean; building: boolean; until?: number; timer?: ReturnType<typeof setTimeout> }>();

  private residentAnimate(): boolean {
    return this.profile.decorativeMotion && !reducedMotion() && this.isShown();
  }

  private residentCtl(id: string) {
    let c = this.rctl.get(id);
    if (!c) {
      let saved: ReturnType<typeof parseProgram>;
      try {
        saved = parseProgram(JSON.parse(browserStorage()?.getItem(`${RESIDENT_PROGRAM_KEY}${id}`) ?? "null"));
      } catch {
        saved = undefined;
      }
      c = { runner: new ProgramRunner(), program: saved?.steps ?? [], repeat: saved?.repeat ?? false, building: false };
      this.rctl.set(id, c);
    }
    return c;
  }

  private saveProgram(id: string) {
    const c = this.residentCtl(id);
    try {
      browserStorage()?.setItem(`${RESIDENT_PROGRAM_KEY}${id}`, JSON.stringify({ steps: c.program, repeat: c.repeat }));
    } catch {
      /* private mode: it lasts this page only */
    }
    this._tick++;
  }

  /** It is doing what its panel said, or waiting a while after that (the states do not move it). */
  private obeying(id: string): boolean {
    const c = this.rctl.get(id);
    return !!c && (c.runner.running || (c.until ?? 0) > Date.now());
  }

  private residentName(id: string): string {
    const r = this._config?.residents.find((x) => x.id === id);
    return r ? (r.name ?? this.t(`live.${r.model}`)) : id;
  }

  private residentPlaces(): Place[] {
    const cfg = this._config;
    return cfg ? residentPlaces(cfg.room, cfg.presence) : [];
  }

  private placeName(p: Place): string {
    if (p.kind === "home") return this.t("resident.place_home");
    if (p.kind === "tv") return this.t("resident.place_tv");
    if (p.kind === "zone") return zoneLabel(p.name ?? String(this.states[p.zone!]?.attributes.friendly_name ?? p.zone), this.uiLang);
    return p.name ?? p.id;
  }

  private stepName(s: Step): string {
    if ("act" in s) return this.t(`resident.act_${s.act}`);
    const p = this.residentPlaces().find((x) => x.id === s.go);
    return this.t("resident.step_go", { place: p ? this.placeName(p) : "?" });
  }

  /** Runs steps now (a single order is a one-step program); ends whatever it was doing. */
  private async runResident(id: string, steps: Step[], repeat: boolean) {
    const cfg = this._config;
    const index = cfg?.residents.findIndex((r) => r.id === id) ?? -1;
    if (!cfg || index < 0 || !this.scene || !steps.length) return;
    this.markInteracted();
    this.scene.closeOrder(id);
    const c = this.residentCtl(id);
    clearTimeout(c.timer);
    c.until = undefined;
    const places = this.residentPlaces();
    const driver = {
      at: () => this.scene?.residentInfo(id)?.at,
      clips: () => this.scene?.residentInfo(id)?.clips ?? [],
      command: (cmd: Parameters<NonNullable<typeof this.scene>["commandResident"]>[1]) => this.scene?.commandResident(id, cmd, this.residentAnimate()) ?? Promise.resolve(),
    };
    // without motion every step is instant: a program runs once
    const done = await c.runner.run(steps, repeat && this.residentAnimate(), (s, live) => runStep(s, driver, { room: cfg.room, places, index, size: cfg.residents[index]?.size, rand: Math.random, live }), () => this._tick++);
    if (!done) return;
    c.until = Date.now() + MANUAL_HOLD_MS;
    c.timer = setTimeout(() => this.freeResident(id), MANUAL_HOLD_MS);
    this._tick++;
  }

  /** «Detener»: the program ends where it is; it still waits a while before the states move it. */
  private stopResident(id: string) {
    const c = this.residentCtl(id);
    c.runner.stop();
    clearTimeout(c.timer);
    c.until = Date.now() + MANUAL_HOLD_MS;
    c.timer = setTimeout(() => this.freeResident(id), MANUAL_HOLD_MS);
    this._tick++;
  }

  /** «Que haga lo suyo»: back to what the states say (it gets up first if it lies down). */
  private async freeResident(id: string) {
    const c = this.rctl.get(id);
    if (!c) return;
    c.runner.stop();
    clearTimeout(c.timer);
    c.timer = c.until = undefined;
    this._tick++;
    const cfg = this._config;
    const scene = this.scene;
    const goal = this.residentGoalNow;
    const index = cfg?.residents.findIndex((r) => r.id === id) ?? -1;
    if (!cfg || !scene || !goal || index < 0) return;
    const animate = this.residentAnimate();
    await scene.commandResident(id, { sit: false }, animate);
    const spot = spotFor(goal, cfg.room, index, cfg.residents[index].size);
    const at = scene.residentInfo(id)?.at;
    if (at?.pose === "sleep" && spot.pose !== "sleep") await scene.commandResident(id, { go: { ...at, pose: "sit" } }, animate);
    if (!this.obeying(id)) scene.moveResident(id, spot, animate);
  }

  private stopResidents() {
    for (const c of this.rctl.values()) {
      c.runner.stop();
      clearTimeout(c.timer);
      c.timer = c.until = undefined;
    }
  }

  /** A place or an order tapped: added to the program while building one, else done now. */
  private residentTap(id: string, step: Step) {
    const c = this.residentCtl(id);
    if (!c.building) return void this.runResident(id, [step], false);
    if (c.program.length >= MAX_STEPS) return;
    c.program = [...c.program, step];
    this.saveProgram(id);
  }

  /** The panel of a resident (tap it in the room): places, orders, the program. */
  private renderResidentPanel(id: string) {
    const cfg = this._config;
    const r = cfg?.residents.find((x) => x.id === id);
    if (!cfg || !r) return nothing;
    const c = this.residentCtl(id);
    const name = this.residentName(id);
    const run = c.runner;
    const runningProgram = run.running && run.steps === c.program;
    const now = run.running && run.current !== undefined ? run.steps![run.current] : undefined;
    const g = this.residentGoalNow;
    const state = run.running
      ? runningProgram || (run.steps?.length ?? 0) > 1
        ? this.t("resident.state_program", { n: (run.current ?? 0) + 1, total: run.steps!.length })
        : this.t("resident.state_doing", { step: now ? this.stepName(now) : "" })
      : this.obeying(id)
        ? this.t("resident.state_waiting")
        : g
          ? this.t(`resident.state_${g.activity}`, { zone: g.zone ? zoneLabel(g.zone.name ?? this.states[g.zone.entity]?.attributes.friendly_name ?? g.zone.entity, this.uiLang) : "" })
          : "";
    const acts = actsFor(this.scene?.residentInfo(id)?.clips ?? [], !!this._config?.room.climbs?.length);
    const isNow = (s: Step) => !!now && !runningProgram && JSON.stringify(now) === JSON.stringify(s);
    const tile = (icon: string, label: string, step: Step) =>
      this.tile({
        icon,
        name: label,
        label: c.building ? this.t("resident.add_step", { step: this.stepName(step) }) : undefined,
        cls: `visual ${isNow(step) ? "on running" : ""}`,
        tag: isNow(step) ? this.t("card.running") : undefined,
        disabled: c.building && c.program.length >= MAX_STEPS,
        onClick: () => this.residentTap(id, step),
      });
    const placeIcon = (p: Place) => (p.kind === "home" ? "mdi:home-heart" : p.kind === "tv" ? "mdi:television" : p.kind === "climb" ? "mdi:stairs-up" : p.kind === "zone" ? "mdi:motion-sensor" : "mdi:map-marker");
    return html`
      <section class="panel resident" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
        ${this.header({ icon: r.model === "cat" ? "mdi:cat" : "mdi:dog", color: r.color ? rgbCss(r.color) : "#e8c27a", name, state })}
        ${this.closeTaken()
          ? nothing
          : html`<div class="mgrid rclose">${this.tile({ icon: "mdi:eye-plus-outline", name: this.t("close.open"), cls: "visual", onClick: () => this.lookClosely(id) })}</div>`}
        <div class="msec" role="group" aria-labelledby="sec-rgo">
          <p class="mh" id="sec-rgo">${this.t("resident.go")}</p>
          <div class="mgrid">${this.residentPlaces().map((p) => tile(placeIcon(p), this.placeName(p), { go: p.id }))}</div>
        </div>
        <div class="msec" role="group" aria-labelledby="sec-racts">
          <p class="mh" id="sec-racts">${this.t("resident.acts")}</p>
          <div class="mgrid">${acts.map((a) => tile(a.icon, this.t(`resident.act_${a.id}`), { act: a.id }))}</div>
        </div>
        <div class="msec" role="group" aria-labelledby="sec-rprog">
          <p class="mh" id="sec-rprog">${this.t("resident.program")}</p>
          <div class="mgrid">
            ${this.toggleTile("mdi:playlist-plus", this.t("resident.build"), c.building, () => {
              c.building = !c.building;
              this._tick++;
            })}
          </div>
          ${c.program.length
            ? html`<ol class="rprog" aria-label=${this.t("resident.program_of", { name })}>
                  ${c.program.map(
                    (s, i) => html`<li class=${runningProgram && run.current === i ? "now" : ""} aria-current=${runningProgram && run.current === i ? "step" : nothing}>
                      <span class="rstep">${this.stepName(s)}</span>
                      <button
                        class="rx"
                        aria-label=${this.t("resident.remove_step", { n: i + 1, step: this.stepName(s) })}
                        title=${this.t("resident.remove")}
                        ?disabled=${runningProgram}
                        @click=${() => {
                          c.program = c.program.filter((_, k) => k !== i);
                          this.saveProgram(id);
                        }}
                      >
                        ×
                      </button>
                    </li>`,
                  )}
                </ol>
                <div class="mrow">
                  <button class="chip ${runningProgram ? "" : "on"}" @click=${() => this.runResident(id, c.program, c.repeat)}>${this.t(runningProgram ? "resident.restart" : "resident.run")}</button>
                  <button
                    class="chip ${c.repeat ? "on" : ""}"
                    aria-pressed=${c.repeat ? "true" : "false"}
                    @click=${() => {
                      c.repeat = !c.repeat;
                      this.saveProgram(id);
                    }}
                  >
                    ${this.t("resident.repeat")}
                  </button>
                  <button
                    class="chip"
                    ?disabled=${runningProgram}
                    @click=${() => {
                      c.program = [];
                      this.saveProgram(id);
                    }}
                  >
                    ${this.t("resident.clear")}
                  </button>
                </div>`
            : nothing}
          <p class="fxhint">${this.t(c.building ? "resident.build_help" : c.program.length ? "resident.program_help" : "resident.program_empty")}</p>
        </div>
        ${run.running || this.obeying(id)
          ? html`<div class="mrow">
                ${run.running ? html`<button class="chip" @click=${() => this.stopResident(id)}>${this.t("resident.stop")}</button>` : nothing}
                <button class="chip" @click=${() => this.freeResident(id)}>${this.t("resident.free")}</button>
              </div>
              <p class="fxhint">${this.t("resident.free_help")}</p>`
          : nothing}
      </section>
    `;
  }

  // ---------- «Ver de cerca» (close-up.ts; the camera is the scene's) ----------

  /** Something else needs the camera or the taps now. */
  private closeTaken(): boolean {
    return closeBlocked({ replay: !!this._replay, sheet: !!this._sheet, simon: !!this._simon, placing: !!this._placing, editing: !!this.preview && this.layout === "panel", video: videoMode });
  }

  /** The camera goes to this resident and stays beside it; its panel gives way to a small bar with its actions. */
  private lookClosely(id: string) {
    this.userActed();
    if (this.closeTaken() || !this.scene) return;
    this._menu = undefined;
    if (this._orbit) this.setOrbit(false);
    if (!this.scene.lookClosely(id, reducedMotion())) return;
    this.returnFocus = undefined;
    this._selected = undefined;
    this._close = id;
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".cback")?.focus({ preventScroll: true }));
  }

  /** «Volver», Escape, or something that needs the camera (`now`: without the flight back). */
  private leaveClose(now = false) {
    if (!this._close) return;
    if (this.scene) this.scene.leaveClose(now || reducedMotion());
    else this._close = undefined;
  }

  /** The scene left the resident, whoever asked for it. */
  private closeEnded() {
    const id = this._close;
    if (!id) return;
    const inBar = !!(this.renderRoot as ShadowRoot).activeElement?.closest(".closebar");
    this._close = undefined;
    // the keyboard goes back to where the resident is opened from
    if (inBar) void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`.sr[data-resident="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
  }

  /** Safari zooms the page when one of two fingers is on the bar and the other on the room. */
  private noPageZoom = (e: Event) => {
    if (this._close) e.preventDefault();
  };

  /** Beside a resident: «Volver» and what it can do, in a row that scrolls sideways when it does not fit. */
  private renderCloseBar() {
    const id = this._close;
    const cfg = this._config;
    if (!id || !cfg) return nothing;
    const name = this.residentName(id);
    const run = this.residentCtl(id).runner;
    const now = run.running && run.current !== undefined ? run.steps![run.current] : undefined;
    const acts = actsFor(this.scene?.residentInfo(id)?.clips ?? [], !!cfg.room.climbs?.length);
    const program = run.running && (run.steps?.length ?? 0) > 1;
    const item = (icon: string, label: string, on: boolean, onClick: () => void) =>
      html`<button class="ca ${on ? "on" : ""}" aria-label=${on ? `${label}. ${this.t("card.running")}` : nothing} @click=${onClick}>
        <ha-icon class="cicon" .icon=${icon} aria-hidden="true"></ha-icon><span class="cname">${label}</span>
      </button>`;
    return html`<div class="closebar" role="group" aria-label=${this.t("close.bar", { name })}>
      <button class="ca cback" aria-label=${this.t("close.back_label")} title=${this.t("close.back_label")} @click=${() => this.leaveClose()}>
        <ha-icon class="cicon" .icon=${"mdi:arrow-left"} aria-hidden="true"></ha-icon><span class="cname">${this.t("close.back")}</span>
      </button>
      <div class="cacts" role="group" aria-label=${this.t("resident.acts")}>
        ${program ? item("mdi:stop", this.t("resident.stop"), false, () => this.stopResident(id)) : nothing}
        ${acts.map((a) => item(a.icon, this.t(`resident.act_${a.id}`), !!now && "act" in now && now.act === a.id, () => void this.runResident(id, [{ act: a.id }], false)))}
      </div>
      <p class="sr" role="status">${this.t("close.now", { name })}</p>
    </div>`;
  }

  /** «Nube duerme · Rocco mira la TV», for screen readers (the 3D shows it). */
  private residentsText(): string {
    const cfg = this._config;
    const g = this.residentGoalNow;
    if (!cfg || !g || !this.residentsShown) return "";
    const zone = g.zone ? zoneLabel(g.zone.name ?? this.states[g.zone.entity]?.attributes.friendly_name ?? g.zone.entity, this.uiLang) : "";
    return cfg.residents
      .map((r) => {
        const name = r.name ?? this.t(`live.${r.model}`);
        return this.t(`residents.${g.activity}`, { name, zone });
      })
      .join(" · ");
  }

  /** The seasonal decoration for today (HA's time zone, country and hemisphere), or the forced one. */
  private syncSeason() {
    const cfg = this._config;
    const scene = this.scene;
    if (!cfg || !scene) return;
    const c = this._hass?.config;
    // (the video mode: the day of its file, not today)
    const season = seasonShown(cfg.seasonal, cfg.fun, new Date(this.videoDay ? this.videoDay.end : Date.now()), { country: c?.country, latitude: c?.latitude, timeZone: c?.time_zone });
    if (season !== this.seasonShown) {
      this.seasonShown = season;
      scene.setSeason(season);
    }
    // Christmas mode: presents under the real tree, one more each day (HA's date; the video's day in video mode)
    // (on the 25th they stay wrapped until the sleigh's finale over the tree, and while its midnight press is due)
    const now = this.xmasNow();
    const awaiting = !!cfg.xmas?.moment && !this.videoDay && awaitingMoment(new Date(now), c?.time_zone);
    scene.setGifts(this.xmasActive() ? giftsDuringMoment(giftsFor(new Date(now), c?.time_zone), this.momentAt, now, awaiting) : null);
    // the manual pumpkin (Ambiente) takes the same spot; a real Christmas tree (`style: xmas_tree`) replaces the table one
    const tree = season === "xmas" && cfg.devices.some((d) => d.look === "xmas_tree");
    scene.setSeasonHidden((this.offered("ambience") && this._ambience.pumpkin) || tree);
  }

  // ---------- Christmas mode (`xmas:`) ----------

  /** what the windows, presents and chip were last drawn for: on/off and HA's date */
  private xmasSig = "";
  private xmasTimer?: ReturnType<typeof setTimeout>;

  /** The time Christmas mode reads: now, or the video's day while recording one. */
  // ---------- Christmas pulse and midnight moment (Phase 2) ----------

  private pulseMeter = new PulseMeter();
  /** the WLED strip whose live frames give the beat (the first one live and on) */
  private pulseSource?: string;
  /** the `xmas.moment` value last seen (a new one sends the sleigh) */
  private momentSeen?: string;
  /** the sleigh's model was asked for ahead (once per page) */
  private sleighPreloaded = false;
  /** when the last sleigh flight started (xmasNow), and the timer that opens the presents at its finale */
  private momentAt?: number;
  private finaleTimer?: ReturnType<typeof setTimeout>;

  /**
   * While the Christmas music plays (`xmas.music`), the Christmas lights and the `xmas.halos` pulse: from a WLED
   * live frame when one is in, else a quicker twinkle; the normal twinkle in Modo ahorro, with reduced motion,
   * while replaying a day or recording a video.
   */
  private syncPulse() {
    const x = this._config?.xmas;
    if (!this.scene || !x) return;
    const live = [...this.addr].find(([, a]) => a.isLive && a.on && a.dark === false)?.[0];
    if (live !== this.pulseSource) this.pulseMeter = new PulseMeter();
    if (!live && this.liveHaloRgb) {
      this.liveHaloRgb = null;
      this.pushHalos();
    }
    this.pulseSource = live;
    const mode = pulseMode({
      on: this.xmasActive() && !this._replay && !this.videoDay,
      playing: musicPlaying(x.music, this.states),
      motion: this.profile.decorativeMotion && !reducedMotion(),
      live: !!live,
    });
    // a halo with a live color already shows the real beat: no pulse on top of it
    this.scene.setXmasPulse(mode, (x.halos ?? []).filter((h) => !this.liveSample(h)));
  }

  /**
   * `xmas.moment` changed to a new value (Home Assistant's midnight automation, or «Lanzar ahora»): the sleigh
   * crosses over the roof. Only drawn here; the scene, music and notification belong to that automation alone.
   */
  private checkMoment() {
    const id = this._config?.xmas?.moment;
    if (!id) return;
    const v = this.states[id]?.state;
    if (momentFired(this.momentSeen, v, Date.now(), this.states[id]?.last_changed) && this.xmasActive() && !this._replay && !this.videoDay && this.isShown()) {
      this.scene?.flySleigh(!this.profile.decorativeMotion || reducedMotion());
      // the presents (the 25th) open at the finale over the tree, not at take-off
      this.momentAt = this.xmasNow();
      clearTimeout(this.finaleTimer);
      this.finaleTimer = setTimeout(() => this.syncSeason(), FINALE_K * SLEIGH_MS + 50);
    }
    this.momentSeen = v;
  }

  private xmasNow(): number {
    return this.videoDay ? this.videoDay.end : Date.now();
  }

  /** Christmas mode is on (its entity, or 1-30 Dec without one); always off without `xmas:`. */
  /** the Christmas music plays in Christmas mode: the `xmas.halos` lights LedFx drives are drawn on */
  private halosPlaying = false;
  /** the live strip's mean color, for the Hue halos (null: black frames or no live view) */
  private liveHaloRgb: Rgb | null = null;
  private haloRgbAt = 0;
  /** the `xmas.live_color` sensor's state last seen, its samples by light (null: off or none), last push (still) */
  private liveSeen?: HassEntity;
  private liveMap: Map<string, LiveSample> | null = null;
  private livePushAt = 0;

  /** A halo light's live sample while the music plays (null: none, the card keeps its own drawing). */
  private liveSample(entity: string): LiveSample | null {
    if (!this.halosPlaying || !this._config?.xmas?.halos?.includes(entity)) return null;
    return liveSampleFor(this.liveMap, entity, this._config.xmas.live_color_prefix);
  }

  private haloPlaying(): boolean {
    const x = this._config?.xmas;
    return musicPlaying(x?.music, this.states) && this.xmasActive();
  }

  /** What to draw for a light: its HA state, or an off `xmas.halos` light while the music plays (xmas-halos.ts). */
  private haloDisplayFor(entity: string, st: HassEntity | undefined): DisplayColor {
    const halos = this._config?.xmas?.halos ?? [];
    const index = halos.indexOf(entity);
    return haloDisplay(displayColor(st), { playing: this.halosPlaying, halo: index >= 0, index, live: this.addr.has(entity) ? null : this.liveHaloRgb, sensor: this.liveSample(entity) });
  }

  /** The Hue halos take the live strip's mean color, re-tinted at most ~3 times a second and only on a real change. */
  private trackHaloColor(f: LiveFrame, now: number) {
    if (!this.halosPlaying || now - this.haloRgbAt < 300) return;
    this.haloRgbAt = now;
    const c = frameColor(f.rgb, f.count);
    const p = this.liveHaloRgb;
    if (c === p || (c && p && Math.abs(c[0] - p[0]) + Math.abs(c[1] - p[1]) + Math.abs(c[2] - p[2]) < 24)) return;
    this.liveHaloRgb = c;
    this.pushHalos();
  }

  /** Re-draws the (non-strip) halo lights with their current stand-in or live color. */
  private pushHalos(fadeMs = 250) {
    const cfg = this._config;
    if (!this.scene || !cfg) return;
    for (const h of cfg.xmas?.halos ?? []) {
      if (this.addr.has(h) || !cfg.lights.some((l) => l.entity === h)) continue;
      const st = this.states[h];
      this.scene.updateLight(h, this.haloDisplayFor(h, st), controlsFor(st).available, this.gammaFor(h), fadeMs);
    }
  }

  private xmasActive(): boolean {
    const cfg = this._config;
    if (!cfg?.xmas) return false;
    return xmasOn(cfg.xmas, this.states, new Date(this.xmasNow()), this._hass?.config?.time_zone);
  }

  private xmasSignature(): string {
    if (!this._config?.xmas) return "";
    return `${this.xmasActive()}|${dayKey(new Date(this.xmasNow()), this._hass?.config?.time_zone)}`;
  }

  /** The chip's countdown (null: no chip), never while replaying a day or recording a video. */
  private xmasCountdown(): Countdown | null {
    if (!this.xmasActive() || this._replay || this.videoDay) return null;
    return countdown(new Date(Date.now()), this._hass?.config?.time_zone);
  }

  private xmasText(c: Countdown): string {
    if (c.kind === "christmas") return this.t("xmas.christmas");
    if (c.kind === "clock") return this.t("xmas.clock", { time: formatClock(c.seconds) });
    return this.t(c.days === 1 ? "xmas.days_one" : "xmas.days_other", { n: c.days });
  }

  private renderXmasChip() {
    const c = this.xmasCountdown();
    if (!c || (this._compact && this._selected)) return nothing;
    return html`<p class="xmaschip ${c.kind}" role="status" aria-live=${countdownLive(c)}><ha-icon class="xicon" icon=${c.kind === "christmas" ? "mdi:gift-open-outline" : "mdi:pine-tree"} aria-hidden="true"></ha-icon><span class="xtext" .textContent=${this.xmasText(c)}></span></p>`;
  }

  /**
   * Christmas mode's clock: a cheap check (no 3D, no render) every 15 s, every second on the 24th. HA's midnight
   * redraws the presents and windows; the last hour's mm:ss only rewrites the chip's text in the DOM.
   */
  private syncXmasTimer() {
    clearTimeout(this.xmasTimer);
    this.xmasTimer = undefined;
    if (!this._config?.xmas || !this.isConnected) return;
    const c = this.xmasCountdown();
    // the last hour: fetch the sleigh's model now, so every open screen starts the flight together
    if (this._config.xmas.moment && shouldPreload(c) && !this.sleighPreloaded) {
      this.sleighPreloaded = true;
      this.scene?.preloadSleigh();
    }
    const ms = c && (c.kind === "clock" || (c.kind === "days" && c.days <= 1)) ? 1000 : 15_000;
    this.xmasTimer = setTimeout(() => this.xmasTick(), ms);
  }

  private xmasTick() {
    this.xmasTimer = undefined;
    if (this.xmasSignature() !== this.xmasSig) {
      this.applyAmbience(); // re-arms the timer
      this.requestUpdate();
      return;
    }
    const c = this.xmasCountdown();
    const el = this.renderRoot.querySelector<HTMLElement>(".xmaschip .xtext");
    const kind = this.renderRoot.querySelector<HTMLElement>(".xmaschip")?.classList;
    if (c && el && kind?.contains(c.kind)) {
      const txt = this.xmasText(c);
      if (el.textContent !== txt) el.textContent = txt;
    } else if (!!c !== !!el || (c && !kind?.contains(c.kind))) this.requestUpdate();
    this.syncXmasTimer();
  }

  /** Escenas › Luces › Juegos: the card's own roulette (no script). */
  private openOwnRoulette() {
    const cfg = this._config?.roulette?.config;
    if (!cfg) return;
    this.userActed();
    this._menu = undefined;
    const roulette: Roulette = { script: "", lights: cfg.lights.length ? [...cfg.lights] : this._config!.lights.map((l) => l.entity) };
    const own = { colors: cfg.colors, view: cfg.view };
    const r = this.sheetRange({ roulette, n: 0, phase: "idle", own });
    this._sheet = { roulette, n: Math.max(r.min, Math.min(r.max, readLastPlayers() ?? 4)), phase: "idle", own };
    void this.updateComplete.then(() => (this.renderRoot.querySelector<HTMLElement>(".sheet .start:not([disabled])") ?? this.renderRoot.querySelector<HTMLElement>(".sheet"))?.focus());
  }

  /** The players' colours of a sheet: the own roulette's (names or helper), else the script's helper. */
  private sheetColors(sh: Sheet): string | readonly string[] | undefined {
    return sh.own ? sh.own.colors : sh.roulette.colors;
  }

  /** Player counts: the script's count helper; the own roulette: 2 to its number of colours. */
  private sheetRange(sh: Sheet) {
    if (!sh.own) return playerRange(this.states, sh.n || null, sh.roulette.count);
    const c = sh.own.colors;
    const opts = typeof c === "string" ? this.states[c]?.attributes.options : c;
    const max = Math.max(2, Math.min(8, Array.isArray(opts) ? opts.length : 8));
    return { min: 2, max, value: Math.max(2, Math.min(max, sh.n || 4)) };
  }

  /**
   * The card plays the roulette: its own one, or a script roulette while simulating. The lights are read first
   * (to put them back), then one colour change per step through the sink of that moment (the simulator, or
   * Home Assistant after stopping running programs). Only from «Comenzar».
   */
  private startCardRoulette() {
    const sh = this._sheet;
    if (!sh || !this._hass) return;
    const lights = sh.roulette.lights.filter((id) => canPaint(this.states[id]));
    if (!lights.length) return this.showError(this.t("roulette.no_lights"));
    const ps = players(this.states, sh.n, this.sheetColors(sh), this.colorLabel);
    if (ps.length < 2) return this.showError(this.t("roulette.no_lights"));
    writeLastPlayers(sh.n);
    const sink = this.simulator ?? null;
    // a sheet that already spun keeps what the lights were before the first spin (unless they were restored)
    const keep = sh.snapshot && !sh.restored && sh.sink === sink;
    const snapshot = keep ? sh.snapshot! : snapshotLights(this.states, lights);
    const send = (c: SimCall) => ((this.simulator ?? null) === sink ? this.callHa(c) : Promise.reject(new Error("simulation changed")));
    const run = new RouletteRun(spinPlan(ps.length, Math.random, reducedMotion()), lights, ps, send, undefined, {
      onDone: (w) => {
        const cur = this._sheet;
        if (cur?.run !== run) return;
        this._sheet = { ...cur, phase: "done", result: ps[w] };
        this.scene?.setPawn(ps[w].rgb);
        this.rouletteCamera(cur.own?.view ?? { kind: "table" });
      },
      onError: (e) => {
        const cur = this._sheet;
        if (cur?.run !== run) return;
        this._sheet = { ...cur, phase: "idle", run: undefined };
        this.showError(this.t("roulette.stopped", { error: String((e as Error)?.message ?? e) }));
      },
    });
    this.scene?.setPawn(null);
    this._sheet = { ...sh, phase: "running", result: undefined, run, snapshot, sink, restored: false };
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".sheet")?.focus());
    this.makeRoomFor("roulette")
      .then(() => {
        if (this._sheet?.run === run) run.start();
      })
      .catch((e: Error) => {
        if (this._sheet?.run !== run) return;
        this._sheet = { ...this._sheet, phase: "idle", run: undefined };
        this.showError(this.t("card.cant_start_roulette", { error: String(e?.message ?? e) }));
      });
  }

  /** The end of the spin: the camera to the table (or the configured view). */
  private rouletteCamera(view: RouletteView) {
    if (view.kind === "none" || !this.scene) return;
    if (this._sheetFull) this._sheetFull = false;
    this.setOrbit(false);
    // Modo ahorro or reduced motion: there at once, no flight
    const still = reducedMotion() || !this.profile.decorativeMotion;
    if (view.kind === "table") {
      this.scene.flyToTable(still);
      return;
    }
    const v = this._config?.room.views.find((x) => x.id === view.id);
    if (v) this.scene.flyToView(v.position, v.target, still, this.profile.sway);
  }

  /** «Restaurar luces»: the lights as they were before the spin, through the same sink they were read from. */
  private restoreRoulette(quiet = false) {
    const sh = this._sheet;
    if (!sh?.snapshot || sh.restored) return;
    if ((this.simulator ?? null) !== sh.sink) return;
    sh.run?.abort();
    for (const c of restoreCalls(sh.snapshot)) this.callHa(c).catch((e: Error) => this.showError(this.t("card.ha_rejected", { error: String(e?.message ?? e) })));
    this.scene?.setPawn(null);
    if (this._sheet === sh) this._sheet = { ...sh, restored: true, run: undefined, phase: sh.phase === "running" ? "idle" : sh.phase };
    if (!quiet) this._error = undefined;
  }

  // ---------- Simon (simulation only) ----------

  private openSimon() {
    if (!this.funParts().simon || !this._config) return;
    this._menu = undefined;
    if (this._sheetFull) this._sheetFull = false;
    this._simon = { pads: simonPads(this._config.lights) };
    this.simonLight(null);
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".simon .start")?.focus());
  }

  /** Lights pad `p` bright and the others dim in their colours (display only); null: all dim. */
  private simonLight(p: number | null) {
    const sm = this._simon;
    if (!sm) return;
    sm.pads.forEach((e, i) => this.scene?.previewLight(e, SIMON_COLORS[i], i === p ? 1 : 0.12));
  }

  private startSimon() {
    const sm = this._simon;
    if (!sm || !this.simulator) return;
    sm.runner?.stop();
    const runner = new SimonRunner(new SimonGame(sm.pads.length, Math.random), { light: (p) => this.simonLight(p), changed: () => this._tick++ });
    this._simon = { ...sm, runner };
    runner.start();
    // «Empezar» is disabled while playing: the panel keeps the focus (keys 1–n, Escape)
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".simon")?.focus());
  }

  private simonPress(i: number) {
    const r = this._simon?.runner;
    if (!r || i < 0 || i >= this._simon!.pads.length) return;
    r.press(i);
  }

  /** A lamp in play tapped during Simon: a press (other lamps, the TV and devices behave as usual). */
  private simonTap(entity: string): boolean {
    const i = this._simon?.pads.indexOf(entity) ?? -1;
    if (i < 0) return false;
    this.simonPress(i);
    return true;
  }

  private closeSimon() {
    const sm = this._simon;
    if (!sm) return;
    sm.runner?.stop();
    for (const e of sm.pads) this.scene?.previewLight(e, null);
    this._simon = undefined;
  }

  private onSimonKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      this.closeSimon();
      return;
    }
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= (this._simon?.pads.length ?? 0)) {
      e.preventDefault();
      this.simonPress(n - 1);
    }
  };

  private renderSimon() {
    const sm = this._simon;
    if (!sm) return nothing;
    const g = sm.runner?.game;
    const status = !g || g.state === "idle"
      ? this.t("simon.ready")
      : g.state === "showing"
        ? this.t("simon.watch", { n: g.level })
        : g.state === "input"
          ? this.t("simon.your_turn", { i: g.pos + 1, n: g.level })
          : g.state === "won"
            ? this.t("simon.won", { n: g.level })
            : this.t("simon.lost", { n: g.level });
    const playing = g?.state === "showing" || g?.state === "input";
    return html`<section class="sheet simon ${this._compact ? "bottom" : "aside"}" role="dialog" aria-modal="false" aria-labelledby="simon-title" tabindex="-1" @keydown=${this.onSimonKey}>
      <header>
        <h2 id="simon-title">${this.t("simon.title")}</h2>
        <button class="close" aria-label=${this.t("card.close")} @click=${() => this.closeSimon()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>
      <p class="sstatus" role="status" aria-live="polite">${status}</p>
      <div class="pads" role="group" aria-label=${this.t("simon.pads")}>
        ${sm.pads.map(
          (e, i) => html`<button class="pad" style="--c:${rgbCss(SIMON_COLORS[i])}" ?disabled=${g?.state !== "input"} aria-label=${this.t("simon.pad", { name: this.nameOf(e), key: i + 1 })} @click=${() => this.simonPress(i)}>
            <span class="pdot" aria-hidden="true"></span><span class="pname">${this.nameOf(e)}</span><kbd aria-hidden="true">${i + 1}</kbd>
          </button>`,
        )}
      </div>
      ${playing ? nothing : html`<p class="fxhint">${this.t("simon.help", { n: sm.pads.length })}</p>`}
      <div class="sactions">
        <button class="ghost" @click=${() => this.closeSimon()}>${this.t("card.close")}</button>
        <button class="start" ?disabled=${playing} @click=${() => this.startSimon()}>${g ? this.t("simon.again") : this.t("simon.start")}</button>
      </div>
    </section>`;
  }

  // ---------- starting player sheet ----------

  private updateSheet() {
    const sh = this._sheet;
    if (!sh || !this._hass || sh.own || sh.run) return; // the card plays it: it knows the result
    const st = this.states;
    const ps = players(st, sh.n, sh.roulette.colors, this.colorLabel);
    // ignore the first seconds: the script first turns everything off
    const result = sh.phase === "running" && sh.since && Date.now() - sh.since > 3000 ? detectResult(st, ps, sh.roulette.lights) : null;
    const phase = nextPhase(sh.phase, st[sh.roulette.script]?.state, result);
    if (phase !== sh.phase || result) {
      const next: Sheet = { ...sh, phase, ...(phase === "running" && sh.phase !== "running" ? { since: Date.now() } : {}), ...(result ? { result } : {}) };
      this._sheet = next;
      if (phase === "done" && result) {
        const lit = sh.roulette.lights.filter((id) => st[id]?.state === "on");
        this.scene?.focusLights(lit);
      }
    }
  }

  private startRoulette() {
    const sh = this._sheet;
    if (!sh || !this._hass) return;
    // the card's own roulette, or a script roulette while simulating (the card plays it on the simulator)
    if (sh.own || this.simulator) return this.startCardRoulette();
    writeLastPlayers(sh.n);
    this._sheet = { ...sh, phase: "starting", result: undefined };
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".sheet")?.focus());
    const calls = startCalls(sh.n, sh.roulette);
    this.makeRoomFor(sh.roulette.script)
      .then(async () => {
        for (const c of calls) await this.callHa(c);
      })
      .catch((e: Error) => {
        this.showError(this.t("card.cant_start_roulette", { error: String(e?.message ?? e) }));
        this._sheet = { ...sh, phase: "idle" };
      });
  }

  private closeSheet() {
    const sh = this._sheet;
    // closed mid-spin: the spin stops and the lights go back as they were
    if (sh?.run?.running) this.restoreRoulette(true);
    sh?.run?.abort();
    this.scene?.setPawn(null);
    this._sheet = undefined;
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".tb.scenes")?.focus());
  }

  /** First touch of the view, a marker or a menu: the «Arrastra para girar…» help is not shown again (see renderHint). */
  private markInteracted() {
    if (this._hintSeen) return;
    this._hintSeen = true;
    setFlag(HINT_SEEN_KEY, true);
  }

  /**
   * The help line at the bottom: with no lights, an invitation to add them in the editor (always); otherwise
   * «Arrastra para girar…» until the first interaction (remembered per browser).
   */
  private renderHint() {
    if (!this._config!.lights.length) return html`<p class="hint empty">${this.t("card.empty")}</p>`;
    return this._hintSeen || this._viewMode === "top" ? nothing : html`<p class="hint">${this.t("card.hint")}</p>`;
  }

  /** Escape closes the sheet even when focus left it (e.g. the Start button became disabled). */
  private onDocKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && this._placing) return this.cancelPlacing();
    if (e.key === "Escape" && this._close) return this.leaveClose();
    // Simon: keys 1–n and Escape work wherever the focus is (not while typing in a field)
    if (this._simon && !e.composedPath().some((n) => n instanceof HTMLElement && (n.tagName === "INPUT" || n.tagName === "TEXTAREA"))) {
      if (e.composedPath().includes(this.renderRoot.querySelector(".simon") as EventTarget)) return; // its own handler
      if (e.key === "Escape") return this.closeSimon();
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= this._simon.pads.length) {
        e.preventDefault();
        return this.simonPress(n - 1);
      }
    }
    if (e.key === "Escape" && this._sheet && !e.composedPath().includes(this)) this.closeSheet();
    // «Deshacer» from the keyboard: Ctrl+Z (⌘Z) with the focus in the card (a slider just moved, a switch), not in a text field
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && this._undo && !this._undo.done && e.composedPath().includes(this)) {
      const typing = e.composedPath().some((n) => n instanceof HTMLTextAreaElement || (n instanceof HTMLInputElement && !["range", "checkbox", "button"].includes(n.type)));
      if (!typing) {
        e.preventDefault();
        this.doUndo();
      }
    }
  };

  // ---------- the editor's "Ubicar" ----------

  /** Only the card in the editor's preview answers (the dashboard card behind the dialog never does). */
  private onPlaceRequest = (e: Event) => {
    const req = (e as CustomEvent<PlaceRequest | null>).detail;
    if (!inEditorPreview(this)) return;
    this._placing = req && req.index >= 0 ? req : undefined;
    if (this._placing) this.select(undefined);
  };

  private cancelPlacing() {
    const req = this._placing;
    this._placing = undefined;
    if (req) window.dispatchEvent(new CustomEvent(PLACE_CANCEL_EVENT, { detail: { nonce: req.nonce } }));
  }

  /** A tap while placing: the light goes where the tap landed (see placeLight); other taps are not consumed. */
  private placeAt(clientX: number, clientY: number): boolean {
    const req = this._placing;
    if (!req || !this.scene || !this._config) return false;
    const hit = this.scene.pickSurface(clientX, clientY);
    if (!hit) return true; // missed the room: keep waiting
    const position = placeLight(req.kind, hit, this._config.room);
    this._placing = undefined;
    window.dispatchEvent(new CustomEvent(PLACED_EVENT, { detail: { nonce: req.nonce, index: req.index, position } }));
    return true;
  }

  private onSheetKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      this.closeSheet();
      return;
    }
    if (e.key !== "Tab") return;
    // focus trap
    const items = [...this.renderRoot.querySelectorAll<HTMLElement>(".sheet button:not([disabled])")];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = (this.renderRoot as ShadowRoot).activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  private renderSheet() {
    const sh = this._sheet;
    if (!sh) return nothing;
    const states = this.states;
    const r = this.sheetRange(sh);
    const ps = players(states, sh.n, this.sheetColors(sh), this.colorLabel);
    const busy = sh.phase === "starting" || sh.phase === "running";
    const card = !!sh.own || !!this.simulator;
    const canRestore = !!sh.snapshot && !sh.restored && !busy && (this.simulator ?? null) === sh.sink;
    const set = (n: number) => (this._sheet = { ...sh, n: Math.max(r.min, Math.min(r.max, n)) });
    // the card plays it: once it starts the sheet steps aside (no scrim) so the lights and the table show in 3D
    const aside = card && (busy || sh.phase === "done");
    return html`${aside ? nothing : html`<div class="scrim" @click=${() => !busy && this.closeSheet()}></div>`}
      <section class="sheet ${this._compact ? "bottom" : aside ? "aside" : ""}" role="dialog" aria-modal=${aside ? "false" : "true"} aria-labelledby="sheet-title" tabindex="-1" @keydown=${this.onSheetKey}>
        <header>
          <h2 id="sheet-title">${this.t("roulette.title")}</h2>
          <button class="close" aria-label=${this.t("card.close")} @click=${() => this.closeSheet()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        ${sh.phase === "done" && sh.result
          ? html`<div class="result" role="status" aria-live="assertive">
              <span class="rswatch" style="--c:${rgbCss(sh.result.rgb)}"></span>
              <p>${this.bold("roulette.winner", "label", sh.result.label)}</p>
              <small>${this.t("roulette.player_of", { i: sh.result.index + 1, n: sh.n })}</small>
            </div>`
          : sh.phase === "finished"
            ? html`<p class="sstatus" role="status">${this.t("roulette.finished")}</p>`
            : html`<p class="sstatus" role="status" aria-live="polite">
                ${busy ? html`<span class="spin" aria-hidden="true"></span> ${this.t("roulette.spinning")}` : sh.restored ? this.t("roulette.restored") : this.t("roulette.how_many")}
              </p>`}
        ${card && !busy && sh.phase !== "done" ? html`<p class="fxhint">${this.simulator ? this.t("roulette.sim_note") : this.t("roulette.own_note")}</p>` : nothing}
        <div class="stepper" role="group" aria-label=${this.t("roulette.count")}>
          <button class="step" aria-label=${this.t("roulette.fewer")} ?disabled=${busy || sh.n <= r.min} @click=${() => set(sh.n - 1)}>−</button>
          <output aria-live="polite" aria-label=${this.t("roulette.players")}>${sh.n}</output>
          <button class="step" aria-label=${this.t("roulette.more")} ?disabled=${busy || sh.n >= r.max} @click=${() => set(sh.n + 1)}>+</button>
        </div>
        <ul class="players" aria-label=${this.t("roulette.colors")}>
          ${ps.map((p) => html`<li class=${sh.result?.color === p.color ? "win" : ""}><span class="pdot" style="--c:${rgbCss(p.rgb)}"></span>${p.label}</li>`)}
        </ul>
        <div class="sactions">
          ${canRestore
            ? html`<button class="ghost restore" @click=${() => this.restoreRoulette()}>${this.t("roulette.restore")}</button>`
            : html`<button class="ghost" @click=${() => this.closeSheet()}>${sh.phase === "done" || sh.phase === "finished" ? this.t("card.close") : this.t("card.cancel")}</button>`}
          <button class="start" ?disabled=${busy} @click=${() => this.startRoulette()}>
            ${sh.phase === "done" || sh.phase === "finished" ? this.t("roulette.again") : busy ? this.t("roulette.busy") : this.t("roulette.start")}
          </button>
        </div>
      </section>`;
  }

  private renderFxHint(entity: string) {
    const a = this.addr.get(entity);
    if (!a || !a.on) return nothing;
    if (a.isLive) return html`<p class="fxhint live"><span class="livedot" aria-hidden="true"></span>${this.t("fx.live")}</p>`;
    if (!a.fx) return nothing;
    const why = !liveUrl(a.params, location.protocol) && location.protocol === "https:" && a.params.host
      ? this.t("fx.needs_secure")
      : liveUrl(a.params, location.protocol)
        ? this.t("fx.connecting")
        : this.t("fx.no_pixels");
    return html`<p class="fxhint">${this.t("fx.simulated", { effect: a.effect ?? "", approx: a.fx.exact ? "" : this.t("fx.approx"), why })}</p>`;
  }

  /** The panels' common header (panel-header.ts) in HA's language, closing the panel. */
  private header(h: Omit<PanelHeader, "t" | "lang" | "close">) {
    return renderPanelHeader({ ...h, t: this.t, lang: this.uiLang, close: () => this.select(undefined) });
  }

  // ---------- «Cortinas que avisan» (solar.ts) ----------

  private sunMemo = new Map<string, { key: string; sun: WindowSun }>();

  /**
   * A blind's or curtain's line about the sun through its window for the rest of today («Si la abres, entra sol
   * hasta las 11:20», «Hoy ya no entra sol por esta ventana»); nothing at night, with `sun: false` or without the
   * home's latitude and longitude. Recomputed every 5 minutes at most.
   */
  private sunLine(d: DeviceConfig): string | undefined {
    const cfg = this._config;
    const lat = this._hass?.config?.latitude;
    const lon = this._hass?.config?.longitude;
    const o = d.opening;
    if (!cfg?.sun || !o || o.type !== "window" || typeof lat !== "number" || typeof lon !== "number") return undefined;
    const now = Date.now();
    const tz = timeZoneOf(this._hass);
    const key = `${Math.floor(now / 300_000)}|${o.wall}:${o.index}|${cfg.sun.orientation}|${lat},${lon}`;
    let memo = this.sunMemo.get(d.entity);
    if (memo?.key !== key) {
      memo = { key, sun: windowSunToday(cfg.room, o.wall, o.index, cfg.sun.orientation, lat, lon, now, now + msToMidnight(now, tz)) };
      this.sunMemo.set(d.entity, memo);
    }
    const sun = memo.sun;
    const time = (ms: number) => sinceTime(new Date(ms).toISOString(), numberLocale(this._hass), tz);
    const open = (coverPosition(this.states[d.entity]) ?? 0) >= 95;
    if (sun.kind === "now") return this.t(open ? "sunline.now_open" : "sunline.now", { time: time(sun.until) });
    if (sun.kind === "later") return this.t("sunline.later", { from: time(sun.from), until: time(sun.until) });
    if (sun.kind === "none") return this.t("sunline.none");
    return undefined;
  }

  // ---------- windows: «Sol hoy» (windows.ts, window-sun.ts, window-view.ts) ----------

  private windowsMemo?: { cfg: unknown; list: RoomWindow[] };

  /** Every window of the room with what sits on it (one id each: its contact sensor's, or `window:<wall>:<index>`). */
  private get windows(): RoomWindow[] {
    const cfg = this._config;
    if (!cfg) return [];
    if (this.windowsMemo?.cfg !== cfg) this.windowsMemo = { cfg, list: roomWindows(cfg.room, cfg.devices) };
    return this.windowsMemo.list;
  }

  /** The sensor's `name:` or its friendly name when it has one, else «Ventana este» («Ventana este 2» on a wall with several). */
  private windowName(w: RoomWindow): string {
    const named = w.sensor?.name ?? (w.sensor ? this.states[w.sensor.entity]?.attributes.friendly_name : undefined);
    if (typeof named === "string" && named) return named;
    const wall = this.t(`window.wall.${w.ref.wall}` as Key);
    return w.ofWall > 1 ? this.t("window.name_nth", { wall, n: w.nth }) : this.t("window.name", { wall });
  }

  /** The menu tile's line: the sun now or later today, else where it faces. */
  private windowTag(w: RoomWindow): string {
    const sun = this.windowSunData(w, false);
    const line = sun?.lines[0];
    if (line && (line.key.startsWith("now") || line.key === "later") && line.until !== undefined) return this.t("winsun.row_sun") + ` · ${this.timeOf(line.until)}`;
    return this.t("window.faces", { dir: this.t(`window.dir.${facing(w.ref.wall, this._config?.sun?.orientation ?? 0)}` as Key) });
  }

  private timeOf(ms: number): string {
    return sinceTime(new Date(ms).toISOString(), numberLocale(this._hass), timeZoneOf(this._hass));
  }

  private winSunMemo = new Map<string, { key: string; day: Span; rise: number | null; set: number | null; spans: Span[]; tomorrow: Span[] }>();

  /**
   * The window's sun today (and tomorrow) with the sky so far: geometry recomputed once per day and window, the sky
   * from the weather's 24 h history (read when the panel opens, cached). Null without `sun`, latitude or longitude.
   */
  private windowSunData(w: RoomWindow, withSky = true) {
    const cfg = this._config;
    const lat = this._hass?.config?.latitude;
    const lon = this._hass?.config?.longitude;
    if (!cfg?.sun || typeof lat !== "number" || typeof lon !== "number") return null;
    const now = Date.now();
    const tz = timeZoneOf(this._hass);
    const day = dayAround(now, msToMidnight(now, tz));
    const key = `${day.from}|${cfg.sun.orientation}|${lat},${lon}`;
    let memo = this.winSunMemo.get(w.id);
    if (memo?.key !== key) {
      const sunny = windowSunny(cfg.room, w.ref.wall, w.ref.index, cfg.sun.orientation, lat, lon);
      const next = { from: day.to, to: day.to + 86400_000 };
      const { rise, set } = sunriseSunset(day, lat, lon);
      memo = { key, day, rise, set, spans: sunSpans(sunny, day), tomorrow: sunSpans(sunny, next) };
      this.winSunMemo.set(w.id, memo);
    }
    // the sky only in the panel (its history is read when the panel opens, not for a menu tile)
    return { ...memo, now, lines: sunSummary(memo.spans, now, withSky ? (this.windowSkies(memo.day, now) ?? null) : null) };
  }

  /** The weather's stretches today up to now; null without a weather entity, "loading" while its history is read. */
  private windowSkies(day: Span, now: number) {
    const id = this._config?.weather;
    if (!id) return null;
    const h = this.history.get(this._hass, [id]);
    if (h.status === "loading") return undefined;
    if (h.status === "error") return null;
    return skySpans(h.points[id] ?? [], day.from, now);
  }

  /**
   * A window's panel: «Sol hoy» (when the sun reaches in through it today, and what the sky did), its contact sensor
   * (open or closed, the last 24 h, or since when it is offline) and its blind or curtain (position, and its controls).
   */
  private renderWindowPanel(w: RoomWindow) {
    const t = this.t;
    const sensor = w.sensor;
    const st = sensor ? this.states[sensor.entity] : undefined;
    const offline = !!sensor && (!st || ["unavailable", "unknown"].includes(st.state));
    const open = !offline && st?.state === "on";
    const locale = numberLocale(this._hass);
    const tz = timeZoneOf(this._hass);
    const sun = this.windowSunData(w);
    const sunNow = sun?.lines[0]?.key.startsWith("now");
    const orientation = this._config?.sun?.orientation ?? 0;
    const faces = t("window.faces", { dir: t(`window.dir.${facing(w.ref.wall, orientation)}` as Key) });
    const sinceAt = st && !offline ? sinceTime(st.last_changed, locale, tz) : "";
    const state = !sensor ? faces : offline ? t("window.sensor_offline_plain") : sinceAt ? t(open ? "opening.open_since" : "opening.closed_since", { time: sinceAt }) : t(open ? "opening.open" : "opening.closed");
    const skies = this._config?.weather ? (sun ? this.windowSkies(sun.day, sun.now) : null) : null;
    const shade = w.cover ?? w.motor;
    const shadeSt = shade ? this.states[shade.entity] : undefined;
    const offlineSince = offline && st?.last_changed ? st.last_changed : undefined;
    return html`<section class="panel device window" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
      ${this.header({
        icon: open ? "mdi:window-open-variant" : "mdi:window-closed-variant",
        color: open ? "#ffcf6b" : sunNow ? "#ffd38a" : "#6d7686",
        name: this.windowName(w),
        state,
        since: sensor && !offline ? st?.last_changed : undefined,
        moreInfo: sensor && st ? () => this.moreInfo(sensor.entity) : undefined,
      })}
      ${this.alertList.some((a) => a.ref.type === "window" && a.ref.wall === w.ref.wall && a.ref.index === w.ref.index) ? html`<p class="ralert" role="status">${t("alert.rain_open")}</p>` : nothing}
      ${this._config?.sun
        ? sun
          ? windowSunBlock({
              t,
              time: (ms) => this.timeOf(ms),
              now: sun.now,
              rise: sun.rise,
              set: sun.set,
              day: sun.day,
              spans: sun.spans,
              skies: skies === undefined ? "loading" : skies,
              lines: sun.lines,
              tomorrow: sun.tomorrow,
            })
          : html`<p class="fxhint">${t("winsun.no_place")}</p>`
        : nothing}
      ${shade
        ? html`<div class="wcover">
            <span>${t("window.cover_now", { name: this.nameOf(shade.entity), state: deviceState(shade, shadeSt, t, (n) => this.pct(n)) })}</span>
            <button class="chip" aria-label=${t("window.cover_controls_of", { name: this.nameOf(shade.entity) })} @click=${() => this.select(shade.entity)}>${t("window.cover_controls")}</button>
          </div>`
        : nothing}
      ${sensor
        ? offline
          ? html`<p class="woffline" role="status">
              ${offlineSince ? t("window.sensor_offline", { time: sinceTime(offlineSince, locale, tz), ago: agoText(offlineSince, this.uiLang) }) : t("window.sensor_offline_plain")}
            </p>`
          : openingHistory(this.historyView(), sensor.entity, open, this.history.get(this._hass, [sensor.entity]))
        : nothing}
    </section>`;
  }

  // ---------- history (history.ts, history-view.ts) ----------

  /** the last 24 h per panel, read when a panel that shows it opens; an answer re-renders only an open panel */
  private history = new HistoryCache(() => {
    if (this._selected) this._tick++;
  });

  private historyView(): HistoryViewContext {
    const locale = numberLocale(this._hass);
    const tz = timeZoneOf(this._hass);
    return {
      t: this.t,
      value: (n) => String(n),
      time: (ms) => sinceTime(new Date(ms).toISOString(), locale, tz),
      ago: (ms) => agoText(new Date(ms).toISOString(), this.uiLang),
    };
  }

  /** A reading's panel: its value, and the last 24 h of each of its sensors as a small chart. */
  private renderReadingPanel(id: string) {
    const r = this._config?.readings[Number(id.split(":")[1])];
    if (!r) return nothing;
    const states = this.states;
    const first = states[r.entities[0]];
    const charted = r.entities.filter((e) => !e.startsWith("weather.") && states[e]);
    const hist = charted.length ? this.history.get(this._hass, charted) : undefined;
    const x = this.historyView();
    const locale = numberLocale(this._hass);
    const dc = first?.attributes.device_class;
    const icon = r.entities[0].startsWith("weather.") ? weatherIcon(states[r.entities[0]]?.state) : dc === "temperature" ? "mdi:thermometer" : dc === "humidity" ? "mdi:water-percent" : dc === "illuminance" ? "mdi:brightness-5" : "mdi:gauge";
    return html`
      <section class="panel" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
        ${this.header({
          icon,
          color: "#9ec9ff",
          name: r.name,
          state: readingView(r, states, this.fmt).text,
          since: first?.last_changed,
          moreInfo: first ? () => this.moreInfo(r.entities[0]) : undefined,
        })}
        ${charted.map((e) =>
          historyChart({ ...x, value: (n) => formatValue(n, states[e]?.attributes ?? {}, locale) }, e, String(states[e]?.attributes.friendly_name ?? e), hist),
        )}
      </section>
    `;
  }

  private renderPanel(entity: string) {
    if (entity.startsWith("reading:")) return this.renderReadingPanel(entity);
    if (entity.startsWith("sensor:")) return this.renderSensorPanel(entity);
    if (entity === "tv") return this.renderTvPanel();
    if (entity === "printer") return this.renderPrinterPanel();
    if (entity === "group") return this.renderGroupPanel();
    const resident = residentOfPick(entity);
    if (resident) return this.renderResidentPanel(resident);
    const win = windowById(this.windows, entity);
    if (win) return this.renderWindowPanel(win);
    const device = this.deviceOf(entity);
    if (device) return this.renderDevice(device);
    const st = this.states[entity];
    const c = controlsFor(st);
    const d = displayColor(st);
    const name = this.nameOf(entity);
    const a = st?.attributes ?? {};
    const isOn = st?.state === "on";
    const p = this.pend(entity);
    const bri = p?.brightness ?? (typeof a.brightness === "number" ? Math.round((a.brightness / 255) * 100) : 0);
    const [hue, sat] =
      p?.hue !== undefined ? [p.hue, p.sat ?? 100] : Array.isArray(a.hs_color) ? [a.hs_color[0], a.hs_color[1]] : d.lit ? rgbToHs(d.rgb) : [30, 60];
    const kelvin = p?.kelvin ?? (typeof a.color_temp_kelvin === "number" ? a.color_temp_kelvin : c.colorTemp ? Math.round((c.colorTemp.min + c.colorTemp.max) / 2) : 4000);
    const disabled = !c.available;

    return html`
      <section class="panel" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${this.onPanelKey}>
        ${this.header({
          icon: isOn ? "mdi:lightbulb-on" : "mdi:lightbulb-outline",
          color: d.lit ? rgbCss(wledSwatch(entity, this.states, d).rgb) : "#8a8f99",
          name,
          state: `${disabled ? this.t("light.state_offline") : isOn ? this.t("light.state_on", { pct: this.pct(bri) }) : this.t("light.state_off")}${this.powerText(entity) ? ` · ${this.powerText(entity)}` : ""}`,
          since: disabled ? undefined : st?.last_changed,
          moreInfo: st ? () => this.moreInfo(entity) : undefined,
          extra: html`<button
            class="switch ${isOn ? "is-on" : ""}"
            role="switch"
            aria-checked=${isOn ? "true" : "false"}
            aria-label=${this.t("light.toggle", { name })}
            ?disabled=${disabled}
            @click=${() => {
              if (!st) return;
              this.panelChanged(entity);
              this.send(toggleCall(st, !isOn));
            }}
          >
            <span></span>
          </button>`,
        })}
        ${this.renderFxHint(entity)}
        ${c.brightness
          ? html`<label class="row">
              <span>${this.t("light.brightness")} <output>${this.pct(bri)}</output></span>
              <input
                type="range"
                min="1"
                max="100"
                step="1"
                .value=${live(String(Math.max(1, bri)))}
                ?disabled=${disabled}
                aria-label=${this.t("light.brightness_of", { name })}
                @input=${(e: Event) => this.onBrightness(entity, e, false)}
                @change=${(e: Event) => this.onBrightness(entity, e, true)}
              />
            </label>`
          : nothing}
        ${c.color
          ? html`<div class="row">
              <span id="color-label">${this.t("light.color")}</span>
              <div class="swatches" role="group" aria-labelledby="color-label">
                ${SWATCHES.map(
                  ([h, s]) =>
                    html`<button
                      class="sw"
                      style="--c:${rgbCss(hsToRgb(h, s))}"
                      aria-label=${this.t("light.swatch", { hue: Math.round(h), sat: this.pct(s) })}
                      ?disabled=${disabled}
                      @click=${() => st && this.onColor(st, h, s, true)}
                    ></button>`,
                )}
              </div>
              <label class="sub">
                <span>${this.t("light.hue")}</span>
                <input
                  class="hue"
                  type="range"
                  min="0"
                  max="359"
                  step="1"
                  .value=${live(String(Math.round(hue)))}
                  ?disabled=${disabled}
                  aria-label=${this.t("light.hue_of", { name })}
                  @input=${(e: Event) => st && this.onColor(st, Number((e.target as HTMLInputElement).value), sat, false)}
                  @change=${(e: Event) => st && this.onColor(st, Number((e.target as HTMLInputElement).value), sat, true)}
                />
              </label>
              <label class="sub">
                <span>${this.t("light.saturation")}</span>
                <input
                  class="sat"
                  style="--h:${Math.round(hue)}"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  .value=${live(String(Math.round(sat)))}
                  ?disabled=${disabled}
                  aria-label=${this.t("light.saturation_of", { name })}
                  @input=${(e: Event) => st && this.onColor(st, hue, Number((e.target as HTMLInputElement).value), false)}
                  @change=${(e: Event) => st && this.onColor(st, hue, Number((e.target as HTMLInputElement).value), true)}
                />
              </label>
            </div>`
          : nothing}
        ${c.colorTemp
          ? html`<label class="row">
              <span>${this.t("light.ct")} <output>${kelvin} K</output></span>
              <input
                class="ct"
                style="--warm:${rgbCss(kelvinToRgb(c.colorTemp.min))};--cool:${rgbCss(kelvinToRgb(c.colorTemp.max))}"
                type="range"
                min=${c.colorTemp.min}
                max=${c.colorTemp.max}
                step="50"
                .value=${live(String(kelvin))}
                ?disabled=${disabled}
                aria-label=${this.t("light.ct_of", { name })}
                @input=${(e: Event) => st && this.onKelvin(st, e, false)}
                @change=${(e: Event) => st && this.onKelvin(st, e, true)}
              />
            </label>`
          : nothing}
        ${c.effects
          ? html`<label class="row">
              <span>${this.t("light.effect")}</span>
              <select
                ?disabled=${disabled}
                aria-label=${this.t("light.effect_of", { name })}
                @change=${(e: Event) => {
                  // undo puts back the previous effect, or the list's «no effect» entry with the colour and brightness
                  this.panelChanged(entity);
                  this.send(effectCall(entity, (e.target as HTMLSelectElement).value));
                }}
              >
                ${a.effect && !c.effects.includes(a.effect) ? html`<option selected>${a.effect}</option>` : nothing}
                ${!a.effect ? html`<option value="" selected disabled>${this.t("light.effect_pick")}</option>` : nothing}
                ${c.effects.map((ef) => html`<option .value=${ef} ?selected=${ef === a.effect}>${ef}</option>`)}
              </select>
            </label>`
          : nothing}
        ${this.renderTimer(entity, name)}
        ${this.roomHas("printer") && this._config?.room.printer?.light === entity
          ? html`<div class="mgrid plink">${this.tile({ icon: "mdi:printer-3d-nozzle", name: this.t("printer.title"), tag: this.t("printer.figures"), cls: "visual", onClick: () => this.select("printer") })}</div>`
          : nothing}
      </section>
    `;
  }

  private onPanelKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      this.select(undefined);
    }
  };

  private onBrightness(entity: string, e: Event, flush: boolean) {
    const v = Number((e.target as HTMLInputElement).value);
    this.panelChanged(entity);
    this.setPending(entity, { brightness: v });
    this.sendDebounced(`${entity}:bri`, brightnessCall(entity, v), flush);
    this._tick++;
  }

  private onColor(st: HassEntity, hue: number, sat: number, flush: boolean) {
    this.panelChanged(st.entity_id);
    this.setPending(st.entity_id, { hue, sat });
    this.sendDebounced(`${st.entity_id}:color`, colorCall(st, hue, sat), flush);
    this._tick++;
  }

  private onKelvin(st: HassEntity, e: Event, flush: boolean) {
    const k = Number((e.target as HTMLInputElement).value);
    this.panelChanged(st.entity_id);
    this.setPending(st.entity_id, { kelvin: k });
    this.sendDebounced(`${st.entity_id}:ct`, colorTempCall(st, k), flush);
    this._tick++;
  }

  static styles = css`
    :host {
      display: block;
      --s3d-bg: #11131a;
      /* the theme's card background: the stage by day (a light theme gives a light stage); the UI over the
         room stays dark on purpose, so it reads the same over a lit room, a dark night and a light theme */
      --s3d-card: var(--ha-card-background, var(--card-background-color, #161922));
      --s3d-fg: var(--primary-text-color, #e9e7e3);
      --s3d-muted: var(--secondary-text-color, #a3a09a);
      --s3d-accent: var(--primary-color, #ffb53d);
      --s3d-panel: rgba(22, 24, 31, 0.92);
      --s3d-line: rgba(255, 255, 255, 0.12);
    }
    ha-card {
      display: block;
      overflow: hidden;
      position: relative;
    }
    .title {
      margin: 0;
      padding: 12px 16px 4px;
      font-size: 1.1rem;
      font-weight: 500;
      color: var(--s3d-fg);
    }
    .stage {
      /* height of the phone's bottom bar (0 on desktop): what sits at the bottom goes above it */
      --barh: 0px;
      position: relative;
      width: 100%;
      min-height: 260px;
      overflow: hidden;
      background: var(--s3d-card);
      background: radial-gradient(120% 90% at 50% 20%, rgba(128, 128, 128, 0.12) 0%, transparent 70%), var(--s3d-card);
      border-radius: var(--ha-card-border-radius, 12px);
      user-select: none;
      -webkit-user-select: none;
    }
    .gl {
      position: absolute;
      inset: 0;
    }
    .stage.compact {
      --barh: calc(57px + env(safe-area-inset-bottom, 0px));
    }
    .stage.compact.nobar {
      --barh: env(safe-area-inset-bottom, 0px);
    }
    .views {
      position: absolute;
      left: 10px;
      right: 10px;
      bottom: calc(var(--barh) + 10px);
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      pointer-events: none;
    }
    .chip {
      pointer-events: auto;
      min-height: 34px;
      padding: 0 13px;
      border-radius: 999px;
      border: 1px solid var(--s3d-line);
      background: rgba(20, 22, 28, 0.86);
      color: #f1efea;
      font: 500 13px/1 system-ui, sans-serif;
      cursor: pointer;
      /* no backdrop-filter on always-visible overlays: blurring a live WebGL canvas is costly on phones */
    }
    .chip.on {
      background: var(--s3d-accent);
      color: #1a1206;
      border-color: transparent;
    }
    .chip.exit {
      border-color: rgba(255, 255, 255, 0.35);
    }
    .printbar {
      align-items: center;
    }
    .pstatus {
      flex-basis: 100%;
      align-self: flex-start;
      max-width: max-content;
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(14, 16, 22, 0.72);
      color: #f1efea;
      font: 600 12px/1.4 system-ui, sans-serif;
    }
    .chip:hover {
      background: rgba(40, 43, 52, 0.85);
    }
    .chip:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: 2px;
    }
    /* "Viñeta": CSS only, no GPU cost; below the markers and panels */
    .vignette {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: radial-gradient(ellipse 75% 70% at 50% 50%, transparent 55%, rgba(0, 0, 0, 0.55) 85%, rgba(0, 0, 0, 0.8) 100%);
    }
    .markers {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .marker {
      position: absolute;
      left: 0;
      top: 0;
      width: 30px;
      height: 30px;
      padding: 0;
      border: none;
      background: none;
      cursor: pointer;
      pointer-events: auto;
      visibility: hidden;
      opacity: 0;
      transition: opacity 0.25s ease;
      -webkit-tap-highlight-color: transparent;
      /* a long press opens the panel (tap_action: toggle): no text selection or callout */
      -webkit-touch-callout: none;
      user-select: none;
    }
    .marker .dot {
      position: absolute;
      inset: 8px;
      border-radius: 50%;
      background: var(--c);
      border: 2px solid rgba(255, 255, 255, 0.85);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45), 0 0 10px var(--c);
      transition: transform 0.15s ease;
    }
    .marker.off .dot {
      background: rgba(20, 22, 28, 0.75);
      border-color: rgba(255, 255, 255, 0.55);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
    }
    .marker.unavailable .dot {
      background: #4a4d55;
      border-style: dashed;
      border-color: #9a9da5;
    }
    .marker .badge {
      position: absolute;
      right: -2px;
      top: -2px;
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: #d9534f;
      color: #fff;
      font: 700 11px/15px system-ui, sans-serif;
      text-align: center;
    }
    /* a window or door open in the rain: amber warning badge, ring around the dot */
    .marker .badge.warn {
      background: #ffa31a;
      color: #2a1600;
    }
    .marker.alert .dot {
      box-shadow: 0 0 0 3px rgba(255, 163, 26, 0.85), 0 0 14px rgba(255, 163, 26, 0.7);
    }
    .ralert {
      margin: 4px 0 8px;
      padding: 8px 10px;
      border-radius: 10px;
      background: rgba(255, 163, 26, 0.16);
      border: 1px solid rgba(255, 163, 26, 0.55);
      color: #ffd9a0;
      font-weight: 600;
    }
    .ralert::before {
      content: "⚠ ";
    }
    /* Consumo: a small W chip under each light or device (placed with the markers) */
    .wchips {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 1;
      overflow: hidden;
    }
    .wchip {
      position: absolute;
      left: 0;
      top: 0;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(14, 16, 22, 0.78);
      border: 1px solid var(--wc);
      color: var(--wc);
      font: 700 10px/1.4 system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      visibility: hidden;
    }
    .reading.total {
      cursor: default;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    /* Temperatura por zona: legend at the top left (the readings strip and the hint are at the bottom) */
    .tlegend {
      position: absolute;
      left: 10px;
      top: 10px;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(14, 16, 22, 0.72);
      color: #f1efea;
      font: 600 11px/1.4 system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }
    .stage.sim .tlegend {
      top: 62px;
    }
    .tlegend .tlt {
      opacity: 0.7;
    }
    .tlbar {
      width: 54px;
      height: 8px;
      border-radius: 4px;
    }
    /* «Repetir el día»: the bar at the bottom while it plays (the live readings strip gives way) */
    .replaybar {
      position: absolute;
      left: 10px;
      right: 64px;
      bottom: calc(var(--barh) + 8px);
      z-index: 4;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 10px;
      padding: 6px 6px 6px 14px;
      border-radius: 16px;
      background: rgba(14, 16, 22, 0.9);
      border: 1px solid rgba(255, 196, 92, 0.55);
      color: #f1efea;
      font: 600 13px/1.4 system-ui, sans-serif;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
    }
    .stage.compact .replaybar {
      right: 10px;
    }
    .replaybar .rtitle {
      margin: 0;
      display: flex;
      align-items: center;
      gap: 7px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .replaybar .rtitle small {
      font-weight: 500;
      color: #ffc45c;
    }
    .rdot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #ffc45c;
    }
    .replaybar .rctl {
      flex: 1 1 220px;
      min-width: 0;
      display: grid;
      grid-template-columns: 44px 1fr;
      grid-template-rows: auto auto;
      align-items: center;
      column-gap: 8px;
    }
    .replaybar .rplay {
      grid-row: 1 / span 2;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: none;
      background: #ffc45c;
      color: #2a1600;
      display: grid;
      place-items: center;
      cursor: pointer;
    }
    .replaybar .rplay svg {
      width: 22px;
      height: 22px;
      fill: currentColor;
    }
    .replaybar input[type="range"] {
      width: 100%;
      min-height: 44px;
      margin: 0;
      accent-color: #ffc45c;
    }
    .replaybar .rends {
      margin-top: -10px;
      display: flex;
      justify-content: space-between;
      font: 500 10px/1.2 system-ui, sans-serif;
      opacity: 0.7;
    }
    .replaybar .rexit {
      min-height: 44px;
    }
    .replaybar .racts {
      flex: 1 1 260px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 8px;
    }
    .replaybar .rbtn {
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .replaybar .rbtn svg {
      width: 18px;
      height: 18px;
      fill: currentColor;
    }
    .replaybar .rbtn circle {
      fill: #ff5a4f;
    }
    .replaybar .rcheck {
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 6px;
      font: 500 13px/1 system-ui, sans-serif;
      cursor: pointer;
    }
    .replaybar .rcheck input {
      width: 18px;
      height: 18px;
      margin: 0;
      accent-color: #ffc45c;
    }
    .replaybar .rrec {
      margin: 0;
      display: flex;
      align-items: center;
      gap: 7px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .recdot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #ff5a4f;
    }
    .replaybar .rprog {
      flex: 1 1 80px;
      min-width: 60px;
      height: 6px;
      accent-color: #ff5a4f;
    }
    .replaybar.recording {
      border-color: rgba(255, 90, 79, 0.7);
    }
    .replaybar [disabled] {
      opacity: 0.45;
      cursor: default;
    }
    .notice {
      position: absolute;
      left: 12px;
      right: 12px;
      top: 10px;
      z-index: 6;
      margin: 0;
      padding: 8px 12px;
      border-radius: 8px;
      background: rgba(14, 16, 22, 0.92);
      border: 1px solid rgba(255, 196, 92, 0.55);
      color: #f1efea;
      font: 13px/1.4 system-ui, sans-serif;
      overflow-wrap: anywhere;
    }
    /* the video mode (loadDay): only the room, filling the page */
    :host([video]) ha-card {
      height: 100vh;
      border-radius: 0;
    }
    :host([video]) .title {
      display: none;
    }
    :host([video]) .stage {
      height: 100vh !important;
      border-radius: 0;
    }
    :host([video]) .stage > :not(.gl) {
      display: none !important;
    }
    .replaybar :focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: 2px;
    }
    .marker .tip {
      position: absolute;
      left: 50%;
      bottom: 100%;
      transform: translateX(-50%);
      white-space: nowrap;
      padding: 2px 7px;
      border-radius: 6px;
      background: rgba(0, 0, 0, 0.7);
      color: #fff;
      font: 500 11px/1.4 system-ui, sans-serif;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.15s ease;
    }
    .marker.sensor .dot {
      inset: 7px;
      border-radius: 5px;
      background: #f4f4f2;
      border: 2px solid #38d9c0;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
    }
    .marker.sensor.occupied .dot {
      background: #38d9c0;
      box-shadow: 0 0 10px #38d9c0;
    }
    .marker.sensor.unavailable .dot {
      background: #4a4d55;
      border-color: #9a9da5;
      border-style: dashed;
    }
    .marker.media .dot {
      inset: 8px 5px;
      border-radius: 3px;
      background: #1b1e26;
      border: 2px solid #8fb4ff;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
    }
    .marker.media.on .dot {
      background: #8fb4ff;
      box-shadow: 0 0 10px #8fb4ff;
    }
    /* stage 3 devices: a rounded square, outlined in the kind's colour, filled while open / on */
    .marker.device {
      --dc: #7dffb0;
    }
    .marker.device.k-cover {
      --dc: #d9c7a5;
    }
    .marker.device.k-opening {
      --dc: #ffcf6b;
    }
    .marker.device.k-climate.cool {
      --dc: #5ab4ff;
    }
    .marker.device.k-climate.heat {
      --dc: #ff8a3d;
    }
    .marker.device.k-climate.dry {
      --dc: #e8d36a;
    }
    .marker.device.k-climate.fan {
      --dc: #96e0c8;
    }
    .marker.device.k-climate.auto {
      --dc: #b48cff;
    }
    .marker.device .dot {
      inset: 8px;
      border-radius: 4px;
      background: rgba(20, 22, 28, 0.8);
      border: 2px solid var(--dc);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
    }
    .marker.device.on .dot {
      background: var(--dc);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45), 0 0 10px var(--dc);
    }
    .marker.device.unavailable .dot {
      background: #4a4d55;
      border-color: #9a9da5;
      border-style: dashed;
    }
    .panel.device .dchip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: 44px;
      flex: 1;
      justify-content: center;
    }
    .panel.device .dchip svg {
      width: 18px;
      height: 18px;
      fill: currentColor;
    }
    .panel.device .dnow {
      margin: 12px 0 0;
      font-size: 22px;
      font-weight: 600;
      color: #fff;
      font-variant-numeric: tabular-nums;
    }
    .panel.device .dnow.small {
      font-size: 15px;
    }
    .panel.device .stepper {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .panel.device .stepper output {
      font-size: 20px;
      font-weight: 600;
    }
    .panel.device .chip.step {
      min-width: 44px;
      min-height: 44px;
      font-size: 20px;
      padding: 0;
    }
    .panel.device .dmodes {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .panel.device .chip,
    .panel.device select {
      min-height: 44px;
    }
    .mrow {
      display: flex;
      gap: 8px;
      margin-top: 12px;
    }
    /* a blind's or curtain's sun today */
    .sunline {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 12px 0 0;
      font-size: 13px;
      color: #ffd38a;
    }
    .sunline svg {
      flex: none;
      width: 18px;
      height: 18px;
      fill: currentColor;
    }
    /* a window's «Sol hoy»: the day from sunrise to sunset, the sun through it and the sky */
    .wsun {
      margin: 12px 0 0;
    }
    .wsun-title {
      margin: 0 0 6px;
      font-size: 13px;
      font-weight: 600;
      color: #ffd38a;
    }
    .wrow {
      display: grid;
      grid-template-columns: 44px 1fr;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
    }
    .wlab {
      font-size: 11px;
      color: #8f8b84;
    }
    .wbar {
      position: relative;
      height: 14px;
      border-radius: 7px;
      background: #2c2f37;
      overflow: hidden;
    }
    .wbar.sky {
      height: 10px;
    }
    .wbar > span,
    .wlegend i {
      position: absolute;
      top: 0;
      bottom: 0;
    }
    .wsunband {
      background: #ffc75a;
    }
    .wsunband.future {
      background: repeating-linear-gradient(135deg, rgba(255, 199, 90, 0.55) 0 4px, rgba(255, 199, 90, 0.2) 4px 8px);
    }
    .wsky.sun {
      background: #8ccff5;
    }
    .wsky.partly {
      background: #b4c3cf;
    }
    .wsky.cloudy {
      background: #757c8a;
    }
    .wsky.rainy {
      background: #7a7ff0;
    }
    .wsky.unknown {
      background: transparent;
    }
    .wnow {
      width: 2px;
      margin-left: -1px;
      background: #f1efea;
    }
    .waxis {
      position: relative;
      display: flex;
      justify-content: space-between;
      margin: 3px 0 0 50px;
      font-size: 11px;
      color: #8f8b84;
      font-variant-numeric: tabular-nums;
    }
    .wnowlab {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      color: #d8d4cc;
    }
    .wlegend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin: 8px 0 0;
      font-size: 11px;
      color: #b9b5ae;
    }
    .wlegend span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .wlegend i {
      position: static;
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
    .wsum {
      margin: 8px 0 0;
      font-size: 13px;
      color: #f1efea;
    }
    .wtomorrow {
      margin: 4px 0 0;
      font-size: 12px;
      color: #b9b5ae;
    }
    .wcover {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 12px;
      font-size: 13px;
    }
    .wcover .chip {
      flex: none;
      min-height: 44px;
    }
    .woffline {
      margin: 12px 0 0;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(255, 140, 90, 0.12);
      color: #ffb38a;
      font-size: 13px;
    }
    /* the last 24 h: a sensor's line, a door's open stretches */
    .hist {
      margin: 12px 0 0;
    }
    .hist figcaption {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      color: #b9b5ae;
      margin-bottom: 4px;
    }
    .hist .hname {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .hist .hrange {
      flex: none;
      color: #f1efea;
      font-variant-numeric: tabular-nums;
    }
    .spark {
      display: block;
      width: 100%;
      height: 56px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.03);
    }
    .spark .sline {
      fill: none;
      stroke: #9ec9ff;
      stroke-width: 1.6;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;
    }
    .spark .sarea {
      fill: rgba(158, 201, 255, 0.14);
      stroke: none;
    }
    .haxis {
      display: flex;
      justify-content: space-between;
      margin-top: 2px;
      font-size: 11px;
      color: #8f8b84;
    }
    .hnote {
      margin: 0;
      padding: 10px 0;
      font-size: 12px;
      color: #8f8b84;
    }
    .hlast {
      margin: 0 0 6px;
      font-size: 13px;
    }
    .hstrip {
      position: relative;
      height: 12px;
      border-radius: 6px;
      background: #2c2f37;
      overflow: hidden;
    }
    .hstrip .hopen {
      position: absolute;
      top: 0;
      bottom: 0;
      background: #ffcf6b;
    }
    /* «Apagar en 15 min · 30 min · 1 h» / «Se apaga a las 22:45 · Cancelar» */
    .timer .mrow {
      margin-top: 6px;
    }
    .timer .chip {
      flex: 1;
      min-height: 44px;
    }
    .timer.on {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .timer.on .chip {
      flex: none;
    }
    .timer .tat {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: #ffd38a;
      font-size: 13px;
    }
    .timer .tat svg {
      width: 18px;
      height: 18px;
      fill: currentColor;
    }
    .remote {
      display: flex;
      gap: 14px;
      align-items: center;
      justify-content: center;
      margin-top: 12px;
    }
    .dpad {
      display: grid;
      grid-template-columns: repeat(3, 40px);
      grid-template-rows: repeat(3, 40px);
      gap: 4px;
      padding: 4px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.05);
      outline: none;
    }
    .dpad:focus-visible {
      box-shadow: 0 0 0 2px var(--s3d-accent);
    }
    .rk {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid var(--s3d-line);
      background: rgba(20, 22, 28, 0.86);
      color: #f1efea;
      font: 600 12px/1 system-ui, sans-serif;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .rk:active {
      background: var(--s3d-accent);
      color: #1a1206;
    }
    .rk svg {
      width: 20px;
      height: 20px;
      fill: currentColor;
    }
    .dpad .up {
      grid-area: 1 / 2;
    }
    .dpad .left {
      grid-area: 2 / 1;
    }
    .dpad .ok {
      grid-area: 2 / 2;
      background: rgba(255, 255, 255, 0.12);
    }
    .dpad .right {
      grid-area: 2 / 3;
    }
    .dpad .down {
      grid-area: 3 / 2;
    }
    .rside {
      display: grid;
      grid-template-columns: repeat(2, 40px);
      gap: 6px;
    }
    .mrow svg {
      width: 18px;
      height: 18px;
      fill: currentColor;
      vertical-align: middle;
    }
    /* readings: one quiet strip at the bottom left, above the phone's bar; scrolls sideways when it does not fit */
    /* the buttons are 44 px tall (touch target); the dark pill behind them is only the middle 32 px */
    .readings {
      position: absolute;
      left: 10px;
      bottom: calc(var(--barh) + 2px);
      z-index: 2;
      max-width: calc(100% - 74px);
      display: flex;
      gap: 2px;
      /* the 6 px above and below are the buttons' (margin -6px), not the pill's: content-box background */
      padding: 6px 2px;
      border-radius: 999px;
      background: rgba(14, 16, 22, 0.72);
      background-clip: content-box;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .readings::-webkit-scrollbar {
      display: none;
    }
    .reading.selected {
      color: var(--s3d-accent);
    }
    .reading {
      flex: none;
      min-height: 44px;
      margin: -6px 0;
      white-space: nowrap;
      padding: 0 10px;
      border: none;
      border-radius: 999px;
      background: transparent;
      color: #f1efea;
      font: 600 11px/1.4 system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .reading + .reading {
      background: linear-gradient(rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.14)) left center / 1px 16px no-repeat;
    }
    .reading:hover {
      color: #fff;
    }
    .reading .rname {
      font-weight: 500;
      color: #b9b5ae;
    }
    .reading .ricon {
      --mdc-icon-size: 16px;
      margin-right: 4px;
      vertical-align: -3px;
      color: #f3d27a;
    }
    /* phone: values only (the name stays in the button's label), so the strip fits beside the room */
    .stage.compact .reading .rname {
      display: none;
    }
    .stage.compact .reading {
      padding: 0 8px;
    }
    .reading.stale {
      color: #9a9da5;
      text-decoration: underline dashed rgba(255, 255, 255, 0.3);
    }
    .reading:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: 2px;
    }
    .zones {
      list-style: none;
      margin: 8px 0 0;
      padding: 0;
    }
    .zone {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 0;
      border-top: 1px solid var(--s3d-line);
      font-size: 13px;
    }
    .zname {
      flex: 1;
    }
    .zstate {
      font-size: 12px;
      color: #b9b5ae;
    }
    .zdot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #5d6068;
    }
    .zone.occupied .zdot {
      background: #38d9c0;
      box-shadow: 0 0 8px #38d9c0;
    }
    .zone.occupied .zstate {
      color: #38d9c0;
    }
    .zone.unavailable .zdot {
      background: transparent;
      border: 1px dashed #9a9da5;
    }
    .fxhint {
      margin: 8px 0 0;
      padding: 6px 9px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.06);
      color: #c9c5be;
      font-size: 12px;
    }
    .fxhint.live {
      color: #9be7b0;
    }
    .livedot {
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 6px;
      border-radius: 50%;
      background: #3ddc84;
      box-shadow: 0 0 6px #3ddc84;
      vertical-align: 0;
    }
    .marker:hover .tip,
    .marker:focus-visible .tip,
    .marker.selected .tip {
      opacity: 1;
    }
    .marker:hover .dot,
    .marker.selected .dot {
      transform: scale(1.25);
    }
    .marker:focus-visible {
      outline: none;
    }
    .marker:focus-visible .dot {
      outline: 2px solid var(--s3d-accent);
      outline-offset: 3px;
    }
    /* the bar: three buttons with text, top right (desktop); a bottom bar on the phone */
    .toolbar {
      position: absolute;
      top: 10px;
      right: 10px;
      display: flex;
      gap: 6px;
      z-index: 3;
    }
    .tb {
      min-height: 44px;
      padding: 0 14px 0 11px;
      border-radius: 999px;
      border: 1px solid var(--s3d-line);
      background: rgba(20, 22, 28, 0.84);
      color: #f1efea;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font: 600 13px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      -webkit-tap-highlight-color: transparent;
    }
    .tb svg {
      width: 20px;
      height: 20px;
      flex: none;
      fill: currentColor;
    }
    .tb:hover {
      background: rgba(40, 43, 52, 0.9);
    }
    /* its menu is open */
    .tb.on {
      background: var(--s3d-accent);
      color: #1a1206;
      border-color: transparent;
    }
    .toolbar.bottom {
      top: auto;
      left: 0;
      right: 0;
      bottom: 0;
      gap: 0;
      z-index: 7;
      padding: 4px 6px calc(4px + env(safe-area-inset-bottom, 0px));
      background: rgba(14, 16, 22, 0.94);
      border-top: 1px solid var(--s3d-line);
    }
    .toolbar.bottom .tb {
      flex: 1;
      min-width: 0;
      min-height: 48px;
      padding: 0 4px;
      justify-content: center;
      flex-direction: column;
      gap: 3px;
      border: none;
      border-radius: 12px;
      background: transparent;
      font-size: 11px;
    }
    .toolbar.bottom .tb.on {
      background: rgba(255, 181, 61, 0.18);
      background: color-mix(in srgb, var(--s3d-accent) 18%, transparent);
      color: var(--s3d-accent);
    }
    .tblabel {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    /* «Centrar»: only while the camera is away from home */
    .recenter {
      position: absolute;
      right: 10px;
      bottom: 10px;
      z-index: 3;
      width: 44px;
      height: 44px;
      padding: 0;
      display: grid;
      place-items: center;
      border-radius: 50%;
      border: 1px solid var(--s3d-line);
      background: rgba(20, 22, 28, 0.86);
      color: #f1efea;
      cursor: pointer;
    }
    /* «Ver de cerca»: only the room, the resident and its bar */
    .stage.closeup > *:not(.gl):not(.vignette):not(.closebar):not(.simbadge):not(.error):not(.notice):not(.sr) {
      display: none !important;
    }
    .closebar {
      position: absolute;
      left: 50%;
      bottom: 10px;
      transform: translateX(-50%);
      z-index: 7;
      box-sizing: border-box;
      max-width: calc(100% - 20px);
      display: flex;
      align-items: stretch;
      gap: 2px;
      padding: 4px;
      border-radius: 20px;
      border: 1px solid var(--s3d-line);
      background: rgba(14, 16, 22, 0.9);
      /* a finger on the bar scrolls it; it never zooms the page */
      touch-action: pan-x;
    }
    .stage.compact .closebar {
      left: 0;
      right: 0;
      bottom: 0;
      transform: none;
      max-width: none;
      padding: 4px 0 calc(4px + env(safe-area-inset-bottom, 0px)) max(4px, env(safe-area-inset-left, 0px));
      border-radius: 0;
      border-width: 1px 0 0;
    }
    .cacts {
      display: flex;
      gap: 2px;
      min-width: 0;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
      touch-action: pan-x;
      padding-right: 14px;
      /* more of them at the right */
      -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent);
      mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent);
    }
    .cacts::-webkit-scrollbar {
      display: none;
    }
    .ca {
      flex: none;
      width: 70px;
      min-height: 56px;
      padding: 6px 3px 5px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      border: 0;
      border-radius: 14px;
      background: transparent;
      color: #f1efea;
      font: 500 11px/1.15 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      text-align: center;
      cursor: pointer;
      touch-action: pan-x;
      -webkit-tap-highlight-color: transparent;
    }
    .ca:hover {
      background: rgba(255, 255, 255, 0.08);
    }
    .ca:active {
      background: rgba(255, 255, 255, 0.16);
    }
    .ca.on {
      color: var(--s3d-accent);
    }
    .ca:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: -2px;
    }
    .cback {
      width: 62px;
      background: rgba(255, 255, 255, 0.1);
      font-weight: 600;
    }
    .cicon {
      --mdc-icon-size: 22px;
      width: 22px;
      height: 22px;
      flex: none;
    }
    .cname {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      overflow-wrap: break-word;
      hyphens: auto;
    }
    .mgrid.rclose {
      grid-template-columns: 1fr;
      margin: 2px 0 4px;
    }
    .compass {
      position: absolute;
      right: 14px;
      bottom: calc(var(--barh) + 62px);
      z-index: 2;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: rgba(14, 16, 22, 0.62);
      pointer-events: none;
    }
    .compass svg {
      width: 100%;
      height: 100%;
      overflow: visible;
      transition: transform 0.3s ease;
    }
    .compass .cn {
      fill: #ff8a5c;
    }
    .compass .cs {
      fill: rgba(241, 239, 234, 0.55);
    }
    .compass text {
      font: 700 8px system-ui, sans-serif;
      fill: #f1efea;
      dominant-baseline: auto;
    }
    .recenter svg {
      width: 22px;
      height: 22px;
      fill: currentColor;
    }
    .recenter:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: 2px;
    }
    .mi.sim.on {
      background: rgba(185, 140, 255, 0.22);
    }
    .mempty {
      margin: 8px 10px 10px;
      color: #c9c5be;
      font-size: 13px;
    }
    .stage.sim::after {
      content: "";
      position: absolute;
      inset: 0;
      border: 3px solid #b98cff;
      border-radius: inherit;
      pointer-events: none;
      z-index: 7;
    }
    .placing {
      position: absolute;
      left: 50%;
      top: 12px;
      transform: translateX(-50%);
      z-index: 6;
      display: flex;
      align-items: center;
      gap: 10px;
      max-width: calc(100% - 32px);
      margin: 0;
      padding: 8px 8px 8px 14px;
      border-radius: 12px;
      background: rgba(20, 22, 28, 0.92);
      border: 1px solid var(--s3d-accent);
      color: #f1efea;
      font: 13px/1.35 system-ui, sans-serif;
    }
    .simbadge {
      position: absolute;
      top: 10px;
      left: 10px;
      z-index: 3;
      margin: 0;
      padding: 0 0 0 12px;
      border-radius: 999px;
      background: #b98cff;
      color: #1b0d33;
      font: 700 12px/1.4 system-ui, sans-serif;
      letter-spacing: 0.06em;
      display: flex;
      align-items: center;
      gap: 7px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
    }
    .simbadge p {
      margin: 0;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .simexit {
      min-height: 44px;
      padding: 0 14px;
      border: none;
      border-left: 1px solid rgba(27, 13, 51, 0.25);
      border-radius: 0 999px 999px 0;
      background: transparent;
      color: inherit;
      font: inherit;
      letter-spacing: 0;
      cursor: pointer;
    }
    .simexit:focus-visible {
      outline: 2px solid #1b0d33;
      outline-offset: -4px;
    }
    /* never under the bar (desktop): the explanation is cut first */
    .simbadge {
      max-width: calc(100% - 360px);
      box-sizing: border-box;
    }
    .stage.compact .simbadge {
      max-width: calc(100% - 20px);
    }
    .simbadge p {
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .simbadge small {
      font-weight: 500;
      letter-spacing: 0;
    }
    .simdot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #1b0d33;
      animation: zpulse 1.6s ease-in-out infinite;
    }
    .menu {
      position: absolute;
      top: 62px;
      right: 10px;
      z-index: 4;
      width: min(272px, calc(100% - 20px));
      /* never taller than the card nor the screen: header and tabs stay, the list scrolls inside */
      max-height: min(calc(100% - 74px), calc(100dvh - 84px));
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-sizing: border-box;
      padding: 6px;
      border-radius: 14px;
      border: 1px solid var(--s3d-line);
      background: var(--s3d-panel);
      backdrop-filter: blur(10px);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
      font: 14px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    /* phone: a sheet above the bar, about half the card or (handle) all of it */
    .menu.bottom {
      position: absolute;
      top: auto;
      left: 0;
      right: 0;
      bottom: var(--barh);
      width: auto;
      height: max(46%, 220px);
      max-height: calc(100% - var(--barh));
      z-index: 6;
      border-radius: 18px 18px 0 0;
      padding: 0 12px 8px;
      transition: height 0.22s ease;
    }
    .menu.bottom.full {
      height: calc(100% - var(--barh) - 10px);
    }
    .grip {
      flex: none;
      align-self: center;
      width: 96px;
      height: 44px;
      margin: 0 0 -14px;
      padding: 0;
      border: none;
      background: transparent;
      display: grid;
      place-items: center;
      cursor: grab;
      touch-action: none;
    }
    .grip span {
      width: 40px;
      height: 5px;
      border-radius: 3px;
      background: rgba(255, 255, 255, 0.35);
    }
    .grip:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: -2px;
      border-radius: 8px;
    }
    /* more of the list below (or above): fade that edge; the scrollbar stays visible too */
    .mpanel.more {
      -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 44px), rgba(0, 0, 0, 0.15));
      mask-image: linear-gradient(to bottom, #000 calc(100% - 44px), rgba(0, 0, 0, 0.15));
    }
    .mmore {
      display: none;
      position: absolute;
      left: 50%;
      bottom: 8px;
      transform: translateX(-50%);
      width: 28px;
      height: 28px;
      padding: 0;
      place-items: center;
      border-radius: 50%;
      border: 1px solid var(--s3d-line);
      background: rgba(30, 33, 42, 0.95);
      color: #f1efea;
      cursor: pointer;
    }
    .mmore svg {
      width: 20px;
      height: 20px;
      fill: currentColor;
    }
    .menu.more .mmore {
      display: grid;
    }
    .panel.more {
      -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 36px), rgba(0, 0, 0, 0.2));
      mask-image: linear-gradient(to bottom, #000 calc(100% - 36px), rgba(0, 0, 0, 0.2));
    }
    .mpanel.less {
      -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.15), #000 20px);
      mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.15), #000 20px);
    }
    .mpanel.more.less {
      -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.15), #000 20px, #000 calc(100% - 44px), rgba(0, 0, 0, 0.15));
      mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.15), #000 20px, #000 calc(100% - 44px), rgba(0, 0, 0, 0.15));
    }
    /* menus, panels and sheets that scroll show it: a thin light scrollbar that never hides */
    .mpanel,
    .panel,
    .sheet {
      scrollbar-width: thin;
      scrollbar-color: rgba(255, 255, 255, 0.4) transparent;
    }
    .mpanel::-webkit-scrollbar,
    .panel::-webkit-scrollbar,
    .sheet::-webkit-scrollbar {
      width: 6px;
    }
    .mpanel::-webkit-scrollbar-thumb,
    .panel::-webkit-scrollbar-thumb,
    .sheet::-webkit-scrollbar-thumb {
      border-radius: 3px;
      background: rgba(255, 255, 255, 0.4);
    }
    .mhead {
      display: flex;
      align-items: center;
      padding: 2px 4px 0 10px;
    }
    .mhead h2 {
      flex: 1;
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: #f1efea;
    }
    .mpanel {
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      padding-top: 4px;
    }
    .msec + .msec {
      border-top: 1px solid var(--s3d-line);
      margin-top: 4px;
    }
    /* one tile grid for the whole menu: 2 columns from ~200px of content (also with a classic 15px
       scrollbar inside the 272px popover), more when wider; never clipped, never overflowing */
    .mgrid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(96px, 100%), 1fr));
      gap: 4px;
      padding: 0 4px 4px;
    }
    .mtabs {
      display: flex;
      flex: none;
      gap: 2px;
      margin: 6px 4px 0;
      padding: 3px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.05);
    }
    .mtab {
      flex: 1;
      min-width: 0;
      min-height: 32px;
      padding: 0 4px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: #b9b5ae;
      font: 600 13px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      white-space: nowrap;
      cursor: pointer;
    }
    .mtablabel {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mtab:hover {
      color: #f1efea;
    }
    .mtab.on {
      background: rgba(255, 181, 61, 0.18);
      background: color-mix(in srgb, var(--s3d-accent) 18%, transparent);
      color: #f1efea;
    }
    .mtabdot {
      display: inline-block;
      flex: none;
      width: 6px;
      height: 6px;
      margin-left: 4px;
      vertical-align: middle;
      border-radius: 50%;
      background: var(--s3d-accent);
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .micon {
      --mdc-icon-size: 18px;
      width: 18px;
      height: 18px;
      color: #d9d5ce;
      flex: none;
    }
    .tb {
      position: relative;
    }
    .tbdot {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--s3d-accent);
      box-shadow: 0 0 6px var(--s3d-accent);
    }
    /* compact tile: icon left of the label, ~38px tall; a status line only when there is one */
    .mi {
      display: flex;
      align-items: center;
      gap: 7px;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
      /* fixed: room for a two-line label plus its status line, so the grid never jumps */
      min-height: 54px;
      padding: 5px 8px;
      border: none;
      border-radius: 9px;
      background: rgba(255, 255, 255, 0.05);
      color: #f1efea;
      font: 13px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      text-align: left;
      cursor: pointer;
    }
    .mi:hover {
      background: rgba(255, 255, 255, 0.09);
    }
    .mi.on {
      background: rgba(255, 181, 61, 0.18);
      background: color-mix(in srgb, var(--s3d-accent) 18%, transparent);
    }
    .mi:disabled {
      opacity: 0.45;
      cursor: default;
    }
    /* a setting that depends on the one before it (e.g. Modo vivo → luces reales) */
    .mi.dep {
      box-shadow: inset 3px 0 0 rgba(255, 181, 61, 0.35);
      box-shadow: inset 3px 0 0 color-mix(in srgb, var(--s3d-accent) 35%, transparent);
    }
    .mtext {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .mname {
      line-height: 1.15;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2; /* two lines at most, then an ellipsis (the full name is in the title) */
      overflow: hidden;
      overflow-wrap: break-word;
      hyphens: auto;
    }
    .mtag {
      font-size: 11px;
      line-height: 1.25;
      color: #b9b5ae;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .mi.running .mtag {
      color: var(--s3d-accent);
    }
    /* «Detener» next to a running program */
    .mi.stop .micon {
      color: #ff8a7a;
    }
    /* Día / Noche: a segmented control */
    .seg {
      display: flex;
      gap: 2px;
      margin: 2px 4px 6px;
      padding: 3px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.05);
    }
    .seg button {
      flex: 1;
      min-width: 0;
      min-height: 44px;
      padding: 0 6px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: #b9b5ae;
      font: 600 13px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    /* the style names are longer: two lines rather than cut */
    .seg[data-seg="style"] button {
      white-space: normal;
      line-height: 1.15;
      text-overflow: clip;
    }
    .seg button:hover {
      color: #f1efea;
    }
    .seg button.on {
      background: rgba(255, 181, 61, 0.18);
      background: color-mix(in srgb, var(--s3d-accent) 18%, transparent);
      color: #f1efea;
    }
    .seg button:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: -2px;
    }
    /* menu sections inside a panel (the TV's Pantalla 3D, the printer's figures) */
    .panel .msec {
      margin: 10px -6px 0;
      border-top: 1px solid var(--s3d-line);
    }
    .panel .msec .fxhint {
      margin: 2px 10px 0;
    }
    /* a resident's program: numbered steps, the one running in the accent */
    .rprog {
      margin: 4px 10px 6px;
      padding: 0 0 0 22px;
      font: 500 13px/1.3 system-ui, sans-serif;
    }
    .rprog li {
      padding: 2px 0;
    }
    .rprog li > * {
      vertical-align: middle;
    }
    .rprog li.now {
      color: var(--s3d-accent);
      font-weight: 700;
    }
    .rprog .rx {
      margin-left: 6px;
      width: 26px;
      height: 26px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: #8f8b84;
      font-size: 16px;
      cursor: pointer;
    }
    .rprog .rx:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.08);
      color: #f1efea;
    }
    .rprog .rx:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .panel.resident .mrow {
      flex-wrap: wrap;
      margin: 8px 6px 0;
    }
    .plink {
      margin: 10px -4px 0;
      padding: 0;
    }
    .mh {
      margin: 6px 10px 2px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #8f8b84;
    }
    .spin {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 2px solid currentColor;
      border-right-color: transparent;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .zlabel {
      position: absolute;
      left: 0;
      top: 0;
      visibility: hidden;
      white-space: nowrap;
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(10, 30, 28, 0.72);
      border: 1px solid rgba(95, 227, 207, 0.4);
      color: #bff3ea;
      font: 500 11px/1.4 system-ui, sans-serif;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      pointer-events: none;
    }
    .zpulse {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #5fe3cf;
    }
    /* a zone label pulses a few times when it appears, then rests (calm at rest; none with Modo ahorro) */
    .zlabel .zpulse {
      animation: zring 1.6s ease-out 3;
    }
    .stage.saving .zlabel .zpulse {
      animation: none;
    }
    @keyframes zring {
      from {
        box-shadow: 0 0 0 0 rgba(95, 227, 207, 0.6);
      }
      to {
        box-shadow: 0 0 0 6px rgba(95, 227, 207, 0);
      }
    }
    @keyframes zpulse {
      0%,
      100% {
        opacity: 0.45;
        box-shadow: 0 0 0 0 rgba(95, 227, 207, 0.6);
      }
      50% {
        opacity: 1;
        box-shadow: 0 0 0 5px rgba(95, 227, 207, 0);
      }
    }
    .scrim {
      position: absolute;
      inset: 0;
      z-index: 5;
      background: rgba(0, 0, 0, 0.35);
    }
    .sheet {
      position: absolute;
      z-index: 6;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: min(340px, calc(100% - 24px));
      max-height: calc(100% - 24px);
      overflow: auto;
      box-sizing: border-box;
      padding: 14px 16px 16px;
      border-radius: 16px;
      border: 1px solid var(--s3d-line);
      background: var(--s3d-panel);
      color: #f1efea;
      font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      backdrop-filter: blur(12px);
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
    }
    .sheet:focus {
      outline: none;
    }
    .sheet.bottom {
      left: 0;
      right: 0;
      top: auto;
      bottom: var(--barh);
      transform: none;
      width: auto;
      border-radius: 18px 18px 0 0;
      padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    }
    .sheet header {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .sheet h2 {
      flex: 1;
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .sstatus {
      margin: 6px 0 10px;
      color: #c9c5be;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .stepper {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 18px;
      margin: 6px 0 12px;
    }
    .step {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      border: 1px solid var(--s3d-line);
      background: rgba(255, 255, 255, 0.08);
      color: #fff;
      font-size: 26px;
      line-height: 1;
      cursor: pointer;
    }
    .stepper output {
      min-width: 48px;
      text-align: center;
      font-size: 34px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .players {
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 0 0 14px;
      padding: 0;
      justify-content: center;
    }
    .players li {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px 4px 6px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.06);
      font-size: 12px;
    }
    .players li.win {
      background: rgba(255, 181, 61, 0.22);
      background: color-mix(in srgb, var(--s3d-accent) 22%, transparent);
      outline: 1px solid var(--s3d-accent);
    }
    .pdot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--c);
      border: 1px solid rgba(255, 255, 255, 0.5);
    }
    .sactions {
      display: flex;
      gap: 10px;
    }
    .sactions button {
      flex: 1;
      min-height: 48px;
      border-radius: 12px;
      font: 600 15px/1 system-ui, sans-serif;
      cursor: pointer;
    }
    .sactions .ghost {
      border: 1px solid var(--s3d-line);
      background: transparent;
      color: #f1efea;
    }
    .sactions .start {
      border: none;
      background: var(--s3d-accent);
      color: #1a1206;
    }
    .result {
      text-align: center;
      margin: 8px 0 10px;
    }
    .result p {
      margin: 8px 0 0;
      font-size: 18px;
    }
    .result small {
      color: #b9b5ae;
    }
    .rswatch {
      display: inline-block;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: var(--c);
      box-shadow: 0 0 24px var(--c);
      border: 2px solid rgba(255, 255, 255, 0.7);
    }
    /* Simon: beside the room (the lamps stay in view and tappable), no scrim */
    .sheet.aside {
      left: auto;
      right: 12px;
      top: 12px;
      transform: none;
      width: min(300px, calc(100% - 24px));
    }
    .pads {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin: 0 0 12px;
    }
    .pad {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 48px;
      padding: 6px 10px;
      border-radius: 12px;
      border: 1px solid color-mix(in srgb, var(--c) 60%, transparent);
      background: color-mix(in srgb, var(--c) 18%, transparent);
      color: #f1efea;
      font: 500 13px/1.2 system-ui, sans-serif;
      text-align: left;
      cursor: pointer;
    }
    .pad[disabled] {
      cursor: default;
      opacity: 0.7;
    }
    .pad .pname {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pad kbd {
      font: 600 11px/1 ui-monospace, monospace;
      padding: 3px 5px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.12);
    }
    .pad:focus-visible,
    .step:focus-visible,
    .sactions button:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: 2px;
    }
    .stage.night {
      background: radial-gradient(120% 90% at 50% 20%, #12151f 0%, #07080b 70%);
    }
    .zstate small {
      color: #8f8b84;
      margin-left: 4px;
    }
    .tb:focus-visible,
    .mi:focus-visible,
    .mtab:focus-visible,
    .close:focus-visible,
    .switch:focus-visible,
    .sw:focus-visible,
    select:focus-visible,
    input:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: 2px;
    }
    .hint.empty {
      right: 12px;
      max-width: 420px;
      white-space: normal;
      border-radius: 10px;
      padding: 6px 10px;
      background: rgba(0, 0, 0, 0.6);
      color: #fff;
    }
    .hint {
      position: absolute;
      left: 12px;
      /* above the "Vistas" chips */
      bottom: calc(var(--barh) + 52px);
      margin: 0;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(14, 16, 22, 0.72);
      color: rgba(255, 255, 255, 0.86);
      font: 12px/1.4 system-ui, sans-serif;
      pointer-events: none;
    }
    /* «Deshacer»: one notice at a time; top left beside the bar on a desktop (under the simulation badge), top
       centre on a phone (its bar is at the bottom); clear of the panels and the readings */
    .toast {
      position: absolute;
      top: 10px;
      left: 12px;
      z-index: 4;
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: max(150px, calc(100% - 390px));
      box-sizing: border-box;
      padding: 0 4px 0 14px;
      min-height: 44px;
      border-radius: 22px;
      border: 1px solid var(--s3d-line);
      background: var(--s3d-panel);
      color: #f1efea;
      font: 13px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      backdrop-filter: blur(10px);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
      animation: toastin 0.18s ease-out;
    }
    .toast.done {
      padding-right: 14px;
    }
    .toast .tlabel {
      overflow: hidden;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow-wrap: anywhere;
      padding: 4px 0;
    }
    .tundo {
      flex: none;
      min-height: 36px;
      min-width: 44px;
      margin: 4px 0;
      padding: 0 14px;
      border: none;
      border-radius: 999px;
      background: var(--s3d-accent);
      color: #1a1408;
      font: 600 13px/1 system-ui, sans-serif;
      cursor: pointer;
    }
    .tundo::after {
      /* 44 px tall to the touch, 36 px to the eye */
      content: "";
      position: absolute;
      inset: -4px 0;
    }
    .tundo {
      position: relative;
    }
    .tundo:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }
    .stage.sim .toast {
      top: 54px;
    }
    .stage.compact .toast {
      right: 12px;
      width: fit-content;
      max-width: none;
      margin: 0 auto;
    }
    .stage.compact.sim .toast {
      top: 50px;
    }
    @keyframes toastin {
      from {
        opacity: 0;
      }
    }
    .error {
      position: absolute;
      left: 12px;
      right: 12px;
      top: 10px;
      margin: 0;
      padding: 8px 12px;
      border-radius: 8px;
      background: #7a2522;
      color: #fff;
      font: 13px/1.4 system-ui, sans-serif;
    }
    .recenter {
      bottom: calc(var(--barh) + 10px);
    }
    .scrim {
      bottom: var(--barh);
    }
    .panel {
      position: absolute;
      z-index: 3;
      right: 10px;
      bottom: calc(var(--barh) + 10px);
      width: min(340px, calc(100% - 20px));
      max-height: calc(100% - 64px - var(--barh));
      overflow: auto;
      box-sizing: border-box;
      padding: 12px 14px 14px;
      border-radius: 14px;
      border: 1px solid var(--s3d-line);
      background: var(--s3d-panel);
      color: #f1efea;
      font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      backdrop-filter: blur(10px);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
      outline: none;
    }
    /* «Panel pegado al objeto»: placed by placePanel next to the tapped object */
    .panel.anchored {
      right: auto;
      bottom: auto;
      width: 340px;
      max-height: calc(100% - 72px);
    }
    /* the group panel (several lamps) */
    .gnames {
      margin: 0 0 4px;
      font-size: 12px;
      color: #b9b5ae;
    }
    .gbtn {
      flex: 1;
      min-height: 44px;
    }
    .gdone {
      flex: none;
      min-height: 44px;
      padding: 0 16px;
      font-weight: 600;
    }
    .panel.group .row small {
      color: #8f8b84;
      font-weight: 400;
    }
    /* a lamp's brightness while it is dragged up or down */
    .dragbri {
      position: absolute;
      left: 0;
      top: 0;
      z-index: 5;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px 8px 8px;
      border-radius: 14px;
      border: 1px solid var(--s3d-line);
      background: var(--s3d-panel);
      color: #f1efea;
      font: 600 15px/1 system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
    }
    .dragbri[hidden] {
      display: none;
    }
    .dragbri .dbar {
      position: relative;
      width: 8px;
      height: 56px;
      border-radius: 4px;
      background: #2c2f37;
      overflow: hidden;
    }
    .dragbri .dfill {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      background: #ffc75a;
    }
    /* the pointer: a small diamond half under the panel's edge, towards the object */
    .ppoint {
      position: absolute;
      z-index: 2;
      width: 16px;
      height: 16px;
      margin: -8px 0 0 -8px;
      pointer-events: none;
      transform: rotate(45deg);
      background: var(--s3d-panel);
      border: 1px solid var(--s3d-line);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25);
    }
    .ppoint[hidden] {
      display: none;
    }
    .phead {
      display: flex;
      align-items: center;
      gap: 4px;
      margin: -4px -8px 6px 0;
    }
    /* the thing's icon in its colour (the lamp's light, amber for an open door, grey when off) */
    .picon {
      flex: none;
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      margin-right: 6px;
      border-radius: 50%;
      color: var(--c);
      background: color-mix(in srgb, var(--c) 18%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 35%, transparent);
    }
    .picon ha-icon {
      --mdc-icon-size: 20px;
      width: 20px;
      height: 20px;
      display: flex;
    }
    /* the state and «hace 5 min» each stay on one line; the time moves under the state when both do not fit */
    .pst,
    .pago {
      white-space: nowrap;
    }
    .pago {
      color: #8f8b84;
    }
    .phead .close {
      width: 44px;
      height: 44px;
    }
    .phead .close.pinfo svg {
      width: 19px;
      height: 19px;
    }
    .close svg.fill {
      fill: currentColor;
      stroke: none;
    }
    .phead .switch {
      margin: 0 2px 0 4px;
    }
    /* a long name takes two lines before it is cut */
    .phead h2 {
      white-space: normal;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }
    .ptitle {
      flex: 1;
      min-width: 0;
    }
    .ptitle h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pstate {
      margin: 0;
      font-size: 12px;
      color: #b9b5ae;
    }
    .switch {
      flex: none;
      position: relative;
      width: 46px;
      height: 26px;
      border-radius: 13px;
      border: none;
      background: #4a4d55;
      cursor: pointer;
      padding: 0;
      transition: background 0.15s ease;
    }
    .switch span {
      position: absolute;
      top: 3px;
      left: 3px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #fff;
      transition: transform 0.15s ease;
    }
    .switch.is-on {
      background: var(--s3d-accent);
    }
    .switch.is-on span {
      transform: translateX(20px);
    }
    .close {
      flex: none;
      width: 32px;
      height: 32px;
      border: none;
      border-radius: 50%;
      background: transparent;
      color: #ddd;
      cursor: pointer;
      display: grid;
      place-items: center;
    }
    .close svg {
      width: 18px;
      height: 18px;
      stroke: currentColor;
      stroke-width: 2;
      fill: none;
    }
    button:disabled,
    input:disabled,
    select:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .row {
      display: block;
      margin-top: 12px;
    }
    .row > span,
    .sub > span {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: #c9c5be;
      margin-bottom: 4px;
    }
    .sub {
      display: block;
      margin-top: 8px;
    }
    output {
      color: #fff;
      font-variant-numeric: tabular-nums;
    }
    input[type="range"] {
      width: 100%;
      margin: 0;
      height: 28px;
      accent-color: var(--s3d-accent);
      cursor: pointer;
    }
    input.hue,
    input.sat,
    input.ct {
      -webkit-appearance: none;
      appearance: none;
      height: 14px;
      border-radius: 7px;
      margin: 7px 0;
    }
    input.hue {
      background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
    }
    input.sat {
      background: linear-gradient(to right, #fff, hsl(calc(var(--h) * 1deg) 100% 50%));
    }
    input.ct {
      background: linear-gradient(to right, var(--warm), #fff, var(--cool));
    }
    input.hue::-webkit-slider-thumb,
    input.sat::-webkit-slider-thumb,
    input.ct::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #fff;
      border: 2px solid #222;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
    }
    input.hue::-moz-range-thumb,
    input.sat::-moz-range-thumb,
    input.ct::-moz-range-thumb {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #fff;
      border: 2px solid #222;
    }
    .swatches {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }
    .sw {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.7);
      background: var(--c);
      cursor: pointer;
      padding: 0;
    }
    select {
      width: 100%;
      padding: 7px 8px;
      border-radius: 8px;
      border: 1px solid var(--s3d-line);
      background: #1c1f27;
      color: #f1efea;
      font: inherit;
    }
    @media (max-width: 480px) {
      .panel {
        left: 8px;
        right: 8px;
        bottom: calc(var(--barh) + 8px);
        width: auto;
        /* leave the upper part of the room in sight (it is reframed there); the controls scroll */
        max-height: 50%;
      }
      .hint {
        font-size: 11px;
      }
    }
    /* quick_actions: one row of buttons over the room, top left beside the bar (desktop), along the top (phone);
       a dark pill like the bar's buttons; a lit button (running, playing) in the accent */
    .quick {
      position: absolute;
      top: 10px;
      left: 10px;
      z-index: 3;
      max-width: calc(100% - 380px);
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: 999px;
      border: 1px solid var(--s3d-line);
      background: rgba(20, 22, 28, 0.84);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .quick::-webkit-scrollbar {
      display: none;
    }
    .qtitle {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 10px 0 10px;
      color: #b9b5ae;
      font: 600 11px/1 system-ui, sans-serif;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      white-space: nowrap;
    }
    .qtitle .qicon {
      --mdc-icon-size: 18px;
      width: 18px;
      height: 18px;
      color: var(--s3d-accent);
    }
    .qa {
      flex: none;
      position: relative;
      min-height: 38px;
      padding: 0 13px 0 10px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: none;
      border-radius: 999px;
      background: transparent;
      color: #f1efea;
      font: 600 12px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      white-space: nowrap;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 0.2s ease, color 0.2s ease;
    }
    .qico {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: none;
    }
    .qa .qicon {
      --mdc-icon-size: 18px;
      width: 18px;
      height: 18px;
      flex: none;
      color: #d9d5ce;
    }
    .qa:hover {
      background: rgba(255, 255, 255, 0.08);
    }
    .qa.flash {
      background: rgba(255, 181, 61, 0.18);
      background: color-mix(in srgb, var(--s3d-accent) 18%, transparent);
      color: var(--s3d-accent);
    }
    .qa.flash .qicon {
      color: var(--s3d-accent);
    }
    .qa.on {
      background: var(--s3d-accent);
      color: #1a1206;
    }
    .qa.on .qicon {
      color: #1a1206;
    }
    .qa:focus-visible {
      outline: 2px solid var(--s3d-accent);
      outline-offset: -2px;
    }
    /* playing: three small bars bouncing at the start of a lit button */
    .qlive {
      display: inline-flex;
      align-items: flex-end;
      gap: 2px;
      height: 12px;
    }
    .qlive i {
      width: 3px;
      height: 100%;
      border-radius: 1px;
      background: currentColor;
      transform-origin: bottom;
      animation: qbar 0.9s ease-in-out infinite;
    }
    .qlive i:nth-child(2) {
      animation-delay: -0.3s;
    }
    .qlive i:nth-child(3) {
      animation-delay: -0.6s;
    }
    @keyframes qbar {
      0%,
      100% {
        transform: scaleY(0.3);
      }
      50% {
        transform: scaleY(1);
      }
    }
    /* phone: equal cells across the width, icon over a label of up to two lines (no title) */
    .stage.compact .quick.grid {
      top: 8px;
      left: 8px;
      right: 8px;
      max-width: none;
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(64px, 1fr);
      gap: 2px;
      padding: 2px;
      border-radius: 18px;
    }
    .stage.compact .quick.grid .qa {
      min-height: 58px;
      min-width: 0;
      padding: 7px 4px 6px;
      flex-direction: column;
      justify-content: center;
      gap: 4px;
      border-radius: 16px;
      font-size: 11px;
      line-height: 1.15;
      white-space: normal;
      text-align: center;
    }
    .stage.compact .quick.grid .qico {
      gap: 4px;
      height: 20px;
    }
    .stage.compact .quick.grid .qa .qicon {
      --mdc-icon-size: 20px;
      width: 20px;
      height: 20px;
    }
    .stage.compact .quick.grid .qname {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      overflow-wrap: break-word;
    }
    /* a track skip: only its icon on a desktop */
    .qa.skip {
      padding: 0 10px;
    }
    /* the song playing (a shown track skip): a small line under the row, cut with an ellipsis (never scrolls) */
    .xmaschip {
      position: absolute;
      top: 56px;
      right: 10px;
      z-index: 3;
      margin: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px 5px 9px;
      border-radius: 999px;
      border: 1px solid rgba(232, 194, 90, 0.45);
      background: rgba(14, 16, 22, 0.78);
      color: #f6e7b8;
      font: 600 13px/1.3 system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      white-space: nowrap;
    }
    .xmaschip .xicon {
      --mdc-icon-size: 16px;
      color: #e8c25a;
    }
    .xmaschip.clock {
      border-color: rgba(232, 80, 80, 0.6);
    }
    /* a phone: top right (the readings fill the bottom), below the quick row and its song */
    .stage.compact .xmaschip {
      top: 10px;
      right: 10px;
      font-size: 12px;
      padding: 4px 10px 4px 8px;
    }
    .stage.compact.hasquick .xmaschip {
      top: 78px;
    }
    .stage.compact.hasquick.hasnow .xmaschip {
      top: 108px;
    }
    .qnow {
      position: absolute;
      top: 60px;
      left: 14px;
      z-index: 3;
      max-width: min(420px, calc(100% - 28px));
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px 4px 8px;
      border-radius: 999px;
      background: rgba(20, 22, 28, 0.78);
      color: #d9d5ce;
      font: 500 11px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      white-space: nowrap;
      pointer-events: none;
    }
    .qnow .qicon {
      --mdc-icon-size: 14px;
      width: 14px;
      height: 14px;
      flex: none;
      color: var(--s3d-accent);
    }
    .qnowtext {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .stage.compact .qnow {
      top: 80px;
      left: 50%;
      transform: translateX(-50%);
      max-width: calc(100% - 32px);
    }
    /* too many for 64 px cells: the row scrolls sideways, snapping to a button, its edges faded */
    .stage.compact .quick.scroll {
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scroll-padding: 0 2px;
      -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 28px), transparent);
      mask-image: linear-gradient(90deg, #000 calc(100% - 28px), transparent);
    }
    .stage.compact .quick.scroll .qa {
      scroll-snap-align: start;
    }
    /* what lives at the top left moves below the row */
    .stage.hasquick .simbadge,
    .stage.hasquick .tlegend,
    .stage.hasquick .toast {
      top: 62px;
    }
    .stage.hasquick.compact .simbadge,
    .stage.hasquick.compact .toast {
      top: 78px;
    }
    .stage.hasquick.hasnow .simbadge,
    .stage.hasquick.hasnow .tlegend,
    .stage.hasquick.hasnow .toast {
      top: 88px;
    }
    .stage.hasquick.compact.hasnow .simbadge,
    .stage.hasquick.compact.hasnow .toast {
      top: 108px;
    }
    .stage.hasquick.sim .tlegend,
    .stage.hasquick.sim .toast {
      top: 114px;
    }
    .stage.hasquick.compact.sim .toast {
      top: 128px;
    }
    .stage.hasquick.hasnow.sim .tlegend,
    .stage.hasquick.hasnow.sim .toast {
      top: 140px;
    }
    .stage.hasquick.compact.hasnow.sim .toast {
      top: 154px;
    }
    @media (prefers-reduced-motion: reduce) {
      .qlive i {
        animation: none;
      }
      .toast {
        animation: none;
      }
      .zlabel .zpulse {
        animation: none;
      }
      .zpulse,
      .simdot,
      .spin {
        animation-duration: 6s;
      }
      .marker .dot,
      .switch,
      .switch span {
        transition: none;
      }
    }
  `;
}

if (!customElements.get("ha-plano-3d-card")) {
  customElements.define("ha-plano-3d-card", HaSalon3dCard);
  const w = window as unknown as { customCards?: unknown[] };
  w.customCards = w.customCards || [];
  w.customCards.push({
    type: "ha-plano-3d-card",
    name: "Plano 3D",
    description: translator(navigator.language?.toLowerCase().startsWith("es") ? "es" : "en")("card.description"),
    preview: true,
    documentationURL: "https://github.com/claudiojara/ha-plano-3d",
  });
  console.info(`%c PLANO-3D %c ${VERSION} `, "background:#ffb53d;color:#111;font-weight:700", "background:#222;color:#fff");
}

/** The nearest ancestor with this tag, crossing shadow roots (hui-card-options wraps the card from outside). */
function closestAcrossShadow(from: Element, tag: string): HTMLElement | undefined {
  let n: Node | null = from;
  while (n) {
    if (n instanceof HTMLElement && n.localName === tag) return n;
    n = n.parentNode ?? (n instanceof ShadowRoot ? n.host : null);
  }
  return undefined;
}

/** Height of hui-card-options' action bar (with «Editar»), or undefined if it can't be found. */
function editBarHeight(options: HTMLElement): number | undefined {
  // HA renders <div class="card"><slot></slot></div><ha-card><div class="card-actions">…</div></ha-card>
  const actions = options.shadowRoot?.querySelector<HTMLElement>(".card-actions");
  const bar = actions?.closest<HTMLElement>("ha-card") ?? actions ?? undefined;
  if (bar) {
    const r = bar.getBoundingClientRect();
    const m = getComputedStyle(bar);
    return r.height + (parseFloat(m.marginTop) || 0) + (parseFloat(m.marginBottom) || 0);
  }
  return undefined;
}
