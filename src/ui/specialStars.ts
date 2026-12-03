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
export type SpecialStar = { x: number; y: number; size: number; depth: number; phase: number };
export function specialStarLayout(width: number, height: number, border: number): SpecialStar[] {
  const count = Math.floor(previousStarCount(width, height, border) / 2);
  if (!count) return [];
  // The new single rim is twice the original width. Keep blur and maximum scale inside it.
  const w = Math.max(0, width - 4 * border), h = Math.max(0, height - 4 * border);
  const columns = Math.max(1, Math.round(Math.sqrt(count * w / Math.max(h, 1))));
  const rows = Math.ceil(count / columns), cellW = w / columns, cellH = h / rows;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns), col = index % columns;
    const rowCount = Math.min(columns, count - row * columns);
    const depth = index % 3;
    return {
      x: ((col + .5 + (columns-rowCount)/2) * cellW), y: (row + .5) * cellH,
      size: Math.min(14, Math.max(0, Math.min(cellW, cellH)-6) / 1.06, Math.min(cellW,cellH)*.43) * [.65,.82,1][depth],
      depth, phase: (index * 2.399963 + row * .47) % (2*Math.PI),
    };
  });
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
type CachedStar = { el: HTMLElement; phase: number };
const faceCache = new WeakMap<Element, { first: Element | null; stars: CachedStar[] }>();
const dirtyFaces = new WeakSet<Element>();

function getFaceStars(face: Element): CachedStar[] {
  const first = face.querySelector('[data-star-phase]');
  const cached = faceCache.get(face);
  if (cached && cached.first === first) return cached.stars;
  const stars = [...face.querySelectorAll<HTMLElement>('[data-star-phase]')].map(el => ({
    el,
    phase: Number(el.dataset.starPhase),
  }));
  faceCache.set(face, { first, stars });
  return stars;
}

function paintFace(face: Element, offset: number, tilt: number) {
  const stars = getFaceStars(face);
  for (let i = 0; i < stars.length; i++) {
    const { el, phase } = stars[i];
    const look = specialStarAppearance(phase, offset, tilt);
    el.style.backgroundColor = look.color;
    el.style.opacity = String(look.opacity);
    el.style.transform = `translate(-50%, -50%) scale(${look.scale})`;
  }
}

/** Called from the existing gesture RAF. Updates only the visible face during drag to avoid wasted work. */
export function paintSpecialStars(card: HTMLElement, offset: number, tilt: number) {
  const atRest = offset === 0 && tilt === 0;
  if (atRest) {
    card.querySelectorAll('[aria-hidden]').forEach(face => {
      if (dirtyFaces.has(face)) {
        paintFace(face, 0, 0);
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
