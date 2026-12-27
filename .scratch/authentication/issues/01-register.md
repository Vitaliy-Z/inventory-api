# 01: Register

**What to build:** A person registers as an employee with an email, a password and a name through `POST /employees`. The first employee registers the same way as everyone else. Registration does not sign the employee in. See `../spec.md` for the full contract.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Valid input responds 201 with the employee's `id`, `email` and `name`, sets no cookie, and never returns the password or its hash.
- [x] The email is trimmed and lowercased. An email that is already registered, in any letter case, responds 409 `CONFLICT`; a unique constraint in the database decides this.
- [x] A missing or invalid email, password or name responds 400 `BAD_REQUEST`. The message names the field and never repeats the password.
- [x] Passwords of 8 and 128 characters are accepted; 7 and 129 are rejected. Length is counted in Unicode code points. Spaces and Unicode are accepted, and nothing is trimmed.
- [x] The name is trimmed and must be 1 to 100 characters.
- [x] The database holds only a salted `scrypt` hash with its cost parameters, not the password.
- [x] The password does not appear in the logs.
- [x] The first migration creates the employees table. Tests apply the real migrations to the in-memory database.
- [x] The README adds `npm run db:migrate` to the setup steps, documents the endpoint, and warns that the API must stay on an internal network while registration is open and sign-in attempts are unlimited.
- [x] No new dependencies. Tests use only the seam agreed in the spec.

## Check with requests

Apply the migrations and start the server with `npm run dev`.

1. `POST /employees` with valid data: 201 and no `Set-Cookie`.
2. The same request with the email in upper case: 409.
3. The request with a 7-character password and a new email: 400 naming `password`.
