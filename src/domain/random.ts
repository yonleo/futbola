// Mulberry32: a partida tem seu próprio estado, sem Math.random nem dependência da UI.
export function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}
// Transição explícita: o estado uint32 pode passar por JSON sem perda.
export function randomStep(state: number): { state: number; value: number } {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { state, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    const next = randomStep(state);
    state = next.state;
    return next.value;
  };
}
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
