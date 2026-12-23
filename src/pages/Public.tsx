import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router';
import type { PublicEvent, PublicTicket } from '../../shared/api.ts';
import { formatDate, formatTime, zoneName } from '../../shared/time.ts';
import { api, useApi } from '../api.ts';
import { num, rupiah } from '../labels.ts';
import { Empty, Field, FormError, Loading, Tag, useSubmit, useTitle } from '../ui.tsx';

export function PublicLayout() {
  return (
    <>
      <a className="skip" href="#isi">Langsung ke isi</a>
      <header className="topbar"><div>
        <Link className="brand" to="/"><img src="/ikon.svg" alt="" />EventOps</Link>
        <Link className="btn" to="/masuk">Masuk panitia</Link>
      </div></header>
      <main className="public" id="isi"><Outlet /></main>
    </>
  );
}

const schedule = (e: { startsAt: number; utcOffset: number }) => `${formatDate(e.startsAt, e.utcOffset)}, ${formatTime(e.startsAt, e.utcOffset)} ${zoneName(e.utcOffset)}`;

function EventDate({ at, offset }: { at: number; offset: number }) {
  const [, day, month] = formatDate(at, offset).split(' ');
  return <div className="date"><b>{day}</b>{month}</div>;
}

export function Home() {
  useTitle('Acara');
  const { data, error, reload } = useApi<PublicEvent[]>('/public/events');
  if (!data) return <Loading error={error} retry={() => void reload()} />;
  return (
    <div className="stack" style={{ gap: 28 }}>
      <h1>Acara yang bisa kamu datangi</h1>
      {data.length === 0 && <Empty title="Belum ada acara yang dibuka">Acara muncul di sini setelah panitia membuka pendaftarannya.</Empty>}
      <ul className="stack">{data.map((e) => {
        const left = e.ticketTypes.reduce((s, t) => s + t.left, 0);
        const cheapest = Math.min(...e.ticketTypes.filter((t) => t.left > 0).map((t) => t.price));
        return (
          <li key={e.slug} className="poster">
            <EventDate at={e.startsAt} offset={e.utcOffset} />
            <div className="info">
              <h2>{e.name}</h2>
              <p>{e.venue}</p>
              <p className="muted">{schedule(e)}. {left > 0 ? (cheapest === 0 ? 'Ada tiket gratis.' : `Mulai ${rupiah(cheapest)}.`) : 'Tiket habis.'}</p>
            </div>
            <Link className={left > 0 ? 'btn primary' : 'btn'} to={`/e/${e.slug}`} aria-label={`${left > 0 ? 'Daftar' : 'Lihat'} ${e.name}`}>{left > 0 ? 'Daftar' : 'Lihat'}</Link>
          </li>
        );
      })}</ul>
    </div>
  );
}

export function Register() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { data: event, error, reload } = useApi<PublicEvent>(`/public/events/${slug}`);
  const [form, setForm] = useState({ holderName: '', email: '', phone: '', organization: '' });
  const [typeId, setTypeId] = useState<number | null>(null);
  const submit = useSubmit();
  useTitle(event?.name ?? 'Pendaftaran');
  if (!event) return error?.status === 404
    ? <Empty title="Pendaftaran acara ini tidak dibuka" action={<Link className="btn" to="/">Lihat acara lain</Link>}>Mungkin sudah ditutup, atau alamatnya salah ketik.</Empty>
    : <Loading error={error} retry={() => void reload()} />;

  const available = event.ticketTypes.filter((t) => t.left > 0);
  const chosen = available.find((t) => t.id === typeId) ?? available[0];
  const text = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });
  const send = () => submit.run(async () => {
    try {
      const { code } = await api<{ code: string }>('POST', `/public/events/${slug}/register`, { ...form, ticketTypeId: chosen!.id });
      await navigate(`/t/${code}?baru`);
    } catch (e) {
      void reload();
      throw e;
    }
  });

  return (
    <div className="split">
      <div className="stack">
        <h1>{event.name}</h1>
        <dl className="stack tight">
          <div><dt className="muted">Waktu</dt><dd>{schedule(event)}</dd></div>
          <div><dt className="muted">Gate dibuka</dt><dd>{formatTime(event.gatesOpenAt, event.utcOffset)} {zoneName(event.utcOffset)}</dd></div>
          <div><dt className="muted">Tempat</dt><dd>{event.venue}</dd></div>
        </dl>
        {event.description && <p style={{ maxWidth: '60ch' }}>{event.description}</p>}
      </div>
      {!chosen ? <div className="panel"><Empty title="Tiket habis">Kuota semua jenis tiket sudah penuh.</Empty></div> : (
        <form ref={submit.form} className="panel pad form" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <h2 className="wide">Daftar</h2>
          <FormError error={submit.error} />
          <fieldset className="wide stack tight">
            <legend>Jenis tiket</legend>
            {event.ticketTypes.map((t) => (
              <label key={t.id} className="choice">
                <input type="radio" name="tipe" disabled={t.left === 0} checked={chosen.id === t.id} onChange={() => setTypeId(t.id)} />
                <span><strong>{t.name}</strong><span className="muted small">{t.left === 0 ? 'Habis' : t.left <= 20 ? `Tinggal ${t.left}` : `Tersedia ${num(t.left)}`}</span></span>
                <strong className="num">{rupiah(t.price)}</strong>
              </label>
            ))}
            {submit.fields.ticketTypeId && <span className="notice">{submit.fields.ticketTypeId}</span>}
          </fieldset>
          <Field wide label="Nama lengkap" error={submit.fields.holderName}>{(p) => <input {...p} {...text('holderName')} autoComplete="name" />}</Field>
          <Field label="Email" error={submit.fields.email}>{(p) => <input {...p} {...text('email')} type="email" autoComplete="email" />}</Field>
          <Field label="Nomor HP (boleh kosong)" error={submit.fields.phone}>{(p) => <input {...p} {...text('phone')} type="tel" autoComplete="tel" />}</Field>
          <Field wide label="Instansi (boleh kosong)" error={submit.fields.organization}>{(p) => <input {...p} {...text('organization')} autoComplete="organization" />}</Field>
          <div className="wide stack tight">
            <button className="btn primary big" disabled={submit.busy}>{submit.busy ? 'Membuat tiket…' : `Ambil tiket ${chosen.name}`}</button>
            <p className="small muted">{chosen.price > 0 ? 'Tiket bisa dipakai setelah panitia menandainya lunas.' : 'Data ini hanya dilihat panitia acara.'}</p>
          </div>
        </form>
      )}
    </div>
  );
}

export function TicketPage() {
  const { code } = useParams();
  const { data: t, error, reload } = useApi<PublicTicket>(`/public/tickets/${code}`, 20_000);
  const [qr, setQr] = useState('');
  const isNew = new URLSearchParams(location.search).has('baru');
  useTitle(t ? `Tiket ${t.eventName}` : 'Tiket');
  useEffect(() => {
    if (!t) return;
    let alive = true;
    void import('qrcode').then((m) => m.toDataURL(t.code, { width: 512, margin: 2, errorCorrectionLevel: 'M' })).then((url) => { if (alive) setQr(url); });
    return () => { alive = false; };
  }, [t?.code]);
  if (!t) return error?.status === 404
    ? <Empty title="Tiket tidak ditemukan" action={<Link className="btn" to="/">Lihat acara</Link>}>Periksa lagi alamat atau kode tiketnya.</Empty>
    : <Loading error={error} retry={() => void reload()} />;

  const usable = t.status === 'active' && t.payment !== 'pending' && t.checkedInAt === null;
  return (
    <div className="stack">
      {isNew && <p className="notice good noprint" role="status">Tiketmu jadi. Simpan alamat halaman ini atau cetak tiketnya, karena tiket tidak dikirim lewat email.</p>}
      <article className="ticket">
        <div className="about">
          <div className="stack tight"><h1>{t.eventName}</h1><p className="muted">{t.venue}</p></div>
          <dl>
            <div><dt>Nama</dt><dd>{t.holderName}</dd></div>
            <div><dt>Tiket</dt><dd>{t.typeName}, {rupiah(t.price)}</dd></div>
            <div><dt>Mulai</dt><dd>{schedule(t)}</dd></div>
            <div><dt>Gate dibuka</dt><dd>{formatTime(t.gatesOpenAt, t.utcOffset)} {zoneName(t.utcOffset)}</dd></div>
          </dl>
          <div>
            {t.status === 'cancelled' ? <Tag tone="stuck">Dibatalkan</Tag>
              : t.checkedInAt !== null ? <Tag tone="clear">Sudah masuk pukul {formatTime(t.checkedInAt, t.utcOffset)}</Tag>
              : t.payment === 'pending' ? <Tag tone="busy">Menunggu pembayaran</Tag>
              : <Tag tone="clear">Siap dipakai</Tag>}
          </div>
        </div>
        <div className="stub">
          {t.gateCode && <div><span className="muted">Masuk lewat</span><div className="to-gate">Gate {t.gateCode}</div>{t.gateName}</div>}
          {qr && <img src={qr} alt={`Kode QR tiket ${t.code}`} style={usable ? undefined : { opacity: .25 }} />}
          <span className="code">{t.code}</span>
        </div>
      </article>
      {t.payment === 'pending' && t.status === 'active' && <p className="notice warn">Hubungi panitia untuk pembayaran. Halaman ini berubah sendiri setelah tiketmu ditandai lunas.</p>}
      <div className="row noprint" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => print()}><Printer size={18} aria-hidden />Cetak atau simpan PDF</button></div>
    </div>
  );
}
