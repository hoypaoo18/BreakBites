# SR-code login and teacher/guest ordering

Implemented December 9, 2026 (Asia/Manila).

## Customer flows

- **Student:** select Student sign in. Enter YY-XXXXX with a batch prefix from 21 through 28 and five following digits. Seven digits pasted without a hyphen are formatted automatically. Complete valid input starts sign-in after a short 400 ms pause; incomplete, malformed and out-of-range input does not sign in. No password or registration form is required.
- **Teacher or guest:** continue browsing normally, or choose Continue as teacher or guest in the sign-in dialog. At checkout, choose Teacher or Guest and enter the pickup name. No student SR code is required.
- Everyone uses the same nine sample stores, affordable sample prices and pay-at-counter workflow. Student login does not grant staff access. Staff keeps the existing separate password.

## Sessions and orders

Student login creates a random eight-hour server session. The browser stores the session in sessionStorage and checks it on reload. Logout revokes that session; server restart invalidates all in-memory sessions. Invalid sessions return to guest mode with an explanation.

New student orders receive the SR code from the authenticated server session, never from a client-supplied identity field. The staff screen displays Student plus SR code, Teacher or Guest. Student My Orders lists records associated with the signed-in SR code, including after signing in again on another browser. Order history for another SR code is not shown in that session.

Student receipt caches and checkout drafts use separate browser keys per SR code. Student session tokens are not written to persistent receipt caches. Cart contents and favorites stay browser-based and carry across sign-in. Existing guest receipts stay available in guest mode and are not silently assigned to a student.

Student sessions cannot read another SR code's orders or access staff endpoints. Existing guest order tokens continue working. Retry authorization also checks whether the original order belongs to the current student or guest identity.

## Scope of SR-code checking

This is the requested **SR-code-only demo sign-in**. It validates format and batch range, not enrollment or ownership of an SR code. It is not connected to official BSU records or SSO. A person who knows an accepted SR code can sign in as that code and access its associated orders. Teacher/Guest labels are self-selected customer labels, not verified university roles. Public use would need a verified identity mechanism.

## Checkout review fix

Browser testing uncovered a button-reuse issue when a pickup name was already filled: switching from cart to checkout could perform the new submit button's default action. Continue to checkout now prevents default submission and has a separate React key from Place order. Verified with browser request counting: zero order POSTs when continuing to checkout, exactly one after explicitly clicking Place order.

## Verification

- **19 automated tests pass**, covering all prior ordering fixes and menu migration, allowed SR batches, invalid formats, expiry, revocation, identity binding, history isolation, teacher orders without SR, retry authorization, restart recovery and legacy guest access.
- TypeScript checking and production build pass.
- Chromium on a plain HTTP Wi-Fi address: automatic sign-in without clicking a login button, input formatting, incomplete/invalid input rejection, reload session restore, student checkout, separate SR history, teacher checkout and guest checkout all verified.
- Staff interface correctly displays student SR and teacher/guest labels.
- Simulated temporary login failure recovered through Try sign in again. Revoking a session returned the browser to guest mode and cleared the saved session.
- Mobile login dialog and staff screen at 390 x 844 were checked for horizontal overflow. Login-dialog screenshot visually inspected.
- Tests used fictional input codes and isolated temporary data. No user-provided SR code was stored as a fixture or submitted during testing.

These changes are local and have not been pushed to GitHub. Existing data and order snapshots are preserved; the optional new order fields require no rewrite of old records.
