export type Role = 'admin' | 'coordinator' | 'gate' | 'crew';
export type EventStatus = 'draft' | 'open' | 'closed' | 'finished';
export type GateStatus = 'clear' | 'busy' | 'dense' | 'stuck' | 'closed';
export type ScanResult = 'accepted' | 'duplicate' | 'unpaid' | 'cancelled' | 'wrong_event' | 'unknown';
export type TaskStatus = 'todo' | 'doing' | 'blocked' | 'done';
export type VendorStatus = 'contacted' | 'confirmed' | 'arrived' | 'done' | 'cancelled';
export type Duty = 'off' | 'on' | 'break' | 'done';
export type Severity = 'critical' | 'serious' | 'warning';
export type Confidence = 'high' | 'medium' | 'low';

export interface EngineGate {
  id: number;
  code: string;
  name: string;
  isOpen: boolean;
  staff: number;
  ratePerStaff: number;
  /** Kapan jumlah petugas yang bertugas terakhir berubah. */
  staffChangedAt?: number | null;
}
export interface EngineScan {
  gateId: number;
  at: number;
  result: ScanResult;
}
export interface EngineReport {
  gateId: number;
  count: number;
  at: number;
}
export interface EngineTask {
  id: number;
  title: string;
  status: TaskStatus;
  dueAt: number | null;
  vendorId: number | null;
  assignee: string | null;
}
export interface TaskDep {
  taskId: number;
  dependsOnId: number;
}
export interface EngineVendor {
  id: number;
  name: string;
  status: VendorStatus;
  arriveAt: number | null;
}
export interface EngineInput {
  now: number;
  event: { startsAt: number; gatesOpenAt: number; endsAt: number; showRate: number };
  gates: EngineGate[];
  scans: EngineScan[];
  reports: EngineReport[];
  tickets: { active: number; checkedIn: number };
  tasks: EngineTask[];
  deps: TaskDep[];
  vendors: EngineVendor[];
}

export interface GateAnalysis {
  id: number;
  code: string;
  name: string;
  isOpen: boolean;
  staff: number;
  capacity: number;
  throughput: number;
  arrival: number | null;
  queue: number | null;
  waitMinutes: number | null;
  status: GateStatus;
  confidence: Confidence;
  reportedAt: number | null;
}
export interface MoveStaffAction {
  type: 'move_staff';
  fromGateId: number;
  toGateId: number;
  count: number;
}
export interface Bottleneck {
  key: string;
  kind: 'gate' | 'forecast' | 'task' | 'vendor';
  severity: Severity;
  title: string;
  cause: string;
  advice: string;
  /** Gate dan prakiraan: jumlah orang. Tugas dan vendor: jumlah tugas yang tertahan. */
  impact: number;
  action?: MoveStaffAction;
}
export interface Forecast {
  remaining: number;
  capacityPerMin: number;
  lateCount: number;
  clearsAt: number | null;
}
export interface Analysis {
  gates: GateAnalysis[];
  bottlenecks: Bottleneck[];
  forecast: Forecast;
}
