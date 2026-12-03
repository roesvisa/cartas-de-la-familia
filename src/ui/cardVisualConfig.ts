/** Presentation only: never changes category, inventory or draw probabilities. */
export const cardMotion = { sensitivity: .45, threshold: 90, maxTilt: 6, maxTurnNoFlip: 42, flipMs: 580, returnMs: 350 };
export const cardFinish = { foilRest: .4, foilActive: .8, reflectionTravel: 35 };
export function visualRarity(category: string): 'common' | 'rare' | 'special' {
  const value = category.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const mapping: Record<string, 'common' | 'rare' | 'special'> = { comun: 'common', common: 'common', rara: 'rare', rare: 'rare', especial: 'special', special: 'special' };
  return mapping[value] ?? 'common';
}
export function gestureAngles(dx: number, dy: number, width: number) {
  return { y: dx / Math.max(1, width * cardMotion.sensitivity) * cardMotion.threshold,
    x: Math.max(-cardMotion.maxTilt, Math.min(cardMotion.maxTilt, -dy / Math.max(1, width) * 12)) };
}

export const starFinish = { rest: .4, active: .56 };
/** Continuous, low-saturation tint driven by the existing orientation, not randomness. */
export function starColor(turn: number, tilt: number) {
  const t=(Math.sin((turn + tilt * 4)*Math.PI/180)+1)/2;
  const colors=[[225,242,250],[235,226,248],[250,231,241],[250,248,242]];
  const position=t*(colors.length-1), index=Math.min(colors.length-2,Math.floor(position)), fraction=position-index;
  return `rgb(${colors[index].map((v,i)=>Math.round(v+(colors[index+1][i]-v)*fraction)).join(', ')})`;
}
/** Out-of-phase, strictly non-zero opacity & brightness multipliers for the 3 star depth layers.
 *  Multiplied by starFinish.active (0.56), effective star opacity never exceeds 0.60. */
export function starDepthModifiers(offset: number, tilt: number) {
  const rad = (offset * 2.6 + tilt * 8) * Math.PI / 180;
  const sBack = Math.sin(rad);
  const sMid = Math.sin(rad + 2.1);
  const sFront = Math.sin(rad + 4.2);
  return {
    back: +(0.54 + 0.16 * sBack).toFixed(3),
    mid: +(0.69 + 0.27 * sMid).toFixed(3),
    front: +(0.70 + 0.30 * sFront).toFixed(3),
    brightBack: +(1.02 + 0.10 * sBack).toFixed(3),
    brightMid: +(1.03 + 0.17 * sMid).toFixed(3),
    brightFront: +(1.04 + 0.20 * sFront).toFixed(3),
  };
}
