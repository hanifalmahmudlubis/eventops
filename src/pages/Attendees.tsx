import { Download, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { TicketRow } from '../../shared/api.ts';
import { formatTime } from '../../shared/time.ts';
import { api, useApi } from '../api.ts';
import { PAYMENT, num } from '../labels.ts';
import { Empty, Loading, Tag, useAct, useTitle } from '../ui.tsx';
import { useEvent } from './EventShell.tsx';

const FILTERS = [['all', 'Semua'], ['out', 'Belum masuk'], ['in', 'Sudah masuk'], ['pending', 'Belum lunas'], ['cancelled', 'Dibatalkan']] as const;

export default function Attendees() {
  const { event } = useEvent();
  useTitle(`Peserta ${event.name}`);
  const act = useAct();
  const [text, setText] = useState('');
  const [query, setQuery] = useState({ q: '', filter: 'all', page: 1 });
  useEffect(() => {
    const timer = setTimeout(() => setQuery((s) => (s.q === text ? s : { ...s, q: text, page: 1 })), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const { data, error, reload } = useApi<{ items: TicketRow[]; total: number; pageSize: number }>(
    `/events/${event.id}/tickets?${new URLSearchParams({ q: query.q, filter: query.filter, page: String(query.page) })}`);
  const [shown, setShown] = useState(data);
  useEffect(() => { if (data) setShown(data); }, [data]);
  const pages = shown ? Math.max(1, Math.ceil(shown.total / shown.pageSize)) : 1;
  const change = (t: TicketRow, body: object, done: string) => act(async () => { await api('PATCH', `/events/${event.id}/tickets/${t.id}`, body); await reload(); }, done);

  return (
    <div className="stack">
      <div className="row between"><h1>Peserta</h1><a className="btn" href={`/api/events/${event.id}/tickets.csv`} download><Download size={18} aria-hidden />Unduh CSV</a></div>
      <div className="row">
        <label className="row" style={{ flex: '1 1 260px' }}><Search size={18} aria-hidden /><span className="sr">Cari peserta</span><input type="search" style={{ flex: 1, width: 'auto' }} placeholder="Cari nama, email, atau kode" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label><span className="sr">Tampilkan</span><select value={query.filter} onChange={(e) => setQuery((s) => ({ ...s, filter: e.target.value, page: 1 }))}>{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div className="panel">
        {!shown || (error && !data) ? <Loading error={error} retry={() => void reload()} /> : shown.total === 0 ? (
          <Empty title={query.q || query.filter !== 'all' ? 'Tidak ada yang cocok' : 'Belum ada peserta'}>{query.q || query.filter !== 'all' ? 'Coba kata kunci atau saringan lain.' : `Bagikan alamat pendaftaran: ${location.origin}/e/${event.slug}`}</Empty>
        ) : (
          <div className="scroll"><table>
            <thead><tr><th>Peserta</th><th>Kode</th><th>Tiket</th><th>Pembayaran</th><th>Gate</th><th>Masuk</th><th><span className="sr">Aksi</span></th></tr></thead>
            <tbody>{shown.items.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.holderName}</strong><div className="muted small">{t.email}</div></td>
                <td className="code">{t.code}</td><td>{t.typeName}</td>
                <td>{t.status === 'cancelled' ? <Tag tone="stuck">Dibatalkan</Tag> : <Tag tone={PAYMENT[t.payment].tone} icon={t.payment !== 'free'}>{PAYMENT[t.payment].label}</Tag>}</td>
                <td>{t.gateCode ?? '-'}</td><td className="num">{t.checkedInAt ? formatTime(t.checkedInAt, event.utcOffset) : 'Belum'}</td>
                <td><div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                  {t.status === 'active' && t.payment === 'pending' && <button className="btn" onClick={() => void change(t, { payment: 'paid' }, `Tiket ${t.holderName} ditandai lunas.`)}>Tandai lunas</button>}
                  {t.status === 'active' && t.checkedInAt === null && <button className="btn quiet" onClick={() => { if (confirm(`Batalkan tiket ${t.holderName}? QR-nya tidak bisa dipakai masuk.`)) void change(t, { status: 'cancelled' }, `Tiket ${t.holderName} dibatalkan.`); }}>Batalkan</button>}
                  {t.status === 'cancelled' && <button className="btn quiet" onClick={() => void change(t, { status: 'active' }, `Tiket ${t.holderName} dipulihkan.`)}>Pulihkan</button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      {shown && shown.total > 0 && (
        <div className="row between"><span className="muted num" role="status">{num(shown.total)} tiket, halaman {query.page} dari {pages}</span>
          <div className="row"><button className="btn" disabled={query.page <= 1} onClick={() => setQuery((s) => ({ ...s, page: s.page - 1 }))}>Sebelumnya</button><button className="btn" disabled={query.page >= pages} onClick={() => setQuery((s) => ({ ...s, page: s.page + 1 }))}>Berikutnya</button></div></div>
      )}
    </div>
  );
}
