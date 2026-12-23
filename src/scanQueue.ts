import type { ScanReply } from '../shared/api.ts';
import { normalizeCode } from '../shared/code.ts';
import { ApiError } from './api.ts';

export interface ScanPayload { code: string; gateId: number; clientId: string; ageMs: number }
export interface ScanItem {
  clientId: string;
  code: string;
  gateId: number;
  at: number;
  state: 'pending' | 'done' | 'failed' | 'repeat';
  reply?: ScanReply;
  error?: string;
}
interface Options {
  key: string;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  send: (payload: ScanPayload) => Promise<ScanReply>;
  now?: () => number;
  onChange?: () => void;
}

const HISTORY = 20;
const MAX_AGE_MS = 12 * 3_600_000;
/** Kegagalan sementara: scan disimpan dan dikirim lagi nanti. */
const isTemporary = (e: unknown) => !(e instanceof ApiError) || e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500;

/** `crypto.randomUUID` tidak tersedia di HTTP biasa, padahal ketik kode harus tetap jalan di sana. */
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Scan yang belum sampai ke server tetap tersimpan di perangkat. Item terbaru di depan. */
export class ScanQueue {
  items: ScanItem[];
  private readonly options: Options;
  private readonly now: () => number;
  private flushing = false;

  constructor(options: Options) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.items = this.load();
  }

  get pending(): number {
    return this.items.filter((i) => i.state === 'pending').length;
  }

  async submit(raw: string, gateId: number): Promise<ScanItem> {
    const code = normalizeCode(raw) ?? raw.trim();
    const item: ScanItem = { clientId: uuid(), code, gateId, at: this.now(), state: 'pending' };
    if (this.items.some((i) => i.state === 'pending' && i.code === code)) return { ...item, state: 'repeat' };
    this.items = [item, ...this.items];
    this.save();
    await this.deliver(item);
    return this.items.find((i) => i.clientId === item.clientId) ?? item;
  }

  async flush(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    try {
      for (const item of this.items.filter((i) => i.state === 'pending').reverse()) if (!await this.deliver(item)) break;
    } finally {
      this.flushing = false;
    }
  }

  private async deliver(item: ScanItem): Promise<boolean> {
    const { clientId, code, gateId, at } = item;
    try {
      const reply = await this.options.send({ clientId, code, gateId, ageMs: Math.min(MAX_AGE_MS, Math.max(0, this.now() - at)) });
      this.replace({ ...item, state: 'done', reply });
      return true;
    } catch (e) {
      if (isTemporary(e)) return false;
      this.replace({ ...item, state: 'failed', error: (e as Error).message });
      return true;
    }
  }
  private replace(item: ScanItem): void {
    this.items = this.items.map((i) => (i.clientId === item.clientId ? item : i));
    this.save();
  }
  private save(): void {
    let kept = 0;
    this.items = this.items.filter((i) => i.state === 'pending' || kept++ < HISTORY);
    try {
      this.options.storage.setItem(this.options.key, JSON.stringify(this.items));
    } catch {
      // Penyimpanan penuh atau diblokir: antrean tetap hidup selama halaman terbuka.
    }
    this.options.onChange?.();
  }
  private load(): ScanItem[] {
    try {
      const saved = JSON.parse(this.options.storage.getItem(this.options.key) ?? '[]') as unknown;
      return Array.isArray(saved) ? saved as ScanItem[] : [];
    } catch {
      return [];
    }
  }
}
