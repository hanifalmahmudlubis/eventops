import { useEffect, useMemo, useRef, useState } from 'react';
import { recommendStaff, simulate, type ArrivalPattern, type SimResult } from '../../shared/simulate.ts';
import { WAIT_DENSE } from '../../shared/thresholds.ts';
import type { Member } from '../../shared/api.ts';
import { formatTime } from '../../shared/time.ts';
import { useApi } from '../api.ts';
import { GATE_STATUS, num } from '../labels.ts';
import { Empty, Field, Loading, Tag, useTitle } from '../ui.tsx';
import { useEvent } from './EventShell.tsx';

const PATTERN: Record<ArrivalPattern, string> = { even: 'Merata', peak: 'Memuncak di tengah', late: 'Menumpuk menjelang mulai' };

export default function Simulation() {
  const { event } = useEvent();
  useTitle(`Simulasi ${event.name}`);
  const { data: members, error, reload } = useApi<Member[]>(`/events/${event.id}/members`);
  const gates = event.gates.filter((g) => g.isOpen);
  if (gates.length === 0) return <div className="panel"><Empty title="Belum ada gate untuk disimulasikan">Tambahkan gate di Pengaturan lebih dulu.</Empty></div>;
  if (!members) return <Loading error={error} retry={() => void reload()} />;
  return <Form initialStaff={gates.map((g) => Math.max(1, members.filter((m) => m.gateId === g.id).length))} />;
}

const between = (text: string, min: number, max: number) => Math.min(max, Math.max(min, Number(text) || 0));

function Form({ initialStaff }: { initialStaff: number[] }) {
  const { event } = useEvent();
  const gates = event.gates.filter((g) => g.isOpen);
  const sold = event.ticketTypes.reduce((s, t) => s + t.sold, 0);
  const [people, setPeople] = useState(String(Math.round(sold * event.showRate) || 500));
  const [minutes, setMinutes] = useState(String(Math.min(600, Math.max(1, Math.round((event.startsAt - event.gatesOpenAt) / 60_000)))));
  const [pattern, setPattern] = useState<ArrivalPattern>('peak');
  const [staff, setStaff] = useState(initialStaff);
  const [share, setShare] = useState(gates.map(() => String(Math.round(100 / gates.length))));

  const input = useMemo(() => ({
    expected: between(people, 0, 100_000), openMinutes: between(minutes, 1, 600), pattern,
    gates: gates.map((g, i) => ({ code: g.code, staff: staff[i]!, ratePerStaff: g.ratePerStaff, share: between(share[i]!, 0, 1000) })),
  }), [people, minutes, pattern, staff, share, event]);
  const result = useMemo(() => simulate(input), [input]);
  const advice = useMemo(() => recommendStaff(input), [input]);
  const isBest = advice.every((n, i) => n === staff[i]);
  const totalStaff = staff.reduce((a, b) => a + b, 0);
  const totalAdvice = advice.reduce((a, b) => a + b, 0);
  const fine = result.maxWait !== null && result.maxWait < WAIT_DENSE && result.lateCount === 0;

  return (
    <div className="stack">
      <h1>Simulasi antrean</h1>
      <div className="control sim">
        <section className="panel" aria-labelledby="judul-hasil">
          <header><h2 id="judul-hasil">Perkiraan</h2><Tag tone={fine ? 'clear' : 'dense'}>{fine ? 'Petugas cukup' : 'Perlu diatur lagi'}</Tag></header>
          <div className="pad stack">
            <p style={{ fontSize: '1.125rem' }} role="status">{verdict(result)}</p>
            <QueueChart result={result} openMinutes={input.openMinutes} at={(m) => formatTime(event.startsAt - (input.openMinutes - m) * 60_000, event.utcOffset)} />
          </div>
          <div className="scroll"><table>
            <thead><tr><th>Gate</th><th>Petugas</th><th>Porsi</th><th>Antrean</th><th>Tunggu terlama</th><th>Saran petugas</th></tr></thead>
            <tbody>{gates.map((g, i) => {
              const r = result.gates[i]!;
              return (
                <tr key={g.id}>
                  <td><strong style={{ whiteSpace: 'nowrap' }}>Gate {g.code}</strong><div className="muted small">{g.name}</div></td>
                  <td><div className="row" style={{ flexWrap: 'nowrap' }}>
                    <button className="btn icon" aria-label={`Kurangi petugas Gate ${g.code}`} disabled={staff[i] === 0} onClick={() => setStaff((s) => s.map((n, x) => (x === i ? n - 1 : n)))}>−</button>
                    <strong className="num" style={{ minWidth: 20, textAlign: 'center' }}>{staff[i]}</strong>
                    <button className="btn icon" aria-label={`Tambah petugas Gate ${g.code}`} disabled={staff[i]! >= 60} onClick={() => setStaff((s) => s.map((n, x) => (x === i ? n + 1 : n)))}>+</button></div></td>
                  <td><input type="number" min={0} style={{ width: 72 }} aria-label={`Porsi peserta Gate ${g.code}`} value={share[i]} onChange={(e) => setShare((s) => s.map((v, x) => (x === i ? e.target.value : v)))} /></td>
                  <td className="num">{num(r.maxQueue)} orang</td>
                  <td className="num"><div className="row" style={{ flexWrap: 'nowrap' }}><Tag tone={r.status}>{GATE_STATUS[r.status]}</Tag>{r.maxWait === null ? '' : `${Math.round(r.maxWait)} mnt`}</div></td>
                  <td className="num">{advice[i]}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
        <section className="panel" aria-labelledby="judul-skenario">
          <header><h2 id="judul-skenario">Skenario</h2></header>
          <div className="pad stack">
            <Field label="Peserta yang datang" hint={sold ? `${num(sold)} tiket dengan tingkat hadir ${Math.round(event.showRate * 100)}%.` : undefined}>{(p) => <input {...p} type="number" min={0} max={100000} value={people} onChange={(e) => setPeople(e.target.value)} />}</Field>
            <Field label="Gate dibuka sebelum acara (menit)">{(p) => <input {...p} type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} />}</Field>
            <Field label="Pola kedatangan">{(p) => <select {...p} value={pattern} onChange={(e) => setPattern(e.target.value as ArrivalPattern)}>{Object.entries(PATTERN).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
            <div className="stack tight">
              <p>{isBest ? `Susunan ini sudah memakai petugas paling sedikit agar tunggu di bawah ${WAIT_DENSE} menit.${result.lateCount > 0 ? ' Agar semua masuk sebelum acara mulai, buka gate lebih awal atau tambah petugas lagi.' : ''}` : fine ? `Susunan ini cukup dengan ${totalStaff} petugas. Paling sedikit ${totalAdvice} petugas agar tunggu tetap di bawah ${WAIT_DENSE} menit.`
                : totalStaff >= totalAdvice ? `Jumlah petugas cukup, tetapi pembagiannya belum pas. Bagi ${totalAdvice} petugas menurut kolom Saran agar tunggu di bawah ${WAIT_DENSE} menit.`
                : `Agar tunggu di bawah ${WAIT_DENSE} menit, perlu minimal ${totalAdvice} petugas. Sekarang ${totalStaff}.`}</p>
              {!isBest && <button className="btn primary" onClick={() => setStaff(advice)}>Coba susunan yang disarankan</button>}
              <p className="small muted">Simulasi tidak mengubah penempatan panitia. Peserta yang gagal scan dan rombongan besar tidak ikut dihitung.</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function verdict(r: SimResult): string {
  if (r.maxWait === null) return 'Ada gate tanpa petugas, jadi pesertanya tidak pernah masuk.';
  const wait = r.maxWait < 1 ? 'Hampir tidak ada antrean' : `Peserta menunggu paling lama ${Math.round(r.maxWait)} menit`;
  return r.lateCount > 0 ? `${wait}, dan ${num(r.lateCount)} orang masih di luar saat acara mulai.` : `${wait}. Semua peserta masuk sebelum acara mulai.`;
}

function QueueChart({ result, openMinutes, at }: { result: SimResult; openMinutes: number; at: (minute: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry!.contentRect.width)));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  const height = 200, left = 44, right = 12, top = 22, bottom = 24;
  const { points } = result;
  const last = Math.max(openMinutes, points.length);
  const max = Math.max(10, ...points.map((p) => p.total));
  const x = (m: number) => left + (m / last) * (width - left - right);
  const y = (v: number) => top + (1 - v / max) * (height - top - bottom);
  const line = [`M${x(0)},${y(0)}`, ...points.map((p) => `L${x(p.minute).toFixed(1)},${y(p.total).toFixed(1)}`)].join('');
  const point = hover === null ? undefined : points[Math.min(points.length - 1, hover)];
  const move = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    setHover(Math.max(0, Math.min(points.length - 1, Math.round(((clientX - rect.left - left) / (width - left - right)) * last) - 1)));
  };
  return (
    <figure>
      <figcaption className="row between"><strong>Jumlah orang antre di semua gate</strong><span className="muted small num">{point ? `${at(point.minute)}: ${num(Math.round(point.total))} orang` : 'Arahkan ke grafik untuk melihat angkanya'}</span></figcaption>
      <div ref={box}>
        <svg width={width} height={height} role="img" aria-label={`Antrean memuncak ${num(Math.round(max))} orang`} style={{ display: 'block' }}
          onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)}>
          {[0, .5, 1].map((f) => <g key={f}><line x1={left} x2={width - right} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" /><text x={left - 8} y={y(max * f) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{num(Math.round(max * f))}</text></g>)}
          <line x1={x(openMinutes)} x2={x(openMinutes)} y1={top - 6} y2={height - bottom} stroke="var(--control)" strokeDasharray="4 4" />
          <text x={x(openMinutes) - 6} y={12} textAnchor="end" fontSize="12" fill="var(--muted)">Acara mulai</text>
          <path d={`${line}L${x(points.length)},${y(0)}Z`} fill="var(--primary)" opacity=".12" />
          <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
          {point && <><line x1={x(point.minute)} x2={x(point.minute)} y1={top} y2={height - bottom} stroke="var(--muted)" /><circle cx={x(point.minute)} cy={y(point.total)} r="5" fill="var(--primary)" stroke="var(--surface)" strokeWidth="2" /></>}
          <text x={left} y={height - 6} fontSize="12" fill="var(--muted)">{at(0)}</text>
          <text x={width - right} y={height - 6} fontSize="12" textAnchor="end" fill="var(--muted)">{at(last)}</text>
        </svg>
      </div>
    </figure>
  );
}
