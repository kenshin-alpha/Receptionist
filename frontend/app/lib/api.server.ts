import 'server-only';
import { cookies } from 'next/headers';
import type {
  Appointment,
  Clinic,
  Hours,
  Patient,
  Practitioner,
  Service,
} from './api';

const BASE = process.env.INTERNAL_API_URL ?? 'http://localhost:3001';

async function authHeaders(): Promise<HeadersInit> {
  const store = await cookies();
  const all = store.getAll();
  const cookie = all.map((c) => `${c.name}=${c.value}`).join('; ');
  return cookie ? { cookie } : {};
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: await authHeaders(),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

export const api = {
  async me(): Promise<{ clinic: Clinic | null }> {
    try {
      return await get<{ clinic: Clinic }>('/auth/me');
    } catch {
      return { clinic: null };
    }
  },

  bootstrap(_clinicId: string) {
    return get<{
      clinic: Clinic;
      practitioners: Practitioner[];
      services: Service[];
      patients: Patient[];
    }>('/clinics/bootstrap');
  },

  summary(_clinicId: string) {
    return get<{
      upcomingCount: number;
      nextUp: Appointment[];
      totalConversations: number;
    }>('/clinics/summary');
  },

  listAppointments(): Promise<Appointment[]> {
    return get<Appointment[]>('/clinics/appointments');
  },

  listServices() {
    return get<Service[]>('/admin/services');
  },

  listPractitioners() {
    return get<Practitioner[]>('/admin/practitioners');
  },

  listHours() {
    return get<Hours[]>('/admin/hours');
  },

  listConversations(_clinicId: string) {
    return get<any[]>('/conversations');
  },

  getConversation(id: string) {
    return get<{ conversation: any; messages: any[]; actions: any[] }>(`/conversations/${id}`);
  },
};
