/**
 * the example home's room for tests that check geometry against a real, fully furnished house: resolved from the
 * example config (src/examples/example-home.ts), as the card would; the card itself has no copy of it.
 */
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { resolveRoom } from "../src/room-config";

export const EXAMPLE_ROOM = resolveRoom(EXAMPLE_HOME.room);
/** Its size in metres (length x, depth y, height z). */
export const ROOM = EXAMPLE_ROOM.size;
