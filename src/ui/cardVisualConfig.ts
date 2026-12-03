/** Presentation only: never changes category, inventory or draw probabilities. */
export const cardMotion = { sensitivity: .45, threshold: 90, maxTilt: 6, flipMs: 580, returnMs: 350 };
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
/** Out-of-phase, strictly non-zero opacity multipliers for the 3 star depth layers. */
export function starDepthModifiers(offset: number, tilt: number) {
  const rad = (offset * 2.2 + tilt * 6) * Math.PI / 180;
  return {
    back: +(0.49 + 0.07 * Math.sin(rad)).toFixed(3),
    mid: +(0.71 + 0.11 * Math.sin(rad + 2.1)).toFixed(3),
    front: +(0.71 + 0.13 * Math.sin(rad + 4.2)).toFixed(3),
  };
}
