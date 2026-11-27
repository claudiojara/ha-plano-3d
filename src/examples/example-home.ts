/**
 * A real living/dining room as an ordinary, fully explicit card config: the room itself
 * (size, openings, furniture, camera, views and the spots of the TV, table, sofa, printer, bookcase and
 * wall pictures) plus its lights, presence sensor, readings, TV, camera and the Escenas actions (its HA scenes and
 * scripts), with the lights that follow the TV and the real scenes of the Modo vivo events. The card has no built-in copy of any of it;
 * this is the same config anyone writes for their own home.
 *
 * Used by the dev harness, the screenshot/demo scripts, tests and docs only. It must NOT be imported by
 * the card (ha-plano-3d-card.ts), the editor or anything they import, so it stays out of the bundle.
 * docs/examples/example-home.yaml is the same config as YAML (test/example-home.test.ts keeps them equal).
 *
 * Plain data on purpose (only type imports). A few numbers carry float noise (0.10500000000000001): they
 * are exactly the values the card drew before the room became config, so the picture stays identical.
 */
import type { ActionConfig } from "../actions";
import type { PresenceSensor } from "../presence";
import type { ReadingConfig } from "../readings";
import type { TvConfig } from "../tv-media";
import type { CardConfig, LightConfig } from "../types";

export interface ExampleConfig {
  /** a `room:` mapping (see resolveRoom) */
  room: Record<string, unknown>;
  lights: LightConfig[];
  presence: PresenceSensor[];
  readings: ReadingConfig[];
  weather: string;
  covers: NonNullable<CardConfig["covers"]>;
  tv: TvConfig;
  tv_lights: string[];
  camera: { entity: string; name?: string };
  live: NonNullable<CardConfig["live"]>;
  live_scenes: Record<string, string>;
  timer_script: string;
  actions: ActionConfig[];
}

const FP2 = "binary_sensor.living_room_presence_zone_";

export const EXAMPLE_HOME: ExampleConfig = {
  // positions in metres: x east 0..7, y south 0..3.6, z up 0..2.4 (from the room's isometric map, made from photos)
  room: {
    size: [7, 3.6, 2.4],
    // north (y = 0): the TV wall; east (x = 7): the window; south (y = 3.6): the entrance door and the sofa
    walls: {
      north: [{ from: 0.5, to: 1.4, type: "passage" }, { from: 5.6, to: 6.4, type: "door" }],
      south: [
        { from: 0.3, to: 1.2, type: "door" },
        { from: 1.27, to: 1.47, bottom: 0.05, top: 2, type: "glass" },
        { from: 1.9, to: 3.85, bottom: 1.05, top: 2.25, type: "window" },
      ],
      east: [{ from: 0.8, to: 3.3, bottom: 0.25, top: 2.15, type: "window" }],
    },
    // every window of the house slides (a window sensor under openings: draws a sliding leaf)
    opens: { window: "slide" },
    furniture: [
      // white open side table with books (north of the bookcase); the cube lamp stands on it
      {
        name: "mesita",
        finish: "white",
        shadow: "whole",
        boxes: [
          [0.05, 0.45, 0.1, 0.5, 0.56, 0.6],
          [0.05, 0.45, 0.1, 0.5, 0.25, 0.28],
          [0.05, 0.45, 0.1, 0.12, 0.25, 0.6],
          [0.05, 0.45, 0.48, 0.5, 0.25, 0.6],
        ],
      },
      {
        name: "patas mesita",
        finish: "oak",
        boxes: [
          [0.08, 0.10500000000000001, 0.13, 0.155, 0, 0.25],
          [0.08, 0.10500000000000001, 0.45, 0.47500000000000003, 0, 0.25],
          [0.4, 0.42500000000000004, 0.13, 0.155, 0, 0.25],
          [0.4, 0.42500000000000004, 0.45, 0.47500000000000003, 0, 0.25],
        ],
      },
      {
        name: "libros mesita",
        finish: "dark",
        boxes: [
          [0.08, 0.3, 0.14, 0.2, 0.28, 0.5],
          [0.08, 0.31, 0.21, 0.26, 0.28, 0.52],
          [0.08, 0.29, 0.27, 0.31, 0.28, 0.48],
        ],
      },
      // board-game bookcase (two columns x four shelves, bottom cabinet with a sliding door on the south half)
      {
        name: "librero",
        finish: "walnut",
        shadow: "whole",
        boxes: [
          [0, 0.42, 0.6, 1.8, 0, 0.08],
          [0, 0.42, 0.6, 0.63, 0.08, 2],
          [0, 0.42, 1.77, 1.8, 0.08, 2],
          [0, 0.42, 1.185, 1.215, 0.08, 1.96],
          [0, 0.42, 0.6, 1.8, 1.96, 2],
          [0, 0.42, 0.63, 1.77, 0.08, 0.105],
          [0, 0.42, 0.63, 1.77, 0.48, 0.505],
          [0, 0.42, 0.63, 1.77, 0.86, 0.885],
          [0, 0.42, 0.63, 1.77, 1.22, 1.2449999999999999],
          [0, 0.42, 0.63, 1.77, 1.58, 1.605],
          [0, 0.03, 0.63, 1.77, 0.08, 1.96],
        ],
      },
      { name: "puerta corredera", finish: "light", boxes: [[0.4, 0.43, 1.2, 1.77, 0.1, 0.47]] },
      // low shoe cabinet south of the bookcase, with a vase and dried flowers on top
      {
        name: "zapatero",
        finish: "light",
        shadow: "whole",
        boxes: [
          [0, 0.3, 1.85, 2.5, 0, 1.05],
          [0.3, 0.315, 1.87, 2.48, 0.55, 1],
          [0.3, 0.315, 1.87, 2.48, 0.06, 0.52],
        ],
      },
      { name: "florero", finish: "water", boxes: [[0.1, 0.18, 2.3, 2.38, 1.05, 1.3]] },
      {
        name: "tallos",
        finish: "plant",
        boxes: [
          [0.13, 0.15, 2.32, 2.34, 1.3, 1.75],
          [0.12, 0.14, 2.28, 2.3, 1.3, 1.65],
          [0.15, 0.17, 2.36, 2.38, 1.3, 1.7],
        ],
      },
      {
        name: "flores",
        finish: "bloom",
        boxes: [
          [0.1, 0.18, 2.29, 2.37, 1.72, 1.8],
          [0.09, 0.17, 2.24, 2.32, 1.62, 1.69],
          [0.13, 0.21, 2.34, 2.42, 1.67, 1.74],
        ],
      },
      // TV wall (north): cabinet, TV, soundbar and the shelf above
      {
        name: "mueble TV",
        finish: "wood",
        shadow: "whole",
        boxes: [
          [2.75, 4.6, 0, 0.45, 0.06, 0.62],
          [2.8, 4.55, 0.05, 0.4, 0, 0.06],
        ],
      },
      { name: "TV", finish: "tv", boxes: [[2.85, 4.4, 0, 0.05, 0.95, 1.7]] },
      { name: "barra de sonido", finish: "dark", boxes: [[3, 4.25, 0, 0.1, 0.86, 0.93]] },
      { name: "repisa", finish: "white", boxes: [[3.1, 4.2, 0, 0.22, 1.82, 1.86]] },
      // water dispenser by the north door
      { name: "dispensador", finish: "white", shadow: "whole", boxes: [[5.1, 5.45, 0.05, 0.4, 0, 1]] },
      { name: "bidón", finish: "water", boxes: [[5.15, 5.4, 0.1, 0.35, 1, 1.32]] },
      // dining table and six chairs
      {
        name: "mesa",
        finish: "dark",
        shadow: "whole",
        boxes: [
          [5.25, 6.15, 1.35, 2.75, 0.68, 0.75],
          [5.28, 5.33, 1.38, 1.43, 0, 0.68],
          [5.28, 5.33, 2.67, 2.7199999999999998, 0, 0.68],
          [6.07, 6.12, 1.38, 1.43, 0, 0.68],
          [6.07, 6.12, 2.67, 2.7199999999999998, 0, 0.68],
        ],
      },
      {
        name: "sillas",
        finish: "dark",
        shadow: "cluster",
        boxes: [
          [6.25, 6.62, 1.55, 1.95, 0.4, 0.45],
          [6.57, 6.62, 1.55, 1.95, 0.45, 0.95],
          [6.27, 6.31, 1.57, 1.61, 0, 0.4],
          [6.27, 6.31, 1.89, 1.93, 0, 0.4],
          [6.5600000000000005, 6.6000000000000005, 1.57, 1.61, 0, 0.4],
          [6.5600000000000005, 6.6000000000000005, 1.89, 1.93, 0, 0.4],
          [6.25, 6.62, 2.15, 2.55, 0.4, 0.45],
          [6.57, 6.62, 2.15, 2.55, 0.45, 0.95],
          [6.27, 6.31, 2.17, 2.21, 0, 0.4],
          [6.27, 6.31, 2.4899999999999998, 2.53, 0, 0.4],
          [6.5600000000000005, 6.6000000000000005, 2.17, 2.21, 0, 0.4],
          [6.5600000000000005, 6.6000000000000005, 2.4899999999999998, 2.53, 0, 0.4],
          [4.78, 5.15, 1.55, 1.95, 0.4, 0.45],
          [4.78, 4.83, 1.55, 1.95, 0.45, 0.95],
          [4.8, 4.84, 1.57, 1.61, 0, 0.4],
          [4.8, 4.84, 1.89, 1.93, 0, 0.4],
          [5.090000000000001, 5.130000000000001, 1.57, 1.61, 0, 0.4],
          [5.090000000000001, 5.130000000000001, 1.89, 1.93, 0, 0.4],
          [4.78, 5.15, 2.15, 2.55, 0.4, 0.45],
          [4.78, 4.83, 2.15, 2.55, 0.45, 0.95],
          [4.8, 4.84, 2.17, 2.21, 0, 0.4],
          [4.8, 4.84, 2.4899999999999998, 2.53, 0, 0.4],
          [5.090000000000001, 5.130000000000001, 2.17, 2.21, 0, 0.4],
          [5.090000000000001, 5.130000000000001, 2.4899999999999998, 2.53, 0, 0.4],
          [5.5, 5.9, 0.92, 1.27, 0.4, 0.45],
          [5.5, 5.9, 0.92, 0.9700000000000001, 0.45, 0.95],
          [5.52, 5.56, 0.9400000000000001, 0.9800000000000001, 0, 0.4],
          [5.52, 5.56, 1.21, 1.25, 0, 0.4],
          [5.840000000000001, 5.880000000000001, 0.9400000000000001, 0.9800000000000001, 0, 0.4],
          [5.840000000000001, 5.880000000000001, 1.21, 1.25, 0, 0.4],
          [5.5, 5.9, 2.82, 3.08, 0.4, 0.45],
          [5.5, 5.9, 3.0300000000000002, 3.08, 0.45, 0.95],
          [5.52, 5.56, 2.84, 2.88, 0, 0.4],
          [5.52, 5.56, 3.02, 3.06, 0, 0.4],
          [5.840000000000001, 5.880000000000001, 2.84, 2.88, 0, 0.4],
          [5.840000000000001, 5.880000000000001, 3.02, 3.06, 0, 0.4],
        ],
      },
      // dark walnut console table: two drawers at the ends, open shelf in the middle
      {
        name: "mesa impresora",
        finish: "walnut",
        shadow: "whole",
        boxes: [
          [5.25, 5.95, 3.12, 3.55, 0.76, 0.8],
          [5.27, 5.305, 3.14, 3.1750000000000003, 0, 0.76],
          [5.27, 5.305, 3.5, 3.535, 0, 0.76],
          [5.9, 5.9350000000000005, 3.14, 3.1750000000000003, 0, 0.76],
          [5.9, 5.9350000000000005, 3.5, 3.535, 0, 0.76],
          [5.27, 5.935, 3.14, 3.535, 0.5, 0.52],
          [5.27, 5.935, 3.5, 3.535, 0.52, 0.76],
        ],
      },
      {
        name: "cajones",
        finish: "oak",
        boxes: [
          [5.27, 5.47, 3.12, 3.15, 0.6, 0.75],
          [5.73, 5.935, 3.12, 3.15, 0.6, 0.75],
          [5.27, 5.47, 3.15, 3.5, 0.58, 0.6],
          [5.73, 5.935, 3.15, 3.5, 0.58, 0.6],
        ],
      },
      // a 3D printer (open bed slinger): white base, steel bed plate, aluminium arch gantry, X beam, toolhead, screen;
      // "cama impresora", "pórtico impresora" and "cabezal impresora" are the parts that move while it prints (see printer: below)
      {
        name: "base impresora",
        finish: "white",
        boxes: [
          [5.42, 5.78, 3.18, 3.52, 0.8, 0.86],
          [5.72, 5.8, 3.14, 3.19, 0.82, 0.9],
          [5.68, 5.8, 3.4, 3.5, 1.04, 1.16],
        ],
      },
      { name: "cama impresora", finish: "plate", boxes: [[5.47, 5.73, 3.21, 3.47, 0.87, 0.885]] },
      {
        name: "pórtico impresora",
        finish: "alu",
        boxes: [
          [5.43, 5.47, 3.46, 3.51, 0.86, 1.32],
          [5.73, 5.77, 3.46, 3.51, 0.86, 1.32],
          [5.43, 5.77, 3.46, 3.51, 1.28, 1.32],
          [5.42, 5.8, 3.41, 3.46, 1.07, 1.11],
        ],
      },
      { name: "cabezal impresora", finish: "white", boxes: [[5.47, 5.55, 3.36, 3.45, 1.02, 1.15]] },
      { name: "pantalla impresora", finish: "tv", boxes: [[5.4, 5.47, 3.13, 3.15, 0.84, 0.9]] },
      // wall-mounted split AC near the ceiling, east end of the south wall
      { name: "aire acondicionado", finish: "white", boxes: [[5.98, 6.78, 3.38, 3.6, 2.06, 2.33]] },
      { name: "rejilla AC", finish: "dark", boxes: [[6, 6.76, 3.375, 3.385, 2.08, 2.11]] },
      // sofa against the south wall, its cushions and the rug in front
      {
        name: "sofá",
        finish: "sofa",
        shadow: "whole",
        boxes: [
          [1.95, 3.75, 2.6, 3.5, 0.05, 0.42],
          [1.95, 3.75, 3.2, 3.5, 0.42, 0.95],
          [1.95, 2.17, 2.6, 3.2, 0.42, 0.65],
          [3.53, 3.75, 2.6, 3.2, 0.42, 0.65],
        ],
      },
      {
        name: "cojines",
        finish: "rug",
        boxes: [
          [2.2, 2.85, 2.65, 3.18, 0.42, 0.52],
          [2.88, 3.5, 2.65, 3.18, 0.42, 0.52],
        ],
      },
      { name: "alfombra", finish: "rug", boxes: [[1.9, 3.9, 1, 2.5, 0, 0.012]] },
      // wall pictures: three black canvases (0.29 x 0.40 m) stacked with a 3 cm gap, top first (photos: below)
      {
        name: "cuadros",
        finish: "dark",
        boxes: [
          [1.5, 1.79, 0.004, 0.034, 1.88, 2.28],
          [1.5, 1.79, 0.004, 0.034, 1.45, 1.85],
          [1.5, 1.79, 0.004, 0.034, 1.02, 1.42],
        ],
      },
    ],
    // home camera, from the south-east: TV wall and the front of the board-game bookcase both in view.
    // World coordinates (origin at the room centre, y up), unlike every other position here.
    camera: { target: [-0.2, 0.5, 0], wide: [4.8, 4.9, 6.4], tall: [7, 6.8, 3.4], radius: 3.7 },
    // "Vistas" presets
    views: [
      { id: "tv", name: "TV", position: [3.6, 3.9, 2.4], target: [3.6, 0.3, 1] },
      { id: "mesa", name: "Mesa", position: [3.2, 0.6, 2.6], target: [5.8, 2.1, 0.8] },
      { id: "librero", name: "Librero", position: [3.4, 1.4, 2], target: [0.3, 1.2, 1] },
      { id: "sillon", name: "Sillón", position: [2.9, -0.2, 2.3], target: [2.9, 3, 0.6] },
    ],
    // the screen on the TV wall, with its colour spill, tap target and marker tuned by hand
    tv: {
      center: [3.625, 0.053, 1.325],
      width: 1.5,
      height: 0.72,
      spill_wall: { at: [3.625, 0.06, 1.3], size: [2.6, 1.7] },
      spill_floor: { at: [3.625, 1.1, 0.016], size: [2.6, 2.2] },
      hit: { at: [3.625, 0.1, 1.325], size: [1.7, 0.9, 0.2] },
      marker: [3.625, 0.06, 1.78],
    },
    table: [5.7, 2.05, 0.75],
    // "Calabaza": the south-east corner of the dining table, clear of the board games and the mug
    pumpkin: { at: [5.98, 2.56], radius: 0.12 },
    // Modo vivo: someone reading on the sofa, a phone next to them
    sofa: { reader: [2.55, 2.92, 0.52], phone: [3.2, 2.9, 0.52] },
    mug: [5.42, 1.5, 0.75],
    // Modo vivo pets: north passage -> past the bookcase -> the rug, where they sit
    pets: [
      [0.95, -0.25],
      [1.2, 0.62],
      [1.75, 1.3],
      [2.7, 1.75],
    ],
    // the 3D printer on the console table; the close-up camera is low and a bit to the side so the figure shows under the toolhead
    printer: {
      bed: [5.6, 3.38, 0.885],
      beam_height: 1.09,
      light: "light.printer_chamber_light",
      view: { position: [5.02, 2.95, 0.99], target: [5.62, 3.38, 0.95] },
    },
    // board-game bookcase cells: four shelves x two columns, the open half of the bottom cabinet, and the top (stacks only)
    shelf: [
      { box: [0.03, 0.4, 0.63, 1.185, 0.525, 0.86] },
      { box: [0.03, 0.4, 1.215, 1.77, 0.525, 0.86] },
      { box: [0.03, 0.4, 0.63, 1.185, 0.885, 1.22] },
      { box: [0.03, 0.4, 1.215, 1.77, 0.885, 1.22] },
      { box: [0.03, 0.4, 0.63, 1.185, 1.245, 1.58] },
      { box: [0.03, 0.4, 1.215, 1.77, 1.245, 1.58] },
      { box: [0.03, 0.4, 0.63, 1.185, 1.605, 1.96] },
      { box: [0.03, 0.4, 1.215, 1.77, 1.605, 1.96] },
      { box: [0.03, 0.4, 0.63, 1.185, 0.105, 0.48] },
      { box: [0.04, 0.4, 0.66, 1.74, 2, 2.32], stacks_only: true },
    ],
    // photos for the pictures (top first), served from HA's /config/www; kept out of the repo
    photos: ["/local/plano-3d/cuadro-1.jpg", "/local/plano-3d/cuadro-2.jpg", "/local/plano-3d/cuadro-3.jpg"],
  },
  lights: [
    { entity: "light.dining_wall", position: [5.55, 3.6, 2.0], kind: "sconce" },
    { entity: "light.floor_lamp", position: [6.85, 2.95, 1.6], kind: "pedestal" },
    { entity: "light.dining_ceiling", position: [5.7, 2.05, 2.22], kind: "ceiling" },
    { entity: "light.tv_right", position: [4.85, 0, 2.1], kind: "sconce" },
    { entity: "light.tv_left", position: [2.3, 0, 2.1], kind: "sconce" },
    { entity: "light.armchair_lamp", position: [1.65, 3.3, 1.5], kind: "ufo", power: "sensor.armchair_lamp_power" },
    { entity: "light.tv_backlight", position: [2.6, 0.15, 0.85], kind: "bar" },
    // cube lamp standing on the white side table (top at 0.6 m)
    { entity: "light.cube_lamp", position: [0.25, 0.3, 0.7], kind: "cube" },
    // 3D printer: LED bar under the X beam
    { entity: "light.printer_chamber_light", position: [5.6, 3.4, 1.06], kind: "beam" },
  ],
  // Aqara FP2 on the south wall, with its named zones
  presence: [
    {
      name: "Aqara FP2",
      position: [6.35, 3.6, 1.85],
      zones: [
        { entity: `${FP2}1`, area: [0.0, 4.7, 0.0, 3.6] }, // Salón: whole living area (drawn faint)
        { entity: `${FP2}2`, area: [0.2, 1.5, 2.85, 3.6] }, // Puerta Principal: by the entrance door
        { entity: `${FP2}3`, area: [1.7, 4.0, 2.35, 3.6] }, // Sillón: sofa footprint + margin
        { entity: `${FP2}4`, area: [4.6, 6.8, 0.75, 3.25] }, // Mesa: dining table + chairs
        { entity: `${FP2}6`, area: [0.42, 1.35, 0.5, 1.9] }, // Ludoteca: in front of the bookcase
        { entity: `${FP2}8`, area: [2.6, 4.75, 0.45, 1.5] }, // tv: in front of the TV cabinet
      ],
    },
  ],
  // the Xiaomi on the TV cabinet, the FP2's light sensor and the outdoor temperature at the east window
  readings: [
    { name: "Sala", position: [4.35, 0.25, 0.75], entities: ["sensor.living_room_temperature", "sensor.living_room_humidity"] },
    { name: "Luz ambiente", position: [6.35, 3.5, 2.15], entities: ["sensor.living_room_light_level"] },
    { name: "Afuera", position: [6.9, 2.05, 1.75], entities: ["weather.forecast_home"] },
  ],
  // the same forecast on the windows: rain on the glass, snow or fog outside (stage 2)
  weather: "weather.forecast_home",
  // a curtain on the south window behind the sofa that exists only in the 3D (it shades the sun and the daylight)
  covers: [{ virtual: true, window: "south", style: "curtain", name: "Cortina sillón" }],
  // the LG webOS TV of the sala, its Music Assistant player and the Broadlink IR power-on script
  tv: { entity: "media_player.living_room_tv", media: ["media_player.tv_music"], power_on: "script.tv_ir_power_on" },
  // the WLED bar behind the TV follows the 3D TV picture ("Luces reales siguen la TV")
  tv_lights: ["light.tv_backlight"],
  // the security camera, shown on the 3D TV from Eventos → TV
  camera: { entity: "camera.living_room", name: "Cámara de seguridad" },
  // Modo vivo: the household's board games on the table and its pets (their looks: model)
  live: {
    games: [
      { id: "tablero", name: "Juego de tablero", model: "hex" },
      { id: "cartas", name: "Juego de cartas", model: "tiles", icon: "mdi:skull-outline" },
      { id: "rol", name: "Juego de rol", model: "book" },
    ],
    pets: [
      { id: "gato", name: "Gato", model: "cat" },
      { id: "perro", name: "Perro", model: "dog" },
      { id: "cachorro", name: "Cachorro", model: "puppy" },
    ],
  },
  // "Modo vivo → luces reales": the board games light the table, the TV and reading events their modes
  live_scenes: {
    tablero: "scene.modo_juego_mesa",
    rol: "scene.modo_juego_mesa",
    cartas: "scene.modo_juego_mesa",
    tv: "scene.modo_ver_tv",
    lectura: "scene.modo_leer_sillon",
  },
  // «Apagar en 15/30/60 min» in the panels of lights, the TV and switches: the HA script from docs/examples/timer-script.yaml
  timer_script: "script.plano_3d_temporizador",
  // the Escenas menu: the lighting modes (each with its own transition), then
  // the light programs; Apagar salón is a script that sets a mode like a scene does (mode: true)
  actions: [
    { name: "Ver TV", icon: "mdi:television", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_ver_tv" }, data: { transition: 3 } },
    { name: "Película", icon: "mdi:movie-open", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.pelicula" }, data: { transition: 5 } },
    { name: "Leer", icon: "mdi:book-open-variant", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_leer_sillon" }, data: { transition: 2 } },
    { name: "Mesa/PC", icon: "mdi:desk", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_mesa_pc" }, data: { transition: 2 } },
    { name: "Comer", icon: "mdi:silverware-fork-knife", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_comer" }, data: { transition: 3 } },
    { name: "Amigos", icon: "mdi:account-group", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_amigos" }, data: { transition: 3 } },
    { name: "Íntimo", icon: "mdi:candle", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_intimo" }, data: { transition: 8 } },
    { name: "Juego de mesa", icon: "mdi:dice-multiple", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_juego_mesa" }, data: { transition: 2 } },
    { name: "Llegar", icon: "mdi:home-import-outline", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_llegar" }, data: { transition: 1 } },
    { name: "Noche", icon: "mdi:weather-night", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_noche" }, data: { transition: 10 } },
    { name: "Despertar", icon: "mdi:weather-sunset-up", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_despertar" }, data: { transition: 30 } },
    { name: "General cálido", icon: "mdi:lightbulb-on", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_comfortable_alto" }, data: { transition: 3 } },
    { name: "Limpieza", icon: "mdi:broom", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.modo_luz_dia_sala" }, data: { transition: 1 } },
    { name: "Apagar salón", icon: "mdi:power", section: "Modos", service: "script.turn_on", target: { entity_id: "script.living_room_off" }, mode: true },
    { name: "Halloween Terror", icon: "mdi:skull", section: "Halloween", service: "script.turn_on", target: { entity_id: "script.halloween_terror" }, stop_with: "script.halloween_detener", fade: 0 },
    { name: "Halloween Suave", icon: "mdi:ghost", section: "Halloween", service: "script.turn_on", target: { entity_id: "script.halloween_suave" }, stop_with: "script.halloween_detener", fade: 8 },
    { name: "Detener Halloween", icon: "mdi:stop-circle", section: "Halloween", service: "script.turn_on", target: { entity_id: "script.halloween_detener" } },
    // the starting-player roulette: the script reads the player count and colors from these helpers and paints these lights
    {
      name: "Elegir jugador inicial",
      icon: "mdi:dice-multiple",
      section: "Juegos",
      service: "script.turn_on",
      target: { entity_id: "script.starting_player_roulette" },
      panel: "starting_player",
      count: "input_number.player_count",
      colors: "input_select.player_colors",
      lights: [
        "light.tv_left",
        "light.tv_right",
        "light.dining_ceiling",
        "light.floor_lamp",
        "light.dining_wall",
        "light.armchair_lamp",
        "light.cube_lamp",
        "light.tv_backlight",
      ],
    },
    { name: "Show de luces", icon: "mdi:party-popper", section: "Luces", service: "script.turn_on", target: { entity_id: "script.light_show" } },
  ],
};

// compile-time check: the example is a valid card config (minus `type`)
EXAMPLE_HOME satisfies Omit<CardConfig, "type">;
