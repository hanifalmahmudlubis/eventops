import { CalendarDays, Ellipsis, LogOut, Moon, Sun, UserCog, type LucideIcon } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { ROLE } from '../labels.ts';
import { useSession } from '../session.tsx';
import { isDark, toggleTheme } from '../theme.ts';
import { useAct } from '../ui.tsx';

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean }

/** Kerangka halaman panitia: navigasi kiri di layar lebar, bilah bawah di HP. */
export function AppFrame({ items, where, children }: { items?: NavItem[]; where?: ReactNode; children: ReactNode }) {
  const { user, logout } = useSession();
  const act = useAct();
  const [dark, setDark] = useState(isDark);
  const more = useRef<HTMLDetailsElement>(null);
  const nav: NavItem[] = items ?? [
    { to: '/app', label: 'Acara', icon: CalendarDays, end: true },
    ...(user?.role === 'admin' ? [{ to: '/app/akun', label: 'Akun', icon: UserCog }] : []),
  ];
  const link = ({ to, label, icon: Icon, end }: NavItem) => (
    <NavLink key={to} to={to} end={end ?? false} onClick={() => more.current?.removeAttribute('open')}><Icon size={20} aria-hidden />{label}</NavLink>
  );
  const shown = nav.slice(0, 4);
  const rest = nav.slice(shown.length);
  const tools = (
    <>
      <button type="button" onClick={() => { toggleTheme(); setDark(isDark()); }}>{dark ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}{dark ? 'Mode terang' : 'Mode gelap'}</button>
      <button type="button" onClick={() => void act(logout)}><LogOut size={20} aria-hidden />Keluar</button>
    </>
  );
  return (
    <div className="shell">
      <a className="skip" href="#isi">Langsung ke isi</a>
      <div className="rail">
        <Link className="brand" to="/app"><img src="/ikon.svg" alt="" />EventOps</Link>
        {where && <div className="where">{where}</div>}
        <nav className="nav" aria-label="Menu utama">{nav.map(link)}</nav>
        <div className="foot">
          <p className="small" style={{ padding: '0 10px 6px', color: 'var(--rail-muted)' }}>{user?.name}<br />{user && ROLE[user.role]}</p>
          {tools}
        </div>
      </div>
      <main className="main" id="isi">{children}</main>
      <nav className="tabbar" aria-label="Menu utama">
        {shown.map(link)}
        <details ref={more}>
          <summary><Ellipsis size={20} aria-hidden />Lainnya</summary>
          <div className="sheet">{rest.map(link)}{items && link({ to: '/app', label: 'Semua acara', icon: CalendarDays, end: true })}{tools}</div>
        </details>
      </nav>
    </div>
  );
}
