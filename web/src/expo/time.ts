/** One clock for everything that moves, so the scene can be stepped frame by frame when checking motion. */
let fixed: number | null = null;
export const now = () => fixed ?? performance.now();
export const setFixedTime = (ms: number | null) => { fixed = ms; };
