/** Base32 Crockford: tanpa I, L, O, U supaya tidak tertukar saat dibaca atau diketik. */
export const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Menerima kode dengan huruf kecil, spasi, tanpa strip, atau berupa alamat halaman tiket. */
export function normalizeCode(raw: string): string | null {
  const fromUrl = /\/t\/([^/?#]+)/i.exec(raw)?.[1];
  const compact = (fromUrl ?? raw).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (compact.length !== 10 || [...compact].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return `${compact.slice(0, 5)}-${compact.slice(5)}`;
}
