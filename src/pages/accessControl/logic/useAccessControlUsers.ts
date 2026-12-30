// src/pages/accessControl/logic/useAccessControlUsers.ts
import { useCallback, useState } from 'react';
import { useAuthContext } from '../../../contexts/AuthContext';
import { updateUserRole, deleteUser, type AccessControlUser } from '../../../services/accessControl';

export function useAccessControlUsers(initialUsers: AccessControlUser[]) {
  const { getAccessToken } = useAuthContext();
  const [users, setUsers] = useState(initialUsers);

  const changeUserRole = useCallback(
    async (userId: number, roleId: number, overrides: AccessControlUser['permissionOverrides']) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated');
      const updated = await updateUserRole(token, userId, roleId, overrides);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      return updated;
    },
    [getAccessToken]
  );

  const removeUser = useCallback(
    async (userId: number) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated');
      await deleteUser(token, userId);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
    },
    [getAccessToken]
  );

  return { users, changeUserRole, removeUser };
}
