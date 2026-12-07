import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { errorMessage, fieldErrors, saveSession } from '../api/client';
import { login, register } from '../api/tests';
import Layout from '../components/Layout';
import { Alert, Field, FormHeader, Panel } from '../components/ui';

/**
 * Sign in or sign up.
 *
 * One component for both, because the forms differ by a single field.
 *
 * Setting an exam needs an account, so this page is also where the builder's
 * guard lands people. It honours `?next=` and returns them to whatever they
 * were reaching for — being bounced to a dashboard you did not ask for is its
 * own small insult.
 */

/**
 * Where to go after signing in.
 *
 * Only in-app paths are honoured. `next` arrives from the query string, so a
 * crafted link could otherwise carry `//evil.example` or `https://…` and turn
 * this form into an open redirect that borrows our name.
 */
function safeNext(raw: string | null): string {
  if (!raw) return '/dashboard';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw;
}
export default function Login({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const isRegister = mode === 'register';
  const next = safeNext(params.get('next'));
  const wasSentHere = params.get('next') !== null;

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    setErrors({});
    try {
      const data = isRegister
        ? await register(email.trim(), fullName.trim(), password)
        : await login(email.trim(), password);
      saveSession(data.tokens);
      navigate(next, { replace: true });
    } catch (error) {
      setErrors(fieldErrors(error));
      setFailure(
        errorMessage(error, isRegister ? 'Could not create the account.' : 'Could not sign in.'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout width="narrow">
      <FormHeader
        title={isRegister ? 'Open an account' : 'Sign in'}
        label={isRegister ? 'New account' : 'Returning'}
      >
        Setting an exam needs an account — it is what the exam belongs to, and where
        you find it again. Sitting one never does.
      </FormHeader>

      {wasSentHere && (
        <Alert kind="info" className="mb-5">
          {isRegister
            ? 'Open an account to set your exam. It takes one form, and your exam is waiting on the other side.'
            : 'Sign in to carry on. You will come straight back to what you were doing.'}
        </Alert>
      )}

      <Panel bodyClassName="p-5 sm:p-6">
        <form onSubmit={onSubmit} noValidate>
          {failure && !Object.keys(errors).length && (
            <Alert kind="error" className="mb-4">
              {failure}
            </Alert>
          )}

          {isRegister && (
            <Field label="Your name" htmlFor="full-name" error={errors.full_name} className="mb-4">
              <input
                id="full-name"
                className="ex-input"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
              />
            </Field>
          )}

          <Field label="Email" htmlFor="email" error={errors.email}>
            <input
              id="email"
              type="email"
              className="ex-input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoFocus={!isRegister}
              autoComplete="email"
            />
          </Field>

          <Field
            label="Password"
            htmlFor="password"
            error={errors.password}
            hint={isRegister ? 'At least 8 characters.' : undefined}
            className="mt-4"
          >
            <input
              id="password"
              type="password"
              className="ex-input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
            />
          </Field>

          <button type="submit" className="ex-btn-primary mt-5 w-full" disabled={busy}>
            {busy ? 'Working…' : isRegister ? 'Create account' : 'Sign in'}
          </button>
        </form>
      </Panel>

      <p className="mt-4 text-center text-sm">
        {isRegister ? (
          <>
            Already have an account?{' '}
            <Link to={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
          </>
        ) : (
          <>
            No account?{' '}
            <Link to={`/register?next=${encodeURIComponent(next)}`}>Open one</Link>
          </>
        )}
      </p>

      <Alert kind="info" className="mt-4">
        Candidates need nothing. They open the link you send them, type their name, and
        begin — no account, no app, no sign-up.
      </Alert>
    </Layout>
  );
}
