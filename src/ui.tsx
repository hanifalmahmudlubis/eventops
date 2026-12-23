import { CircleCheck, DoorClosed, OctagonX, TriangleAlert, Users, X, type LucideIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError } from './api.ts';
import type { Tone } from './labels.ts';

export const TONE_ICON: Record<Tone, LucideIcon> = { clear: CircleCheck, busy: Users, dense: TriangleAlert, stuck: OctagonX, closed: DoorClosed };

export function Tag({ tone, icon = true, children }: { tone: Tone; icon?: boolean; children: ReactNode }) {
  const Icon = TONE_ICON[tone];
  return <span className="tag" data-tone={tone}>{icon && <Icon size={15} aria-hidden />}{children}</span>;
}

type FieldRender = (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
export function Field({ label, hint, error, wide, children }: { label: string; hint?: ReactNode; error?: string | undefined; wide?: boolean; children: FieldRender }) {
  const id = useId();
  const notes = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ');
  return (
    <div className={wide ? 'field wide' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(error ? { 'aria-invalid': true as const } : {}), ...(notes ? { 'aria-describedby': notes } : {}) })}
      {hint && <span className="hint" id={`${id}-h`}>{hint}</span>}
      {error && <span className="wrong" id={`${id}-e`}>{error}</span>}
    </div>
  );
}

/** Mengirim formulir, menandai kolom yang salah, dan memindahkan fokus ke kolom pertama yang perlu diperbaiki. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      setError(e);
      requestAnimationFrame(() => (form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form.current?.querySelector<HTMLElement>('[role="alert"]'))?.focus());
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, fields: error?.fields ?? {}, form, run };
}
export function FormError({ error }: { error: ApiError | null }) {
  return error && <p className="notice wide" role="alert" tabIndex={-1}>{error.message}</p>;
}

export function Dialog({ title, submit, busy, onClose, onSubmit, form, children, extra }: {
  title: string; submit: string; busy: boolean; onClose: () => void; onSubmit: () => void;
  form: React.RefObject<HTMLFormElement | null>; children: ReactNode; extra?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) onSubmit(); }}>
        <header><h2 id={id}>{title}</h2><button type="button" className="btn quiet icon" onClick={onClose} aria-label="Tutup"><X size={20} aria-hidden /></button></header>
        <div className="form">{children}</div>
        <footer>{extra}<button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn primary" disabled={busy}>{busy ? 'Menyimpan…' : submit}</button></footer>
      </form>
    </dialog>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
}
export function Loading({ error, retry }: { error?: ApiError | null; retry?: () => void }) {
  if (!error) return <p className="empty muted" role="status">Memuat…</p>;
  return <Empty title={error.message} action={retry && <button className="btn" onClick={retry}>Coba lagi</button>} />;
}

interface Toast { id: number; text: string; bad: boolean }
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);
/** Menjalankan aksi singkat dan memberi tahu hasilnya. */
export function useAct() {
  const toast = useToast();
  return useCallback(async (work: () => Promise<unknown>, done?: string) => {
    try {
      await work();
      if (done) toast(done);
      return true;
    } catch (e) {
      toast((e as Error).message, true);
      return false;
    }
  }, [toast]);
}
export function Toasts({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const next = useRef(1);
  const push = useCallback((text: string, bad = false) => {
    const id = next.current++;
    setItems((s) => [...s.slice(-2), { id, text, bad }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), bad ? 7000 : 4000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status">{items.map((t) => <p key={t.id} className={t.bad ? 'toast bad' : 'toast'}>{t.text}</p>)}</div>
    </ToastContext.Provider>
  );
}

export function Dots({ count }: { count: number }) {
  return <span className="dots" aria-hidden>{Array.from({ length: count }, (_, i) => <i key={i} />)}</span>;
}
export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} | EventOps`; }, [title]);
}
