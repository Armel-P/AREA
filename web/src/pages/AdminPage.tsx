import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiRequest, errorMessage } from '../api';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../dialogs/Modal';
import type { UserSummary } from '../types';

const pageSize = 20;
const searchLimit = 50;

type StatusFilter = 'all' | 'active' | 'blocked';

function AdminPage() {
  const auth = useAuth();
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [userToBlock, setUserToBlock] = useState<UserSummary | null>(null);
  const [blockMessage, setBlockMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const lastRequest = useRef(0);
  const usersTitle = useRef<HTMLHeadingElement>(null);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const loadUsers = useCallback(async () => {
    const request = ++lastRequest.current;
    const active = status === 'all' ? undefined : status === 'active';
    setLoading(true);
    try {
      const [count, list] = await Promise.all([
        apiRequest<{ value: number }>(
          `/api/admin/users/count${active === undefined ? '' : `?active=${active}`}`,
          {},
          auth.token,
        ),
        search
          ? apiRequest<UserSummary[]>('/api/admin/users/search', {
            method: 'POST',
            body: JSON.stringify({ search, limit: searchLimit, active }),
          }, auth.token)
          : apiRequest<UserSummary[]>('/api/admin/users/list', {
            method: 'POST',
            body: JSON.stringify({ begin: page * pageSize, end: (page + 1) * pageSize, active }),
          }, auth.token),
      ]);
      if (request !== lastRequest.current) return;
      if (!search && list.length === 0 && page > 0) {
        setPage(page - 1);
        return;
      }
      setTotal(count.value);
      setUsers(list);
      setError('');
    } catch (requestError) {
      if (request !== lastRequest.current) return;
      setUsers([]);
      setError(errorMessage(requestError, 'Unable to load users.'));
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [auth.token, page, search, status]);

  useEffect(() => {
    void loadUsers();
    return () => {
      lastRequest.current += 1;
    };
  }, [loadUsers]);

  useEffect(() => {
    if (message && document.activeElement === document.body) usersTitle.current?.focus();
  }, [message, users]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setPage(0);
    setSearch(searchInput.trim());
  }

  function clearSearch() {
    setMessage('');
    setPage(0);
    setSearchInput('');
    setSearch('');
  }

  async function switchActive(user: UserSummary, reason?: string) {
    setBusyId(user.id);
    setMessage('');
    setError('');
    try {
      await apiRequest(`/api/admin/switch_active/${encodeURIComponent(user.id)}`, {
        method: 'PATCH',
        body: reason ? JSON.stringify({ message: reason }) : undefined,
      }, auth.token);
      setMessage(`${user.name} is now ${user.active ? 'blocked' : 'active'}.`);
      await loadUsers();
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update this user.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="admin-page">
      <h1>Administration</h1>
      <section aria-labelledby="admin-users-title">
        <h2 id="admin-users-title" ref={usersTitle} tabIndex={-1}>Users ({total})</h2>
        <form className="admin-search" role="search" onSubmit={submitSearch}>
          <label htmlFor="admin-search">Name or email</label>
          <div className="admin-search-row">
            <input
              id="admin-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <button type="submit" className="btn">Search</button>
            {search && (
              <button type="button" className="btn btn-secondary" onClick={clearSearch}>Show all</button>
            )}
          </div>
        </form>
        <label className="admin-filter">
          Status
          <select
            value={status}
            onChange={(event) => {
              setMessage('');
              setPage(0);
              setStatus(event.target.value as StatusFilter);
            }}
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <p className="admin-status" role="status">
          {message
            || (loading && 'Loading users...')
            || (search && !error && (users.length === searchLimit
              ? `Showing the first ${searchLimit} results for "${search}".`
              : `${users.length} ${users.length === 1 ? 'result' : 'results'} for "${search}".`))
            || (!error && users.length === 0 && 'No users found.')}
        </p>
        {users.length > 0 && (
          <div className="admin-table" role="region" aria-label="User list" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Created</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <th scope="row">{user.name}</th>
                    <td>{user.mail}</td>
                    <td>{user.admin_level ? 'Admin' : 'User'}</td>
                    <td>{new Date(user.created_at).toLocaleDateString('en-GB')}</td>
                    <td>{user.active ? 'Active' : 'Blocked'}</td>
                    <td>
                      {user.id === auth.user?.id ? 'Your account' : (
                        <button
                          type="button"
                          className={user.active ? 'btn btn-danger' : 'btn'}
                          aria-label={`${user.active ? 'Block' : 'Unblock'} ${user.name}`}
                          aria-disabled={busyId !== null}
                          onClick={() => {
                            if (busyId) return;
                            if (user.active) {
                              setBlockMessage('');
                              setUserToBlock(user);
                            } else {
                              void switchActive(user);
                            }
                          }}
                        >
                          {user.active ? 'Block' : 'Unblock'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!search && pageCount > 1 && (
          <nav className="admin-pagination" aria-label="User pages">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={page === 0}
              onClick={() => { setMessage(''); setPage(page - 1); }}
            >
              Previous
            </button>
            <span>Page {page + 1} of {pageCount}</span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={page + 1 >= pageCount}
              onClick={() => { setMessage(''); setPage(page + 1); }}
            >
              Next
            </button>
          </nav>
        )}
      </section>
      {userToBlock && (
        <Modal labelledBy="block-user-title" onClose={() => setUserToBlock(null)}>
          <h2 className="dialog-title" id="block-user-title">Block {userToBlock.name}?</h2>
          <p className="block-message">
            {userToBlock.mail} will no longer be able to log in. You can unblock this account at any time.
          </p>
          <label className="field">
            <span className="field-label">Message (required)</span>
            <textarea
              rows={4}
              maxLength={500}
              required
              value={blockMessage}
              onChange={(event) => setBlockMessage(event.target.value)}
            />
          </label>
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={() => setUserToBlock(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={!blockMessage.trim()}
              onClick={() => {
                setUserToBlock(null);
                void switchActive(userToBlock, blockMessage.trim());
              }}
            >
              Block user
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}

export { AdminPage };
