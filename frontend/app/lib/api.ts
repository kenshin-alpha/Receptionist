export const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface Clinic {
  id: string;
  slug: string;
  name: string;
  timezone: string;
}

export interface Service {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
}

export interface Practitioner {
  id: string;
  name: string;
}

export interface Patient {
  id: string;
  name: string;
  phone: string;
  email: string | null;
}

export interface Hours {
  id: string;
  dayOfWeek: number;
  opensAt: string;
  closesAt: string;
}

export interface Appointment {
  id: string;
  startsAt: string;
  endsAt: string;
  status: 'booked' | 'completed' | 'cancelled' | 'no_show';
  patient: Patient;
  practitioner: Practitioner;
  service: Service;
  depositStatus: 'none' | 'required' | 'paid';
}

export interface Slot {
  startsAt: string;
  endsAt: string;
  practitionerId: string;
  practitionerName: string;
}

export function formatDateTime(iso: string, tz = 'Europe/Dublin'): string {
  const d = new Date(iso);
  return d.toLocaleString('en-IE', {
    timeZone: tz,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPrice(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`;
}

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
