import { expect, test } from 'vitest';
import { formatDate, formatTime, fromLocalInput, toLocalInput, zoneName } from '../shared/time.ts';

const UTC = Date.UTC(2026, 11, 31, 17, 30);

test('jam mengikuti zona waktu acara, bukan perangkat', () => {
  expect(formatTime(UTC, 7)).toBe('00.30');
  expect(formatTime(UTC, 9)).toBe('02.30');
  expect(formatDate(UTC, 7)).toBe('Jumat, 1 Januari 2027');
  expect(zoneName(8)).toBe('WITA');
});
test('isian formulir bolak-balik tanpa bergeser', () => {
  expect(toLocalInput(UTC, 7)).toBe('2027-01-01T00:30');
  expect(fromLocalInput('2027-01-01T00:30', 7)).toBe(UTC);
});
test('isian kosong atau rusak menjadi null', () => {
  expect(fromLocalInput('', 7)).toBeNull();
  expect(fromLocalInput('besok', 7)).toBeNull();
});
