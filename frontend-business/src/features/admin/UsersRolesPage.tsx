import { Edit2, KeyRound, Plus, Unlock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { fetchAllPaged } from '../../lib/exportUtils';
import { fetchBranches, type BranchItem } from '../fleet/fleetApi';
import { adminApi, type PermissionRow, type RoleRow, type StaffUserRow } from './adminApi';

export function UsersRolesPage() {
  const { showSuccess, showError } = useToast();
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<StaffUserRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);
  const [mappings, setMappings] = useState<{ roleID: number; permissionID: number }[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);

  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUser, setEditingUser] = useState<StaffUserRow | null>(null);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleID, setRoleID] = useState('');
  const [branchID, setBranchID] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [resetTarget, setResetTarget] = useState<StaffUserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, rRes, bRes] = await Promise.all([
        adminApi.listUsers({ page, pageSize: 20, q: search }),
        adminApi.getRolesAndPermissions(),
        fetchBranches(),
      ]);
      setUsers(uRes.data);
      setTotal(uRes.pagination.total);
      setRoles(rRes.roles);
      setPermissions(rRes.permissions);
      setMappings(rRes.mappings);
      setBranches(bRes.items);
      if (!roleID && rRes.roles[0]) setRoleID(String(rRes.roles[0].roleID));
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load users & roles');
    } finally {
      setLoading(false);
    }
  }, [page, search, roleID, showError]);

  useEffect(() => {
    load();
  }, [load]);

  function openNewUser() {
    setEditingUser(null);
    setUsername('');
    setEmail('');
    setPassword('');
    setRoleID(roles[0] ? String(roles[0].roleID) : '');
    setBranchID('');
    setIsActive(true);
    setShowUserForm(true);
  }

  function openEditUser(u: StaffUserRow) {
    setEditingUser(u);
    setUsername(u.username);
    setEmail(u.email);
    setPassword('');
    setRoleID(String(u.roleID));
    setBranchID(u.branchID ? String(u.branchID) : '');
    setIsActive(Boolean(u.isActive));
    setShowUserForm(true);
  }

  async function saveUser(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingUser) {
        await adminApi.updateUser(editingUser.userID, {
          username,
          email,
          roleID: Number(roleID),
          branchID: branchID ? Number(branchID) : null,
          isActive,
        });
        showSuccess('User updated');
      } else {
        await adminApi.createUser({
          username,
          email,
          password,
          roleID: Number(roleID),
          branchID: branchID ? Number(branchID) : null,
          isActive,
        });
        showSuccess('User created');
      }
      setShowUserForm(false);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to save user');
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await adminApi.resetUserPassword(resetTarget.userID, newPassword);
      showSuccess(`Password reset for ${resetTarget.username}`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to reset password');
    }
  }

  async function togglePermission(targetRoleID: number, permissionID: number) {
    const current = mappings.filter((m) => m.roleID === targetRoleID).map((m) => m.permissionID);
    const next = current.includes(permissionID)
      ? current.filter((id) => id !== permissionID)
      : [...current, permissionID];
    try {
      await adminApi.updateRolePermissions(targetRoleID, next);
      showSuccess('Role permissions updated');
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to update role permissions');
    }
  }

  const columns: ColumnDef<StaffUserRow>[] = [
    {
      key: 'username',
      header: 'Username',
      render: (u) => <span className="font-medium text-slate-900">{u.username}</span>,
      csvValue: (u) => u.username,
    },
    { key: 'email', header: 'Email', render: (u) => u.email, csvValue: (u) => u.email },
    { key: 'role', header: 'Role', render: (u) => u.roleName, csvValue: (u) => u.roleName },
    {
      key: 'branch',
      header: 'Branch',
      render: (u) => u.branchName ?? 'Head Office',
      csvValue: (u) => u.branchName ?? 'Head Office',
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <div className="flex flex-wrap gap-1">
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${u.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {u.isActive ? 'Active' : 'Inactive'}
          </span>
          {u.lockedUntil && (
            <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
              Locked
            </span>
          )}
        </div>
      ),
      csvValue: (u) => `${u.isActive ? 'Active' : 'Inactive'}${u.lockedUntil ? ' (Locked)' : ''}`,
    },
    {
      key: 'lastLogin',
      header: 'Last Login',
      render: (u) => u.lastLoginAt ?? 'Never',
      csvValue: (u) => u.lastLoginAt ?? 'Never',
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (u) => (
        <div className="flex items-center justify-end gap-1">
          <button type="button" onClick={() => openEditUser(u)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="Edit">
            <Edit2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => { setResetTarget(u); setNewPassword(''); }} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="Reset Password">
            <KeyRound className="h-4 w-4" />
          </button>
          {(u.lockedUntil || u.failedLoginCount > 0) && (
            <button
              type="button"
              onClick={async () => {
                await adminApi.unlockUser(u.userID);
                showSuccess(`Unlocked ${u.username}`);
                await load();
              }}
              className="rounded p-1 text-amber-600 hover:bg-amber-50"
              title="Unlock Account"
            >
              <Unlock className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Users &amp; Roles</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage staff accounts, branch assignments, lockouts, and role permissions.
          </p>
        </div>
        {tab === 'users' && (
          <button
            type="button"
            onClick={openNewUser}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            New Staff User
          </button>
        )}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${tab === 'users' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'}`}
        >
          Staff Users ({total})
        </button>
        <button
          type="button"
          onClick={() => setTab('roles')}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${tab === 'roles' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'}`}
        >
          Roles &amp; Permissions
        </button>
      </div>

      {tab === 'users' ? (
        <div className="space-y-4">
          {showUserForm && (
            <form onSubmit={saveUser} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">
                {editingUser ? `Edit ${editingUser.username}` : 'Create Staff User'}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Username *</label>
                  <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Email *</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                {!editingUser && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Initial Password *</label>
                    <input type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Role *</label>
                  <select value={roleID} onChange={(e) => setRoleID(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    {roles.map((r) => (
                      <option key={r.roleID} value={r.roleID}>{r.roleName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Branch (blank = Head Office)</label>
                  <select value={branchID} onChange={(e) => setBranchID(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Head Office (All Branches)</option>
                    {branches.map((b) => (
                      <option key={b.branchID} value={b.branchID}>{b.branchName}</option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5 text-sm text-slate-700">
                  <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                  Active account
                </label>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                  Save User
                </button>
                <button type="button" onClick={() => setShowUserForm(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
                  Cancel
                </button>
              </div>
            </form>
          )}

          {resetTarget && (
            <form onSubmit={handleResetPassword} className="flex flex-wrap items-end gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex-1 min-w-[200px]">
                <label className="mb-1 block text-xs font-medium text-amber-900">
                  New password for {resetTarget.username}
                </label>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <button type="submit" className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700">
                Reset Password
              </button>
              <button type="button" onClick={() => setResetTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">
                Cancel
              </button>
            </form>
          )}

          <DataTable
            columns={columns}
            rows={users}
            rowKey={(u) => u.userID}
            page={page}
            pageSize={20}
            total={total}
            loading={loading}
            search={search}
            searchPlaceholder="Search username or email..."
            exportFilename="staff-users.csv"
            exportTitle="Staff Users"
            onExportAll={() =>
              fetchAllPaged((p, ps) =>
                adminApi.listUsers({ page: p, pageSize: ps, q: search }).then((res) => ({
                  items: res.data,
                  total: res.pagination.total,
                })),
              )
            }
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <ExportMenu
              filename="role-permissions.csv"
              title="Roles & Permissions Matrix"
              rows={permissions}
              columns={[
                { header: 'Permission', value: (perm) => perm.permissionName },
                ...roles.map((role) => ({
                  header: role.roleName,
                  value: (perm: PermissionRow) =>
                    mappings.some((m) => m.roleID === role.roleID && m.permissionID === perm.permissionID)
                      ? 'Yes'
                      : 'No',
                })),
              ]}
            />
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Permission</th>
                {roles.map((r) => (
                  <th key={r.roleID} className="px-4 py-3 text-center">{r.roleName}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {permissions.map((perm) => (
                <tr key={perm.permissionID} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-800">{perm.permissionName}</td>
                  {roles.map((role) => {
                    const checked = mappings.some(
                      (m) => m.roleID === role.roleID && m.permissionID === perm.permissionID,
                    );
                    return (
                      <td key={role.roleID} className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(role.roleID, perm.permissionID)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      )}
    </div>
  );
}
