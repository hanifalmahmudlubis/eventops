import type { Payment, Priority } from '../shared/api.ts';
import type { Duty, EventStatus, GateStatus, Role, ScanResult, Severity, TaskStatus, VendorStatus } from '../shared/types.ts';

export type Tone = GateStatus;

export const ROLE: Record<Role, string> = { admin: 'Admin', coordinator: 'Koordinator', gate: 'Petugas gate', crew: 'Panitia' };
export const EVENT_STATUS: Record<EventStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draf', tone: 'closed' }, open: { label: 'Dibuka', tone: 'clear' }, closed: { label: 'Pendaftaran ditutup', tone: 'busy' }, finished: { label: 'Selesai', tone: 'closed' },
};
export const GATE_STATUS: Record<GateStatus, string> = { clear: 'Lancar', busy: 'Ramai', dense: 'Padat', stuck: 'Macet', closed: 'Tutup' };
export const SEVERITY: Record<Severity, { label: string; tone: Tone }> = {
  critical: { label: 'Kritis', tone: 'stuck' }, serious: { label: 'Mendesak', tone: 'dense' }, warning: { label: 'Perhatikan', tone: 'busy' },
};
export const TASK_STATUS: Record<TaskStatus, string> = { todo: 'Belum mulai', doing: 'Dikerjakan', blocked: 'Terhambat', done: 'Selesai' };
export const PRIORITY: Record<Priority, string> = { low: 'Rendah', normal: 'Biasa', high: 'Tinggi' };
export const VENDOR_STATUS: Record<VendorStatus, string> = { contacted: 'Dihubungi', confirmed: 'Dikonfirmasi', arrived: 'Sudah tiba', done: 'Selesai', cancelled: 'Batal' };
export const DUTY: Record<Duty, string> = { off: 'Belum datang', on: 'Bertugas', break: 'Istirahat', done: 'Selesai' };
export const PAYMENT: Record<Payment, { label: string; tone: Tone }> = {
  free: { label: 'Gratis', tone: 'closed' }, pending: { label: 'Belum lunas', tone: 'busy' }, paid: { label: 'Lunas', tone: 'clear' },
};
export const SCAN: Record<ScanResult, { label: string; tone: Tone; advice: string }> = {
  accepted: { label: 'Silakan masuk', tone: 'clear', advice: '' },
  duplicate: { label: 'Sudah dipakai', tone: 'stuck', advice: 'Arahkan ke meja bantuan.' },
  unpaid: { label: 'Belum lunas', tone: 'busy', advice: 'Arahkan ke meja bantuan untuk pembayaran.' },
  cancelled: { label: 'Tiket dibatalkan', tone: 'stuck', advice: 'Arahkan ke meja bantuan.' },
  wrong_event: { label: 'Tiket acara lain', tone: 'stuck', advice: 'Minta peserta membuka tiket acara ini.' },
  unknown: { label: 'Kode tidak dikenal', tone: 'stuck', advice: 'Pindai ulang atau ketik kodenya.' },
};

const id = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
export const num = (n: number) => id.format(n);
export const rupiah = (n: number) => (n === 0 ? 'Gratis' : `Rp${id.format(n)}`);
