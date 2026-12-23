import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Navigate } from 'react-router';
import type { User } from '../../shared/api.ts';
import type { Role } from '../../shared/types.ts';
import { api, useApi } from '../api.ts';
import { ROLE } from '../labels.ts';
import { useSession } from '../session.tsx';
import { Dialog, Field, FormError, Loading, Tag, useSubmit, useTitle, useToast } from '../ui.tsx';
import { useDraft } from './EventForm.tsx';
import { AppFrame } from './Frame.tsx';

export default function Users() {
  useTitle('Akun');
  const { user } = useSession();
  const { data, error, reload } = useApi<User[]>(user?.role === 'admin' ? '/users' : null);
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  if (user?.role !== 'admin') return <Navigate to="/app" replace />;
  return (
    <AppFrame>
      <div className="stack">
        <div className="row between"><h1>Akun</h1><button className="btn primary" onClick={() => setEditing('new')}><Plus size={18} aria-hidden />Buat akun</button></div>
        {!data ? <Loading error={error} retry={() => void reload()} /> : (
          <div className="panel scroll"><table>
            <thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Keadaan</th><th><span className="sr">Aksi</span></th></tr></thead>
            <tbody>{data.map((u) => <tr key={u.id}><td><strong>{u.name}</strong></td><td>{u.email}</td><td>{ROLE[u.role]}</td><td><Tag tone={u.active ? 'clear' : 'closed'}>{u.active ? 'Aktif' : 'Nonaktif'}</Tag></td><td style={{ textAlign: 'right' }}><button className="btn quiet" onClick={() => setEditing(u)} aria-label={`Ubah ${u.name}`}>Ubah</button></td></tr>)}</tbody>
          </table></div>
        )}
      </div>
      {editing && <UserDialog target={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />}
    </AppFrame>
  );
}

function UserDialog({ target, onClose, onSaved }: { target: User | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const { user, refresh } = useSession();
  const { draft, setDraft, bind } = useDraft({ name: target?.name ?? '', email: target?.email ?? '', role: target?.role ?? 'gate' as Role, password: '', active: target?.active ?? true });
  const submit = useSubmit();
  return (
    <Dialog title={target ? `Ubah ${target.name}` : 'Buat akun'} submit={target ? 'Simpan' : 'Buat akun'} busy={submit.busy} form={submit.form} onClose={onClose}
      onSubmit={() => void submit.run(async () => {
        const { email, password, active, ...rest } = draft;
        if (target) await api('PATCH', `/users/${target.id}`, { ...rest, active, ...(password ? { password } : {}) });
        else await api('POST', '/users', { ...rest, email, password });
        toast(target ? 'Akun disimpan.' : `Akun ${draft.name} dibuat.`);
        if (target?.id === user?.id) await refresh();
        await onSaved();
      })}>
      <FormError error={submit.error} />
      <Field label="Nama" error={submit.fields.name}>{(p) => <input {...p} {...bind('name')} autoComplete="off" />}</Field>
      {!target && <Field label="Email" error={submit.fields.email}>{(p) => <input {...p} {...bind('email')} type="email" autoComplete="off" />}</Field>}
      <Field label="Peran" error={submit.fields.role}>{(p) => <select {...p} {...bind('role')}>{Object.entries(ROLE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
      <Field label={target ? 'Kata sandi baru (boleh kosong)' : 'Kata sandi'} hint={target ? 'Mengganti kata sandi mengeluarkan akun ini dari semua perangkat.' : 'Minimal 8 huruf.'} error={submit.fields.password}>{(p) => <input {...p} {...bind('password')} type="password" autoComplete="new-password" />}</Field>
      {target && <label className="row wide"><input type="checkbox" checked={draft.active} onChange={(e) => setDraft((d) => ({ ...d, active: e.target.checked }))} />Akun aktif dan bisa masuk</label>}
    </Dialog>
  );
}
