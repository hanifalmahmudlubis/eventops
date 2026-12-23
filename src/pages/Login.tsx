import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { api } from '../api.ts';
import type { Tone } from '../labels.ts';
import { useSession } from '../session.tsx';
import { Dots, Field, FormError, useSubmit, useTitle } from '../ui.tsx';

const SAMPLE: [string, Tone, number][] = [['A', 'clear', 8], ['B', 'dense', 34], ['C', 'busy', 18]];

export default function Login() {
  useTitle('Masuk');
  const { user, refresh } = useSession();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/app';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submit = useSubmit();
  if (user) return <Navigate to={from} replace />;
  return (
    <div className="login">
      <aside>
        <Link className="brand" to="/"><img src="/ikon.svg" alt="" />EventOps</Link>
        <div className="stack" style={{ gap: 24 }}>
          <h1>Lihat antrean sebelum jadi keluhan</h1>
          <div className="mini" aria-hidden>{SAMPLE.map(([code, tone, n]) => <div key={code} data-tone={tone}><b>{code}</b><Dots count={n} /></div>)}</div>
        </div>
        <span />
      </aside>
      <main>
        <form ref={submit.form} className="stack" noValidate onSubmit={(e) => {
          e.preventDefault();
          void submit.run(async () => { await api('POST', '/login', { email, password }); await refresh(); });
        }}>
          <h2 style={{ fontSize: '1.625rem' }}>Masuk panitia</h2>
          <FormError error={submit.error} />
          <Field label="Email" error={submit.fields.email}>{(p) => <input {...p} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Field label="Kata sandi" error={submit.fields.password}>{(p) => <input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <button className="btn primary big" disabled={submit.busy}>{submit.busy ? 'Memeriksa…' : 'Masuk'}</button>
          <p className="small muted">Lupa kata sandi? Minta admin menggantinya di halaman Akun.</p>
        </form>
      </main>
    </div>
  );
}
