import { describe, expect, it } from 'vitest';
import { MOBILE_SPARKS, mobileSparkLayout } from './mobileSpecialReveal';

describe('mobile celebration composition', () => {
  it.each([360, 390, 430])('keeps every trajectory inside a %ipx viewport', width => {
    for (const height of [560, 640, 844, 932]) {
      const cardWidth = Math.min(310, width - 32, (height * .88 - 36) * .75);
      const card = { left: (width - cardWidth) / 2, top: (height - cardWidth / .75) / 2, width: cardWidth, height: cardWidth / .75 };
      const layout = mobileSparkLayout(width, height, card);
      expect(layout).toHaveLength(56);
      expect(mobileSparkLayout(width, height, card)).toEqual(layout);
      layout.forEach((p, i) => {
        const radius = MOBILE_SPARKS[i].size * .575;
        for (const point of Object.values(p)) {
          expect(point.x - radius).toBeGreaterThanOrEqual(0);
          expect(point.x + radius).toBeLessThanOrEqual(width);
          expect(point.y - radius).toBeGreaterThanOrEqual(0);
          expect(point.y + radius).toBeLessThanOrEqual(height);
        }
        // Most stars hug the perimeter, not the illustration or far outside it.
        if (i < 36) {
          const { x, y } = p.target;
          const distance = Math.min(Math.abs(x - card.left), Math.abs(x - card.left - card.width), Math.abs(y - card.top), Math.abs(y - card.top - card.height));
          expect(distance).toBeLessThanOrEqual(24.001);
          expect(x <= card.left || x >= card.left + card.width || y <= card.top || y >= card.top + card.height).toBe(true);
        }
      });
    }
  });
});
