# 01: Register

**What to build:** A person registers as an employee with an email, a password and a name through `POST /employees`. The first employee registers the same way as everyone else. Registration does not sign the employee in. See `../spec.md` for the full contract.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Valid input responds 201 with the employee's `id`, `email` and `name`, sets no cookie, and never returns the password or its hash.
- [ ] The email is trimmed and lowercased. An email that is already registered, in any letter case, responds 409 `CONFLICT`; a unique constraint in the database decides this.
- [ ] A missing or invalid email, password or name responds 400 `BAD_REQUEST`. The message names the field and never repeats the password.
- [ ] Passwords of 8 and 128 characters are accepted; 7 and 129 are rejected. Length is counted in Unicode code points. Spaces and Unicode are accepted, and nothing is trimmed.
- [ ] The name is trimmed and must be 1 to 100 characters.
- [ ] The database holds only a salted `scrypt` hash with its cost parameters, not the password.
- [ ] The password does not appear in the logs.
- [ ] The first migration creates the employees table. Tests apply the real migrations to the in-memory database.
- [ ] The README adds `npm run db:migrate` to the setup steps, documents the endpoint, and warns that the API must stay on an internal network while registration is open and sign-in attempts are unlimited.
- [ ] No new dependencies. Tests use only the seam agreed in the spec.

## Check with requests

Apply the migrations and start the server with `npm run dev`.

1. `POST /employees` with valid data: 201 and no `Set-Cookie`.
2. The same request with the email in upper case: 409.
3. The request with a 7-character password and a new email: 400 naming `password`.
