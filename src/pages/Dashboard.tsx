import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { getMe, myTests } from '../api/tests';
import Layout from '../components/Layout';
import { Alert, EmptyState, Panel, Spinner, StatusBadge } from '../components/ui';
import { formatDate } from '../lib/format';
import type { Author, TestSummary } from '../types';

/** An author's list of tests — the one thing an account buys you. */
export default function Dashboard() {
  const [author, setAuthor] = useState<Author | null>(null);
  const [tests, setTests] = useState<TestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [me, list] = await Promise.all([
        getMe(),
        myTests({ q: query || undefined, status: statusFilter || undefined }),
      ]);
      setAuthor(me);
      setTests(list);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load your tests.'));
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  // No session check here: RequireAuth has already run, and a second
  // redirect would only race it.
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Layout>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {author && (
            <span
              aria-hidden="true"
              className="grid h-10 w-10 place-items-center rounded-sm border border-line bg-soft font-serif text-[17px] text-brand"
            >
              {(author.full_name || author.email).trim().charAt(0).toUpperCase()}
            </span>
          )}
          <div>
            <h1>My exams</h1>
            {author && (
              <p className="mt-1 flex items-center gap-2 text-[13px] text-muted">
                <span>{author.full_name || author.email}</span>
                <span
                  className={author.is_member ? 'ex-badge-brand' : 'ex-badge-neutral'}
                >
                  {author.is_member ? 'Member' : 'Free'}
                </span>
              </p>
            )}
          </div>
        </div>
        <span className="flex gap-2">
          <Link to="/bank" className="ex-btn-default">
            Question bank
          </Link>
          <Link to="/build" className="ex-btn-primary">
            New exam
          </Link>
        </span>
      </div>

      {failure && (
        <Alert kind="error" className="mt-4">
          {failure}
        </Alert>
      )}

      {!author?.is_member && (
        <Alert kind="info" className="mt-4">
          Free tests are capped at 50 questions and 100 responses each.{' '}
          <Link to="/pricing">Membership</Link> removes both limits.
        </Alert>
      )}

      <Panel className="mt-5" bodyClassName="p-3">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
        >
          <input
            className="ex-input flex-1 min-w-[180px]"
            placeholder="Search your exams by name…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            className="ex-select w-auto"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">Any status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="closed">Closed</option>
          </select>
          <button type="submit" className="ex-btn-default">
            Search
          </button>
        </form>
      </Panel>

      <Panel className="mt-4" bodyClassName="overflow-x-auto">
        {loading ? (
          <Spinner label="Loading your tests…" />
        ) : tests.length === 0 ? (
          <EmptyState title="Nothing set yet">
            <Link to="/build">Build your first test</Link> — it takes about a minute.
          </EmptyState>
        ) : (
          <table className="ex-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="w-24">Status</th>
                <th className="w-24">URL</th>
                <th className="w-24">Questions</th>
                <th className="w-24">Responses</th>
                <th className="w-28">Updated</th>
                <th className="w-40">&nbsp;</th>
              </tr>
            </thead>
            <tbody>
              {tests.map((test) => (
                <tr key={test.public_id}>
                  <td className="font-medium">
                    <Link to={`/${test.public_id}/admin`}>{test.name}</Link>
                  </td>
                  <td>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={test.status} />
                      {test.role === 'co_admin' && (
                        <span
                          className="ex-badge-neutral"
                          title="Its owner gave you access"
                        >
                          Shared with you
                        </span>
                      )}
                    </span>
                  </td>
                  <td>
                    <Link to={`/${test.public_id}`} className="ex-code no-underline">
                      /{test.public_id}
                    </Link>
                  </td>
                  <td>{test.question_count}</td>
                  <td>{test.response_count}</td>
                  <td className="whitespace-nowrap text-[12px] text-muted">
                    {formatDate(test.updated_at)}
                  </td>
                  <td>
                    <span className="flex gap-1">
                      <Link
                        to={`/${test.public_id}/admin`}
                        className="ex-btn-default ex-btn-sm"
                      >
                        Edit
                      </Link>
                      <Link
                        to={`/${test.public_id}/preview`}
                        className="ex-btn-ghost ex-btn-sm"
                      >
                        Preview
                      </Link>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </Layout>
  );
}
