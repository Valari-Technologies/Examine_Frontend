import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { createTest } from '../api/tests';
import Layout from '../components/Layout';
import { Alert, Panel } from '../components/ui';
import { setAdminToken } from '../lib/adminTokens';

/** Start a new exam: give it a name, then go straight to adding questions. */
export default function BuildTest() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setFailure(null);
    try {
      const { test, admin_token } = await createTest(name);
      setAdminToken(test.public_id, admin_token);
      navigate(`/${test.public_id}/admin?tab=questions`, { replace: true });
    } catch (error) {
      setFailure(errorMessage(error, 'Could not create the exam. Please try again.'));
      setBusy(false);
    }
  }

  return (
    <Layout width="narrow">
      <div className="mx-auto max-w-md pt-6">
        <h1 className="text-center">New exam</h1>

        <Panel className="mt-6" bodyClassName="p-6">
          <form onSubmit={(event) => void create(event)}>
            <label htmlFor="exam-name" className="block text-[16px] font-semibold">
              Exam name
            </label>
            <input
              id="exam-name"
              className="ex-input mt-2 !py-3 text-[17px]"
              placeholder="e.g. Python Quiz 1"
              value={name}
              maxLength={255}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />

            {failure && (
              <Alert kind="error" className="mt-4">
                {failure}
              </Alert>
            )}

            <button
              type="submit"
              className="ex-btn-primary ex-btn-lg mt-5 w-full justify-center"
              disabled={busy || !name.trim()}
            >
              {busy ? 'Creating…' : 'Create exam'}
            </button>
          </form>
        </Panel>

        <p className="mt-4 text-center">
          <Link to="/dashboard" className="text-[14px] text-muted">
            ← Back to my exams
          </Link>
        </p>
      </div>
    </Layout>
  );
}
