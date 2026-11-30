import { removeBrowserItem } from '../security/browserStorage';
import type { EmployeePortal, EmployeeTask, EmployeeWorkday, EmployeeMedia } from './employee.types';

const API_URL = import.meta.env.VITE_API_URL as string;
const SESSION_KEY = 'ezboss.employee.portal.session';
removeBrowserItem('sessionStorage', SESSION_KEY);
let sessionToken: string | null = null;
export const getEmployeeSession = () => sessionToken;
export const saveEmployeeSession = (token: string) => { sessionToken = token; };
export const clearEmployeeSession = () => { sessionToken = null; removeBrowserItem('sessionStorage', SESSION_KEY); };

async function request<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
  const token = getEmployeeSession();
  const headers = new Headers(init.headers);
  if (authenticated && token) headers.set('Authorization', `Bearer ${token}`);
  // Browser supplies the boundary for FormData. JSON is the only body we label.
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Unable to reach the employee portal.'), { status: response.status });
  return body as T;
}
export async function exchangeEmployeeInvite(token: string) { return request<{ token: string; expiresInSeconds: number }>('/employee/access/exchange', { method: 'POST', body: JSON.stringify({ token }) }, false); }
export const getEmployeeMe = () => request<EmployeePortal>('/employee/me');
export const saveEmployeeOnboarding = (profile: { firstName: string; lastName: string; phone: string }) => request<EmployeePortal>('/employee/onboarding', { method: 'PUT', body: JSON.stringify(profile) });
export const clockInLocation = (action: string) =>
  action === 'clock-in' && navigator.geolocation
    ? new Promise<{ latitude: number; longitude: number } | undefined>(resolve => {
      const timeout = window.setTimeout(() => resolve(undefined), 8000);
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          window.clearTimeout(timeout);
          resolve({ latitude: coords.latitude, longitude: coords.longitude });
        },
        () => {
          window.clearTimeout(timeout);
          resolve(undefined);
        },
        { timeout: 5000, maximumAge: 0, enableHighAccuracy: true },
      );
    })
    : Promise.resolve(undefined);

export const employeeAttendance = async (action: 'clock-in' | 'start-break' | 'end-break' | 'start-lunch' | 'end-lunch' | 'clock-out') => {
  const location = await clockInLocation(action);
  return request<{ workday: EmployeeWorkday; serverNow: string }>(`/employee/attendance/${action}`, {
    method: 'POST', body: JSON.stringify({ location }),
  });
};
export const getEmployeeTasks = () => request<{ tasks: EmployeeTask[] }>('/employee/tasks');
export const completeEmployeeTask = (taskId: string) => request<{ task: EmployeeTask; alreadyCompleted: boolean }>(`/employee/tasks/${encodeURIComponent(taskId)}/complete`, { method: 'POST', body: JSON.stringify({}) });
export const uploadEmployeeTaskPhoto = (taskId: string, file: File, idempotencyKey: string) => { const data = new FormData(); data.append('file', file); return request<{ media: EmployeeMedia }>(`/employee/tasks/${encodeURIComponent(taskId)}/photos`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: data }); };

// Components accept this adapter so legacy links keep their existing authentication.
export interface EmployeeJobClient {
  getTasks: typeof getEmployeeTasks;
  completeTask: typeof completeEmployeeTask;
  uploadPhoto: typeof uploadEmployeeTaskPhoto;
  attendance: typeof employeeAttendance;
}
export const legacyEmployeeClient: EmployeeJobClient = { getTasks: getEmployeeTasks, completeTask: completeEmployeeTask, uploadPhoto: uploadEmployeeTaskPhoto, attendance: employeeAttendance };
