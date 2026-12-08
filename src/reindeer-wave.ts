/**
 * The wire reindeer on the roof greets the midnight sleigh (`xmas_lights` with `reindeer`): as the sleigh makes its
 * close pass over the house it rears up on its hind legs, waves a front leg and nods, its bulbs twinkling harder,
 * then settles back. Procedural (rotations of the reindeer's parts), driven by the flight's fraction; never with
 * reduced motion or in Modo ahorro (the sleigh only hovers then).
 */
import { SLEIGH_MS } from "./xmas";

/** The wave's span in flight fractions: getting up until `up`, waving until `down`, back at rest at `to`. */
export const REINDEER_WAVE = { from: 0.3, up: 0.34, down: 0.39, to: 0.43 };

/** Angles in radians: `rear` lifts the body on the hind hooves, `leg` swings the near front leg forward and up,
 * `head` tips the head (positive: down); `glow` (0..1) boosts its bulbs' twinkle. */
export interface ReindeerPose {
  rear: number;
  leg: number;
  head: number;
  glow: number;
}

const REST: ReindeerPose = { rear: 0, leg: 0, head: 0, glow: 0 };
const REAR = 0.5;
/** waves per second */
const WAG_HZ = 1.6;

const ease = (x: number) => x * x * (3 - 2 * x);

/** The reindeer's pose at a fraction `k` of the sleigh's flight. */
export function reindeerPose(k: number): ReindeerPose {
  const { from, up, down, to } = REINDEER_WAVE;
  if (!(k > from && k < to)) return { ...REST };
  const lift = k < up ? ease((k - from) / (up - from)) : k > down ? 1 - ease((k - down) / (to - down)) : 1;
  const s = ((k - from) * SLEIGH_MS) / 1000;
  const wag = Math.sin(s * 2 * Math.PI * WAG_HZ);
  return { rear: REAR * lift, leg: lift * (1.1 + 0.35 * wag), head: lift * (-0.18 + 0.1 * wag), glow: lift };
}
