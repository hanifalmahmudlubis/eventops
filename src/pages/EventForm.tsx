import { useState } from 'react';
import type { EventInfo } from '../../shared/api.ts';
import { fromLocalInput, toLocalInput } from '../../shared/time.ts';
import { Field } from '../ui.tsx';

export type EventDraft = ReturnType<typeof toDraft>;

export function toDraft(e?: EventInfo) {
  const offset = e?.utcOffset ?? 7;
  const local = (ms?: number) => (ms === undefined ? '' : toLocalInput(ms, offset));
  return {
    name: e?.name ?? '', venue: e?.venue ?? '', description: e?.description ?? '', utcOffset: offset, showRate: String(Math.round((e?.showRate ?? 0.85) * 100)),
    gatesOpenAt: local(e?.gatesOpenAt), startsAt: local(e?.startsAt), endsAt: local(e?.endsAt),
  };
}
export function toBody(d: EventDraft) {
  const ms = (text: string) => fromLocalInput(text, d.utcOffset);
  return {
    name: d.name, venue: d.venue, description: d.description, utcOffset: d.utcOffset, showRate: Number(d.showRate) / 100,
    gatesOpenAt: ms(d.gatesOpenAt), startsAt: ms(d.startsAt), endsAt: ms(d.endsAt),
  };
}

export function useDraft<T extends object>(initial: T) {
  const [draft, setDraft] = useState(initial);
  const bind = (key: keyof T) => ({
    value: draft[key] as string,
    onChange: (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value })),
  });
  return { draft, setDraft, bind };
}

export function EventFields({ draft, setDraft, bind, fields }: Pick<ReturnType<typeof useDraft<EventDraft>>, 'draft' | 'setDraft' | 'bind'> & { fields: Record<string, string> }) {
  return (
    <>
      <Field wide label="Nama acara" error={fields.name}>{(p) => <input {...p} {...bind('name')} />}</Field>
      <Field wide label="Lokasi" error={fields.venue}>{(p) => <input {...p} {...bind('venue')} />}</Field>
      <Field label="Gate dibuka" error={fields.gatesOpenAt}>{(p) => <input {...p} {...bind('gatesOpenAt')} type="datetime-local" />}</Field>
      <Field label="Acara mulai" error={fields.startsAt}>{(p) => <input {...p} {...bind('startsAt')} type="datetime-local" />}</Field>
      <Field label="Acara selesai" error={fields.endsAt}>{(p) => <input {...p} {...bind('endsAt')} type="datetime-local" />}</Field>
      <Field label="Zona waktu" error={fields.utcOffset}>{(p) => (
        <select {...p} value={draft.utcOffset} onChange={(e) => setDraft((d) => ({ ...d, utcOffset: Number(e.target.value) }))}>
          <option value={7}>WIB</option><option value={8}>WITA</option><option value={9}>WIT</option>
        </select>
      )}</Field>
      <Field label="Perkiraan tingkat hadir (%)" hint="Bagian pemegang tiket yang biasanya datang." error={fields.showRate}>{(p) => <input {...p} {...bind('showRate')} type="number" min={1} max={100} />}</Field>
      <Field wide label="Keterangan (boleh kosong)" error={fields.description}>{(p) => <textarea {...p} {...bind('description')} />}</Field>
    </>
  );
}
