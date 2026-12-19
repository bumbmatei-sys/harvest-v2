/**
 * One sign-in code check at a time. The code field can report "complete" more than once for the same code (an Android keyboard or autofill), and the form
 * can submit on top of it; a second check of a code that has just been used fails and would flash a wrong-code error before the redirect.
 * `begin` hands out a ticket only when nothing is running, `end` frees it after a failure, and `supersede` (Change email, a new code) makes a running check's
 * result stale. After a success nothing frees it: the page is on its way elsewhere, so no later submit may start.
 */
export function createVerifyGuard() {
  let running = false, generation = 0;
  return {
    /** A ticket for a new check, or null while one is already running. */
    begin(): number | null {
      if (running) return null;
      running = true;
      return generation;
    },
    /** Whether a check that began with `ticket` may still show its result (it was not superseded). */
    isCurrent(ticket: number) { return ticket === generation; },
    /** Frees the guard after a failed check so the person can try again. */
    end(ticket: number) { if (ticket === generation) running = false; },
    /** Drops a running check's right to show anything and frees the guard (Change email, Resend). */
    supersede() { generation += 1; running = false; },
  };
}
