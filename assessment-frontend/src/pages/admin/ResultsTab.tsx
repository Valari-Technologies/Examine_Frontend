import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../api/client';
import { bulkResults, downloadCsv, getResults, type BulkAction } from '../../api/tests';
import { Alert, EmptyState, Meter, Panel, Spinner, Stat } from '../../components/ui';
import { formatDateTime, formatDuration, formatPercent, stateDisplay, tidyNumber } from '../../lib/format';
import type { ResultsPage, TestSettings } from '../../types';
import ResultDetail from './ResultDetail';

/**
 * The Reports tab.
 *
 * Three stacked pieces: a stats bar, a per-question breakdown, and the results
 * table with its icon grid. The table's columns are the test's questions, and
 * each row's cells are matched to them by question id — a taker who was dealt a
 * shuffled order, or who sat the test before a question existed, still lines up
 * under the right headers.
 */
export default function ResultsTab({ test, token }: { test: TestSettings; token: string }) {
  const [data, setData] = useState<ResultsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [sort, setSort] = useState('started');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [openAttempt, setOpenAttempt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getResults(test.public_id, token, { search: applied, sort }));
      setSelected(new Set());
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load the results.'));
    } finally {
      setLoading(false);
    }
  }, [test.public_id, token, applied, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runBulk(action: BulkAction, tags?: string[]) {
    if (!selected.size) return;
    setBusy(true);
    setFailure(null);
    try {
      await bulkResults(test.public_id, token, action, [...selected], tags);
      await load();
    } catch (error) {
      setFailure(errorMessage(error, 'Could not apply that action.'));
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: number) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function toggleAll() {
    if (!data) return;
    if (selected.size === data.rows.length) setSelected(new Set());
    else setSelected(new Set(data.rows.map((row) => row.id)));
  }

  async function addTags() {
    const input = window.prompt('Tags to add (separate with spaces):');
    if (!input) return;
    const tags = input.split(/\s+/).filter(Boolean);
    if (tags.length) await runBulk('add_tags', tags);
  }

  if (openAttempt !== null) {
    return (
      <ResultDetail
        test={test}
        token={token}
        attemptId={openAttempt}
        onBack={() => {
          setOpenAttempt(null);
          void load();
        }}
      />
    );
  }

  if (loading && !data) return <Spinner label="Loading results…" />;

  const viewingTrash = applied.includes('tags:trash');
  const viewingArchive = applied.includes('tags:archived');

  return (
    <div className="space-y-4">
      <h2>Reports</h2>

      {failure && <Alert kind="error">{failure}</Alert>}

      {/* Search bar + exports */}
      <Panel bodyClassName="p-3">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setApplied(search.trim());
          }}
        >
          <input
            className="ex-input flex-1 min-w-[200px]"
            placeholder="Search a name, or tags:period3 · mat% · tags:archived · tags:trash"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button type="submit" className="ex-btn-default">
            Search
          </button>
          {applied && (
            <button
              type="button"
              className="ex-btn-default"
              onClick={() => {
                setSearch('');
                setApplied('');
              }}
            >
              Clear
            </button>
          )}
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              className="ex-btn-default ex-btn-sm"
              onClick={() => void downloadCsv(test.public_id, token, 'point', applied)}
            >
              Point grid CSV
            </button>
            <button
              type="button"
              className="ex-btn-default ex-btn-sm"
              onClick={() => void downloadCsv(test.public_id, token, 'response', applied)}
            >
              Response grid CSV
            </button>
          </span>
        </form>

        {data && data.all_tags.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="text-muted">Tags:</span>
            {data.all_tags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="ex-chip hover:border-brand/30 hover:bg-brand-tint hover:text-brand-dark"
                onClick={() => {
                  setSearch(`tags:${tag}`);
                  setApplied(`tags:${tag}`);
                }}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </Panel>

      {(viewingTrash || viewingArchive) && (
        <Alert kind="info">
          {viewingTrash
            ? 'Showing trashed results. They are deleted for good after 30 days.'
            : 'Showing archived results. Archived results do not count toward the response limit.'}
        </Alert>
      )}

      {/* Stats bar */}
      {data && (
        <Panel title="Statistics" bodyClassName="">
          {/* A grid rather than one long row: at seven stats a flex row wraps
              into ragged columns and the numbers stop lining up. */}
          <div className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-4">
            <Stat label="Results" value={data.stats.count} tone="brand" />
            <Stat label="Avg score" value={formatPercent(data.stats.score_avg)} />
            <Stat label="Low" value={formatPercent(data.stats.score_min)} tone="red" />
            <Stat label="High" value={formatPercent(data.stats.score_max)} tone="green" />
            <Stat label="Avg time" value={formatDuration(data.stats.time_avg)} />
            <Stat label="Fastest" value={formatDuration(data.stats.time_min)} />
            <Stat label="Slowest" value={formatDuration(data.stats.time_max)} />
            <Stat
              label="In progress"
              value={data.stats.in_progress}
              tone={data.stats.in_progress > 0 ? 'amber' : 'ink'}
            />
          </div>

          {data.stats.count > 0 && <Histogram buckets={data.stats.histogram} />}
        </Panel>
      )}

      {/* Per-question breakdown */}
      {data && data.stats.per_question.length > 0 && data.stats.count > 0 && (
        <Panel title="By question" bodyClassName="overflow-x-auto">
          <table className="ex-table">
            <thead>
              <tr>
                <th className="w-12">#</th>
                <th>Question</th>
                <th className="w-20">Points</th>
                <th className="w-24">Answered</th>
                <th className="w-28">Correct</th>
              </tr>
            </thead>
            <tbody>
              {data.stats.per_question.map((stat) => (
                <tr key={stat.question}>
                  <td className="text-muted">{stat.order + 1}</td>
                  <td className="max-w-md truncate" title={stat.prompt}>
                    {stat.prompt}
                  </td>
                  <td>{tidyNumber(stat.points)}</td>
                  <td>{stat.answered}</td>
                  <td>
                    {stat.percent_correct === null ? (
                      '—'
                    ) : (
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-10 shrink-0 text-right font-semibold tabular-nums ${
                            stat.percent_correct >= 70
                              ? 'text-green'
                              : stat.percent_correct >= 40
                                ? 'text-amber'
                                : 'text-red'
                          }`}
                        >
                          {stat.percent_correct}%
                        </span>
                        <Meter
                          className="w-16"
                          percent={stat.percent_correct}
                          tone={
                            stat.percent_correct >= 70
                              ? 'green'
                              : stat.percent_correct >= 40
                                ? 'amber'
                                : 'red'
                          }
                        />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {/* The results table */}
      <Panel
        title={`Results${data ? ` (${data.total})` : ''}`}
        action={
          data && data.rows.length > 0 ? (
            <span className="text-xs font-normal text-muted">
              {selected.size > 0 ? `${selected.size} selected` : 'Click a name to grade it'}
            </span>
          ) : undefined
        }
        bodyClassName="overflow-x-auto"
      >
        {!data || data.rows.length === 0 ? (
          <EmptyState title="No results yet">
            {applied
              ? 'Nothing matches that search.'
              : test.status === 'draft'
                ? 'Publish the test and share its URL to start collecting responses.'
                : 'Share the test URL to start collecting responses.'}
          </EmptyState>
        ) : (
          <table className="ex-table">
            <thead>
              <tr>
                <th className="w-8">
                  <input
                    type="checkbox"
                    className="ex-checkbox"
                    checked={selected.size === data.rows.length && data.rows.length > 0}
                    onChange={toggleAll}
                    aria-label="Select all results"
                  />
                </th>
                <SortHeader label="Name" field="name" sort={sort} onSort={setSort} />
                <SortHeader label="Score" field="score" sort={sort} onSort={setSort} />
                <SortHeader label="Finished" field="finished" sort={sort} onSort={setSort} />
                <th className="w-20">Time</th>
                <th>
                  <span className="flex gap-0.5">
                    {data.questions.map((question, index) => (
                      <span
                        key={question.id}
                        className="inline-block w-5 text-center"
                        title={question.prompt}
                      >
                        {index + 1}
                      </span>
                    ))}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => {
                const cells = new Map(row.question_states.map((cell) => [cell.question, cell]));
                return (
                  <tr key={row.id}>
                    <td>
                      <input
                        type="checkbox"
                        className="ex-checkbox"
                        checked={selected.has(row.id)}
                        onChange={() => toggle(row.id)}
                        aria-label={`Select ${row.taker_name || 'anonymous'}`}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-blue underline hover:text-blue-dark"
                        onClick={() => setOpenAttempt(row.id)}
                      >
                        {row.taker_name || <em>anonymous</em>}
                      </button>
                      {row.taker_identifier && (
                        <span className="ml-1 text-xs text-muted">({row.taker_identifier})</span>
                      )}
                      {row.needs_grading && (
                        <span className="ml-1 text-xs text-amber">· needs grading</span>
                      )}
                      {row.tags.length > 0 && (
                        <span className="ml-1">
                          {row.tags.map((tag) => (
                            <span
                              key={tag}
                              className="ml-1 rounded-sm border border-line bg-soft px-1 text-[11px] text-muted"
                            >
                              {tag}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {row.status === 'in_progress' ? (
                        <span className="text-xs text-muted">in progress</span>
                      ) : (
                        <>
                          <span className="font-medium">{formatPercent(row.percent)}</span>
                          <span className="ml-1 text-xs text-muted">
                            {tidyNumber(row.points_earned)}/{tidyNumber(row.points_possible)}
                          </span>
                          {row.passed !== null && (
                            <span
                              className={`ml-1 text-xs ${row.passed ? 'text-green' : 'text-red'}`}
                            >
                              {row.passed ? 'pass' : 'fail'}
                            </span>
                          )}
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap text-xs text-muted">
                      {formatDateTime(row.finished_at)}
                    </td>
                    <td className="text-xs">{formatDuration(row.duration_seconds)}</td>
                    <td>
                      <span className="flex gap-0.5">
                        {data.questions.map((question) => {
                          const cell = cells.get(question.id);
                          const display = stateDisplay(cell?.state ?? 'not_seen');
                          return (
                            <span
                              key={question.id}
                              className={`inline-block w-5 text-center ${display.className}`}
                              title={`Q${question.order + 1}: ${display.label}`}
                            >
                              {display.glyph}
                            </span>
                          );
                        })}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>

      <Legend />

      {/* Bulk action bar, mirroring Examine: appears once rows are selected */}
      {selected.size > 0 && (
        <div className="sticky bottom-4 z-20 animate-rise rounded border border-accent/50 bg-white p-3 shadow-lift">
          <div className="flex flex-wrap items-center gap-2">
            <span className="ex-badge-brand">{selected.size} selected</span>
            <button type="button" className="ex-btn-default ex-btn-sm" disabled={busy} onClick={() => void addTags()}>
              Add tags
            </button>
            {viewingArchive ? (
              <button
                type="button"
                className="ex-btn-default ex-btn-sm"
                disabled={busy}
                onClick={() => void runBulk('unarchive')}
              >
                Unarchive
              </button>
            ) : (
              <button
                type="button"
                className="ex-btn-default ex-btn-sm"
                disabled={busy}
                onClick={() => void runBulk('archive')}
              >
                Archive
              </button>
            )}
            {viewingTrash ? (
              <>
                <button
                  type="button"
                  className="ex-btn-default ex-btn-sm"
                  disabled={busy}
                  onClick={() => void runBulk('restore')}
                >
                  Restore
                </button>
                <button
                  type="button"
                  className="ex-btn-danger ex-btn-sm"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Permanently delete ${selected.size} result(s)? This cannot be undone.`)) {
                      void runBulk('delete_forever');
                    }
                  }}
                >
                  Delete forever
                </button>
              </>
            ) : (
              <button
                type="button"
                className="ex-btn-default ex-btn-sm"
                disabled={busy}
                onClick={() => void runBulk('delete')}
              >
                Move to trash
              </button>
            )}
            <button
              type="button"
              className="ex-btn-default ex-btn-sm ml-auto"
              onClick={() => setSelected(new Set())}
            >
              Deselect
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SortHeader({
  label,
  field,
  sort,
  onSort,
}: {
  label: string;
  field: string;
  sort: string;
  onSort: (next: string) => void;
}) {
  const active = sort === field || sort === `-${field}`;
  const descending = sort === `-${field}`;
  return (
    <th>
      <button
        type="button"
        className="flex items-center gap-1 uppercase tracking-[0.06em] hover:text-ink"
        onClick={() => onSort(descending ? field : `-${field}`)}
      >
        {label}
        <span aria-hidden="true" className={active ? '' : 'text-faint'}>
          {active ? (descending ? '↓' : '↑') : '↕'}
        </span>
      </button>
    </th>
  );
}

/** A bar chart of the score distribution, in ten fixed buckets. */
function Histogram({ buckets }: { buckets: { label: string; count: number }[] }) {
  const peak = Math.max(...buckets.map((bucket) => bucket.count), 1);
  return (
    <div className="border-t border-line px-4 py-4">
      <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
        Score distribution
      </div>
      <div className="flex items-end gap-1.5" style={{ height: '112px' }}>
        {buckets.map((bucket) => (
          <div
            key={bucket.label}
            className="group flex flex-1 flex-col items-center justify-end gap-1.5"
          >
            <span className="text-[11px] font-semibold tabular-nums text-muted">
              {bucket.count || ''}
            </span>
            {/* An empty bucket keeps a 2px stub, so the baseline reads as a row
                of buckets rather than a hole in the chart. */}
            <div
              className="w-full bg-brand transition-opacity group-hover:opacity-70"
              style={{
                height: `${(bucket.count / peak) * 72}px`,
                minHeight: bucket.count ? '3px' : '2px',
                opacity: bucket.count ? 1 : 0.25,
              }}
              title={`${bucket.label}%: ${bucket.count}`}
            />
            <span className="text-[10px] tabular-nums text-muted">{bucket.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Legend() {
  const entries = ['correct', 'partial', 'incorrect', 'pending', 'answered', 'blank', 'not_seen'] as const;
  return (
    <div className="flex flex-wrap gap-1.5">
      {entries.map((state) => {
        const display = stateDisplay(state);
        return (
          <span key={state} className="ex-chip">
            <span className={display.className} aria-hidden="true">
              {display.glyph}
            </span>
            {display.label}
          </span>
        );
      })}
    </div>
  );
}
