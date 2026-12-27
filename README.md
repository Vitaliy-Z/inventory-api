# Inventory API

Inventory management API for a warehouse. Employees can register, sign in and sign out, manage the list of products, and record receipts and write-offs that make up the stock.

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
> Keep the API on an internal network. Anyone who can reach it can register, and sign-in attempts are not limited.

## Endpoints

Every request needs a session, except `GET /health`, `POST /employees` and `POST /sessions`. Without a valid session the response is 401, also for unknown routes. All signed-in employees have equal access.

The guard is `requireSession` in `src/app.ts`. A route mounted after it is protected by its position; its handler reads the current `employee` and `session` from `res.locals`. Mount a route before the guard only to make it public.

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

### `POST /sessions`

Signs an employee in on one device.

```sh
curl -i http://localhost:3000/sessions \
  -H 'Content-Type: application/json' \
  -d '{"email":"ada@example.com","password":"correct horse"}'
# Set-Cookie: session=...; Max-Age=604800; Path=/; Expires=...; HttpOnly; SameSite=Lax
# {"id":1,"email":"ada@example.com","name":"Ada Lovelace"}
```

The session lasts seven days and its token is only in the cookie. Signing in again starts another session and keeps the others. The cookie also has `Secure`, except under `npm run dev`.

Responds 201 with the employee, 400 when a field is missing or not a string, or 401 when the email or the password is wrong, without saying which.

### `DELETE /sessions/current`

Signs the employee out on the current device. Their sessions on other devices keep working.

```sh
curl -i -X DELETE http://localhost:3000/sessions/current -H 'Cookie: session=...'
# HTTP/1.1 204 No Content
# Set-Cookie: session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax
```

Responds 204 without a body and clears the `session` cookie, or 401 when the session is missing, unknown, malformed or expired. The old cookie value stops working at once.

### `GET /employees/me`

Returns the signed-in employee. Pass the value of the `session` cookie from the sign-in response:

```sh
curl http://localhost:3000/employees/me -H 'Cookie: session=...'
# {"id":1,"email":"ada@example.com","name":"Ada Lovelace"}
```

Responds 200 with the employee, or 401 when the session is missing, unknown, malformed or expired.

### `POST /products`

Adds a product.

```sh
curl http://localhost:3000/products \
  -H 'Cookie: session=...' \
  -H 'Content-Type: application/json' \
  -d '{"sku":"ab-1","name":"Bolt"}'
# {"id":1,"sku":"AB-1","name":"Bolt","stock":0}
```

| Field  | Rules                                                                             |
| ------ | --------------------------------------------------------------------------------- |
| `sku`  | 1 to 50 characters after trimming; stored in uppercase; unique regardless of case |
| `name` | 1 to 200 characters after trimming; may repeat                                    |

Every product response has `stock`: all receipts of the product minus all its write-offs, calculated on each request. A new product has 0.

Responds 201 with the product, 400 when a field is invalid, or 409 when the SKU is already taken.

### `GET /products`

Responds 200 with an array of all products sorted by SKU, including those with a `stock` of 0. It is empty when there are no products.

### `GET /products/:id`

Responds 200 with the product, or 404 when it does not exist. On every route a malformed id counts as one that does not exist.

### `PATCH /products/:id`

Changes the SKU, the name, or both. The rules are the same as for `POST /products`.

```sh
curl -X PATCH http://localhost:3000/products/1 \
  -H 'Cookie: session=...' \
  -H 'Content-Type: application/json' \
  -d '{"name":"Steel bolt"}'
# {"id":1,"sku":"AB-1","name":"Steel bolt","stock":6}
```

Responds 200 with the product, 400 when a field is invalid or both are missing, 404 when the product does not exist, or 409 when another product has the SKU.

### `DELETE /products/:id`

Responds 204 without a body, 404 when the product does not exist, or 409 when it has movements.

### `POST /products/:id/movements`

Records a receipt or a write-off of the product.

```sh
curl http://localhost:3000/products/1/movements \
  -H 'Cookie: session=...' \
  -H 'Content-Type: application/json' \
  -d '{"type":"receipt","quantity":10}'
# {"id":1,"productId":1,"type":"receipt","quantity":10,"recordedBy":{"id":1,"name":"Ada Lovelace"},"recordedAt":"2026-12-27T09:30:00.000Z","changedBy":null,"changedAt":null}
```

| Field      | Rules                                                        |
| ---------- | ------------------------------------------------------------ |
| `type`     | `receipt` or `write-off`                                     |
| `quantity` | A whole JSON number from 1 to 1,000,000; strings are refused |

The server sets `recordedBy` to the signed-in employee and `recordedAt` to the current time.

Responds 201 with the movement, 400 when a field is invalid, 404 when the product does not exist, or 409 when a write-off exceeds the current stock. The message of the 409 includes the current stock.

### `GET /products/:id/movements`

Responds 200 with an array of the product's movements, newest first, or 404 when the product does not exist. The array is empty when the product has no movements.

In every movement response, `changedBy` is the employee who last changed the movement, as `{ id, name }`, and `changedAt` is the time of that change. Both are `null` until the first change.

### `PATCH /movements/:id`

Changes the quantity of a movement. Any employee can change any movement.

```sh
curl -X PATCH http://localhost:3000/movements/1 \
  -H 'Cookie: session=...' \
  -H 'Content-Type: application/json' \
  -d '{"quantity":8}'
# {"id":1,"productId":1,"type":"receipt","quantity":8,"recordedBy":{"id":1,"name":"Ada Lovelace"},"recordedAt":"2026-12-27T09:30:00.000Z","changedBy":{"id":2,"name":"Grace Hopper"},"changedAt":"2026-12-27T10:15:00.000Z"}
```

`quantity` follows the same rules as when recording. Other fields are ignored. Sending the current quantity changes nothing, including `changedBy` and `changedAt`.

Responds 200 with the movement, 400 when the quantity is missing or invalid, 404 when the movement does not exist, or 409 when the change would make the current stock negative. The message of the 409 includes the current stock.

### `DELETE /movements/:id`

Deletes a movement recorded by mistake. Any employee can delete any movement. It leaves no trace in the history.

```sh
curl -i -X DELETE http://localhost:3000/movements/1 -H 'Cookie: session=...'
# HTTP/1.1 204 No Content
```

Responds 204 without a body, 404 when the movement does not exist, or 409 when the deletion would make the current stock negative. The message of the 409 includes the current stock.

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

| Variable        | Default               | Purpose                                                                                        |
| --------------- | --------------------- | ---------------------------------------------------------------------------------------------- |
| `PORT`          | `3000`                | HTTP port                                                                                      |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite file, created on first run                                                              |
| `LOG_LEVEL`     | `info`                | `trace`, `debug`, `info`, `warn`, `error`, `fatal` or `silent`                                 |
| `NODE_ENV`      | unset                 | `development` (set by `npm run dev`) turns on readable logs and drops `Secure` from the cookie |

## Errors

Every error response has the same shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "Route not found" } }
```

TypeScript stays on 6.0 until `typescript-eslint` supports version 7.
