import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { EventSummary } from '../../shared/api.ts';
import { formatShort, zoneName } from '../../shared/time.ts';
import { api, useApi } from '../api.ts';
import { EVENT_STATUS, num } from '../labels.ts';
import { canManage, useSession } from '../session.tsx';
import { Dialog, Empty, FormError, Loading, Tag, useSubmit, useTitle } from '../ui.tsx';
import { EventFields, toBody, toDraft, useDraft } from './EventForm.tsx';
import { AppFrame } from './Frame.tsx';

export default function Events() {
  useTitle('Acara');
  const { user } = useSession();
  const { data, error, reload } = useApi<EventSummary[]>('/events');
  const [creating, setCreating] = useState(false);
  const add = canManage(user) && <button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} aria-hidden />Buat acara</button>;
  return (
    <AppFrame>
      <div className="stack">
        <div className="row between"><h1>Acara</h1>{data?.length ? add : null}</div>
        {!data ? <Loading error={error} retry={() => void reload()} /> : data.length === 0 ? (
          <div className="panel">{canManage(user)
            ? <Empty title="Belum ada acara" action={add}>Buat acara pertama, lalu tambahkan gate dan jenis tiketnya.</Empty>
            : <Empty title="Kamu belum ditugaskan ke acara">Minta koordinator menambahkanmu di halaman Panitia.</Empty>}</div>
        ) : (
          <div className="panel scroll"><table>
            <thead><tr><th>Acara</th><th>Mulai</th><th>Status</th><th>Sudah masuk</th></tr></thead>
            <tbody>{data.map((e) => (
              <tr key={e.id}>
                <td><Link to={`/app/${e.id}`}><strong>{e.name}</strong></Link><div className="muted small">{e.venue}</div></td>
                <td className="num">{formatShort(e.startsAt, e.utcOffset)} {zoneName(e.utcOffset)}</td>
                <td><Tag tone={EVENT_STATUS[e.status].tone} icon={false}>{EVENT_STATUS[e.status].label}</Tag></td>
                <td className="num">{num(e.checkedIn)} dari {num(e.active)} tiket</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      {creating && <CreateEvent onClose={() => setCreating(false)} />}
    </AppFrame>
  );
}

function CreateEvent({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const state = useDraft(toDraft());
  const submit = useSubmit();
  return (
    <Dialog title="Buat acara" submit="Buat acara" busy={submit.busy} form={submit.form} onClose={onClose}
      onSubmit={() => void submit.run(async () => {
        const { id } = await api<{ id: number }>('POST', '/events', toBody(state.draft));
        await navigate(`/app/${id}/pengaturan`);
      })}>
      <FormError error={submit.error} />
      <EventFields {...state} fields={submit.fields} />
    </Dialog>
  );
}
