import { expect, it } from 'vitest';
import { isActivityToday } from './adminActivityDate';

it('compares calendar days in Chile, including UTC dates that cross local midnight', () => {
  const now = new Date('2026-12-26T04:43:00Z');
  expect(isActivityToday('2026-12-26T03:14:00Z', now)).toBe(true);
  expect(isActivityToday('2026-12-26T02:59:00Z', now)).toBe(false);
  expect(isActivityToday('2026-12-25T04:55:00Z', now)).toBe(false);
  expect(isActivityToday('invalid', now)).toBe(false);
});

it('stops highlighting a visit after the Chilean day changes', () => {
  expect(isActivityToday('2026-12-26T04:43:00Z', new Date('2026-12-27T03:00:00Z'))).toBe(false);
});
