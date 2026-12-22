/** The solid parts of the room's walls and the low stubs that stay when a wall fades, as plain boxes (room metres). */
import type { Box, Opening, WallName } from "./room";

/** How far a stub stands out of the wall it wraps, on every visible side: two faces on one plane flicker (z-fighting). */
export const STUB_PROUD = 0.006;

export interface DoorStub {
  wall: WallName;
  /** the opening's place in its wall's list */
  index: number;
  box: Box;
}

/** A wall around its openings: north and south take the room's corners. */
export function wallBoxes(wall: WallName, openings: Opening[], L: number, D: number, H: number, T: number): Box[] {
  const out: Box[] = [];
  const along = wall === "north" || wall === "south";
  const seg = (u0: number, u1: number, v0: number, v1: number) => {
    if (u1 - u0 < 0.001 || v1 - v0 < 0.001) return;
    if (wall === "north") out.push([u0, u1, -T, 0, v0, v1]);
    else if (wall === "south") out.push([u0, u1, D, D + T, v0, v1]);
    else if (wall === "east") out.push([L, L + T, u0, u1, v0, v1]);
    else out.push([-T, 0, u0, u1, v0, v1]);
  };
  let u = along ? -T : 0;
  for (const o of [...openings].sort((a, b) => a.u0 - b.u0)) {
    seg(u, o.u0, 0, H);
    seg(o.u0, o.u1, 0, o.v0);
    seg(o.u0, o.u1, o.v1, H);
    u = o.u1;
  }
  seg(u, along ? L + T : D, 0, H);
  return out;
}

/**
 * The stubs up to the cut height. Doors and passages leave a gap in them, and a door fills its gap with a stub of its
 * own colour (seen from outside, the door stays where it is). Each stub wraps the wall: it is STUB_PROUD thicker on
 * both faces and goes on that much into every gap, over the wall's own end; a door's stub starts where that ends.
 */
export function wallStubs(walls: Record<WallName, Opening[]>, L: number, D: number, T: number, cut: number): { solid: Box[]; doors: DoorStub[] } {
  const P = STUB_PROUD;
  const solid: Box[] = [];
  const doors: DoorStub[] = [];
  // each side: its run along the wall (u) and its box across it
  const sides: [WallName, number, number, (u0: number, u1: number, z0: number, z1: number) => Box][] = [
    ["north", -T - P, L + T + P, (u0, u1, z0, z1) => [u0, u1, -T - P, P, z0, z1]],
    ["south", -T - P, L + T + P, (u0, u1, z0, z1) => [u0, u1, D - P, D + T + P, z0, z1]],
    ["west", P, D - P, (u0, u1, z0, z1) => [-T - P, P, u0, u1, z0, z1]],
    ["east", P, D - P, (u0, u1, z0, z1) => [L - P, L + T + P, u0, u1, z0, z1]],
  ];
  for (const [wall, a, b, box] of sides) {
    const gaps = walls[wall].filter((o) => (o.fill === "door" || o.fill === "passage") && o.v0 < cut).sort((x, y) => x.u0 - y.u0);
    let wallFrom = a; // where the wall goes on after the last gap
    let stubFrom = a; // and its stub, a little earlier
    gaps.forEach((o, i) => {
      const solidBefore = o.u0 > wallFrom + 0.001;
      if (solidBefore) solid.push(box(stubFrom, o.u0 + P, 0, cut));
      const from = solidBefore ? o.u0 + P : Math.max(o.u0, wallFrom);
      const next = i + 1 < gaps.length ? gaps[i + 1].u0 : b;
      const to = next > o.u1 + 0.001 ? o.u1 - P : Math.min(o.u1, b);
      // a raised opening keeps a sill, which wraps the wall under it too
      const sill = o.v0 > 0 ? o.v0 + P : 0;
      if (sill && to > from) solid.push(box(from, to, 0, sill));
      const top = Math.min(cut, o.v1);
      if (o.fill === "door" && to > from && top > sill) doors.push({ wall, index: walls[wall].indexOf(o), box: box(from, to, sill, top) });
      if (o.u1 > wallFrom) {
        wallFrom = o.u1;
        stubFrom = o.u1 - P;
      }
    });
    if (b > wallFrom) solid.push(box(stubFrom, b, 0, cut));
  }
  return { solid, doors };
}
