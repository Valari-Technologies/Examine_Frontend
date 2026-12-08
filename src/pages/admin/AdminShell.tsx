import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { errorMessage, hasSession } from '../../api/client';
import { adminLogin, getTest } from '../../api/tests';
import Layout from '../../components/Layout';
import {
  Alert,
  Field,
  FormHeader,
  Panel,
  Spinner,
  StatusBadge,
} from '../../components/ui';
import { clearAdminToken, getAdminToken, setAdminToken } from '../../lib/adminTokens';
import type { TestSettings } from '../../types';
import PublishTab from './PublishTab';
import QuestionsTab from './QuestionsTab';
import ResultsTab from './ResultsTab';
import SettingsTab from './SettingsTab';

type Tab = 'settings' | 'questions' | 'publish' | 'reports';

const TABS: { key: Tab; label: string }[] = [
  { key: 'questions', label: 'Questions' },
  { key: 'settings', label: 'Settings' },
  { key: 'publish', label: 'Publish' },
  { key: 'reports', label: 'Results' },
];

/**
 * The Admin area for one test.
 *
 * Two ways in, and this component has to handle both: a stored admin token
 * (from building the test or typing its password), or an author's own session
 * when they own the test. So it optimistically tries to load the test with
 * whatever it has, and only shows the password prompt when that fails with a
 * 401 — otherwise a signed-in owner would be asked for a password they never
 * needed.
 */
export default function AdminShell() {
  const { publicId = '' } = useParams();
  const [token, setToken] = useState<string | null>(() => getAdminToken(publicId));
  const [test, setTest] = useState<TestSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => {
    const wanted = searchParams.get('tab');
    return TABS.some((t) => t.key === wanted) ? (wanted as Tab) : 'questions';
  });

  const load = useCallback(
    async (withToken: string | null) => {
      setLoading(true);
      try {
        const data = await getTest(publicId, withToken ?? '');
        setTest(data);
        setNeedsPassword(false);
      } catch {
        // Either no credential or a stale one. Both mean: ask for the password.
        setNeedsPassword(true);
        setTest(null);
        if (withToken) clearAdminToken(publicId);
      } finally {
        setLoading(false);
      }
    },
    [publicId],
  );

  useEffect(() => {
    void load(token);
    // Intentionally keyed on the test id alone: re-running on every token
    // change would re-fetch immediately after a successful password entry,
    // which already set the test.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publicId]);

  function onUnlocked(adminToken: string, unlocked: TestSettings) {
    setAdminToken(publicId, adminToken);
    setToken(adminToken);
    setTest(unlocked);
    setNeedsPassword(false);
  }

  if (loading) {
    return (
      <Layout>
        <Spinner label="Opening test…" />
      </Layout>
    );
  }

  if (needsPassword || !test) {
    return <PasswordGate publicId={publicId} onUnlocked={onUnlocked} />;
  }

  return (
    <Layout>
      <div className="ex-panel flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="truncate text-[22px]">{test.name}</h1>
            <StatusBadge status={test.status} />
            {test.viewer_role === 'co_admin' && (
              <span className="ex-badge-neutral">Co-administrator</span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <Link
              to={`/${test.public_id}`}
              className="ex-code"
            >{`/${test.public_id}`}</Link>
            <span className="ex-chip">{test.question_count} questions</span>
            <span className="ex-chip">{test.response_count} responses</span>
          </div>
        </div>
        <Link
          to={`/${test.public_id}`}
          className="ex-btn-default shrink-0"
          target="_blank"
          rel="noreferrer"
        >
          Preview exam
          <span aria-hidden="true">↗</span>
        </Link>
      </div>

      <nav className="ex-tabs mt-5" role="tablist">
        {TABS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={tab === entry.key}
            className={`ex-tab ${tab === entry.key ? 'ex-tab-active' : ''}`}
            onClick={() => setTab(entry.key)}
          >
            {entry.label}
          </button>
        ))}
      </nav>

      <div className="mt-5">
        {tab === 'settings' && (
          <SettingsTab test={test} token={token ?? ''} onChange={setTest} />
        )}
        {tab === 'questions' && (
          <QuestionsTab
            test={test}
            token={token ?? ''}
            onCountChange={(count) => setTest({ ...test, question_count: count })}
          />
        )}
        {tab === 'publish' && (
          <PublishTab test={test} token={token ?? ''} onChange={setTest} />
        )}
        {tab === 'reports' && <ResultsTab test={test} token={token ?? ''} />}
      </div>
    </Layout>
  );
}

function PasswordGate({
  publicId,
  onUnlocked,
}: {
  publicId: string;
  onUnlocked: (token: string, test: TestSettings) => void;
}) {
  const [password, setPassword] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      const { admin_token, test } = await adminLogin(publicId, password);
      onUnlocked(admin_token, test);
    } catch (error) {
      setFailure(errorMessage(error, 'That password does not match this test.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout width="narrow">
      <FormHeader title="Administer this exam" label="Locked">
        Enter the password for exam <span className="ex-code">{publicId}</span> to reach
        its settings, questions and results.
      </FormHeader>

      <Panel bodyClassName="p-5 sm:p-6">
        <form onSubmit={onSubmit} noValidate>
          {failure && (
            <Alert kind="error" className="mb-4">
              {failure}
            </Alert>
          )}

          <Field label="Exam password" htmlFor="admin-password">
            <input
              id="admin-password"
              type="password"
              className="ex-input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoFocus
              autoComplete="current-password"
            />
          </Field>

          <button type="submit" className="ex-btn-primary mt-4 w-full" disabled={busy}>
            {busy ? 'Checking…' : 'Open Admin'}
          </button>
        </form>
      </Panel>

      <p className="mt-4 text-xs text-muted">
        {hasSession() ? (
          <>
            Signed in but still asked for a password? This exam belongs to another
            account. <Link to="/dashboard">Your exams</Link>
          </>
        ) : (
          <>
            If this exam is yours, <Link to="/login">sign in</Link> and open it from your
            dashboard — no password needed. This form is for administering an exam you
            were given the password to.
          </>
        )}
      </p>
    </Layout>
  );
}
