import { Navigate, useLocation } from 'react-router-dom';
import { hasSession } from '../api/client';

/**
 * A gate for the pages that need an author account.
 *
 * Setting an exam is an authored act — every exam has an owner, and the API
 * refuses to create one without a signed-in author — so the builder and the
 * dashboard both sit behind this. Candidates are untouched: the exam's own URL
 * and everything under it stays open to anyone with the link.
 *
 * The attempted path travels as `?next=`, so signing in continues where the
 * person was going instead of dumping them on the dashboard.
 */
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const location = useLocation();

  if (!hasSession()) {
    const attempted = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(attempted)}`} replace />;
  }

  return <>{children}</>;
}
