import { describe, expect, test } from 'vitest';
import { recommendStaff, simulate, type SimInput } from '../shared/simulate.ts';

const base: SimInput = {
  expected: 600, openMinutes: 60, pattern: 'even',
  gates: [{ code: 'A', staff: 1, ratePerStaff: 6, share: 1 }, { code: 'B', staff: 1, ratePerStaff: 6, share: 1 }],
};

describe('simulasi', () => {
  test.each(['even', 'peak', 'late'] as const)('semua peserta akhirnya masuk (%s)', (pattern) => {
    const r = simulate({ ...base, pattern });
    expect(r.served).toBeCloseTo(600);
    expect(r.points.at(-1)!.total).toBeCloseTo(0);
  });
  test('kapasitas cukup berarti tanpa antrean', () => {
    expect(simulate(base).maxWait).toBeLessThan(1);
    expect(simulate(base).lateCount).toBe(0);
  });
  test('datang menumpuk di akhir membuat antrean dan keterlambatan', () => {
    const r = simulate({ ...base, pattern: 'late' });
    expect(r.maxWait).toBeGreaterThan(5);
    expect(r.lateCount).toBeGreaterThan(50);
  });
  test('porsi peserta menentukan beban gate', () => {
    const r = simulate({ ...base, gates: [{ ...base.gates[0]!, share: 3 }, base.gates[1]!] });
    expect(r.gates[0]!.maxWait).toBeGreaterThan(10);
    expect(r.gates[1]!.maxWait).toBeLessThan(1);
  });
  test('gate tanpa petugas tidak membuat perhitungan tanpa akhir', () => {
    const r = simulate({ ...base, gates: [{ ...base.gates[0]!, staff: 0 }] });
    expect(r.clearedAt).toBeNull();
    expect(r.gates[0]!.maxWait).toBeNull();
    expect(r.lateCount).toBe(600);
  });
  test('tanpa gate atau peserta tetap aman', () => {
    expect(simulate({ ...base, gates: [] }).lateCount).toBe(600);
    expect(simulate({ ...base, expected: 0 }).maxWait).toBe(0);
  });
});

test('saran petugas adalah jumlah terkecil yang menahan tunggu di bawah 10 menit', () => {
  const heavy = { ...base, expected: 3000, pattern: 'peak' as const };
  const staff = recommendStaff(heavy);
  const run = (d: number) => simulate({ ...heavy, gates: heavy.gates.map((g, i) => ({ ...g, staff: staff[i]! - d })) });
  expect(run(0).maxWait).toBeLessThan(10);
  expect(run(1).maxWait).toBeGreaterThanOrEqual(10);
});
