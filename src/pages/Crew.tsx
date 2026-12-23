import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Member, User } from '../../shared/api.ts';
import type { Duty } from '../../shared/types.ts';
import { api, useApi } from '../api.ts';
import { DUTY, ROLE } from '../labels.ts';
import { Dialog, Empty, Field, FormError, Loading, useAct, useSubmit, useTitle } from '../ui.tsx';
import { useDraft } from './EventForm.tsx';
import { useEvent } from './EventShell.tsx';

export default function Crew() {
  const { event } = useEvent();
  useTitle(`Panitia ${event.name}`);
  const act = useAct();
  const { data, error, reload } = useApi<Member[]>(`/events/${event.id}/members`, 15_000);
  const [editing, setEditing] = useState<Member | 'new' | null>(null);
  const save = (m: Member, body: object) => act(async () => { await api('PATCH', `/events/${event.id}/members/${m.id}`, body); await reload(); });
  const add = <button className="btn primary" onClick={() => setEditing('new')}><Plus size={18} aria-hidden />Tugaskan panitia</button>;
  if (!data) return <Loading error={error} retry={() => void reload()} />;
  const onDuty = data.filter((m) => m.duty === 'on').length;
  return (
    <div className="stack">
      <div className="row between"><div><h1>Panitia</h1><p className="muted">{onDuty} dari {data.length} orang sedang bertugas</p></div>{data.length > 0 && add}</div>
      {data.length === 0 ? <div className="panel"><Empty title="Belum ada panitia" action={add}>Tugaskan akun ke acara ini, lalu tempatkan petugas di gate.</Empty></div> : (
        <div className="panel scroll"><table>
          <thead><tr><th>Nama</th><th>Divisi</th><th>Gate</th><th>Status</th><th><span className="sr">Aksi</span></th></tr></thead>
          <tbody>{data.map((m) => (
            <tr key={m.id}>
              <td><strong>{m.name}</strong><div className="muted small">{ROLE[m.role]}</div></td>
              <td>{m.division}{m.position && <div className="muted small">{m.position}</div>}</td>
              <td><select aria-label={`Gate ${m.name}`} value={m.gateId ?? ''} onChange={(e) => void save(m, { gateId: Number(e.target.value) || null })}><option value="">Tanpa gate</option>{event.gates.map((g) => <option key={g.id} value={g.id}>Gate {g.code}</option>)}</select></td>
              <td><select aria-label={`Status ${m.name}`} value={m.duty} onChange={(e) => void save(m, { duty: e.target.value as Duty })}>{Object.entries(DUTY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
              <td style={{ textAlign: 'right' }}><button className="btn quiet" onClick={() => setEditing(m)}>Ubah</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {editing && <MemberDialog member={editing === 'new' ? null : editing} taken={data.map((m) => m.userId)} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />}
    </div>
  );
}

function MemberDialog({ member, taken, onClose, onSaved }: { member: Member | null; taken: number[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { event } = useEvent();
  const act = useAct();
  const { data: users } = useApi<User[]>(member ? null : '/users');
  const { draft, bind } = useDraft({ userId: '', division: member?.division ?? '', position: member?.position ?? '', gateId: String(member?.gateId ?? '') });
  const submit = useSubmit();
  const free = users?.filter((u) => u.active && !taken.includes(u.id));
  const base = `/events/${event.id}/members`;
  return (
    <Dialog title={member ? member.name : 'Tugaskan panitia'} submit={member ? 'Simpan' : 'Tugaskan'} busy={submit.busy} form={submit.form} onClose={onClose}
      onSubmit={() => void submit.run(async () => {
        const body = { division: draft.division, position: draft.position, gateId: Number(draft.gateId) || null };
        await (member ? api('PATCH', `${base}/${member.id}`, body) : api('POST', base, { ...body, userId: Number(draft.userId) || undefined }));
        await onSaved();
      })}
      extra={member && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { if (confirm(`Lepas ${member.name} dari acara ini? Tugasnya menjadi tanpa penanggung jawab.`)) void act(async () => { await api('DELETE', `${base}/${member.id}`); await onSaved(); }, `${member.name} dilepas dari acara.`); }}>Lepas dari acara</button>}>
      <FormError error={submit.error} />
      {!member && <Field wide label="Akun" hint={free?.length === 0 ? 'Semua akun sudah ditugaskan. Admin bisa membuat akun baru di halaman Akun.' : undefined} error={submit.fields.userId}>{(p) => <select {...p} {...bind('userId')}><option value="">Pilih akun</option>{free?.map((u) => <option key={u.id} value={u.id}>{u.name} ({ROLE[u.role]})</option>)}</select>}</Field>}
      <Field label="Divisi" error={submit.fields.division}>{(p) => <input {...p} {...bind('division')} />}</Field>
      <Field label="Posisi (boleh kosong)" error={submit.fields.position}>{(p) => <input {...p} {...bind('position')} />}</Field>
      <Field label="Gate" error={submit.fields.gateId}>{(p) => <select {...p} {...bind('gateId')}><option value="">Tanpa gate</option>{event.gates.map((g) => <option key={g.id} value={g.id}>Gate {g.code}, {g.name}</option>)}</select>}</Field>
    </Dialog>
  );
}
