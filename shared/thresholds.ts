import type { GateStatus } from './types.ts';

export const MINUTE = 60_000;

/** Jendela penghitungan laju scan. */
export const RATE_WINDOW_MIN = 5;
/** Antrean yang ada selama ini tanpa scan diterima dianggap berhenti. */
export const STALL_MIN = 3;
export const REPORT_FRESH_MIN = 3;
export const REPORT_STALE_MIN = 10;
/** Jarak dua laporan agar laju kedatangan bisa dihitung. */
export const REPORT_GAP_MIN = 1;
export const REPORT_GAP_MAX = 20;
/** Rentang data scan dan laporan yang dibutuhkan mesin. */
export const LOOKBACK_MIN = REPORT_STALE_MIN + REPORT_GAP_MAX;

export const WAIT_BUSY = 5;
export const WAIT_DENSE = 10;
export const WAIT_STUCK = 20;
export const BUSY_UTILIZATION = 0.85;

export const REJECT_WINDOW_MIN = 10;
export const REJECT_MIN_SCANS = 8;
export const REJECT_RATIO = 0.2;
export const SLOW_RATIO = 0.6;
export const MIN_SCANS_FOR_RATE = 3;
/** Setelah jumlah petugas berubah, laju diberi waktu selama ini untuk menyesuaikan. */
export const STAFF_SETTLE_MIN = 3;

/** Antrean harus habis dalam waktu ini setelah petugas ditambah. */
export const DRAIN_MIN = 10;
export const DONOR_MAX_UTILIZATION = 0.7;
export const MAX_STAFF_SUGGESTION = 4;

export const FORECAST_LEAD_MIN = 180;
export const FORECAST_MIN_PEOPLE = 10;
export const FORECAST_MIN_RATIO = 0.02;
export const FORECAST_SERIOUS_RATIO = 0.1;

export const CRITICAL_IMPACT = 3;
export const LATE_CRITICAL_MIN = 30;

export function waitStatus(waitMinutes: number): Exclude<GateStatus, 'closed'> {
  if (waitMinutes >= WAIT_STUCK) return 'stuck';
  if (waitMinutes >= WAIT_DENSE) return 'dense';
  if (waitMinutes >= WAIT_BUSY) return 'busy';
  return 'clear';
}
