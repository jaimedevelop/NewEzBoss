import { adminFetch, AdminVerificationRequired, type AdminVerificationAttempt } from '../security/adminStepUp';
// src/services/accessControl/accessControl.api.ts

const API_URL = import.meta.env.VITE_API_URL as string;

export async function apiRequest<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {},
  attempt?: AdminVerificationAttempt
): Promise<T> {
  const response = await adminFetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  }, undefined, attempt);

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 403 && body.code === 'ADMIN_STEP_UP_REQUIRED') {
      throw new AdminVerificationRequired(body.error);
    }
    throw new Error(body.error || `Request failed: ${response.status}`);
  }

  if (response.status === 204) return undefined as T;
  return response.json();
}
