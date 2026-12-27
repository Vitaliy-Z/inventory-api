# Employee authentication

Status: ready-for-agent

## Problem Statement

The Inventory API has no notion of who is calling it. Anyone who can reach it could read and change warehouse data once business endpoints exist, and a developer adding an endpoint has no protection to rely on. Employees have no way to register or to prove who they are.

## Solution

Employees register themselves with an email, a password and a name, then sign in. Signing in starts a session stored in the database and puts its token in a cookie. The session lasts seven days and is not extended by use. Signing out, or deleting the session from the database, ends it immediately.

Everything except the health check, registration and sign-in requires a session. New endpoints are protected by default, without the developer doing anything.

## User Stories

1. As a new employee, I want to register myself with my email, password and name, so that I can start using the system without waiting for anyone.
2. As the first employee, I want to register the same way as everyone else, so that no special setup is needed.
3. As a new employee, I want to be told which field is invalid, so that I can correct it.
4. As a new employee, I want to be told that my email is already registered, so that I sign in instead of registering again.
5. As an employee, I want the letter case of my email to be ignored, so that I can sign in however I type it.
6. As an employee, I want to use a password from a password generator, including symbols, spaces and Unicode, so that my password can be strong.
7. As an employee, I want an overlong password rejected instead of silently cut, so that my password is exactly what I entered.
8. As an employee, I want my password stored only as a slow salted hash, so that a leaked database does not reveal it.
9. As an employee, I want to sign in with my email and password, so that I can work with the inventory.
10. As an employee, I want to stay signed in for seven days, so that I do not enter my password every day.
11. As an employee, I want to be signed in on several devices at once, so that signing in on one does not end my work on another.
12. As an employee, I want to sign out on one device without affecting the others, so that I can leave a shared device safely.
13. As an employee, I want a failed sign-in not to reveal whether the email or the password was wrong, so that sign-in does not confirm who is registered.
14. As a frontend developer, I want to fetch the current employee, so that the UI can show who is signed in and detect an ended session.
15. As a frontend developer, I want authentication errors in the shared error format, so that I handle them like all other errors.
16. As a frontend developer, I want registration not to sign the employee in, so that sessions start in exactly one place.
17. As a frontend developer, I want the browser to send the session cookie by itself, so that the UI never handles the token.
18. As an API developer, I want new endpoints to require a session by default, so that I cannot expose one by forgetting a check.
19. As an API developer, I want request handlers to know the current employee, so that later features can use it.
20. As an operator, I want to end a session by deleting its row, so that I can revoke access at once.
21. As an operator, I want session tokens stored only as hashes, so that a leaked database contains no usable sessions.
22. As an operator, I want passwords and tokens kept out of the logs, so that logs are safe to share.
23. As an operator, I want expired sessions to be cleaned up, so that the table does not grow forever.
24. As a monitoring system, I want the health check to stay public, so that I can poll it without credentials.
25. As an operator, I want the documentation to warn about open registration and unlimited sign-in attempts, so that I do not expose the API to the internet too early.

## Implementation Decisions

### API contract

| Request                    | Session  | Success                        | Failures                                        |
| -------------------------- | -------- | ------------------------------ | ----------------------------------------------- |
| `POST /employees`          | public   | 201, the employee, no cookie   | 400 invalid input, 409 email already registered |
| `POST /sessions`           | public   | 201, the employee, sets cookie | 400 invalid input, 401 wrong email or password  |
| `DELETE /sessions/current` | required | 204, clears cookie             | 401                                             |
| `GET /employees/me`        | required | 200, the employee              | 401                                             |
| `GET /health`              | public   | unchanged                      | unchanged                                       |

- Registration takes `email`, `password` and `name`. Sign-in takes `email` and `password`.
- The employee is returned as `id`, `email` and `name`. The password hash and the session token never appear in a response body.
- Errors keep the shared format and the codes derived from the HTTP status: `BAD_REQUEST`, `UNAUTHORIZED`, `CONFLICT`. The message of a 400 names the invalid field and never repeats the password.
- A missing, unknown, malformed or expired session gives the same 401 response.

### Protection by default

- Public routes are mounted before a single authentication guard. Everything mounted after it requires a session, so protection depends on position and not on a per-route opt-in.
- The guard runs before request bodies are parsed for protected routes and before the 404 handler. Without a session, an unknown route, or a known path with another method such as `POST /health`, responds 401. With a session, an unknown route responds 404.
- The guard makes the current employee and session available to later handlers.

### Employees

- A new table holds the id, email, name, password hash and creation time.
- The email is trimmed and lowercased before storing and looking up. A unique constraint in the database decides duplicates, so two simultaneous registrations cannot both succeed. The format check is basic; there is no email confirmation.
- The name is trimmed and must be 1 to 100 characters.
- There is no role column. Until the roles feature adds it with a migration, every signed-in employee has equal access to every protected endpoint.

### Passwords

- A password is 8 to 128 characters, counted as Unicode code points. Every character is allowed, nothing is trimmed, and there are no composition rules. The length rule applies at registration only.
- Passwords are hashed with asynchronous `scrypt` from the Node.js standard library and a random salt per password. The cost parameters are stored with the hash so that they can be raised later.
- Verification compares in constant time. Sign-in with an unknown email does equivalent hashing work, so that response time does not reveal registered emails.

### Sessions

- `docs/adr/0001-database-sessions.md` records why sessions live in the database.
- A new table holds the SHA-256 hash of the token as the key, the employee it belongs to, and the expiry time. Deleting an employee's row deletes their sessions.
- The token is 32 random bytes. The raw token exists only in the cookie.
- A session expires exactly seven days after sign-in. Requests never extend it. The server checks the expiry stored in the database and does not rely on the cookie's lifetime.
- Each sign-in creates a new session and leaves the others alone. It also deletes all expired sessions, so no scheduled job is needed.
- Sign-out deletes only the current session.

### Cookie

- The cookie is named `session` and has `HttpOnly`, `SameSite=Lax`, `Path=/` and a seven-day lifetime. It has `Secure` everywhere except when `NODE_ENV` is `development`. The app receives this as a setting that defaults to secure.
- The future frontend lives in another repository, on the same site as the API (for example, sibling subdomains). `SameSite=Lax` is the CSRF baseline under that assumption. Different sites would need `SameSite=None` and separate CSRF protection.

### Other

- No new dependencies: input validation and reading the one cookie are small enough to write by hand.
- This feature adds the first migration. The server still never applies migrations itself, so the README setup steps gain `npm run db:migrate`.
- The README documents the endpoints and carries the exposure warning from Further Notes.
- All project documentation is written in English and uses the terms from `GLOSSARY.md`.

## Testing Decisions

### Agreed seam

The user confirmed this seam. Adding another one needs their agreement.

- There is one seam, and it already exists: the HTTP interface of the app returned by the app factory (`createApp`), exercised through `supertest`. The database and the logger are passed in as they are today: an in-memory SQLite database and, for log tests, a captured log stream.
- The health, error and logger tests are the prior art.
- Hashing, the guard, cookie reading and queries get no unit tests or seams of their own.

### Approach

- A good test sends an HTTP request and checks the status, body, cookie or a later request's result. It does not call hashing, the guard or queries directly.
- Tests apply the real migrations to the in-memory database, which also verifies the migrations.
- Expiry is tested by faking only the system date through Vitest, not by adding a clock parameter.
- Three storage rules are not visible over HTTP, so the tests look at the same database handle: no raw password or token is stored, deleting a session row ends access, and expired sessions are removed at sign-in.
- Cover:
  - Registration: success, no cookie, each invalid field, password lengths at both limits, a password with spaces and Unicode, and a duplicate email in another letter case.
  - Sign-in: success and cookie attributes with and without `Secure`, and identical responses for an unknown email and a wrong password.
  - Sessions: valid just before seven days and rejected at seven days even after use, two at once, and sign-out ending only one.
  - Protection: 401 for unknown routes, for `POST /health` and for a bad cookie, and 404 for an unknown route with a session.
  - Logs: neither the password nor the token appears after registration and sign-in.
- Existing tests that expect 404 or 400 without a session change deliberately. The 404 tests sign in first or expect 401, and the malformed JSON test moves to a public route that accepts a body.

## Out of Scope

- Roles, which were part of the original request and were moved to the next feature: the default Loader role, a Director changing roles, listing employees and appointing the first Director. The agreed decisions are in `.scratch/employee-roles/notes.md`.
- The registration and sign-in UI, including the password generator, and CORS. They come with the frontend repository.
- Changing or recovering a password.
- Removing or blocking an employee.
- Limiting sign-in attempts.
- Protected registration, such as approval or invitations.
- Signing out of all devices.

## Further Notes

- **Risk:** anyone who can reach the API can register and gain full access, and sign-in attempts are unlimited. Until protected registration and attempt limiting exist, the API must stay on an internal network. The README must say so.
- Registration does reveal that an email is registered, through the 409. This is accepted for usability.
