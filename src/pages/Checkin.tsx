import { CloudOff, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScanReply } from '../../shared/api.ts';
import { formatTime } from '../../shared/time.ts';
import { api } from '../api.ts';
import { Scanner } from '../components/Scanner.tsx';
import { SCAN, num, type Tone } from '../labels.ts';
import { ScanQueue, type ScanItem } from '../scanQueue.ts';
import { Empty, TONE_ICON, Tag, useAct, useTitle } from '../ui.tsx';
import { useEvent } from './EventShell.tsx';

const RETRY_MS = 8_000;

function describe(item: ScanItem, offset: number): { tone: Tone; title: string; detail: string } {
  if (item.state === 'pending') return { tone: 'busy', title: 'Belum diverifikasi', detail: 'Jaringan putus. Scan tersimpan dan dikirim otomatis nanti.' };
  if (item.state === 'repeat') return { tone: 'stuck', title: 'Sudah dipindai', detail: 'Tiket ini baru saja dipindai di perangkat ini dan belum diverifikasi.' };
  if (item.state === 'failed' || !item.reply) return { tone: 'stuck', title: 'Tidak tercatat', detail: item.error ?? 'Pindai ulang tiketnya.' };
  const r = item.reply;
  const { label, tone, advice } = SCAN[r.result];
  const who = r.holderName ? `${r.holderName}, ${r.typeName}. ` : '';
  const used = r.result === 'duplicate' && r.checkedInAt ? `Masuk pukul ${formatTime(r.checkedInAt, offset)} di Gate ${r.checkedInGate}. ` : '';
  return { tone, title: label, detail: `${who}${used}${advice}`.trim() };
}

export default function Checkin() {
  const { event, reload } = useEvent();
  useTitle(`Check-in ${event.name}`);
  const act = useAct();
  const gateKey = `eventops:gate:${event.id}`;
  const open = event.gates.filter((g) => g.isOpen);
  const [picked, setPicked] = useState(() => Number(localStorage.getItem(gateKey)) || event.me?.gateId || 0);
  const gate = open.find((g) => g.id === picked) ?? open[0];
  const [manual, setManual] = useState('');
  const [latest, setLatest] = useState<ScanItem | null>(null);
  const [, redraw] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const queue = useRef<ScanQueue>(null);
  queue.current ??= new ScanQueue({
    key: `eventops:scan:${event.id}`, storage: localStorage, onChange: () => redraw((n) => n + 1),
    send: (p) => api<ScanReply>('POST', `/events/${event.id}/scan`, p),
  });
  const q = queue.current;

  useEffect(() => {
    const flush = () => { if (q.pending) void q.flush(); };
    flush();
    const timer = setInterval(flush, RETRY_MS);
    window.addEventListener('online', flush);
    return () => { clearInterval(timer); window.removeEventListener('online', flush); };
  }, [q]);

  const scan = useCallback(async (code: string) => {
    if (!gate || !code.trim()) return;
    const item = await q.submit(code, gate.id);
    setLatest(item);
    navigator.vibrate?.(item.reply?.result === 'accepted' ? 60 : [80, 60, 80]);
  }, [q, gate]);

  if (event.status !== 'open' && event.status !== 'closed') return <div className="panel"><Empty title="Check-in belum bisa dimulai">Check-in berjalan saat status acara Dibuka atau Pendaftaran ditutup.</Empty></div>;
  if (!gate) return <div className="panel"><Empty title="Tidak ada gate yang dibuka">Minta koordinator membuka gate di Pengaturan.</Empty></div>;

  // Hasil scan yang tadinya tertunda ikut berubah setelah terkirim.
  const shown = latest && (q.items.find((i) => i.clientId === latest.clientId) ?? latest);
  const verdict = shown ? describe(shown, event.utcOffset) : { tone: 'closed' as Tone, title: 'Siap memindai', detail: 'Arahkan kamera ke QR, atau ketik kode tiketnya.' };
  const Icon = TONE_ICON[verdict.tone];
  const me = event.me;
  const setDuty = (duty: 'on' | 'break') => act(async () => {
    await api('PATCH', `/events/${event.id}/members/${me!.id}`, { duty, gateId: gate.id });
    await reload();
  }, duty === 'on' ? `Kamu bertugas di Gate ${gate.code}.` : 'Kamu sedang istirahat.');

  return (
    <div className="stack">
      <div className="row between">
        <h1>Check-in Gate {gate.code}</h1>
        {me && (me.duty === 'on' && me.gateId === gate.id
          ? <button className="btn" onClick={() => void setDuty('break')}>Istirahat</button>
          : <button className="btn primary" onClick={() => void setDuty('on')}>Mulai bertugas di Gate {gate.code}</button>)}
      </div>
      <div className="row" role="group" aria-label="Pilih gate">{open.map((g) => (
        <button key={g.id} className="btn" aria-pressed={g.id === gate.id} onClick={() => { setPicked(g.id); localStorage.setItem(gateKey, String(g.id)); }}>Gate {g.code}<span className="muted small">{g.name}</span></button>
      ))}</div>
      {q.pending > 0 && <div className="notice warn row between"><span className="row"><CloudOff size={18} aria-hidden />{q.pending} scan belum terkirim. Jangan tutup halaman ini.</span><button className="btn" onClick={() => void q.flush()}><RefreshCw size={16} aria-hidden />Kirim sekarang</button></div>}
      <div className="checkin">
        <div className="stack">
          <div className="verdict" data-tone={verdict.tone} role="status" aria-atomic><Icon aria-hidden /><div><strong>{verdict.title}</strong>{verdict.detail}</div></div>
          <Scanner onCode={(c) => void scan(c)} />
          <form className="row" onSubmit={(e) => { e.preventDefault(); void scan(manual); setManual(''); input.current?.focus(); }}>
            <label className="sr" htmlFor="kode">Kode tiket</label>
            <input id="kode" ref={input} className="code" style={{ flex: 1, minHeight: 52, minWidth: 160, width: 'auto' }} placeholder="Kode tiket" value={manual} onChange={(e) => setManual(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            <button className="btn primary big" disabled={!manual.trim()}>Periksa</button>
          </form>
        </div>
        <div className="stack">
          <QueueCounter key={gate.id} gateId={gate.id} code={gate.code} />
          <section className="panel" aria-labelledby="judul-riwayat">
            <header><h2 id="judul-riwayat">Scan di perangkat ini</h2></header>
            {q.items.length === 0 && <p className="pad muted">Belum ada scan.</p>}
            <ul>{q.items.slice(0, 8).map((i) => {
              const d = describe(i, event.utcOffset);
              return <li key={i.clientId} className="row between" style={{ padding: '8px 16px', borderBottom: '1px solid var(--line)' }}><span>{i.reply?.holderName ?? <span className="code">{i.code}</span>}</span><Tag tone={d.tone}>{d.title}</Tag></li>;
            })}</ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function QueueCounter({ gateId, code }: { gateId: number; code: string }) {
  const { event } = useEvent();
  const act = useAct();
  const [count, setCount] = useState(0);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const report = (n: number) => act(async () => {
    await api('POST', `/events/${event.id}/queue`, { gateId, count: n });
    setCount(n);
    setSentAt(Date.now());
  }, n === 0 ? `Gate ${code} dilaporkan kosong.` : `Antrean ${num(n)} orang dilaporkan.`);
  const step = (n: number) => setCount((c) => Math.min(5000, Math.max(0, c + n)));
  return (
    <section className="panel" aria-labelledby="judul-antre">
      <header><h2 id="judul-antre">Orang yang antre</h2><span className="muted small">{sentAt ? `Dilaporkan ${formatTime(sentAt, event.utcOffset)}` : 'Hitung kasar sudah cukup'}</span></header>
      <div className="pad stack">
        <output className="queue-count num" aria-live="polite" aria-label={`${count} orang`}>{num(count)}</output>
        <div className="queue-pad">{[-5, 5, 10, 25].map((n) => <button key={n} className="btn" onClick={() => step(n)} aria-label={`${n > 0 ? 'Tambah' : 'Kurangi'} ${Math.abs(n)}`}>{n > 0 ? `+${n}` : `−${-n}`}</button>)}</div>
        <div className="row"><button className="btn primary big" style={{ flex: 1 }} onClick={() => void report(count)}>Laporkan antrean</button><button className="btn big" onClick={() => void report(0)}>Kosong</button></div>
      </div>
    </section>
  );
}
