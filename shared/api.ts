import type { Analysis, Duty, EventStatus, Role, ScanResult, Severity, TaskStatus, VendorStatus } from './types.ts';

export type Payment = 'free' | 'pending' | 'paid';
export type Priority = 'low' | 'normal' | 'high';

export interface User { id: number; name: string; email: string; role: Role; active: boolean }
export interface EventInfo {
  id: number; slug: string; name: string; description: string; venue: string;
  startsAt: number; endsAt: number; gatesOpenAt: number; utcOffset: number; showRate: number; status: EventStatus;
}
export interface Gate { id: number; code: string; name: string; ratePerStaff: number; isOpen: boolean }
export interface TicketType { id: number; name: string; price: number; quota: number; sold: number }
export interface Member {
  id: number; userId: number; name: string; role: Role; division: string; position: string; gateId: number | null; duty: Duty;
}
export interface EventDetail extends EventInfo { gates: Gate[]; ticketTypes: TicketType[]; me: Member | null }
export interface EventSummary extends EventInfo { active: number; checkedIn: number }
export interface PublicEvent extends Omit<EventInfo, 'id' | 'showRate' | 'status'> { ticketTypes: { id: number; name: string; price: number; left: number }[] }
export interface PublicTicket {
  code: string; holderName: string; typeName: string; price: number; payment: Payment; status: 'active' | 'cancelled';
  checkedInAt: number | null; gateCode: string | null; gateName: string | null;
  eventName: string; venue: string; startsAt: number; gatesOpenAt: number; utcOffset: number; slug: string;
}
export interface TicketRow {
  id: number; code: string; holderName: string; email: string; phone: string; organization: string; typeName: string; price: number;
  payment: Payment; status: 'active' | 'cancelled'; gateCode: string | null; checkedInAt: number | null; createdAt: number;
}
export interface ScanReply {
  result: ScanResult; scannedAt: number; holderName: string | null; typeName: string | null;
  checkedInAt: number | null; checkedInGate: string | null;
}
export interface Task {
  id: number; title: string; description: string; memberId: number | null; memberName: string | null; vendorId: number | null; vendorName: string | null;
  priority: Priority; status: TaskStatus; dueAt: number | null; dependsOn: number[];
}
export interface Vendor {
  id: number; name: string; category: string; contactName: string; phone: string; fee: number; notes: string;
  arriveAt: number | null; arrivedAt: number | null; status: VendorStatus;
}
export interface Incident {
  id: number; key: string; severity: Severity; title: string; openedAt: number; lastSeenAt: number; closedAt: number | null;
}
export interface LiveSnapshot {
  now: number;
  stats: { active: number; checkedIn: number; pending: number; onDuty: number; openTasks: number };
  analysis: Analysis;
  /** Scan diterima per 5 menit sejak gate dibuka. */
  arrivals: { at: number; count: number }[];
  feed: { id: number; at: number; gateCode: string; holderName: string | null; result: ScanResult }[];
}
