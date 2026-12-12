export function networkBudget(width, height, coarse) {
  const pixelLimit = coarse ? 540_000 : 1_250_000;
  const scale = Math.min(1, Math.sqrt(pixelLimit / (width * height)));
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    count: Math.min(coarse ? 28 : 64, Math.max(16, Math.round(width * height / 23_000))),
  };
}

export function nextFrameStep(now, last, coarse) {
  if (last === null) return 0;
  const ms = now - last;
  if (ms < (coarse ? 48 : 31.5)) return null;
  return Math.min(ms, 65) / 1000;
}
