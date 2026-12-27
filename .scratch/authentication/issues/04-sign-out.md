# 04: Sign out

**What to build:** A signed-in employee signs out on the current device through `DELETE /sessions/current`. Their sessions on other devices keep working. See `../spec.md` for the full contract.

**Blocked by:** 03 Require a session (it identifies the current session, and `GET /employees/me` shows that access has ended)

**Status:** ready-for-agent

- [ ] With a valid session, the request responds 204, deletes that session from the database and clears the `session` cookie.
- [ ] The old cookie value then gets 401, even if a client still sends it.
- [ ] The employee's other sessions still work.
- [ ] Without a valid session, the request responds 401.
- [ ] The README documents the endpoint.
- [ ] No new dependencies. Tests use only the seam agreed in the spec.

## Check with requests

Sign in twice as one employee and keep both cookies, A and B.

1. `DELETE /sessions/current` with A: 204 and a `Set-Cookie` header that clears `session`.
2. `GET /employees/me` with A: 401.
3. `GET /employees/me` with B: 200.
4. `DELETE /sessions/current` with A again: 401.
