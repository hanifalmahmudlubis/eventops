import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  /** 0 berarti server tidak terjangkau. */
  status: number;
  fields: Record<string, string>;
  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}
export const SESSION_ENDED = 'eventops:sesi-berakhir';

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'Server tidak terjangkau. Periksa jaringan, lalu coba lagi.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null) as (T & { error?: string; fields?: Record<string, string> }) | null;
  if (res.ok && data !== null) return data;
  if (res.status === 401 && path !== '/login' && path !== '/me') window.dispatchEvent(new Event(SESSION_ENDED));
  throw new ApiError(res.ok ? 502 : res.status, data?.error ?? 'Server sedang bermasalah. Coba lagi sebentar.', data?.fields);
}

export interface Loaded<T> { data: T | null; error: ApiError | null; reload: () => Promise<void> }

/** Memuat data dari API, dan memuat ulang berkala bila `every` diisi. */
export function useApi<T>(path: string | null, every?: number): Loaded<T> {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: ApiError | null }>({ path, data: null, error: null });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    if (path === null) return;
    const ticket = ++latest.current;
    try {
      const data = await api<T>('GET', path);
      if (ticket === latest.current) setState({ path, data, error: null });
    } catch (error) {
      if (ticket === latest.current) setState((s) => ({ path, data: s.path === path ? s.data : null, error: error as ApiError }));
    }
  }, [path]);
  useEffect(() => {
    void reload();
    const timer = every ? setInterval(() => { if (!document.hidden) void reload(); }, every) : undefined;
    return () => {
      latest.current++;
      clearInterval(timer);
    };
  }, [reload, every]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}
