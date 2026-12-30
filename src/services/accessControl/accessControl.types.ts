// src/services/accessControl/accessControl.types.ts

export interface PageDefinition {
  key: string;
  label: string;
}

export interface FeatureDefinition {
  key: string;
  pageKey: string;
  label: string;
}

export interface Role {
  id: number;
  name: string;
  description: string | null;
  isSuperuser: boolean;
  isSystem: boolean;
  pageKeys: string[] | '*';
  featureKeys: string[] | '*';
  createdAt: string;
  updatedAt: string;
}

export type PermissionOverrides = Partial<Record<'pages' | 'features', Record<string, boolean>>>;

export interface AccessControlUser {
  permissionOverrides?: PermissionOverrides;
  id: number;
  auth0Id: string | null;
  email: string;
  displayName: string | null;
  status: string;
  roleId: number | null;
  roleName: string | null;
  isSuperuser: boolean | null;
  createdAt: string;
  updatedAt: string;
}

export interface MyPermissions {
  id: number;
  auth0Id: string | null;
  email: string;
  displayName: string | null;
  roleId: number | null;
  roleName: string | null;
  isSuperuser: boolean;
  pageKeys: string[] | '*';
  featureKeys: string[] | '*';
}

export interface CreateRoleInput {
  name: string;
  description?: string;
  pageKeys: string[];
  featureKeys: string[];
}

export interface UpdateRoleInput {
  name?: string;
  description?: string;
  pageKeys?: string[];
  featureKeys?: string[];
}
