import { describe, expect, test } from 'vitest';
import { analyze, downstream, wouldCycle } from '../shared/engine.ts';
import type { EngineInput, EngineScan } from '../shared/types.ts';

const MIN = 60_000;
const NOW = 1_800_000_000_000;

/** `n` scan diterima, tersebar merata dari `fromMin` sampai `toMin` menit yang lalu. */
function scans(gateId: number, n: number, fromMin = 4.9, toMin = 0.1, result: EngineScan['result'] = 'accepted'): EngineScan[] {
  return Array.from({ length: n }, (_, i) => ({
    gateId,
    result,
    at: NOW - (fromMin - ((fromMin - toMin) * i) / Math.max(1, n - 1)) * MIN,
  }));
}

const gate = (id: number, staff = 1, extra = {}) => ({
  id, code: 'ABCDEF'[id - 1]!, name: `Gate ${id}`, isOpen: true, staff, ratePerStaff: 6, ...extra,
});
const report = (gateId: number, count: number, minAgo: number) => ({ gateId, count, at: NOW - minAgo * MIN });

function input(over: Partial<EngineInput> = {}): EngineInput {
  return {
    now: NOW,
    event: { startsAt: NOW + 60 * MIN, gatesOpenAt: NOW - 60 * MIN, endsAt: NOW + 300 * MIN, showRate: 1 },
    gates: [gate(1)], scans: [], reports: [], tickets: { active: 100, checkedIn: 0 },
    tasks: [], deps: [], vendors: [], ...over,
  };
}
const only = (i: EngineInput) => analyze(i).gates[0]!;

describe('laju dan kapasitas', () => {
  test('laju dihitung dari scan diterima dalam 5 menit', () => {
    const g = only(input({ scans: [...scans(1, 20), ...scans(1, 5, 4, 1, 'duplicate'), ...scans(1, 9, 12, 8)] }));
    expect(g.throughput).toBeCloseTo(4);
    expect(g.capacity).toBe(6);
  });
  test('jendela dipendekkan bila gate baru dibuka 2 menit', () => {
    const i = input({ scans: scans(1, 8, 1.9, 0.1) });
    i.event.gatesOpenAt = NOW - 2 * MIN;
    expect(only(i).throughput).toBeCloseTo(4);
  });
});

describe('perkiraan antrean', () => {
  test('tanpa laporan, antrean tidak diketahui dan keyakinan rendah', () => {
    const g = only(input());
    expect(g.queue).toBeNull();
    expect(g.confidence).toBe('low');
  });
  test('satu laporan dianggap tetap', () => {
    const g = only(input({ reports: [report(1, 18, 2)], scans: scans(1, 25) }));
    expect(g.queue).toBe(18);
    expect(g.confidence).toBe('high');
  });
  test('dua laporan memproyeksikan kedatangan', () => {
    // 4 menit: 10 -> 30 sambil meloloskan 8 = kedatangan 7/mnt; 2 menit berikutnya +14, lolos 6.
    const g = only(input({
      reports: [report(1, 10, 6), report(1, 30, 2)],
      scans: [...scans(1, 8, 5.9, 2.1), ...scans(1, 6, 1.9, 0.1)],
    }));
    expect(g.arrival).toBeCloseTo(7);
    expect(g.queue).toBe(38);
    expect(only(input({ reports: [report(1, 10, 7), report(1, 5, 5)] })).confidence).toBe('medium');
  });
  test('laporan lebih dari 10 menit tidak dipakai', () => {
    expect(only(input({ reports: [report(1, 80, 11)] })).queue).toBeNull();
  });
  test('tidak negatif dan tidak melebihi sisa peserta', () => {
    expect(only(input({ reports: [report(1, 90, 1)], tickets: { active: 100, checkedIn: 60 } })).queue).toBe(40);
    const drained = input({ reports: [report(1, 40, 8), report(1, 5, 4)], scans: [...scans(1, 35, 7.9, 4.1), ...scans(1, 20, 3.9, 0.1)] });
    expect(only(drained).queue).toBe(0);
  });
});

describe('status gate', () => {
  const withQueue = (count: number) => only(input({ reports: [report(1, count, 1)], scans: scans(1, 30), tickets: { active: 900, checkedIn: 0 } }));
  test.each([[12, 'clear'], [30, 'busy'], [60, 'dense'], [120, 'stuck']] as const)('antre %i pada laju 6/mnt = %s', (count, status) => {
    expect(withQueue(count).status).toBe(status);
  });
  test('laju mendekati kapasitas tanpa laporan = ramai', () => {
    expect(only(input({ scans: scans(1, 26) })).status).toBe('busy');
  });
  test('gate sepi tanpa scan tetap lancar', () => {
    expect(only(input()).status).toBe('clear');
  });
  test('antrean baru dilaporkan setelah masa sepi belum dianggap macet', () => {
    expect(only(input({ reports: [report(1, 5, 0.5)] })).status).toBe('clear');
  });
  test('antre 4 menit tanpa scan = macet', () => {
    const a = analyze(input({ reports: [report(1, 5, 4), report(1, 9, 1)] }));
    expect(a.gates[0]!.status).toBe('stuck');
    expect(a.bottlenecks[0]!.cause).toContain('tidak ada scan');
  });
  test('sebelum gate dibuka, tidak ada scan bukan berarti macet', () => {
    const i = input({ reports: [report(1, 5, 4), report(1, 9, 1)] });
    i.event.gatesOpenAt = NOW + 10 * MIN;
    expect(only(i).status).toBe('clear');
  });
  test('gate tutup tidak menjadi bottleneck', () => {
    const a = analyze(input({ gates: [gate(1, 0, { isOpen: false })], reports: [report(1, 50, 1)] }));
    expect(a.gates[0]!.status).toBe('closed');
    expect(a.bottlenecks.filter((b) => b.kind === 'gate')).toEqual([]);
  });
});

describe('penyebab dan saran', () => {
  const big = { active: 2000, checkedIn: 1900 };
  test('tanpa petugas', () => {
    const a = analyze(input({ gates: [gate(1, 0)], reports: [report(1, 8, 1)] }));
    expect(a.bottlenecks[0]).toMatchObject({ kind: 'gate', severity: 'critical' });
    expect(a.bottlenecks[0]!.cause).toContain('Tidak ada petugas');
  });
  test('banyak penolakan menyebut alasan terbanyak, walau gate lancar', () => {
    const a = analyze(input({ scans: [...scans(1, 7), ...scans(1, 3, 4, 1, 'unpaid')] }));
    expect(a.bottlenecks[0]).toMatchObject({ kind: 'gate', severity: 'warning' });
    expect(a.bottlenecks[0]!.cause).toContain('belum lunas');
  });
  test('layanan lambat', () => {
    const a = analyze(input({ reports: [report(1, 30, 4), report(1, 30, 1)], scans: scans(1, 10), tickets: big }));
    expect(a.bottlenecks[0]!.cause).toContain('lebih lambat');
  });
  test('kurang petugas menyarankan pindah dari gate lancar', () => {
    const a = analyze(input({
      gates: [gate(1, 1), gate(2, 3)], tickets: big,
      reports: [report(1, 60, 1)], scans: [...scans(1, 28), ...scans(2, 10)],
    }));
    expect(a.bottlenecks[0]!.action).toEqual({ type: 'move_staff', fromGateId: 2, toGateId: 1, count: 1 });
    expect(a.bottlenecks[0]!.advice).toContain('Pindahkan 1 petugas dari Gate B');
  });
  test('penyumbang tidak dipakai dua kali melebihi kemampuannya', () => {
    const a = analyze(input({
      gates: [gate(1, 1), gate(2, 1), gate(3, 2)], tickets: big,
      reports: [report(1, 90, 1), report(2, 70, 1)], scans: [...scans(1, 28), ...scans(2, 28), ...scans(3, 5)],
    }));
    const moves = a.bottlenecks.filter((b) => b.action);
    expect(moves).toHaveLength(1);
    expect(moves[0]!.action!.toGateId).toBe(1);
  });
  test('tanpa penyumbang, arahkan peserta ke gate terpendek', () => {
    const a = analyze(input({
      gates: [gate(1, 1), gate(2, 1)], tickets: big,
      reports: [report(1, 60, 1)], scans: [...scans(1, 28), ...scans(2, 5)],
    }));
    expect(a.bottlenecks[0]!.action).toBeUndefined();
    expect(a.bottlenecks[0]!.advice).toContain('Arahkan peserta ke Gate B');
  });
});

describe('petugas baru berubah', () => {
  const moved = (minAgo: number, recent: EngineScan[]) => analyze(input({
    gates: [gate(1, 3, { staffChangedAt: NOW - minAgo * MIN })], tickets: { active: 2000, checkedIn: 1700 },
    reports: [report(1, 84, 0.5)], scans: recent,
  }));
  test('perubahan yang baru saja terjadi memakai kapasitas baru, bukan laju lama', () => {
    const a = moved(0.2, scans(1, 20));
    expect(a.gates[0]!.waitMinutes).toBeCloseTo(84 / 18);
    expect(a.gates[0]!.status).toBe('clear');
  });
  test('laju hanya dihitung sejak perubahan', () => {
    const a = moved(2, [...scans(1, 12, 4.9, 2.1), ...scans(1, 32, 1.9, 0.1)]);
    expect(a.gates[0]!.throughput).toBeCloseTo(16);
  });
  test('gate yang baru diisi petugas belum dianggap berhenti', () => {
    const reports = [report(1, 30, 6), report(1, 30, 1)];
    const at = (minAgo: number) => only(input({ gates: [gate(1, 2, { staffChangedAt: NOW - minAgo * MIN })], reports }));
    expect(at(1).status).not.toBe('stuck');
    expect(at(4).status).toBe('stuck');
  });
  test('laju yang belum naik dalam 3 menit tidak langsung disebut lambat', () => {
    const b = moved(2, scans(1, 6, 1.9, 0.1)).bottlenecks[0]!;
    expect(b.cause).toContain('baru berubah');
    expect(b.action).toBeUndefined();
    expect(moved(6, scans(1, 15)).bottlenecks[0]!.cause).toContain('lebih lambat');
  });
});

describe('prakiraan masuk', () => {
  test('memperingatkan bila kapasitas tidak cukup sampai acara mulai', () => {
    const a = analyze(input({ tickets: { active: 500, checkedIn: 0 } }));
    expect(a.forecast.lateCount).toBe(140);
    expect(a.bottlenecks.find((b) => b.kind === 'forecast')!.title).toContain('140');
  });
  test('tidak memperingatkan lebih dari 3 jam sebelum acara', () => {
    const i = input({ tickets: { active: 5000, checkedIn: 0 } });
    i.event.startsAt = NOW + 200 * MIN;
    expect(analyze(i).bottlenecks).toEqual([]);
  });
  test('memakai tingkat hadir', () => {
    const i = input({ tickets: { active: 100, checkedIn: 20 } });
    i.event.showRate = 0.85;
    expect(analyze(i).forecast.remaining).toBe(65);
  });
});

describe('tugas dan vendor', () => {
  const task = (id: number, over = {}) => ({ id, title: `Tugas ${id}`, status: 'todo' as const, dueAt: null, vendorId: null, assignee: null, ...over });
  test('dampak dihitung berantai dan hanya akar masalah yang tampil', () => {
    const a = analyze(input({
      tasks: [task(1, { dueAt: NOW - 10 * MIN }), task(2, { dueAt: NOW - 5 * MIN }), task(3), task(4), task(5, { status: 'done' })],
      deps: [{ taskId: 2, dependsOnId: 1 }, { taskId: 3, dependsOnId: 2 }, { taskId: 4, dependsOnId: 3 }, { taskId: 5, dependsOnId: 1 }],
    }));
    expect(a.bottlenecks.map((b) => b.key)).toEqual(['task:1']);
    expect(a.bottlenecks[0]).toMatchObject({ severity: 'critical', impact: 3 });
  });
  test('vendor telat membawa tugas yang tertahan', () => {
    const a = analyze(input({
      vendors: [{ id: 7, name: 'Sound', status: 'confirmed', arriveAt: NOW - 25 * MIN }, { id: 8, name: 'Tenda', status: 'arrived', arriveAt: NOW - 90 * MIN }],
      tasks: [task(1, { vendorId: 7, dueAt: NOW - MIN }), task(2)], deps: [{ taskId: 2, dependsOnId: 1 }],
    }));
    expect(a.bottlenecks.map((b) => b.key)).toEqual(['vendor:7']);
    expect(a.bottlenecks[0]).toMatchObject({ severity: 'serious', impact: 2 });
  });
  test('downstream dan wouldCycle aman terhadap lingkaran', () => {
    const deps = [{ taskId: 2, dependsOnId: 1 }, { taskId: 3, dependsOnId: 2 }];
    expect([...downstream(deps, 1)].sort()).toEqual([2, 3]);
    expect(wouldCycle(deps, 1, 3)).toBe(true);
    expect(wouldCycle(deps, 1, 1)).toBe(true);
    expect(wouldCycle(deps, 3, 1)).toBe(false);
    expect([...downstream([...deps, { taskId: 1, dependsOnId: 3 }], 1)].sort()).toEqual([2, 3]);
  });
});

test('acara kosong tidak menghasilkan angka rusak', () => {
  const a = analyze(input({ gates: [], tickets: { active: 0, checkedIn: 0 } }));
  expect(a.bottlenecks).toEqual([]);
  expect(JSON.stringify(a)).not.toMatch(/NaN|Infinity/);
  expect(a.forecast).toMatchObject({ remaining: 0, capacityPerMin: 0, lateCount: 0 });
});

test('tiket ada tetapi belum ada gate: semua dianggap terlambat, bukan galat', () => {
  const a = analyze(input({ gates: [], tickets: { active: 50, checkedIn: 0 } }));
  expect(a.forecast).toMatchObject({ lateCount: 50, clearsAt: null });
});

test('diurutkan dari yang paling parah', () => {
  const a = analyze(input({
    gates: [gate(1, 1), gate(2, 0)], reports: [report(1, 32, 1), report(2, 9, 1)], scans: scans(1, 28), tickets: { active: 200, checkedIn: 150 },
  }));
  expect(a.bottlenecks.map((b) => b.severity)).toEqual(['critical', 'warning']);
});
