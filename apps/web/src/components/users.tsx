'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X, Pencil } from 'lucide-react';
import { mutate } from './api';
export type UserRow = {
  id: string;
  name: string;
  email: string;
  active: boolean;
  version: number;
  roles: { role: { code: string; name: string } }[];
};
export function UserAdmin({ users, mode }: { users: UserRow[]; mode: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<UserRow | null | undefined>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">WORKSPACE ADMINISTRATION</div>
          <h1>The right access for every person.</h1>
          <p>Assign permissions and deactivate accounts without losing their history.</p>
        </div>
        <button
          className="button primary"
          onClick={() => {
            setError('');
            setEditing(null);
          }}
        >
          <Plus size={15} />
          Add account
        </button>
      </div>
      <section className="panel table-panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Person</th>
                <th>Roles</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.name}</strong>
                    <small style={{ display: 'block', marginTop: 4 }}>{user.email}</small>
                  </td>
                  <td>{user.roles.map((r) => r.role.name).join(', ')}</td>
                  <td>
                    <span className={'status ' + (user.active ? 'active' : 'draft')}>
                      {user.active ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </td>
                  <td>
                    <button
                      className="icon-button"
                      aria-label={`Edit ${user.name}`}
                      onClick={() => {
                        setError('');
                        setEditing(user);
                      }}
                    >
                      <Pencil size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {editing !== undefined && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="user-title">
            <div className="modal-heading">
              <h2 id="user-title">{editing ? 'Edit account' : 'Add account'}</h2>
              <button
                className="icon-button"
                aria-label="Close"
                onClick={() => setEditing(undefined)}
              >
                <X size={20} />
              </button>
            </div>
            <form
              key={editing?.id ?? 'new'}
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                setBusy(true);
                const f = new FormData(e.currentTarget);
                const data = {
                  name: f.get('name'),
                  active: f.get('active') === 'on',
                  roles: f.getAll('roles'),
                  ...(editing
                    ? { version: editing.version }
                    : {
                        email: f.get('email'),
                        ...(mode !== 'cognito'
                          ? { password: f.get('password') }
                          : { subject: f.get('subject') }),
                      }),
                };
                try {
                  await mutate(
                    'users' + (editing ? '/' + editing.id : ''),
                    data,
                    editing ? 'PATCH' : 'POST',
                  );
                  setEditing(undefined);
                  router.refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Request failed.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="form-grid">
                <label>
                  Full name
                  <input name="name" defaultValue={editing?.name} required minLength={2} />
                </label>
                {!editing && (
                  <>
                    <label>
                      Email
                      <input name="email" type="email" required />
                    </label>
                    {mode !== 'cognito' ? (
                      <label>
                        Temporary password
                        <input
                          name="password"
                          type="password"
                          minLength={14}
                          required
                          autoComplete="new-password"
                        />
                      </label>
                    ) : (
                      <label>
                        Verified Cognito subject
                        <input name="subject" required />
                      </label>
                    )}
                  </>
                )}
              </div>
              <label>
                Roles
                <select
                  name="roles"
                  multiple
                  defaultValue={editing?.roles.map((r) => r.role.code) ?? ['operator']}
                  required
                  size={5}
                >
                  <option value="admin">Administrator</option>
                  <option value="director">Director</option>
                  <option value="reviewer">Operations manager</option>
                  <option value="operator">Operations specialist</option>
                  <option value="auditor">Read-only auditor</option>
                </select>
              </label>
              <label className="checkbox-label">
                <input name="active" type="checkbox" defaultChecked={editing?.active ?? true} />{' '}
                Account enabled
              </label>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setEditing(undefined)}
                >
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  Save access
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
