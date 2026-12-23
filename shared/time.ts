const HOUR = 3_600_000;
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Indonesia tidak mengenal waktu musim panas, jadi selisih jam tetap sudah cukup. */
const shifted = (ms: number, offset: number) => new Date(ms + offset * HOUR);
const pad = (n: number) => String(n).padStart(2, '0');

export function zoneName(offset: number): string {
  return offset === 9 ? 'WIT' : offset === 8 ? 'WITA' : 'WIB';
}
export function formatTime(ms: number, offset: number): string {
  const d = shifted(ms, offset);
  return `${pad(d.getUTCHours())}.${pad(d.getUTCMinutes())}`;
}
export function formatDate(ms: number, offset: number): string {
  const d = shifted(ms, offset);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export function formatShort(ms: number, offset: number): string {
  const d = shifted(ms, offset);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!.slice(0, 3)}, ${formatTime(ms, offset)}`;
}
/** Nilai untuk `<input type="datetime-local">`. */
export function toLocalInput(ms: number, offset: number): string {
  return shifted(ms, offset).toISOString().slice(0, 16);
}
export function fromLocalInput(text: string, offset: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return null;
  const ms = Date.parse(`${text.slice(0, 16)}:00Z`);
  return Number.isNaN(ms) ? null : ms - offset * HOUR;
}
