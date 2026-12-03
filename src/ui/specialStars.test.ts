import { expect, it } from 'vitest';
import { previousStarCount, specialStarAppearance, specialStarLayout } from './specialStars';
import { starFinish } from './cardVisualConfig';

it('counts clipped stars in the previous three masks before halving them', () => {
  // A 70px square intersects 7 back, 6 middle and 3 front stars in the old tiles.
  expect(previousStarCount(70,70,0)).toBe(16);
  expect(specialStarLayout(70,70,0)).toHaveLength(8);
});
it.each([84,100,120,200,300,444,480])('halves legacy density at width %s and leaves room for scale and blur', width => {
  const border = width < 200 ? 2 : 4, height = width*4/3;
  const stars = specialStarLayout(width,height,border);
  expect(stars.length).toBe(Math.floor(previousStarCount(width,height,border)/2));
  expect(stars).toEqual(specialStarLayout(width,height,border));
  const w=width-4*border,h=height-4*border;
  // Bounding rectangles include 6% growth plus three blur radii per edge.
  stars.forEach((a,i) => {
    const radius=a.size*1.06/2+1.35;
    expect(a.x-radius).toBeGreaterThan(0);expect(a.y-radius).toBeGreaterThan(0);
    expect(a.x+radius).toBeLessThan(w);expect(a.y+radius).toBeLessThan(h);
    stars.slice(i+1).forEach(b => {
      const extent=radius+b.size*1.06/2+1.35;
      expect(Math.abs(a.x-b.x)>extent || Math.abs(a.y-b.y)>extent).toBe(true);
    });
  });
});
it('scatters stars organically instead of aligning them in rigid rows and columns', () => {
  const stars = specialStarLayout(300, 400, 4);
  const distinctX = new Set(stars.map(s => Math.round(s.x * 10))).size;
  const distinctY = new Set(stars.map(s => Math.round(s.y * 10))).size;
  expect(distinctX).toBeGreaterThan(stars.length * 0.7);
  expect(distinctY).toBeGreaterThan(stars.length * 0.7);
});
it('varies individual hue, opacity and scale continuously within the limits', () => {
  const stars=specialStarLayout(300,400,4);
  expect(new Set(stars.map(s=>specialStarAppearance(s.phase,20,3).color)).size).toBeGreaterThan(5);
  const changes=stars.map(s=>specialStarAppearance(s.phase,20,3).scale-1);
  expect(changes.some(v=>v>0)).toBe(true);expect(changes.some(v=>v<0)).toBe(true);
  const opacityChanges=stars.map(s=>specialStarAppearance(s.phase,20,3).opacity-specialStarAppearance(s.phase,0,0).opacity);
  expect(opacityChanges.some(v=>v>0)).toBe(true);expect(opacityChanges.some(v=>v<0)).toBe(true);
  for (const star of stars) {
    expect(specialStarAppearance(star.phase,0,0).scale).toBe(1);
    for (let turn=-90;turn<=90;turn+=5) for (const tilt of [-6,0,6]) {
      const value=specialStarAppearance(star.phase,turn,tilt);
      expect(value.opacity*starFinish.active).toBeLessThanOrEqual(.6);
      expect(value.opacity*starFinish.rest).toBeGreaterThan(0);
      expect(value.scale).toBeGreaterThanOrEqual(.94);expect(value.scale).toBeLessThanOrEqual(1.06);
      const next=specialStarAppearance(star.phase,turn+.001,tilt);
      expect(Math.abs(next.opacity-value.opacity)).toBeLessThan(.001);
      expect(Math.abs(next.scale-value.scale)).toBeLessThan(.001);
    }
  }
});
