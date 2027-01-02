/** Focal point in percent of the filled cover, followed by magnification.
 * Other games keep their pixel illustrations. Full Previews are never cropped. */
type Frame = readonly [x: number, y: number, zoom: number];
export const gameplayCovers: Partial<Record<string, Frame>> = {
  "clowder-and-crest": [50, 48, 1.28],
  patzer: [33, 52, 1.31],
  "practical-range": [62, 61, 1.12],
  "princess-rosie": [33, 55, 1.2],
  "the-long-night": [44, 55, 1.24],
  "until-the-river-freezes": [47, 36, 1.22],
  "breach-line": [33, 50, 1.45],
  "copper-vale": [38, 51, 1.27],
  "deep-vein": [53, 52, 1.05],
  "ice-cut": [48, 58, 1.05],
  "rift-blade": [50, 51, 1.09],
  "supply-line": [50, 52, 1.53],
  watchfires: [31, 54, 1.58],
};

export function isFrame(value: unknown): value is Frame {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
    && value[0] >= 0 && value[0] <= 100 && value[1] >= 0 && value[1] <= 100
    && value[2] >= 1 && value[2] <= 4;
}

export function coverTransform([x, y, zoom]: Frame) {
  // Keep each edge inside the frame even when the subject is off-center.
  const edge = 50 * (zoom - 1);
  const offset = (focus: number) => Math.max(-edge, Math.min(edge, (50 - focus) * zoom));
  return `translate(${offset(x)}%, ${offset(y)}%) scale(${zoom})`;
}
