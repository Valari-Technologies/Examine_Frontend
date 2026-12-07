/**
 * Where a test's admin token lives between page loads.
 *
 * A test built without an account has no session to hang off, so the token is
 * kept per test id in sessionStorage. sessionStorage, not localStorage, on
 * purpose: it is a credential to a test the author may be administering on a
 * shared or classroom machine, and it should not outlive the browser tab.
 *
 * Losing it is not fatal — the Admin tab asks for the password again.
 */

const PREFIX = 'tm_admin_token:';

export function getAdminToken(publicId: string): string | null {
  try {
    return sessionStorage.getItem(PREFIX + publicId);
  } catch {
    // Private-mode Safari throws on storage access. Fall back to re-prompting.
    return null;
  }
}

export function setAdminToken(publicId: string, token: string) {
  try {
    sessionStorage.setItem(PREFIX + publicId, token);
  } catch {
    /* non-fatal: the user is asked for the password again next load */
  }
}

export function clearAdminToken(publicId: string) {
  try {
    sessionStorage.removeItem(PREFIX + publicId);
  } catch {
    /* ignore */
  }
}

/* The in-progress attempt token, stored the same way and for the same reason:
 * it is what lets a taker reload or recover from a crash mid-test. */

const ATTEMPT_PREFIX = 'tm_attempt_token:';

export function getAttemptToken(publicId: string): string | null {
  try {
    return sessionStorage.getItem(ATTEMPT_PREFIX + publicId);
  } catch {
    return null;
  }
}

export function setAttemptToken(publicId: string, token: string) {
  try {
    sessionStorage.setItem(ATTEMPT_PREFIX + publicId, token);
  } catch {
    /* ignore */
  }
}

export function clearAttemptToken(publicId: string) {
  try {
    sessionStorage.removeItem(ATTEMPT_PREFIX + publicId);
  } catch {
    /* ignore */
  }
}
