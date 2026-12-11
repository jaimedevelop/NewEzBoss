import type { AdminVerificationAttempt } from '../security/adminStepUp';
// src/services/accessControl/accessControl.queries.ts
import { apiRequest } from './accessControl.api';
import type { AccessControlUser, FeatureDefinition, MyPermissions, PageDefinition, Role } from './accessControl.types';

function getUsers(accessToken: string, attempt: AdminVerificationAttempt): Promise<AccessControlUser[]> {
  return apiRequest('/users', accessToken, {}, attempt);
}

export function getMyPermissions(accessToken: string): Promise<MyPermissions> {
  return apiRequest('/users/me', accessToken);
}

function getRoles(accessToken: string, attempt: AdminVerificationAttempt): Promise<Role[]> {
  return apiRequest('/roles', accessToken, {}, attempt);
}

function getPages(accessToken: string, attempt: AdminVerificationAttempt): Promise<PageDefinition[]> {
  return apiRequest('/roles/pages', accessToken, {}, attempt);
}

function getFeatures(accessToken: string, attempt: AdminVerificationAttempt): Promise<FeatureDefinition[]> {
  return apiRequest('/roles/features', accessToken, {}, attempt);
}

export async function getRoleConfiguration(accessToken: string, attempt: AdminVerificationAttempt = {}) {
  const [roles, pages, features] = await Promise.all([
    getRoles(accessToken, attempt),
    getPages(accessToken, attempt),
    getFeatures(accessToken, attempt),
  ]);
  return { roles, pages, features };
}

export async function getAccessControlData(accessToken: string) {
  const attempt: AdminVerificationAttempt = {};
  const [users, configuration] = await Promise.all([
    getUsers(accessToken, attempt),
    getRoleConfiguration(accessToken, attempt),
  ]);
  return { users, ...configuration };
}
