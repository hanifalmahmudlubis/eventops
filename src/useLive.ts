import { useEffect, useState } from 'react';
import type { LiveSnapshot } from '../shared/api.ts';

const RETRY_MS = 5_000;
/** Server mengirim potret tiap 5 detik. Bila diam selama ini, sambungan dianggap putus. */
const SILENT_MS = 15_000;

export function useLive(eventId: number) {
  const [data, setData] = useState<LiveSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout>;
    let silence: ReturnType<typeof setTimeout>;
    const alive = () => {
      setConnected(true);
      clearTimeout(silence);
      silence = setTimeout(() => { source.close(); lost(); }, SILENT_MS);
    };
    const lost = () => {
      setConnected(false);
      clearTimeout(retry);
      if (source.readyState === EventSource.CLOSED) retry = setTimeout(open, RETRY_MS);
    };
    const open = () => {
      source = new EventSource(`/api/events/${eventId}/stream`);
      source.onmessage = (e: MessageEvent<string>) => { setData(JSON.parse(e.data) as LiveSnapshot); alive(); };
      source.onerror = lost;
    };
    open();
    return () => { clearTimeout(retry); clearTimeout(silence); source.close(); };
  }, [eventId]);
  return { data, connected };
}
