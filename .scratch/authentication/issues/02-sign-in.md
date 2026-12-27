# 02: Sign in

**What to build:** A registered employee signs in with their email and password through `POST /sessions`. This starts a seven-day session in the database and puts its token in a cookie. See `../spec.md` for the full contract and `docs/adr/0001-database-sessions.md` for the reasoning.

**Blocked by:** 01 Register (there is no employee to sign in without it)

**Status:** ready-for-agent

- [ ] The correct email, in any letter case, and password respond 201 with the employee's `id`, `email` and `name`. The token never appears in the body.
- [ ] The response sets a `session` cookie with `HttpOnly`, `SameSite=Lax`, `Path=/` and a seven-day lifetime.
- [ ] The cookie has `Secure` by default and lacks it only when `NODE_ENV` is `development`.
- [ ] An unknown email and a wrong password give identical 401 `UNAUTHORIZED` responses. An unknown email still costs equivalent hashing work, and hashes are compared in constant time.
- [ ] A missing or non-string email or password responds 400 `BAD_REQUEST`. Registration's password length rule is not applied here.
- [ ] The token is 32 random bytes. The database holds only its SHA-256 hash, the employee and an expiry exactly seven days after sign-in.
- [ ] Each sign-in adds a session and keeps the employee's other active sessions. It deletes all expired sessions.
- [ ] Deleting an employee's row deletes their sessions.
- [ ] Neither the password nor the token appears in the logs.
- [ ] A migration creates the sessions table, and the README documents the endpoint.
- [ ] No new dependencies. Tests use only the seam agreed in the spec.

## Check with requests

Register an employee first (ticket 01).

1. `POST /sessions` with the correct password: 201 and a `Set-Cookie` header with the attributes above. `Secure` is absent under `npm run dev`.
2. `POST /sessions` with a wrong password: 401.
3. `POST /sessions` with an unknown email: 401 with the same body as in step 2.
