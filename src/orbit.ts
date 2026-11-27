/** OrbitControls.autoRotateSpeed: 2.0 means one full turn every 30 s at 60 fps. */
export const orbitSpeed = (reduced: boolean) => (reduced ? 0.6 : 2.2);
export const secondsPerTurn = (speed: number) => 60 / speed;
