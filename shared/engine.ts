import * as T from './thresholds.ts';
import type {
  Analysis, Bottleneck, EngineInput, EngineScan, EngineTask, Forecast, GateAnalysis, ScanResult, Severity, TaskDep,
} from './types.ts';

const { MINUTE } = T;

const REJECT_REASON: Record<Exclude<ScanResult, 'accepted'>, string> = {
  duplicate: 'tiket sudah dipakai',
  unpaid: 'tiket belum lunas',
  cancelled: 'tiket dibatalkan',
  wrong_event: 'tiket acara lain',
  unknown: 'kode tidak dikenal',
};

/** Tambahan data per gate yang hanya dipakai untuk mencari penyebab. */
interface GateDetail extends GateAnalysis {
  ratePerStaff: number;
  /** Awal dari rangkaian laporan antrean yang tidak pernah nol. */
  queueSince: number | null;
  stalled: boolean;
  observed: boolean;
  /** Menit sejak jumlah petugas berubah. */
  staffAge: number;
  rejects: { ratio: number; count: number; total: number; reason: string } | null;
}

export function analyze(input: EngineInput): Analysis {
  const gates = input.gates.map((g) => analyzeGate(input, g));
  const forecast = forecastEntry(input, gates);
  const bottlenecks = [
    ...gateBottlenecks(gates),
    ...forecastBottleneck(input, forecast),
    ...workBottlenecks(input),
  ].sort(compare);
  return { gates: gates.map(publicGate), bottlenecks, forecast };
}

function analyzeGate(input: EngineInput, gate: EngineInput['gates'][number]): GateDetail {
  const { now, event } = input;
  const scans = input.scans.filter((s) => s.gateId === gate.id && s.at <= now);
  const reports = input.reports.filter((r) => r.gateId === gate.id && r.at <= now).sort((a, b) => b.at - a.at);

  const openFor = (now - event.gatesOpenAt) / MINUTE;
  const windowMin = openFor > 0 ? Math.min(T.RATE_WINDOW_MIN, Math.max(1, openFor)) : T.RATE_WINDOW_MIN;
  // Laju dari susunan petugas yang lama menyesatkan, jadi hitung hanya sejak susunan terakhir.
  const staffAge = gate.staffChangedAt ? (now - gate.staffChangedAt) / MINUTE : Infinity;
  const sinceChange = accepted(scans, now - Math.min(windowMin, staffAge) * MINUTE, now);
  const settled = staffAge >= windowMin || sinceChange >= T.MIN_SCANS_FOR_RATE;
  const recent = settled ? sinceChange : accepted(scans, now - windowMin * MINUTE, now);
  const throughput = recent / (settled ? Math.max(Math.min(1, windowMin), Math.min(windowMin, staffAge)) : windowMin);
  const capacity = gate.isOpen ? gate.staff * gate.ratePerStaff : 0;

  const last = reports[0];
  const age = last ? (now - last.at) / MINUTE : Infinity;
  const usable = last && age <= T.REPORT_STALE_MIN ? last : undefined;
  const previous = usable && reports.find((r) => {
    const gap = (usable.at - r.at) / MINUTE;
    return gap >= T.REPORT_GAP_MIN && gap <= T.REPORT_GAP_MAX;
  });

  let queue: number | null = null;
  let arrival: number | null = null;
  if (usable) {
    queue = usable.count;
    if (previous) {
      const between = accepted(scans, previous.at, usable.at);
      arrival = Math.max(0, (usable.count - previous.count + between) / ((usable.at - previous.at) / MINUTE));
      queue += arrival * age - accepted(scans, usable.at, now);
    }
    const outside = Math.max(0, input.tickets.active - input.tickets.checkedIn);
    queue = Math.round(Math.min(outside, Math.max(0, queue)));
  }

  let queueSince: number | null = null;
  if (queue) for (const r of reports) {
    if (r.count <= 0) break;
    queueSince = r.at;
  }
  const stalled = queue !== null && queue > 0 && gate.staff > 0
    && openFor >= T.STALL_MIN && staffAge >= T.STALL_MIN
    && queueSince !== null && now - queueSince >= T.STALL_MIN * MINUTE
    && accepted(scans, now - T.STALL_MIN * MINUTE, now) === 0;

  const observed = settled && queue !== null && queue > 0 && recent >= T.MIN_SCANS_FOR_RATE;
  const service = observed ? throughput : capacity;
  const waitMinutes = queue === 0 ? 0 : queue === null || stalled || service <= 0 ? null : queue / service;

  return {
    id: gate.id, code: gate.code, name: gate.name, isOpen: gate.isOpen, staff: gate.staff, ratePerStaff: gate.ratePerStaff,
    capacity, throughput, arrival, queue, waitMinutes,
    status: gateStatus(),
    confidence: !usable ? 'low' : age <= T.REPORT_FRESH_MIN ? 'high' : 'medium',
    reportedAt: last?.at ?? null,
    queueSince, stalled, observed, staffAge,
    rejects: rejectStats(scans, now),
  };

  function gateStatus() {
    if (!gate.isOpen || now > event.endsAt) return 'closed' as const;
    if (stalled || (queue !== null && queue > 0 && gate.staff === 0)) return 'stuck' as const;
    if (waitMinutes !== null) return T.waitStatus(waitMinutes);
    return capacity > 0 && throughput >= T.BUSY_UTILIZATION * capacity ? 'busy' as const : 'clear' as const;
  }
}

/** Jumlah scan diterima pada selang (from, to]. */
function accepted(scans: EngineScan[], from: number, to: number): number {
  let n = 0;
  for (const s of scans) if (s.result === 'accepted' && s.at > from && s.at <= to) n++;
  return n;
}

function rejectStats(scans: EngineScan[], now: number): GateDetail['rejects'] {
  const recent = scans.filter((s) => s.at > now - T.REJECT_WINDOW_MIN * MINUTE);
  const counts = new Map<Exclude<ScanResult, 'accepted'>, number>();
  for (const s of recent) if (s.result !== 'accepted') counts.set(s.result, (counts.get(s.result) ?? 0) + 1);
  const count = [...counts.values()].reduce((a, b) => a + b, 0);
  if (recent.length < T.REJECT_MIN_SCANS || count / recent.length < T.REJECT_RATIO) return null;
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]![0];
  return { ratio: count / recent.length, count, total: recent.length, reason: REJECT_REASON[top] };
}

const SEVERITY_BY_STATUS: Record<string, Severity> = { stuck: 'critical', dense: 'serious', busy: 'warning' };

function gateBottlenecks(gates: GateDetail[]): Bottleneck[] {
  /** Petugas yang sudah dijanjikan ke gate lain dalam putaran ini. */
  const lent = new Map<number, number>();
  return gates
    .filter((g) => g.status !== 'closed' && (g.status !== 'clear' || g.rejects))
    .sort((a, b) => rank(SEVERITY_BY_STATUS[a.status]) - rank(SEVERITY_BY_STATUS[b.status]) || (b.queue ?? 0) - (a.queue ?? 0))
    .map((g) => ({
      key: `gate:${g.id}`,
      kind: 'gate' as const,
      severity: SEVERITY_BY_STATUS[g.status] ?? 'warning',
      title: gateTitle(g),
      impact: g.queue ?? 0,
      ...diagnose(g),
    }));

  function diagnose(g: GateDetail): Pick<Bottleneck, 'cause' | 'advice' | 'action'> {
    if (g.staff === 0) {
      return { cause: `Tidak ada petugas bertugas, ${g.queue} orang menunggu.`, ...addStaff(g, 'Tugaskan petugas ke gate ini.') };
    }
    if (g.stalled) {
      return {
        cause: `Ada ${g.queue} orang antre, tetapi tidak ada scan diterima ${T.STALL_MIN} menit terakhir.`,
        advice: 'Hubungi petugas. Periksa perangkat pemindai dan jaringan.',
      };
    }
    if (g.rejects) {
      return {
        cause: `${g.rejects.count} dari ${g.rejects.total} scan ditolak, terbanyak karena ${g.rejects.reason}.`,
        advice: 'Buka meja bantuan di samping gate agar penolakan tidak menahan antrean.',
      };
    }
    if (g.queue === null) {
      return {
        cause: `Laju ${num(g.throughput)}/mnt sudah mendekati kapasitas ${num(g.capacity)}/mnt.`,
        advice: 'Minta petugas menghitung antrean.',
      };
    }
    if (g.observed && g.throughput < T.SLOW_RATIO * g.capacity) {
      if (g.staffAge < T.STAFF_SETTLE_MIN) {
        return {
          cause: `Jumlah petugas baru berubah. Laju masih ${num(g.throughput)}/mnt dari kapasitas ${num(g.capacity)}/mnt.`,
          advice: 'Tunggu beberapa menit dan pastikan petugas sudah di tempat.',
        };
      }
      return {
        cause: `Pemeriksaan lebih lambat dari biasanya: ${num(g.throughput)}/mnt dari kapasitas ${num(g.capacity)}/mnt.`,
        advice: 'Periksa kendala di meja petugas atau ganti perangkatnya.',
      };
    }
    const load = g.arrival ?? g.throughput;
    return {
      cause: load > g.capacity
        ? `Peserta datang ${num(load)}/mnt, kapasitas ${g.staff} petugas hanya ${num(g.capacity)}/mnt.`
        : `Antrean ${g.queue} orang untuk ${g.staff} petugas berkapasitas ${num(g.capacity)}/mnt.`,
      ...addStaff(g, 'Tambah petugas atau buka jalur kedua.'),
    };
  }

  function addStaff(g: GateDetail, fallback: string): Pick<Bottleneck, 'advice' | 'action'> {
    const target = (g.arrival ?? g.throughput) + (g.queue ?? 0) / T.DRAIN_MIN;
    const need = Math.min(T.MAX_STAFF_SUGGESTION, Math.max(1, Math.ceil(target / g.ratePerStaff) - g.staff));
    const donor = gates
      .map((d) => ({ d, spare: d.id === g.id ? 0 : spareStaff(d) }))
      .filter((x) => x.spare > 0)
      .sort((a, b) => b.spare - a.spare)[0];
    if (donor) {
      const count = Math.min(need, donor.spare);
      lent.set(donor.d.id, (lent.get(donor.d.id) ?? 0) + count);
      return {
        advice: `Pindahkan ${count} petugas dari Gate ${donor.d.code}.`,
        action: { type: 'move_staff', fromGateId: donor.d.id, toGateId: g.id, count },
      };
    }
    const quiet = gates
      .filter((d) => d.id !== g.id && d.status === 'clear' && d.staff > 0)
      .sort((a, b) => (a.waitMinutes ?? 0) - (b.waitMinutes ?? 0))[0];
    return { advice: quiet ? `Arahkan peserta ke Gate ${quiet.code} yang masih lancar.` : fallback };
  }

  function spareStaff(d: GateDetail): number {
    if (d.status !== 'clear') return 0;
    const staff = d.staff - (lent.get(d.id) ?? 0);
    const load = Math.max(d.throughput, d.arrival ?? 0);
    const keep = Math.max(1, Math.ceil(load / (d.ratePerStaff * T.DONOR_MAX_UTILIZATION)));
    return Math.max(0, staff - keep);
  }
}

function gateTitle(g: GateDetail): string {
  const label = `Gate ${g.code}`;
  if (g.status === 'clear') return `${label}: banyak tiket ditolak`;
  const word = { stuck: 'macet', dense: 'padat', busy: 'ramai', closed: 'tutup' }[g.status];
  return g.waitMinutes && g.waitMinutes >= 1 ? `${label} ${word}, tunggu ±${Math.floor(g.waitMinutes)} menit` : `${label} ${word}`;
}

function forecastEntry(input: EngineInput, gates: GateDetail[]): Forecast {
  const { now, event, tickets } = input;
  const remaining = Math.max(0, Math.round(tickets.active * event.showRate) - tickets.checkedIn);
  const capacityPerMin = gates.reduce((sum, g) => sum + (g.isOpen ? (g.observed ? g.throughput : g.capacity) : 0), 0);
  const from = Math.max(now, event.gatesOpenAt);
  const minutesLeft = Math.max(0, (event.startsAt - from) / MINUTE);
  return {
    remaining,
    capacityPerMin,
    lateCount: Math.max(0, Math.ceil(remaining - capacityPerMin * minutesLeft)),
    clearsAt: capacityPerMin > 0 ? Math.round(from + (remaining / capacityPerMin) * MINUTE) : null,
  };
}

function forecastBottleneck(input: EngineInput, f: Forecast): Bottleneck[] {
  const untilStart = (input.event.startsAt - input.now) / MINUTE;
  const expected = input.tickets.active * input.event.showRate;
  if (untilStart <= 0 || untilStart > T.FORECAST_LEAD_MIN) return [];
  if (f.lateCount < Math.max(T.FORECAST_MIN_PEOPLE, expected * T.FORECAST_MIN_RATIO)) return [];
  return [{
    key: 'forecast',
    kind: 'forecast',
    severity: f.lateCount >= expected * T.FORECAST_SERIOUS_RATIO ? 'serious' : 'warning',
    title: `±${f.lateCount} peserta belum masuk saat acara mulai`,
    cause: `Masih ${f.remaining} orang diperkirakan datang, sedangkan semua gate melayani ${num(f.capacityPerMin)}/mnt.`,
    advice: 'Tambah petugas, buka gate lain, atau mundurkan jam mulai.',
    impact: f.lateCount,
  }];
}

function workBottlenecks(input: EngineInput): Bottleneck[] {
  const { now, deps } = input;
  const openTasks = new Map(input.tasks.filter((t) => t.status !== 'done').map((t) => [t.id, t]));
  const heldBy = (ids: Iterable<number>) => [...ids].filter((id) => openTasks.has(id));

  const lateVendors = input.vendors.filter(
    (v) => (v.status === 'contacted' || v.status === 'confirmed') && v.arriveAt !== null && v.arriveAt < now,
  );
  const lateVendorIds = new Set(lateVendors.map((v) => v.id));

  const vendors = lateVendors.map((v): Bottleneck => {
    const held = new Set<number>();
    for (const t of openTasks.values()) if (t.vendorId === v.id) {
      held.add(t.id);
      for (const id of downstream(deps, t.id)) held.add(id);
    }
    const impact = heldBy(held).length;
    const late = (now - v.arriveAt!) / MINUTE;
    return {
      key: `vendor:${v.id}`,
      kind: 'vendor',
      severity: late >= T.LATE_CRITICAL_MIN || impact >= T.CRITICAL_IMPACT ? 'critical' : 'serious',
      title: `${v.name} terlambat ${duration(late)}`,
      cause: impact ? `Belum tiba dan menahan ${impact} tugas.` : 'Belum tiba sesuai jadwal.',
      advice: 'Hubungi vendor dan pastikan perkiraan tibanya.',
      impact,
    };
  });

  const isLate = (t: EngineTask) => t.status === 'blocked' || (t.dueAt !== null && t.dueAt < now);
  const troubled = new Set(
    [...openTasks.values()].filter((t) => isLate(t) || (t.vendorId !== null && lateVendorIds.has(t.vendorId))).map((t) => t.id),
  );
  /** Tugas yang tertahan masalah lain adalah gejala, jadi cukup akarnya yang ditampilkan. */
  const symptoms = new Set<number>();
  for (const id of troubled) for (const child of downstream(deps, id)) if (!downstream(deps, child).has(id)) symptoms.add(child);

  const tasks = [...openTasks.values()]
    .filter((t) => isLate(t) && !symptoms.has(t.id) && !(t.vendorId !== null && lateVendorIds.has(t.vendorId)))
    .map((t): Bottleneck => {
      const impact = heldBy(downstream(deps, t.id)).length;
      const late = t.dueAt !== null && t.dueAt < now ? (now - t.dueAt) / MINUTE : 0;
      const severity: Severity = impact >= T.CRITICAL_IMPACT ? 'critical' : impact > 0 || late >= T.LATE_CRITICAL_MIN ? 'serious' : 'warning';
      const who = t.assignee ? `Penanggung jawab: ${t.assignee}.` : 'Belum ada penanggung jawab.';
      return {
        key: `task:${t.id}`,
        kind: 'task',
        severity,
        title: t.status === 'blocked' ? `${t.title} terhambat` : `${t.title} lewat tenggat ${duration(late)}`,
        cause: impact ? `Menahan ${impact} tugas lain. ${who}` : who,
        advice: t.assignee ? `Tanyakan kendalanya ke ${t.assignee}.` : 'Tunjuk penanggung jawab.',
        impact,
      };
    });
  return [...vendors, ...tasks];
}

/** Semua tugas yang menunggu `taskId`, langsung maupun berantai. */
export function downstream(deps: TaskDep[], taskId: number): Set<number> {
  const found = new Set<number>();
  const stack = [taskId];
  while (stack.length) {
    const current = stack.pop()!;
    for (const d of deps) if (d.dependsOnId === current && d.taskId !== taskId && !found.has(d.taskId)) {
      found.add(d.taskId);
      stack.push(d.taskId);
    }
  }
  return found;
}

/** Apakah menjadikan `dependsOnId` prasyarat bagi `taskId` membentuk lingkaran. */
export function wouldCycle(deps: TaskDep[], taskId: number, dependsOnId: number): boolean {
  return taskId === dependsOnId || downstream(deps, taskId).has(dependsOnId);
}

const KIND_ORDER = { gate: 0, forecast: 1, vendor: 2, task: 3 };
const rank = (s: Severity | undefined) => (s === 'critical' ? 0 : s === 'serious' ? 1 : s === 'warning' ? 2 : 3);
const compare = (a: Bottleneck, b: Bottleneck) =>
  rank(a.severity) - rank(b.severity) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.impact - a.impact;

function publicGate(g: GateDetail): GateAnalysis {
  const { ratePerStaff: _r, queueSince: _q, stalled: _s, observed: _o, staffAge: _a, rejects: _j, ...rest } = g;
  return rest;
}

const num = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');
function duration(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m} menit`;
  if (m < 48 * 60) return `${Math.round(m / 60)} jam`;
  return `${Math.round(m / 1440)} hari`;
}
