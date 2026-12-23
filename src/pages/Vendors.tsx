import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Vendor } from '../../shared/api.ts';
import { formatShort, formatTime, fromLocalInput, toLocalInput } from '../../shared/time.ts';
import { api, useApi } from '../api.ts';
import { VENDOR_STATUS, rupiah } from '../labels.ts';
import { Dialog, Empty, Field, FormError, Loading, Tag, useAct, useSubmit, useTitle } from '../ui.tsx';
import { useDraft } from './EventForm.tsx';
import { useEvent } from './EventShell.tsx';

export default function Vendors() {
  const { event } = useEvent();
  useTitle(`Vendor ${event.name}`);
  const act = useAct();
  const { data, error, reload } = useApi<Vendor[]>(`/events/${event.id}/vendors`, 15_000);
  const [editing, setEditing] = useState<Vendor | 'new' | null>(null);
  const add = <button className="btn primary" onClick={() => setEditing('new')}><Plus size={18} aria-hidden />Tambah vendor</button>;
  if (!data) return <Loading error={error} retry={() => void reload()} />;
  const now = Date.now();
  const total = data.filter((v) => v.status !== 'cancelled').reduce((s, v) => s + v.fee, 0);
  return (
    <div className="stack">
      <div className="row between"><div><h1>Vendor</h1>{data.length > 0 && <p className="muted num">Nilai kontrak {total ? rupiah(total) : 'Rp0'}</p>}</div>{data.length > 0 && add}</div>
      {data.length === 0 ? <div className="panel"><Empty title="Belum ada vendor" action={add}>Isi jadwal tibanya agar keterlambatan langsung terlihat di ruang kendali.</Empty></div> : (
        <div className="panel scroll"><table>
          <thead><tr><th>Vendor</th><th>Kontak</th><th>Jadwal tiba</th><th>Status</th><th>Kontrak</th><th><span className="sr">Aksi</span></th></tr></thead>
          <tbody>{data.map((v) => {
            const late = v.arriveAt !== null && v.arriveAt < now && (v.status === 'contacted' || v.status === 'confirmed');
            return (
              <tr key={v.id}>
                <td><strong>{v.name}</strong><div className="muted small">{v.category}</div></td>
                <td>{v.contactName || '-'}{v.phone && <div className="small"><a href={`tel:${v.phone.replace(/[^\d+]/g, '')}`}>{v.phone}</a></div>}</td>
                <td className="num">{v.arriveAt ? formatShort(v.arriveAt, event.utcOffset) : 'Belum diisi'}<div className="small">{late ? <Tag tone="dense">Terlambat</Tag> : v.arrivedAt && <span className="muted">Tiba {formatTime(v.arrivedAt, event.utcOffset)}</span>}</div></td>
                <td><select aria-label={`Status ${v.name}`} value={v.status} onChange={(e) => void act(async () => { await api('PATCH', `/events/${event.id}/vendors/${v.id}`, { status: e.target.value }); await reload(); })}>{Object.entries(VENDOR_STATUS).map(([s, l]) => <option key={s} value={s}>{l}</option>)}</select></td>
                <td className="num">{v.fee ? rupiah(v.fee) : '-'}</td>
                <td style={{ textAlign: 'right' }}><button className="btn quiet" onClick={() => setEditing(v)} aria-label={`Ubah ${v.name}`}>Ubah</button></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      {editing && <VendorDialog vendor={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />}
    </div>
  );
}

function VendorDialog({ vendor: v, onClose, onSaved }: { vendor: Vendor | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const { event } = useEvent();
  const act = useAct();
  const { draft, bind } = useDraft({
    name: v?.name ?? '', category: v?.category ?? '', contactName: v?.contactName ?? '', phone: v?.phone ?? '', fee: String(v?.fee ?? 0), notes: v?.notes ?? '',
    arriveAt: v?.arriveAt ? toLocalInput(v.arriveAt, event.utcOffset) : '',
  });
  const submit = useSubmit();
  const base = `/events/${event.id}/vendors`;
  return (
    <Dialog title={v ? 'Ubah vendor' : 'Tambah vendor'} submit={v ? 'Simpan' : 'Tambah vendor'} busy={submit.busy} form={submit.form} onClose={onClose}
      onSubmit={() => void submit.run(async () => {
        const body = { ...draft, fee: Number(draft.fee), arriveAt: fromLocalInput(draft.arriveAt, event.utcOffset) };
        await (v ? api('PATCH', `${base}/${v.id}`, body) : api('POST', base, body));
        await onSaved();
      })}
      extra={v && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { if (confirm(`Hapus ${v.name}? Ini tidak bisa dibatalkan.`)) void act(async () => { await api('DELETE', `${base}/${v.id}`); await onSaved(); }, 'Vendor dihapus.'); }}>Hapus</button>}>
      <FormError error={submit.error} />
      <Field label="Nama vendor" error={submit.fields.name}>{(p) => <input {...p} {...bind('name')} />}</Field>
      <Field label="Bidang" error={submit.fields.category}>{(p) => <input {...p} {...bind('category')} placeholder="Tata suara" />}</Field>
      <Field label="Nama kontak" error={submit.fields.contactName}>{(p) => <input {...p} {...bind('contactName')} />}</Field>
      <Field label="Nomor HP" error={submit.fields.phone}>{(p) => <input {...p} {...bind('phone')} type="tel" />}</Field>
      <Field label="Jadwal tiba" error={submit.fields.arriveAt}>{(p) => <input {...p} {...bind('arriveAt')} type="datetime-local" />}</Field>
      <Field label="Nilai kontrak (Rp)" error={submit.fields.fee}>{(p) => <input {...p} {...bind('fee')} type="number" min={0} />}</Field>
      <Field wide label="Catatan (boleh kosong)" error={submit.fields.notes}>{(p) => <textarea {...p} {...bind('notes')} />}</Field>
    </Dialog>
  );
}
