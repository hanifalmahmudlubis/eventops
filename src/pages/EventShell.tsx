import { ChartSpline, ClipboardList, Gauge, QrCode, Settings, Ticket, Truck, UsersRound } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation, useOutletContext, useParams } from 'react-router';
import type { EventDetail } from '../../shared/api.ts';
import type { Role } from '../../shared/types.ts';
import { useApi } from '../api.ts';
import { canManage, useSession } from '../session.tsx';
import { Empty, Loading } from '../ui.tsx';
import { AppFrame, type NavItem } from './Frame.tsx';

interface EventContext { event: EventDetail; reload: () => Promise<void> }
export const useEvent = () => useOutletContext<EventContext>();

const MENU: (Omit<NavItem, 'to'> & { path: string; roles?: Role[] })[] = [
  { path: '', label: 'Ruang kendali', icon: Gauge, end: true },
  { path: '/checkin', label: 'Check-in', icon: QrCode, roles: ['gate'] },
  { path: '/tugas', label: 'Tugas', icon: ClipboardList, roles: ['gate', 'crew'] },
  { path: '/peserta', label: 'Peserta', icon: Ticket },
  { path: '/panitia', label: 'Panitia', icon: UsersRound },
  { path: '/vendor', label: 'Vendor', icon: Truck },
  { path: '/simulasi', label: 'Simulasi', icon: ChartSpline },
  { path: '/pengaturan', label: 'Pengaturan', icon: Settings },
];

export default function EventShell() {
  const { eventId } = useParams();
  const { user } = useSession();
  const { pathname } = useLocation();
  const { data: event, error, reload } = useApi<EventDetail>(`/events/${eventId}`);
  if (!event) return (
    <AppFrame>{error?.status === 404
      ? <Empty title="Acara tidak ditemukan" action={<Link className="btn" to="/app">Lihat semua acara</Link>} />
      : <Loading error={error} retry={() => void reload()} />}</AppFrame>
  );
  const base = `/app/${eventId}`;
  const allowed = MENU.filter((m) => canManage(user) || m.roles?.includes(user!.role));
  const path = pathname.slice(base.length).replace(/\/$/, '');
  if (!allowed.some((m) => m.path === path)) return <Navigate to={base + allowed[0]!.path} replace />;
  return (
    <AppFrame items={allowed.map(({ path: p, roles: _r, ...m }) => ({ ...m, to: base + p }))}
      where={<><Link to="/app">Semua acara</Link><strong>{event.name}</strong></>}>
      <Outlet key={event.id} context={{ event, reload } satisfies EventContext} />
    </AppFrame>
  );
}
