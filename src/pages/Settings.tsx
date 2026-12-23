import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Gate, TicketType } from '../../shared/api.ts';
import type { EventStatus } from '../../shared/types.ts';
import { api } from '../api.ts';
import { EVENT_STATUS, num, rupiah } from '../labels.ts';
import { Dialog, Empty, Field, FormError, Tag, useAct, useSubmit, useTitle, useToast } from '../ui.tsx';
import { EventFields, toBody, toDraft, useDraft } from './EventForm.tsx';
import { useEvent } from './EventShell.tsx';

const STATUS_HINT: Record<EventStatus, string> = {
  draft: 'Hanya panitia yang bisa melihat acara ini.', open: 'Peserta bisa mendaftar dan check-in berjalan.',
  closed: 'Pendaftaran berhenti, check-in tetap berjalan.', finished: 'Pendaftaran dan check-in berhenti.',
};

export default function Settings() {
  const { event, reload } = useEvent();
  useTitle(`Pengaturan ${event.name}`);
  const act = useAct();
  const toast = useToast();
  const state = useDraft(toDraft(event));
  const submit = useSubmit();
  const [gate, setGate] = useState<Gate | 'new' | null>(null);
  const [type, setType] = useState<TicketType | 'new' | null>(null);
  const path = `/events/${event.id}`;
  const address = `${location.origin}/e/${event.slug}`;
  const saved = async () => { setGate(null); setType(null); await reload(); };
  return (
    <div className="stack">
      <h1>Pengaturan</h1>
      <section className="panel pad stack tight" aria-labelledby="judul-status">
        <h2 id="judul-status">Status acara</h2>
        <div className="row" role="group" aria-label="Status acara">{(Object.keys(EVENT_STATUS) as EventStatus[]).map((s) => (
          <button key={s} className="btn" aria-pressed={event.status === s} onClick={() => void act(async () => { await api('PATCH', path, { status: s }); await reload(); }, `Status acara: ${EVENT_STATUS[s].label}.`)}>{EVENT_STATUS[s].label}</button>
        ))}</div>
        <p className="muted">{STATUS_HINT[event.status]} {event.status === 'open' && <>Alamat pendaftaran: <a href={address}>{address}</a></>}</p>
      </section>
      <div className="two">
        <section className="panel" aria-labelledby="judul-gate">
          <header><h2 id="judul-gate">Gate</h2><button className="btn" onClick={() => setGate('new')}><Plus size={18} aria-hidden />Tambah gate</button></header>
          {event.gates.length === 0 ? <Empty title="Belum ada gate">Peserta dibagi rata ke gate yang ada saat mendaftar.</Empty> : <div className="scroll"><table>
            <thead><tr><th>Gate</th><th>Laju per petugas</th><th>Keadaan</th><th><span className="sr">Aksi</span></th></tr></thead>
            <tbody>{event.gates.map((g) => <tr key={g.id}><td><strong>{g.code}</strong> {g.name}</td><td className="num">{num(g.ratePerStaff)}/mnt</td>
              <td><button className="btn" aria-pressed={g.isOpen} onClick={() => void act(async () => { await api('PATCH', `${path}/gates/${g.id}`, { isOpen: !g.isOpen }); await reload(); }, `Gate ${g.code} ${g.isOpen ? 'ditutup' : 'dibuka'}.`)}>{g.isOpen ? 'Buka' : 'Tutup'}</button></td>
              <td style={{ textAlign: 'right' }}><button className="btn quiet" onClick={() => setGate(g)} aria-label={`Ubah Gate ${g.code}`}>Ubah</button></td></tr>)}</tbody>
          </table></div>}
        </section>
        <section className="panel" aria-labelledby="judul-tiket">
          <header><h2 id="judul-tiket">Jenis tiket</h2><button className="btn" onClick={() => setType('new')}><Plus size={18} aria-hidden />Tambah jenis tiket</button></header>
          {event.ticketTypes.length === 0 ? <Empty title="Belum ada jenis tiket">Peserta baru bisa mendaftar setelah ada jenis tiket.</Empty> : <div className="scroll"><table>
            <thead><tr><th>Jenis</th><th>Harga</th><th>Terjual</th><th><span className="sr">Aksi</span></th></tr></thead>
            <tbody>{event.ticketTypes.map((t) => <tr key={t.id}><td><strong>{t.name}</strong></td><td className="num">{rupiah(t.price)}</td><td className="num">{num(t.sold)} dari {num(t.quota)} {t.sold >= t.quota && <Tag tone="busy" icon={false}>Penuh</Tag>}</td>
              <td style={{ textAlign: 'right' }}><button className="btn quiet" onClick={() => setType(t)} aria-label={`Ubah tiket ${t.name}`}>Ubah</button></td></tr>)}</tbody>
          </table></div>}
        </section>
      </div>
      <form ref={submit.form} className="panel pad form" noValidate onSubmit={(e) => { e.preventDefault(); void submit.run(async () => { await api('PATCH', path, toBody(state.draft)); await reload(); toast('Data acara disimpan.'); }); }}>
        <h2 className="wide">Data acara</h2>
        <FormError error={submit.error} />
        <EventFields {...state} fields={submit.fields} />
        <div className="wide"><button className="btn primary" disabled={submit.busy}>{submit.busy ? 'Menyimpan…' : 'Simpan data acara'}</button></div>
      </form>
      {gate && <GateDialog gate={gate === 'new' ? null : gate} path={`${path}/gates`} onClose={() => setGate(null)} onSaved={saved} />}
      {type && <TypeDialog type={type === 'new' ? null : type} path={`${path}/ticket-types`} onClose={() => setType(null)} onSaved={saved} />}
    </div>
  );
}

interface DialogProps { path: string; onClose: () => void; onSaved: () => Promise<void> }

function GateDialog({ gate, path, onClose, onSaved }: DialogProps & { gate: Gate | null }) {
  const act = useAct();
  const { draft, bind } = useDraft({ code: gate?.code ?? '', name: gate?.name ?? '', ratePerStaff: String(gate?.ratePerStaff ?? 6) });
  const submit = useSubmit();
  return (
    <Dialog title={gate ? `Ubah Gate ${gate.code}` : 'Tambah gate'} submit={gate ? 'Simpan' : 'Tambah gate'} busy={submit.busy} form={submit.form} onClose={onClose}
      onSubmit={() => void submit.run(async () => {
        const body = { ...draft, ratePerStaff: Number(draft.ratePerStaff) };
        await (gate ? api('PATCH', `${path}/${gate.id}`, body) : api('POST', path, body));
        await onSaved();
      })}
      extra={gate && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { if (confirm(`Hapus Gate ${gate.code}?`)) void act(async () => { await api('DELETE', `${path}/${gate.id}`); await onSaved(); }, `Gate ${gate.code} dihapus.`); }}>Hapus</button>}>
      <FormError error={submit.error} />
      <Field label="Kode" hint="Satu huruf paling mudah dibaca dari jauh." error={submit.fields.code}>{(p) => <input {...p} {...bind('code')} maxLength={4} />}</Field>
      <Field label="Nama atau letak" error={submit.fields.name}>{(p) => <input {...p} {...bind('name')} />}</Field>
      <Field wide label="Orang yang bisa dilayani satu petugas per menit" hint="6 orang per menit berarti sekitar 10 detik per orang. Isi lebih kecil bila ada pemeriksaan tas." error={submit.fields.ratePerStaff}>{(p) => <input {...p} {...bind('ratePerStaff')} type="number" step="0.5" min={0.5} max={60} />}</Field>
    </Dialog>
  );
}

function TypeDialog({ type, path, onClose, onSaved }: DialogProps & { type: TicketType | null }) {
  const act = useAct();
  const { draft, bind } = useDraft({ name: type?.name ?? '', price: String(type?.price ?? 0), quota: String(type?.quota ?? 100) });
  const submit = useSubmit();
  return (
    <Dialog title={type ? `Ubah tiket ${type.name}` : 'Tambah jenis tiket'} submit={type ? 'Simpan' : 'Tambah jenis tiket'} busy={submit.busy} form={submit.form} onClose={onClose}
      onSubmit={() => void submit.run(async () => {
        const body = { name: draft.name, price: Number(draft.price), quota: Number(draft.quota) };
        await (type ? api('PATCH', `${path}/${type.id}`, body) : api('POST', path, body));
        await onSaved();
      })}
      extra={type && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { if (confirm(`Hapus jenis tiket ${type.name}?`)) void act(async () => { await api('DELETE', `${path}/${type.id}`); await onSaved(); }, 'Jenis tiket dihapus.'); }}>Hapus</button>}>
      <FormError error={submit.error} />
      <Field wide label="Nama" error={submit.fields.name}>{(p) => <input {...p} {...bind('name')} />}</Field>
      <Field label="Harga (Rp)" hint="Isi 0 untuk tiket gratis." error={submit.fields.price}>{(p) => <input {...p} {...bind('price')} type="number" min={0} />}</Field>
      <Field label="Kuota" error={submit.fields.quota}>{(p) => <input {...p} {...bind('quota')} type="number" min={0} />}</Field>
    </Dialog>
  );
}
