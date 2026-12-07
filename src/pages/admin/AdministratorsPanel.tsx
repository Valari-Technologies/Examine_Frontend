import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, fieldErrors } from '../../api/client';
import {
  addAdministrator,
  getMe,
  listAdministrators,
  removeAdministrator,
} from '../../api/tests';
import { Alert, Field, Panel, Spinner } from '../../components/ui';
import { formatDate } from '../../lib/format';
import type { AdminRole, AdministratorsPage } from '../../types';

/**
 * Who runs this exam.
 *
 * The owner adds other Examine accounts by email. A co-administrator can do
 * everything the exam's password grants, from their own dashboard, without
 * being told the password. Two things stay with the owner: deleting the exam
 * and deciding who else administers it.
 *
 * Someone who only typed the exam's password sees a pointer to sign in rather
 * than the list: the list carries email addresses, and the password is not
 * meant to be a way to collect them.
 */
export default function AdministratorsPanel({
  publicId,
  token,
  viewerRole,
}: {
  publicId: string;
  token: string;
  viewerRole: AdminRole | null;
}) {
  const navigate = useNavigate();
  const signedInAdmin = viewerRole === 'owner' || viewerRole === 'co_admin';
  const isOwner = viewerRole === 'owner';

  const [page, setPage] = useState<AdministratorsPage | null>(null);
  const [myId, setMyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(signedInAdmin);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!signedInAdmin) return;
    setLoading(true);
    try {
      const [list, me] = await Promise.all([
        listAdministrators(publicId, token),
        getMe(),
      ]);
      setPage(list);
      setMyId(me.id);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load the administrators.'));
    } finally {
      setLoading(false);
    }
  }, [publicId, token, signedInAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onAdd(event: React.FormEvent) {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;

    setBusy(true);
    setEmailError(null);
    setFailure(null);
    setNotice(null);
    try {
      const before = page?.administrators.length ?? 0;
      const next = await addAdministrator(publicId, token, address);
      setPage(next);
      setEmail('');
      setNotice(
        next.administrators.length > before
          ? `${address} can now administer this exam from their own dashboard.`
          : `${address} already administers this exam.`,
      );
    } catch (error) {
      const fields = fieldErrors(error);
      if (fields.email) setEmailError(fields.email);
      else setFailure(errorMessage(error, 'Could not add that administrator.'));
    } finally {
      setBusy(false);
    }
  }

  async function onRemove(userId: number, label: string) {
    const leaving = userId === myId;
    const question = leaving
      ? 'Stop administering this exam? You will lose access to it straight away.'
      : `Remove ${label}? They will lose access to this exam straight away.`;
    if (!window.confirm(question)) return;

    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      await removeAdministrator(publicId, token, userId);
      if (leaving) {
        // Nothing here is theirs to see any more.
        navigate('/dashboard', { replace: true });
        return;
      }
      setPage((current) =>
        current
          ? {
              ...current,
              administrators: current.administrators.filter(
                (person) => person.id !== userId,
              ),
            }
          : current,
      );
      setNotice(`${label} no longer administers this exam.`);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not remove that administrator.'));
    } finally {
      setBusy(false);
    }
  }

  if (!signedInAdmin) {
    return (
      <Panel title="Administrators">
        <p className="text-[14px] leading-relaxed text-muted">
          You opened this exam with its password. Sign in to the account that owns it to
          see who administers it, or to give a colleague access of their own.
        </p>
      </Panel>
    );
  }

  return (
    <Panel
      title="Administrators"
      subtitle="Other Examine accounts that can run this exam from their own dashboard."
    >
      {loading ? (
        <Spinner label="Loading…" />
      ) : (
        <div className="space-y-4">
          {failure && <Alert kind="error">{failure}</Alert>}
          {notice && <Alert kind="ok">{notice}</Alert>}

          <ul className="divide-y divide-line border-y border-line">
            {page?.owner && (
              <li className="flex flex-wrap items-center gap-3 py-3">
                <PersonLine
                  name={page.owner.name}
                  email={page.owner.email}
                  you={page.owner.id === myId}
                />
                <span className="ex-badge-brand ml-auto">Owner</span>
              </li>
            )}

            {page?.administrators.map((person) => {
              const isMe = person.id === myId;
              return (
                <li key={person.id} className="flex flex-wrap items-center gap-3 py-3">
                  <PersonLine name={person.name} email={person.email} you={isMe} />
                  <span className="ml-auto flex items-center gap-3">
                    {person.added_at && (
                      <span className="text-[12px] text-muted">
                        added {formatDate(person.added_at)}
                      </span>
                    )}
                    {(isOwner || isMe) && (
                      <button
                        type="button"
                        className="ex-btn-ghost ex-btn-sm hover:bg-red/10 hover:text-red"
                        disabled={busy}
                        onClick={() =>
                          void onRemove(person.id, person.name || person.email)
                        }
                      >
                        {isMe ? 'Leave' : 'Remove'}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}

            {page && page.administrators.length === 0 && (
              <li className="py-3 text-[13px] text-muted">
                No co-administrators yet. Only the owner can run this exam.
              </li>
            )}
          </ul>

          {isOwner ? (
            <form onSubmit={onAdd} noValidate className="flex flex-wrap items-end gap-3">
              <Field
                label="Add by email"
                htmlFor="admin-email"
                error={emailError}
                hint="They need an Examine account. They will see this exam on their dashboard, and can change its settings, questions and results — but cannot delete it or add anyone else."
                className="min-w-[240px] flex-1"
              >
                <input
                  id="admin-email"
                  type="email"
                  className="ex-input"
                  placeholder="colleague@school.edu"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="off"
                />
              </Field>
              <button
                type="submit"
                className="ex-btn-primary mb-[22px]"
                disabled={busy || !email.trim()}
              >
                {busy ? 'Adding…' : 'Add administrator'}
              </button>
            </form>
          ) : (
            <p className="ex-hint">
              Only the owner can add or remove administrators. You can leave at any time.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}

function PersonLine({ name, email, you }: { name: string; email: string; you: boolean }) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-[14px]">
        {name || email}
        {you && <span className="ml-2 text-[12px] text-muted">(you)</span>}
      </span>
      {name && <span className="block truncate text-[12px] text-muted">{email}</span>}
    </span>
  );
}
