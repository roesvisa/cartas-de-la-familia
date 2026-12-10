/** Bounds of stars in the previous repeating masks, in tile coordinates.
 * Used only to preserve the requested 50% density at every responsive size. */
const previousTiles = [
  { size: 74, view: 120, stars: [[18,18,4],[74,21.5,3.5],[104,48,4],[42,56,4],[86,82,4],[24,95.5,3.5],[62,107.5,3.5]] },
  { size: 108, view: 160, stars: [[26,28,10],[114,22,7],[72,58,11],[140,76,7],[24,106,7],[96,118,10],[52,144,6],[64,16,4],[18,66,4],[126,46,4],[48,92,4],[136,134,4]] },
  { size: 122, view: 148, stars: [[44,34,9],[116,42,7],[22,82,8],[84,76,9],[126,112,8],[54,123,7]] },
];
export function previousStarCount(width: number, height: number, border: number) {
  const w = Math.max(0, width - 2 * border), h = Math.max(0, height - 2 * border);
  let count = 0;
  for (const tile of previousTiles) {
    const unit = tile.size / tile.view;
    for (let y = 0; y < h; y += tile.size) for (let x = 0; x < w; x += tile.size) {
      for (const [sx, sy, radius] of tile.stars) {
        if (x + (sx-radius)*unit < w && y + (sy-radius)*unit < h) count++;
      }
    }
  }
  return count;
}
function unitHash(n: number) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export type SpecialStar = { x: number; y: number; size: number; depth: number; phase: number };

const layoutCache = new Map<string, SpecialStar[]>();

export function specialStarLayout(width: number, height: number, border: number): SpecialStar[] {
  const cacheKey = `${width}:${height}:${border}`;
  const hit = layoutCache.get(cacheKey);
  if (hit) return hit;

  const count = Math.floor(previousStarCount(width, height, border) / 2);
  if (!count) return [];
  // The new single rim is twice the original width. Keep blur and maximum scale inside it.
  const w = Math.max(0, width - 4 * border), h = Math.max(0, height - 4 * border);
  const columns = Math.max(1, Math.round(Math.sqrt(count * w / Math.max(h, 1))));
  const rows = Math.ceil(count / columns), cellW = w / columns, cellH = h / rows;
  const lastRowCount = count - (rows - 1) * columns;
  const lastRowCols = lastRowCount < columns
    ? Array.from({ length: columns }, (_, c) => c)
        .sort((a, b) => unitHash(a * 13 + count * 5) - unitHash(b * 13 + count * 5))
        .slice(0, lastRowCount)
    : null;
  const baseSize = Math.min(14, Math.max(0, Math.min(cellW, cellH) - 6) / 1.06, Math.min(cellW, cellH) * .43);
  const result = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const colInRow = index % columns;
    const col = row === rows - 1 && lastRowCols ? lastRowCols[colInRow] : colInRow;
    const depth = Math.floor(unitHash(index * 17 + count * 3 + 1) * 3);
    const size = baseSize * [.65, .82, 1][depth];
    const pad = size * 1.06 / 2 + 1.36;
    const spanX = Math.max(0, cellW - 2 * pad), spanY = Math.max(0, cellH - 2 * pad);
    return {
      x: col * cellW + (spanX > 0 ? pad + unitHash(index * 31 + count * 7 + 2) * spanX : cellW / 2),
      y: row * cellH + (spanY > 0 ? pad + unitHash(index * 47 + count * 11 + 3) * spanY : cellH / 2),
      size,
      depth,
      phase: unitHash(index * 59 + count * 19 + 5) * 2 * Math.PI,
    };
  });
  if (layoutCache.size < 32) layoutCache.set(cacheKey, result);
  return result;
}

const pearlPalette = [[248,243,255],[119,211,239],[184,157,231],[238,162,207],[164,133,221],[139,180,233]];

export function specialStarAppearance(phase: number, offset: number, tilt: number) {
  const orientation = (offset * 2.6 + tilt * 8) * Math.PI / 180;
  const wave = Math.sin(orientation + phase);
  const position = ((phase + orientation) / (2*Math.PI) % 1 + 1) % 1 * pearlPalette.length;
  const index = Math.floor(position), next = (index+1) % pearlPalette.length, mix = position-index;
  return {
    color: `rgb(${pearlPalette[index].map((v,i)=>Math.round(v+(pearlPalette[next][i]-v)*mix)).join(', ')})`,
    opacity: .75 + .25 * wave,
    scale: 1 + .03 * (wave - Math.sin(phase)),
  };
}

// Pre-allocated 64-angle lookup tables eliminate per-frame allocations and skip sub-perceptual repaints.
const LUT_SIZE = 64;
const LUT_MASK = LUT_SIZE - 1;
const TWO_PI = 2 * Math.PI;
const COLOR_LUT: string[] = new Array(LUT_SIZE);
const OPACITY_LUT: string[] = new Array(LUT_SIZE);
const SIN_LUT = new Float32Array(LUT_SIZE);
for (let k = 0; k < LUT_SIZE; k++) {
  const theta = (k / LUT_SIZE) * TWO_PI;
  const wave = Math.sin(theta);
  SIN_LUT[k] = wave;
  // 32 perceptual opacity steps across [0.50, 1.00]
  OPACITY_LUT[k] = String(+(Math.round((.75 + .25 * wave) * 64) / 64).toFixed(4));
  const pos = (k / LUT_SIZE) * pearlPalette.length;
  const idx = Math.floor(pos), nxt = (idx + 1) % pearlPalette.length, mix = pos - idx;
  const c0 = pearlPalette[idx], c1 = pearlPalette[nxt];
  COLOR_LUT[k] = `rgb(${Math.round(c0[0]+(c1[0]-c0[0])*mix)}, ${Math.round(c0[1]+(c1[1]-c0[1])*mix)}, ${Math.round(c0[2]+(c1[2]-c0[2])*mix)})`;
}

const SCALE_STEPS = 12; // -12 .. +12 covers wave - sin(phase) in [-2, +2] across 0.94..1.06
const SCALE_TRANSFORM_LUT: string[] = new Array(SCALE_STEPS * 2 + 1);
for (let s = -SCALE_STEPS; s <= SCALE_STEPS; s++) {
  const scale = s === 0 ? 1 : +(1 + 0.03 * (s / 6)).toFixed(4);
  SCALE_TRANSFORM_LUT[s + SCALE_STEPS] = `translate(-50%, -50%) scale(${scale})`;
}
const REST_TRANSFORM = 'translate(-50%, -50%) scale(1)';

type CachedStar = {
  el: HTMLElement;
  phase: number;
  phaseIdx: number;
  sinPhase: number;
  restColor: string;
  restOpacity: string;
  lastColor: string;
  lastOpacity: string;
  lastTransform: string;
};

const faceCache = new WeakMap<Element, { first: Element | null; stars: CachedStar[] }>();
const dirtyFaces = new WeakSet<Element>();

function getFaceStars(face: Element): CachedStar[] {
  const first = face.querySelector('[data-star-phase]');
  const cached = faceCache.get(face);
  if (cached && cached.first === first) return cached.stars;
  const stars = [...face.querySelectorAll<HTMLElement>('[data-star-phase]')].map(el => {
    const phase = Number(el.dataset.starPhase);
    const rest = specialStarAppearance(phase, 0, 0);
    const restOpacity = String(rest.opacity);
    return {
      el,
      phase,
      phaseIdx: Math.round((((phase / TWO_PI) % 1 + 1) % 1) * LUT_SIZE) & LUT_MASK,
      sinPhase: Math.sin(phase),
      restColor: rest.color,
      restOpacity,
      lastColor: rest.color,
      lastOpacity: restOpacity,
      lastTransform: REST_TRANSFORM,
    };
  });
  faceCache.set(face, { first, stars });
  return stars;
}

function resetFace(face: Element) {
  const stars = getFaceStars(face);
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    if (s.lastColor !== s.restColor) { s.el.style.backgroundColor = s.restColor; s.lastColor = s.restColor; }
    if (s.lastOpacity !== s.restOpacity) { s.el.style.opacity = s.restOpacity; s.lastOpacity = s.restOpacity; }
    if (s.lastTransform !== REST_TRANSFORM) { s.el.style.transform = REST_TRANSFORM; s.lastTransform = REST_TRANSFORM; }
  }
}

function paintFace(face: Element, offset: number, tilt: number) {
  const stars = getFaceStars(face);
  const orientDeg = offset * 2.6 + tilt * 8;
  const orientIdx = Math.round((((orientDeg / 360) % 1 + 1) % 1) * LUT_SIZE);
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    const idx = (s.phaseIdx + orientIdx) & LUT_MASK;
    const color = COLOR_LUT[idx];
    const opacity = OPACITY_LUT[idx];
    const step = Math.max(-SCALE_STEPS, Math.min(SCALE_STEPS, Math.round((SIN_LUT[idx] - s.sinPhase) * 6)));
    const transform = SCALE_TRANSFORM_LUT[step + SCALE_STEPS];
    if (s.lastColor !== color) { s.el.style.backgroundColor = color; s.lastColor = color; }
    if (s.lastOpacity !== opacity) { s.el.style.opacity = opacity; s.lastOpacity = opacity; }
    if (s.lastTransform !== transform) { s.el.style.transform = transform; s.lastTransform = transform; }
  }
}

/** Called from the existing gesture RAF. Updates only the visible face during drag to avoid wasted work. */
export function paintSpecialStars(card: HTMLElement, offset: number, tilt: number) {
  const atRest = offset === 0 && tilt === 0;
  if (atRest) {
    card.querySelectorAll('[aria-hidden]').forEach(face => {
      if (dirtyFaces.has(face)) {
        resetFace(face);
        dirtyFaces.delete(face);
      }
    });
    return;
  }
  const visible = card.querySelector('[aria-hidden="false"]');
  if (!visible) return;
  dirtyFaces.add(visible);
  paintFace(visible, offset, tilt);
}
