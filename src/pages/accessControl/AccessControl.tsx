// src/pages/accessControl/AccessControl.tsx
import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, UserPlus, Plus } from 'lucide-react';
import VariableHeader from '../../mainComponents/ui/VariableHeader';
import AccessControlTabBar, { type AccessControlTab } from './views/AccessControlTabBar';
import UsersTable from './views/UsersTable';
import InviteUserModal from './views/InviteUserModal';
import EditUserModal from './views/EditUserModal';
import RolesList from './views/RolesList';
import RoleFormModal from './views/RoleFormModal';
import { useAccessControlUsers } from './logic/useAccessControlUsers';
import { useAccessControlRoles } from './logic/useAccessControlRoles';
import { getAccessControlData, type AccessControlUser, type Role } from '../../services/accessControl';
import { useAuthContext } from '../../contexts/AuthContext';
import { AdminVerificationRequired, adminVerificationMessage } from '../../services/security/adminStepUp';

type AccessControlData = Awaited<ReturnType<typeof getAccessControlData>>;
type PageState =
  | { status: 'loading' }
  | { status: 'ready'; data: AccessControlData }
  | { status: 'locked'; message: string; verify?: () => Promise<string> }
  | { status: 'error' };

async function loadPage(token: Promise<string | undefined>): Promise<PageState> {
  try {
    const accessToken = await token;
    if (!accessToken) throw new Error('Not authenticated');
    return { status: 'ready', data: await getAccessControlData(accessToken) };
  } catch (error) {
    return error instanceof AdminVerificationRequired
      ? { status: 'locked', message: error.message, verify: error.retry }
      : { status: 'error' };
  }
}

const AccessControl: React.FC = () => {
  const { getAccessToken } = useAuthContext();
  const [state, setState] = useState<PageState>({ status: 'loading' });
  const [retryCount, setRetryCount] = useState(0);
  const load = useRef<{ retryCount: number; result: Promise<PageState> }>();

  useEffect(() => {
    let active = true;
    // Share the in-flight load across effect replays and auth context renders.
    if (load.current?.retryCount !== retryCount) {
      load.current = { retryCount, result: loadPage(getAccessToken()) };
    }
    void load.current.result.then(result => {
      if (active) setState(result);
    });
    return () => { active = false; };
  }, [getAccessToken, retryCount]);

  const retry = () => {
    const nextAttempt = retryCount + 1;
    if (state.status === 'locked' && state.verify) {
      const verify = state.verify;
      // Invoke directly from the click so the browser permits the verification window.
      const token = verify().catch(error => {
        throw new AdminVerificationRequired(adminVerificationMessage(error), verify);
      });
      load.current = { retryCount: nextAttempt, result: loadPage(token) };
    }
    setState({ status: 'loading' });
    setRetryCount(nextAttempt);
  };

  return (
    <div className="space-y-8">
      <VariableHeader
        title="Access Control"
        subtitle="Manage users, roles, and page permissions"
        Icon={ShieldCheck}
      />
      {state.status === 'ready' && <AccessControlContent data={state.data} />}
      {state.status === 'loading' && <p role="status">Loading Access Control…</p>}
      {(state.status === 'locked' || state.status === 'error') && (
        <section className="rounded-lg border border-gray-200 bg-white p-6 text-center">
          <p role="status" className="mb-4 text-gray-900">
            {state.status === 'locked'
              ? state.message
              : 'Access Control could not be loaded.'}
          </p>
          <button
            type="button"
            onClick={retry}
            className="rounded-lg bg-orange-600 px-4 py-2 text-white hover:bg-orange-700"
          >
            {state.status === 'locked' ? 'Verify Administrator Access' : 'Try Again'}
          </button>
        </section>
      )}
    </div>
  );
};

const AccessControlContent = ({ data }: { data: AccessControlData }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<AccessControlTab>(
    (searchParams.get('tab') as AccessControlTab) || 'users'
  );

  const { users, changeUserRole, removeUser } = useAccessControlUsers(data.users);
  const { roles, pages, features, isLoading: rolesLoading, addRole, editRole, removeRole } = useAccessControlRoles(data);

  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editingUser, setEditingUser] = useState<AccessControlUser | null>(null);

  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);

  const handleTabChange = (tab: AccessControlTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const handleCreateRole = () => {
    setEditingRole(null);
    setShowRoleModal(true);
  };

  const handleEditRole = (role: Role) => {
    setEditingRole(role);
    setShowRoleModal(true);
  };

  const handleRoleModalClose = () => {
    setShowRoleModal(false);
    setEditingRole(null);
  };

  return (
    <div className="space-y-8">
      <AccessControlTabBar activeTab={activeTab} onTabChange={handleTabChange} />

      <div className="space-y-6">
        {activeTab === 'users' && (
          <>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-gray-900">Users</h2>
                <p className="text-sm text-gray-600 mt-1">
                  Everyone with access to this workspace
                </p>
              </div>
              <button
                disabled
                title="Email invites aren't available yet"
                onClick={() => setShowInviteModal(true)}
                className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg opacity-50 cursor-not-allowed"
              >
                <UserPlus className="w-5 h-5" />
                Invite user
              </button>
            </div>

            <UsersTable users={users} isLoading={false} onEditUser={setEditingUser} />

            {showInviteModal && (
              <InviteUserModal roles={roles} onClose={() => setShowInviteModal(false)} />
            )}

            {editingUser && (
              <EditUserModal
                user={editingUser}
                pages={pages}
                features={features}
                roles={roles}
                onClose={() => setEditingUser(null)}
                onSave={(roleId, overrides) => changeUserRole(editingUser.id, roleId, overrides).then(() => undefined)}
                onDelete={() => removeUser(editingUser.id)}
              />
            )}
          </>
        )}

        {activeTab === 'roles' && (
          <>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-gray-900">Roles & permissions</h2>
                <p className="text-sm text-gray-600 mt-1">
                  Define what each role can access. Superuser always has full access.
                </p>
              </div>
              <button
                onClick={handleCreateRole}
                className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors"
              >
                <Plus className="w-5 h-5" />
                Add role
              </button>
            </div>

            <RolesList roles={roles} pages={pages} isLoading={rolesLoading} onEditRole={handleEditRole} />

            {showRoleModal && (
              <RoleFormModal
                role={editingRole}
                pages={pages}
                features={features}
                canDelete={
                  !!editingRole &&
                  !editingRole.isSuperuser &&
                  !editingRole.isSystem &&
                  roles.filter((r) => !r.isSuperuser).length > 1
                }
                onClose={handleRoleModalClose}
                onSave={(input) =>
                  editingRole ? editRole(editingRole.id, input) : addRole(input)
                }
                onDelete={editingRole ? () => removeRole(editingRole.id) : undefined}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default AccessControl;
