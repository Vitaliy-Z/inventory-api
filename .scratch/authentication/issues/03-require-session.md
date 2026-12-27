# 03: Require a session

**What to build:** Every request needs a session, except `GET /health`, registration and sign-in. New endpoints are protected without any extra step. A signed-in employee can fetch their own data through `GET /employees/me`. See `../spec.md` for the full contract.

**Blocked by:** 02 Sign in (access needs a session and its cookie)

**Status:** ready-for-agent

- [ ] `GET /employees/me` with a valid session responds 200 with the employee's `id`, `email` and `name`.
- [ ] A missing, unknown, malformed or expired session gives the same 401 `UNAUTHORIZED` response in the shared error format.
- [ ] One guard sits after the public routes and before everything else, so a route added after it is protected by its position. It runs before request bodies are parsed for protected routes.
- [ ] Without a session, an unknown route and `POST /health` respond 401. With a session, an unknown route responds 404.
- [ ] `GET /health`, `POST /employees` and `POST /sessions` work without a session.
- [ ] A session works just before seven days and is rejected at exactly seven days, even if it was used in between. The expiry in the database decides, not the cookie's lifetime.
- [ ] Two sessions of one employee work at the same time.
- [ ] Deleting a session's row ends its access on the next request.
- [ ] Later handlers can read the current employee and session. All signed-in employees have equal access.
- [ ] Existing tests that expect 404 or 400 without a session are updated: the 404 tests sign in or expect 401, and the malformed JSON test moves to a public route that accepts a body.
- [ ] The README documents the endpoint and the protection rule.
- [ ] No new dependencies; the cookie is read by hand. Tests use only the seam agreed in the spec.

## Check with requests

Sign in first and keep the cookie (tickets 01 and 02).

1. `GET /employees/me` with the cookie: 200 and the employee.
2. `GET /employees/me` without it: 401.
3. `GET /missing` without the cookie: 401. With it: 404.
4. `GET /health` without the cookie: 200.
