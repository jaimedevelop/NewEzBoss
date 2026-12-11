// src/pages/accessControl/logic/useAccessControlRoles.ts
import { useCallback, useState } from 'react';
import { useAuthContext } from '../../../contexts/AuthContext';
import {
  createRole,
  deleteRole,
  getRoleConfiguration,
  updateRole,
  type CreateRoleInput,
  type UpdateRoleInput,
} from '../../../services/accessControl';

export function useAccessControlRoles({ roles, pages, features }: Awaited<ReturnType<typeof getRoleConfiguration>>) {
  const { getAccessToken } = useAuthContext();
  const [configuration, setConfiguration] = useState({ roles, pages, features });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRoles = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated');
      setConfiguration(await getRoleConfiguration(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load roles');
    } finally {
      setIsLoading(false);
    }
  }, [getAccessToken]);

  const addRole = useCallback(
    async (input: CreateRoleInput) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated');
      await createRole(token, input);
      await loadRoles();
    },
    [getAccessToken, loadRoles]
  );

  const editRole = useCallback(
    async (roleId: number, input: UpdateRoleInput) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated');
      await updateRole(token, roleId, input);
      await loadRoles();
    },
    [getAccessToken, loadRoles]
  );

  const removeRole = useCallback(
    async (roleId: number) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated');
      await deleteRole(token, roleId);
      await loadRoles();
    },
    [getAccessToken, loadRoles]
  );

  return { ...configuration, isLoading, error, reload: loadRoles, addRole, editRole, removeRole };
}
