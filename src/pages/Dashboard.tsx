import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { myTests } from '../api/tests';
import Layout from '../components/Layout';
import { Alert, Panel, Spinner, StatusBadge } from '../components/ui';
import { formatDate } from '../lib/format';
import type { TestSummary } from '../types';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'published', label: 'Open' },
  { value: 'draft', label: 'Draft' },
  { value: 'closed', label: 'Closed' },
];

/** The examiner's exams, as cards with plain, large actions. */
export default function Dashboard() {
  const [tests, setTests] = useState<TestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTests(await myTests({ status: statusFilter || undefined }));
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load your exams.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function copyLink(publicId: string) {
    const url = `${window.location.origin}/${publicId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Older browsers, or a page not served over https.
      const box = document.createElement('textarea');
      box.value = url;
      document.body.appendChild(box);
      box.select();
      document.execCommand('copy');
      box.remove();
    }
    setCopied(publicId);
    window.setTimeout(() => setCopied((current) => (current === publicId ? null : current)), 2000);
  }

  // Search filters as you type, without a button to press.
  const needle = query.trim().toLowerCase();
  const shown = needle ? tests.filter((t) => t.name.toLowerCase().includes(needle)) : tests;

  return (
    <Layout>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>My exams</h1>
        <Link to="/build" className="ex-btn-primary ex-btn-lg">
          + New exam
        </Link>
      </div>

      {failure && (
        <Alert kind="error" className="mt-4">
          {failure}
        </Alert>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input
          className="ex-input max-w-sm flex-1 !py-2.5"
          placeholder="Search exams"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search exams"
        />
        <div className="flex gap-1 rounded-md border border-line bg-white p-1" role="tablist">
          {FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              role="tab"
              aria-selected={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)}
              className={`rounded px-3 py-1.5 text-[14px] font-medium transition-colors ${
                statusFilter === filter.value ? 'bg-brand text-white' : 'text-muted hover:text-ink'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5">
        {loading ? (
          <Spinner label="Loading…" />
        ) : shown.length === 0 ? (
          <Panel bodyClassName="p-10 text-center">
            <p className="font-serif text-[20px]">
              {needle || statusFilter ? 'No exams found' : 'No exams yet'}
            </p>
            {!needle && !statusFilter && (
              <Link to="/build" className="ex-btn-primary ex-btn-lg mt-5 inline-flex">
                + Create your first exam
              </Link>
            )}
          </Panel>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((test) => (
              <li key={test.public_id} className="ex-panel flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/${test.public_id}/admin`}
                    className="min-w-0 font-serif text-[19px] leading-snug text-ink no-underline hover:underline"
                  >
                    {test.name}
                  </Link>
                  <StatusBadge status={test.status} />
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-muted">
                  <span>
                    <strong className="text-ink">{test.question_count}</strong> questions
                  </span>
                  <span>
                    <strong className="text-ink">{test.response_count}</strong> responses
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  {formatDate(test.updated_at)}
                  {test.role === 'co_admin' && ' · Shared with you'}
                </p>

                <div className="mt-auto grid grid-cols-2 gap-2 pt-5">
                  <Link
                    to={`/${test.public_id}/admin`}
                    className="ex-btn-primary justify-center"
                  >
                    Edit
                  </Link>
                  <Link
                    to={`/${test.public_id}/preview`}
                    className="ex-btn-default justify-center"
                  >
                    Results
                  </Link>
                  {test.status === 'published' && (
                    <button
                      type="button"
                      className="ex-btn-ghost col-span-2 justify-center"
                      onClick={() => void copyLink(test.public_id)}
                    >
                      {copied === test.public_id ? '✓ Link copied' : 'Copy exam link'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Layout>
  );
}
