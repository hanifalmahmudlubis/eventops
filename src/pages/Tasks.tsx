import { Clock, Link2, Plus, Truck, UserRound } from 'lucide-react';
import { useState } from 'react';
import type { Member, Priority, Task, Vendor } from '../../shared/api.ts';
import { formatShort, fromLocalInput, toLocalInput } from '../../shared/time.ts';
import type { TaskStatus } from '../../shared/types.ts';
import { api, useApi } from '../api.ts';
import { PRIORITY, TASK_STATUS } from '../labels.ts';
import { canManage, useSession } from '../session.tsx';
import { Dialog, Empty, Field, FormError, Loading, Tag, useAct, useSubmit, useTitle } from '../ui.tsx';
import { useDraft } from './EventForm.tsx';
import { useEvent } from './EventShell.tsx';

const COLUMNS = Object.keys(TASK_STATUS) as TaskStatus[];

export default function Tasks() {
  const { event } = useEvent();
  useTitle(`Tugas ${event.name}`);
  const { user } = useSession();
  const manages = canManage(user);
  const act = useAct();
  const { data, error, reload } = useApi<Task[]>(`/events/${event.id}/tasks`, 15_000);
  const [mine, setMine] = useState(!manages);
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  if (!data) return <Loading error={error} retry={() => void reload()} />;
  const now = Date.now();
  const shown = data.filter((t) => !mine || (event.me && t.memberId === event.me.id));
  const add = manages && <button className="btn primary" onClick={() => setEditing('new')}><Plus size={18} aria-hidden />Tambah tugas</button>;
  return (
    <div className="stack">
      <div className="row between"><h1>Tugas</h1><div className="row">
        {event.me && <label className="row"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Tugas saya saja</label>}
        {data.length > 0 && add}
      </div></div>
      {data.length === 0 ? <div className="panel"><Empty title="Belum ada tugas" action={add}>Tugas yang lewat tenggat dan menahan tugas lain akan muncul di ruang kendali.</Empty></div>
        : shown.length === 0 ? <div className="panel"><Empty title="Kamu belum punya tugas">Hilangkan centang "Tugas saya saja" untuk melihat tugas panitia lain.</Empty></div> : (
        <div className="board">{COLUMNS.map((status) => {
          const items = shown.filter((t) => t.status === status);
          return (
            <section key={status} aria-labelledby={`kolom-${status}`}>
              <h2 id={`kolom-${status}`}>{TASK_STATUS[status]} <span className="muted num">{items.length}</span></h2>
              {items.map((t) => {
                const late = t.status !== 'done' && t.dueAt !== null && t.dueAt < now;
                const waiting = t.status === 'done' ? [] : data.filter((d) => t.dependsOn.includes(d.id) && d.status !== 'done');
                const editable = manages || (event.me !== null && t.memberId === event.me.id);
                return (
                  <article key={t.id} className={late ? 'card late' : 'card'}>
                    <div className="row between" style={{ alignItems: 'start', flexWrap: 'nowrap' }}><h3>{t.title}</h3>{t.priority === 'high' && <Tag tone="dense" icon={false}>Penting</Tag>}</div>
                    {t.description && <p className="small">{t.description}</p>}
                    <ul className="small muted stack" style={{ gap: 4 }}>
                      <li className="row" style={{ gap: 6 }}><UserRound size={15} aria-hidden />{t.memberName ?? 'Belum ada penanggung jawab'}</li>
                      {t.dueAt !== null && <li className="row num" style={{ gap: 6, ...(late ? { color: 'var(--dense-ink)', fontWeight: 600 } : {}) }}><Clock size={15} aria-hidden />{formatShort(t.dueAt, event.utcOffset)}{late && ', lewat tenggat'}</li>}
                      {t.vendorName && <li className="row" style={{ gap: 6 }}><Truck size={15} aria-hidden />{t.vendorName}</li>}
                      {waiting.length > 0 && <li className="row" style={{ gap: 6, flexWrap: 'nowrap', alignItems: 'start' }}><Link2 size={15} aria-hidden style={{ flex: 'none', marginTop: 2 }} />Menunggu {waiting.map((w) => w.title).join(', ')}</li>}
                    </ul>
                    {editable && <div className="row" style={{ flexWrap: 'nowrap' }}>
                      <select aria-label={`Status ${t.title}`} value={t.status} onChange={(e) => void act(async () => { await api('PATCH', `/events/${event.id}/tasks/${t.id}`, { status: e.target.value }); await reload(); })}>{COLUMNS.map((s) => <option key={s} value={s}>{TASK_STATUS[s]}</option>)}</select>
                      {manages && <button className="btn quiet" onClick={() => setEditing(t)} aria-label={`Ubah ${t.title}`}>Ubah</button>}
                    </div>}
                  </article>
                );
              })}
              {items.length === 0 && <p className="small muted" style={{ padding: 4 }}>Kosong</p>}
            </section>
          );
        })}</div>
      )}
      {editing && <TaskDialog task={editing === 'new' ? null : editing} all={data} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />}
    </div>
  );
}

function TaskDialog({ task, all, onClose, onSaved }: { task: Task | null; all: Task[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { event } = useEvent();
  const act = useAct();
  const { data: members } = useApi<Member[]>(`/events/${event.id}/members`);
  const { data: vendors } = useApi<Vendor[]>(`/events/${event.id}/vendors`);
  const { draft, setDraft, bind } = useDraft({
    title: task?.title ?? '', description: task?.description ?? '', memberId: String(task?.memberId ?? ''), vendorId: String(task?.vendorId ?? ''),
    priority: task?.priority ?? 'normal' as Priority, dueAt: task?.dueAt ? toLocalInput(task.dueAt, event.utcOffset) : '', dependsOn: task?.dependsOn ?? [],
  });
  const submit = useSubmit();
  const base = `/events/${event.id}/tasks`;
  const others = all.filter((t) => t.id !== task?.id);
  return (
    <Dialog title={task ? 'Ubah tugas' : 'Tambah tugas'} submit={task ? 'Simpan' : 'Tambah tugas'} busy={submit.busy} form={submit.form} onClose={onClose}
      onSubmit={() => void submit.run(async () => {
        const body = { ...draft, memberId: Number(draft.memberId) || null, vendorId: Number(draft.vendorId) || null, dueAt: fromLocalInput(draft.dueAt, event.utcOffset) };
        await (task ? api('PATCH', `${base}/${task.id}`, body) : api('POST', base, body));
        await onSaved();
      })}
      extra={task && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { if (confirm(`Hapus tugas "${task.title}"? Ini tidak bisa dibatalkan.`)) void act(async () => { await api('DELETE', `${base}/${task.id}`); await onSaved(); }, 'Tugas dihapus.'); }}>Hapus</button>}>
      <FormError error={submit.error} />
      <Field wide label="Nama tugas" error={submit.fields.title}>{(p) => <input {...p} {...bind('title')} />}</Field>
      <Field label="Penanggung jawab" error={submit.fields.memberId}>{(p) => <select {...p} {...bind('memberId')}><option value="">Belum ada</option>{members?.map((m) => <option key={m.id} value={m.id}>{m.name}, {m.division}</option>)}</select>}</Field>
      <Field label="Tenggat" error={submit.fields.dueAt}>{(p) => <input {...p} {...bind('dueAt')} type="datetime-local" />}</Field>
      <Field label="Prioritas" error={submit.fields.priority}>{(p) => <select {...p} {...bind('priority')}>{Object.entries(PRIORITY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
      <Field label="Vendor terkait" error={submit.fields.vendorId}>{(p) => <select {...p} {...bind('vendorId')}><option value="">Tidak ada</option>{vendors?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}</Field>
      <Field wide label="Catatan (boleh kosong)" error={submit.fields.description}>{(p) => <textarea {...p} {...bind('description')} />}</Field>
      {others.length > 0 && <fieldset className="wide stack tight"><legend>Harus menunggu tugas ini selesai</legend>
        {submit.fields.dependsOn && <span className="notice">{submit.fields.dependsOn}</span>}
        <div className="stack tight" style={{ maxHeight: 180, overflowY: 'auto', padding: 4 }}>{others.map((t) => (
          <label key={t.id} className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" checked={draft.dependsOn.includes(t.id)} onChange={(e) => setDraft((d) => ({ ...d, dependsOn: e.target.checked ? [...d.dependsOn, t.id] : d.dependsOn.filter((x) => x !== t.id) }))} />{t.title}</label>
        ))}</div></fieldset>}
    </Dialog>
  );
}
