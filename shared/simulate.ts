import { WAIT_DENSE, waitStatus } from './thresholds.ts';
import type { GateStatus } from './types.ts';

export type ArrivalPattern = 'even' | 'peak' | 'late';
export interface SimGate {
  code: string;
  staff: number;
  ratePerStaff: number;
  /** Porsi peserta yang memilih gate ini, relatif terhadap gate lain. */
  share: number;
}
export interface SimInput {
  expected: number;
  /** Lama gate dibuka sebelum acara mulai. */
  openMinutes: number;
  pattern: ArrivalPattern;
  gates: SimGate[];
}
export interface SimResult {
  points: { minute: number; total: number }[];
  gates: { code: string; maxQueue: number; maxWait: number | null; status: GateStatus }[];
  maxWait: number | null;
  lateCount: number;
  served: number;
  /** Menit saat antrean habis, dihitung dari gate dibuka. */
  clearedAt: number | null;
}

const MAX_MINUTES = 600;
const MAX_STAFF = 60;
const EMPTY = 1e-6;

/** Bobot kedatangan tiap menit, berjumlah 1. */
function arrivals(pattern: ArrivalPattern, minutes: number): number[] {
  const raw = Array.from({ length: minutes }, (_, i) => {
    const x = (i + 0.5) / minutes;
    if (pattern === 'peak') return 1 - Math.abs(2 * x - 1);
    if (pattern === 'late') return x * x;
    return 1;
  });
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((v) => v / sum);
}

export function simulate(input: SimInput): SimResult {
  const minutes = Math.max(1, Math.round(input.openMinutes));
  const weights = arrivals(input.pattern, minutes);
  const shareSum = input.gates.reduce((s, g) => s + g.share, 0);
  const state = input.gates.map((g) => ({
    capacity: g.staff * g.ratePerStaff,
    people: shareSum > 0 ? (input.expected * g.share) / shareSum : 0,
    queue: 0, maxQueue: 0,
  }));

  const points: SimResult['points'] = [];
  let served = 0;
  let lateCount = input.gates.length && shareSum > 0 ? 0 : input.expected;
  let clearedAt: number | null = null;
  for (let m = 0; m < MAX_MINUTES; m++) {
    let total = 0;
    for (const g of state) {
      g.queue += g.people * (weights[m] ?? 0);
      const out = Math.min(g.queue, g.capacity);
      g.queue -= out;
      served += out;
      g.maxQueue = Math.max(g.maxQueue, g.queue);
      total += g.queue;
    }
    points.push({ minute: m + 1, total });
    if (m + 1 === minutes && state.length && shareSum > 0) lateCount = Math.round(total);
    if (m + 1 >= minutes && total < EMPTY) {
      clearedAt = m + 1;
      break;
    }
    if (m + 1 >= minutes && state.every((g) => g.queue < EMPTY || g.capacity === 0)) break;
  }

  const gates = state.map((g, i) => {
    const maxWait = g.maxQueue < EMPTY ? 0 : g.capacity > 0 ? g.maxQueue / g.capacity : null;
    return { code: input.gates[i]!.code, maxQueue: Math.round(g.maxQueue), maxWait, status: maxWait === null ? 'stuck' as const : waitStatus(maxWait) };
  });
  const waits = gates.map((g) => g.maxWait);
  return {
    points, gates, lateCount, served, clearedAt,
    maxWait: waits.includes(null) ? null : Math.max(0, ...(waits as number[])),
  };
}

/** Petugas minimum tiap gate agar tunggu terlama di bawah ambang padat. */
export function recommendStaff(input: SimInput): number[] {
  const shareSum = input.gates.reduce((s, g) => s + g.share, 0) || 1;
  return input.gates.map((g) => {
    const alone = { ...input, expected: (input.expected * g.share) / shareSum };
    for (let staff = 1; staff < MAX_STAFF; staff++) {
      const { maxWait } = simulate({ ...alone, gates: [{ ...g, staff, share: 1 }] });
      if (maxWait !== null && maxWait < WAIT_DENSE) return staff;
    }
    return MAX_STAFF;
  });
}
