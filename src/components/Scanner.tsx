import { Camera, CameraOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const SAMPLE_MS = 120;
const WIDTH = 480;
/** Kode yang sama diabaikan selama ini, karena tiket biasanya masih di depan kamera. */
const REPEAT_MS = 4_000;

export function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef(onCode);
  latest.current = onCode;

  // Pembaca QR diambil lebih awal supaya kamera tetap bisa dipakai saat jaringan putus.
  useEffect(() => { void import('jsqr').catch(() => {}); }, []);
  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let alive = true;
    void (async () => {
      try {
        if (!navigator.mediaDevices) throw new DOMException('', 'InsecureContext');
        const [media, { default: jsQR }] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }), import('jsqr'),
        ]);
        stream = media;
        if (!alive) return stop();
        const el = video.current!;
        el.srcObject = media;
        await el.play();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        let last = { code: '', at: 0 };
        timer = setInterval(() => {
          if (!el.videoWidth) return;
          canvas.width = Math.min(WIDTH, el.videoWidth);
          canvas.height = Math.round((canvas.width * el.videoHeight) / el.videoWidth);
          ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
          const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data;
          if (!code) return;
          const now = Date.now();
          const repeated = code === last.code && now - last.at < REPEAT_MS;
          last = { code, at: now };
          if (!repeated) latest.current(code);
        }, SAMPLE_MS);
      } catch (e) {
        stop();
        if (!alive) return;
        const name = (e as DOMException).name;
        setError(name === 'NotAllowedError' ? 'Izin kamera ditolak. Izinkan lewat pengaturan situs di peramban, atau ketik kodenya.'
          : name === 'InsecureContext' ? 'Kamera butuh alamat HTTPS. Ketik kodenya atau pakai pemindai USB.'
          : 'Kamera tidak bisa dipakai. Ketik kodenya atau pakai pemindai USB.');
        setOn(false);
      }
    })();
    function stop() {
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    }
    return () => { alive = false; stop(); };
  }, [on]);

  return (
    <div className="camera">
      {on ? (
        <><video ref={video} muted playsInline aria-label="Gambar kamera" /><span className="aim" aria-hidden />
          <button className="btn" style={{ alignSelf: 'end' }} onClick={() => setOn(false)}><CameraOff size={18} aria-hidden />Matikan kamera</button></>
      ) : (
        <div className="stack" style={{ justifyItems: 'center' }}>
          {error && <p role="alert">{error}</p>}
          <button className="btn primary big" onClick={() => { setError(''); setOn(true); }}><Camera size={20} aria-hidden />Nyalakan kamera</button>
        </div>
      )}
    </div>
  );
}
