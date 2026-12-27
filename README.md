# Inventory API

Inventory management API for a warehouse. So far employees can register; there is no inventory logic yet.

Stack: TypeScript, Express 5, Drizzle ORM, SQLite (`better-sqlite3`), Vitest.

## Getting started

Requires Node.js 24.

```sh
npm install
npm run db:migrate
npm run dev
```

Then check that the server is up:

```sh
curl http://localhost:3000/health
# {"status":"ok"}
```

`GET /health` responds 503 with `{"status":"error"}` when the database is unavailable.

> [!WARNING]
> Keep the API on an internal network. Anyone who can reach it can register, and sign-in attempts will not be limited.

## Endpoints

### `POST /employees`

Registers an employee. It does not sign them in.

```sh
curl http://localhost:3000/employees \
  -H 'Content-Type: application/json' \
  -d '{"email":"ada@example.com","password":"correct horse","name":"Ada Lovelace"}'
# {"id":1,"email":"ada@example.com","name":"Ada Lovelace"}
```

| Field      | Rules                                                                |
| ---------- | -------------------------------------------------------------------- |
| `email`    | Valid address, up to 254 characters; stored trimmed and in lowercase |
| `password` | 8 to 128 characters of any kind; never trimmed                       |
| `name`     | 1 to 100 characters after trimming                                   |

Responds 201 with the employee, 400 when a field is invalid, or 409 when the email is already registered.

## Commands

| Command                | Purpose                                      |
| ---------------------- | -------------------------------------------- |
| `npm run dev`          | Run with reload and readable logs            |
| `npm run build`        | Compile to `dist/`                           |
| `npm start`            | Run the compiled server with JSON logs       |
| `npm test`             | Run the tests                                |
| `npm run typecheck`    | Check types                                  |
| `npm run lint`         | Run ESLint                                   |
| `npm run format`       | Format with Prettier                         |
| `npm run format:check` | Check formatting                             |
| `npm run db:generate`  | Generate a migration from `src/db/schema.ts` |
| `npm run db:migrate`   | Apply migrations; the server never does this |

## Configuration

Set environment variables, or copy `.env.example` to `.env`.

| Variable        | Default               | Purpose                                                        |
| --------------- | --------------------- | -------------------------------------------------------------- |
| `PORT`          | `3000`                | HTTP port                                                      |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite file, created on first run                              |
| `LOG_LEVEL`     | `info`                | `trace`, `debug`, `info`, `warn`, `error`, `fatal` or `silent` |

## Errors

Every error response has the same shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "Route not found" } }
```

TypeScript stays on 6.0 until `typescript-eslint` supports version 7.
