import { expect, it } from 'vitest';
import { remainingPackMinutes, formatPackCountdown } from './packCountdown';
const start='2026-11-25T12:00:00Z', next='2026-11-26T00:00:00Z';
it('counts a full 12 hours from server time, preserving the next deadline',()=>{
 expect(remainingPackMinutes(next,start,0)).toBe(720);
 expect(remainingPackMinutes(next,start,3600_000)).toBe(660);
 expect(formatPackCountdown(717)).toBe('Próximo sobre en 11 h 57 min');
 expect(formatPackCountdown(35)).toBe('Próximo sobre en 35 min');
});
it('rounds up before expiry and never shows negative time',()=>{
 expect(remainingPackMinutes(next,start,43200_000-1)).toBe(1);
 expect(remainingPackMinutes(next,start,43200_000)).toBe(0);
 expect(remainingPackMinutes(next,start,43200_000*7)).toBe(0);
 expect(remainingPackMinutes('invalid',start,0)).toBeNull();
});
