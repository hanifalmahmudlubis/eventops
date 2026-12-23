import { Component, Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { Home, PublicLayout, Register, TicketPage } from './pages/Public.tsx';
import { SessionProvider, useSession } from './session.tsx';
import { Empty, Loading, Toasts } from './ui.tsx';

const Login = lazy(() => import('./pages/Login.tsx'));
const Events = lazy(() => import('./pages/Events.tsx'));
const Users = lazy(() => import('./pages/Users.tsx'));
const EventShell = lazy(() => import('./pages/EventShell.tsx'));
const Control = lazy(() => import('./pages/Control.tsx'));
const Checkin = lazy(() => import('./pages/Checkin.tsx'));
const Attendees = lazy(() => import('./pages/Attendees.tsx'));
const Crew = lazy(() => import('./pages/Crew.tsx'));
const Tasks = lazy(() => import('./pages/Tasks.tsx'));
const Vendors = lazy(() => import('./pages/Vendors.tsx'));
const Simulation = lazy(() => import('./pages/Simulation.tsx'));
const Settings = lazy(() => import('./pages/Settings.tsx'));

/** Bagian halaman bisa gagal dimuat saat jaringan putus atau setelah versi baru dipasang. */
class Recover extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <Empty title="Halaman gagal dimuat" action={<button className="btn primary" onClick={() => location.reload()}>Muat ulang</button>}>Periksa jaringan, lalu muat ulang. Scan yang belum terkirim tetap tersimpan di perangkat ini.</Empty>;
  }
}

function RequireLogin() {
  const { user, error, refresh } = useSession();
  const { pathname } = useLocation();
  if (user === undefined) return <Loading error={error} retry={() => void refresh()} />;
  return user ? <Outlet /> : <Navigate to="/masuk" replace state={{ from: pathname }} />;
}

export function App() {
  return (
    <BrowserRouter>
      <Toasts>
        <Recover><Suspense fallback={<Loading />}>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route index element={<Home />} />
              <Route path="e/:slug" element={<Register />} />
              <Route path="t/:code" element={<TicketPage />} />
              <Route path="*" element={<Empty title="Halaman ini tidak ada" action={<Link className="btn" to="/">Lihat acara</Link>} />} />
            </Route>
            <Route element={<SessionProvider><Outlet /></SessionProvider>}>
              <Route path="masuk" element={<Login />} />
              <Route path="app" element={<RequireLogin />}>
                <Route index element={<Events />} />
                <Route path="akun" element={<Users />} />
                <Route path=":eventId" element={<EventShell />}>
                  <Route index element={<Control />} />
                  <Route path="checkin" element={<Checkin />} />
                  <Route path="peserta" element={<Attendees />} />
                  <Route path="panitia" element={<Crew />} />
                  <Route path="tugas" element={<Tasks />} />
                  <Route path="vendor" element={<Vendors />} />
                  <Route path="simulasi" element={<Simulation />} />
                  <Route path="pengaturan" element={<Settings />} />
                </Route>
              </Route>
            </Route>
          </Routes>
        </Suspense></Recover>
      </Toasts>
    </BrowserRouter>
  );
}
