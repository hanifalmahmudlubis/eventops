import { ArrowRightLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Incident, LiveSnapshot } from '../../shared/api.ts';
import { formatShort, formatTime, zoneName } from '../../shared/time.ts';
import type { Bottleneck, GateAnalysis, MoveStaffAction } from '../../shared/types.ts';
import { api, useApi } from '../api.ts';
import { GATE_STATUS, SCAN, SEVERITY, num } from '../labels.ts';
import { Dots, Empty, Loading, TONE_ICON, Tag, useAct, useTitle } from '../ui.tsx';
import { useLive } from '../useLive.ts';
import { useEvent } from './EventShell.tsx';

const MAX_DOTS = 60;

export default function Control() {
  const { event } = useEvent();
  useTitle(`Ruang kendali ${event.name}`);
  const { data, connected } = useLive(event.id);
  const [moved, setMoved] = useState('');
  if (!data) return <Loading />;
  const { gates, bottlenecks } = data.analysis;
  const perDot = Math.max(1, Math.ceil(Math.max(0, ...gates.map((g) => g.queue ?? 0)) / MAX_DOTS));
  const critical = bottlenecks.filter((b) => b.severity === 'critical').length;
  return (
    <div className="stack">
      <div className="row between">
        <h1>Ruang kendali</h1>
        <span className="live" data-tone={connected ? 'clear' : 'stuck'} role="status"><i />{connected ? 'Tersambung' : `Terputus, data terakhir ${formatTime(data.now, event.utcOffset)}`}</span>
      </div>
      <Pulse data={data} />
      <div className="control">
        <div className="stack">
        <section className="panel" aria-labelledby="judul-gate">
          <header><h2 id="judul-gate">Gate</h2>{gates.length > 0 && <span className="muted small">1 titik = {perDot} orang antre</span>}</header>
          {gates.length === 0
            ? <Empty title="Belum ada gate" action={<Link className="btn primary" to="pengaturan">Tambah gate</Link>}>Tambahkan gate agar check-in bisa dipantau.</Empty>
            : gates.map((g) => <Lane key={g.id} gate={g} perDot={perDot} now={data.now} />)}
        </section>
        <Arrivals data={data} />
        </div>
        <section className="panel" aria-labelledby="judul-hambatan">
          <header><h2 id="judul-hambatan">Perlu ditangani</h2><span className="muted small" role="status">{bottlenecks.length ? `${bottlenecks.length} masalah${critical ? `, ${critical} kritis` : ''}` : 'Tidak ada masalah'}</span></header>
          {moved && <div className="notice good row between" role="status" style={{ margin: 12 }}><span style={{ flex: 1 }}>{moved}</span><button className="btn" onClick={() => setMoved('')}>Tutup</button></div>}
          {bottlenecks.length === 0 && <Empty title="Semua lancar">Masalah di gate, tugas, atau vendor akan muncul di sini beserta sarannya.</Empty>}
          <ul>{bottlenecks.map((b) => <Issue key={b.key} item={b} gates={gates} onMoved={setMoved} />)}</ul>
        </section>
      </div>
      <div className="two"><Feed data={data} /><Incidents /></div>
    </div>
  );
}

function Pulse({ data }: { data: LiveSnapshot }) {
  const { event } = useEvent();
  const { stats, analysis: { gates, forecast } } = data;
  const open = gates.filter((g) => g.status !== 'closed');
  const rate = gates.reduce((s, g) => s + g.throughput, 0);
  const worst = open.reduce<GateAnalysis | null>((a, g) => (g.waitMinutes !== null && g.waitMinutes > (a?.waitMinutes ?? 0) ? g : a), null);
  const ratio = stats.active ? stats.checkedIn / stats.active : 0;
  const toStart = Math.round((event.startsAt - data.now) / 60_000);
  const uncounted = open.filter((g) => g.queue === null).length;
  return (
    <dl className="panel pulse num">
      <div><dt>Sudah masuk</dt><dd className="count">{num(stats.checkedIn)} <small>dari {num(stats.active)} tiket</small></dd>
        <div className="meter" role="img" aria-label={`${Math.round(ratio * 100)}% tiket sudah masuk`}><i style={{ transform: `scaleX(${ratio})` }} /></div></div>
      <div><dt>Laju masuk</dt><dd>{num(rate)}/mnt</dd><span className="note">petugas sanggup {num(open.reduce((s, g) => s + g.capacity, 0))}/mnt</span></div>
      <div><dt>Tunggu terlama</dt><dd>{worst ? `±${Math.floor(worst.waitMinutes!)} mnt` : '0 mnt'}</dd><span className="note">{worst ? `Gate ${worst.code}` : uncounted ? `${uncounted} gate belum dihitung` : 'tidak ada antrean'}</span></div>
      <div><dt>Semua masuk</dt><dd>{forecast.remaining === 0 ? 'Selesai' : forecast.clearsAt ? formatTime(forecast.clearsAt, event.utcOffset) : 'Belum pasti'}</dd><span className="note">sisa ±{num(forecast.remaining)} orang</span></div>
      <div><dt>Acara mulai</dt><dd>{formatTime(event.startsAt, event.utcOffset)}</dd><span className="note">{toStart <= 0 ? 'sudah berjalan' : toStart < 120 ? `${toStart} menit lagi` : zoneName(event.utcOffset)}</span></div>
    </dl>
  );
}

function Lane({ gate: g, perDot, now }: { gate: GateAnalysis; perDot: number; now: number }) {
  const Icon = TONE_ICON[g.status];
  const age = g.reportedAt === null ? null : Math.round((now - g.reportedAt) / 60_000);
  const closed = g.status === 'closed';
  return (
    <article className="lane" data-tone={g.status} aria-label={`Gate ${g.code}, ${GATE_STATUS[g.status]}`}>
      <div className="sign" aria-hidden>{g.code}</div>
      <div className="path">
        {closed ? <span className="muted">Gate ditutup</span> : g.queue === null ? <span className="muted">Antrean belum dihitung</span> : (
          <><b className="num">{num(g.queue)}<small>antre</small></b><Dots count={Math.ceil(g.queue / perDot)} /></>
        )}
      </div>
      <div className="state">
        <strong className="row" style={{ gap: 6 }}><Icon size={18} aria-hidden style={{ color: 'var(--tone-ink)' }} />{GATE_STATUS[g.status]}{!closed && g.waitMinutes !== null && g.waitMinutes >= 1 ? `, ±${Math.floor(g.waitMinutes)} mnt` : ''}</strong>
        <span className="small num">{num(g.throughput)} dari {num(g.capacity)} orang/mnt</span>
        <span className="small muted">{g.staff} petugas{age === null ? '' : `, dihitung ${age < 1 ? 'baru saja' : `${age} mnt lalu`}`}</span>
      </div>
    </article>
  );
}

function Issue({ item: b, gates, onMoved }: { item: Bottleneck; gates: GateAnalysis[]; onMoved: (text: string) => void }) {
  const { label, tone } = SEVERITY[b.severity];
  const Icon = TONE_ICON[tone];
  return (
    <li className="issue" data-tone={tone}>
      <Icon size={22} role="img" aria-label={label} />
      <div>
        <h3>{b.title}</h3>
        <p>{b.cause}</p>
        <p className="muted">{b.advice}</p>
        {b.action && <MoveButton action={b.action} gates={gates} onMoved={onMoved} />}
        {b.kind === 'task' && <Link to="tugas">Buka tugas</Link>}
        {b.kind === 'vendor' && <Link to="vendor">Buka vendor</Link>}
      </div>
    </li>
  );
}

function MoveButton({ action, gates, onMoved }: { action: MoveStaffAction; gates: GateAnalysis[]; onMoved: (text: string) => void }) {
  const { event } = useEvent();
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const code = (id: number) => gates.find((g) => g.id === id)?.code;
  const { fromGateId, toGateId, count } = action;
  return (
      <button className="btn primary" disabled={busy} onClick={async () => {
        setBusy(true);
        await act(async () => {
          const { names } = await api<{ names: string[] }>('POST', `/events/${event.id}/move-staff`, { fromGateId, toGateId, count });
          onMoved(`${names.join(' dan ')} dipindahkan ke Gate ${code(toGateId)}. Beri tahu lewat HT.`);
        });
        setBusy(false);
      }}><ArrowRightLeft size={18} aria-hidden />Pindahkan {count} petugas ke Gate {code(toGateId)}</button>
  );
}

function Arrivals({ data }: { data: LiveSnapshot }) {
  const { event } = useEvent();
  const { arrivals } = data;
  const max = Math.max(1, ...arrivals.map((a) => a.count));
  const peak = arrivals.find((a) => a.count === max);
  const span = (at: number) => `${formatTime(at, event.utcOffset)}–${formatTime(at + 300_000, event.utcOffset)}`;
  return (
    <section className="panel" aria-labelledby="judul-laju">
      <header><h2 id="judul-laju">Peserta masuk per 5 menit</h2>{peak && peak.count > 0 && <span className="muted small num">Puncak {num(max)} orang, {span(peak.at)}</span>}</header>
      <div className="pad">
        {arrivals.length === 0 ? <p className="muted">Grafik muncul setelah gate dibuka pukul {formatTime(event.gatesOpenAt, event.utcOffset)}.</p> : (
          <>
            <div className="bars num">{arrivals.map((a, i) => {
              const partial = i === arrivals.length - 1 && data.now < a.at + 300_000;
              const label = `${span(a.at)}: ${num(a.count)} orang${partial ? ', masih berjalan' : ''}`;
              return <button key={a.at} type="button" className={partial ? 'partial' : ''} aria-label={label}><i style={{ height: `${(a.count / max) * 100}%` }} /><span className="tip" aria-hidden>{label}</span></button>;
            })}</div>
            <div className="row between small muted num"><span>{formatTime(arrivals[0]!.at, event.utcOffset)}</span><span>{formatTime(arrivals.at(-1)!.at, event.utcOffset)}</span></div>
          </>
        )}
      </div>
    </section>
  );
}

function Feed({ data }: { data: LiveSnapshot }) {
  const { event } = useEvent();
  return (
    <section className="panel" aria-labelledby="judul-scan">
      <header><h2 id="judul-scan">Scan terbaru</h2></header>
      {data.feed.length === 0 && <p className="pad muted">Belum ada scan.</p>}
      <ul className="feed">{data.feed.slice(0, 6).map((s) => (
        <li key={s.id}><span className="num muted">{formatTime(s.at, event.utcOffset)}</span><strong className="code">{s.gateCode}</strong><span>{s.holderName ?? 'Tanpa nama'}</span>
          <Tag tone={SCAN[s.result].tone}>{s.result === 'accepted' ? 'Masuk' : SCAN[s.result].label}</Tag></li>
      ))}</ul>
    </section>
  );
}

function Incidents() {
  const { event } = useEvent();
  const { data } = useApi<Incident[]>(`/events/${event.id}/incidents`, 15_000);
  if (!data?.length) return null;
  return (
    <section className="panel" aria-labelledby="judul-insiden">
      <header><h2 id="judul-insiden">Riwayat insiden</h2></header>
      <div className="scroll"><table>
        <thead><tr><th>Mulai</th><th>Insiden</th><th>Tingkat</th><th>Lama</th></tr></thead>
        <tbody>{data.slice(0, 8).map((i) => {
          const minutes = Math.max(1, Math.round(((i.closedAt ?? i.lastSeenAt) - i.openedAt) / 60_000));
          return (
            <tr key={i.id}><td className="num">{formatShort(i.openedAt, event.utcOffset)}</td><td>{i.title}</td>
              <td><Tag tone={SEVERITY[i.severity].tone}>{SEVERITY[i.severity].label}</Tag></td>
              <td className="num">{i.closedAt ? `${num(minutes)} menit` : `Berjalan ${num(minutes)} menit`}</td></tr>
          );
        })}</tbody>
      </table></div>
    </section>
  );
}
