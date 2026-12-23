import { z } from 'zod';

export class HttpError extends Error {
  status: number;
  fields: Record<string, string> | undefined;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}
export const notFound = (what: string) => new HttpError(404, `${what} tidak ditemukan.`);

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value ?? {});
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const issue of r.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
  throw new HttpError(400, 'Periksa lagi isian yang ditandai.', fields);
}

export const text = (max: number, required?: string) => {
  const base = z.string('Isian tidak valid.').trim().max(max, `Maksimal ${max} huruf.`);
  return required ? base.min(1, required) : base;
};
export const email = z.string('Isi alamat email.').trim().toLowerCase().max(200, 'Email terlalu panjang.').pipe(z.email('Tulis email yang benar, misalnya nama@contoh.id.'));
export const id = z.number('Pilih salah satu.').int().positive();
export const time = z.number('Isi tanggal dan jam.').int().min(0).max(8.64e15);
export const params = <K extends string>(req: { params: unknown }, ...keys: K[]): Record<K, number> => {
  const out = {} as Record<K, number>;
  for (const k of keys) {
    const n = Number((req.params as Record<string, string>)[k]);
    if (!Number.isSafeInteger(n) || n < 1) throw notFound('Halaman');
    out[k] = n;
  }
  return out;
};

/** Pembatas laju sederhana di memori. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private readonly max: number;
  private readonly windowMs: number;
  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }
  check(key: string, now: number): void {
    const recent = (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (recent.length >= this.max) throw new HttpError(429, 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.');
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.at(-1)! <= now - this.windowMs) this.hits.delete(k);
  }
  clear(key: string): void {
    this.hits.delete(key);
  }
}
