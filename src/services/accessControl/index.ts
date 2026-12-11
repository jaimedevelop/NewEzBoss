// src/services/accessControl/index.ts

export type {
  AccessControlUser,
  CreateRoleInput,
  FeatureDefinition,
  MyPermissions,
  PageDefinition,
  Role,
  UpdateRoleInput,
} from './accessControl.types';

export { getAccessControlData, getRoleConfiguration, getMyPermissions } from './accessControl.queries';
export { updateUserRole, deleteUser, createRole, updateRole, deleteRole } from './accessControl.mutations';
