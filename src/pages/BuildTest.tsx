import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { createTest } from '../api/tests';
import Layout from '../components/Layout';
import { Alert, Spinner } from '../components/ui';
import { setAdminToken } from '../lib/adminTokens';

/**
 * Start a new exam.
 *
 * Nothing is asked here. The examiner is signed in (RequireAuth), so the exam
 * is created straight away and they land on its Questions tab, where they can
 * write questions or pull them from their question bank. The exam's name, the
 * password attenders type, and the list of attender names are all set on the
 * Publish tab, when they are actually needed.
 */
export default function BuildTest() {
  const navigate = useNavigate();
  const [failure, setFailure] = useState<string | null>(null);
  // StrictMode runs effects twice in development; without this guard every
  // visit would create two exams.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const { test, admin_token } = await createTest();
        setAdminToken(test.public_id, admin_token);
        navigate(`/${test.public_id}/admin`, { replace: true });
      } catch (error) {
        setFailure(errorMessage(error, 'Could not start a new exam.'));
      }
    })();
  }, [navigate]);

  return (
    <Layout width="narrow">
      {failure ? (
        <Alert kind="error" className="mt-8">
          {failure} <Link to="/dashboard">Back to your exams</Link>
        </Alert>
      ) : (
        <Spinner label="Starting a new exam…" />
      )}
    </Layout>
  );
}
