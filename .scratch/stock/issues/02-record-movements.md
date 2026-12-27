# 02: Record movements and see stock

**What to build:** A signed-in employee records receipts and write-offs of a product and reads its movement history, which shows who recorded each movement and when. Every product now shows its current stock, and a write-off larger than the stock is refused. See `../spec.md` for the full contract.

**Blocked by:** 01 (Manage products)

**Status:** ready-for-agent

- [ ] `POST /products/:id/movements` with `type` and `quantity` responds 201 with `id`, `productId`, `type`, `quantity`, `recordedBy` and `recordedAt`. `recordedBy` is the signed-in employee as `{ id, name }`, and `recordedAt` is an ISO 8601 string set by the server. `changedBy` and `changedAt` come with ticket 03.
- [ ] A type other than `receipt` or `write-off`, or a quantity that is not a whole JSON number from 1 to 1,000,000, responds 400 `BAD_REQUEST` with a message that names the field. The string `"5"` is refused.
- [ ] Every product response has `stock`, calculated from movements and not stored. Products without movements have 0 and stay in the list.
- [ ] Writing off exactly the stock succeeds and leaves 0. One unit more responds 409 `CONFLICT` with the current stock in the message, and records nothing.
- [ ] The check and the write happen in one transaction. Of two simultaneous write-offs that together exceed the stock, only one succeeds.
- [ ] `GET /products/:id/movements` responds 200 with that product's movements only, newest first, or an empty array. Movements recorded in the same millisecond keep their recording order.
- [ ] Both movement routes respond 404 for an unknown or malformed product id and 401 without a session.
- [ ] `DELETE /products/:id` responds 409 when the product has movements, and deletes nothing.
- [ ] Movements stay with the product when its SKU changes.
- [ ] A generated migration creates the movements table with an index by product and foreign keys that do not cascade.
- [ ] The README documents the endpoints, `stock`, and the new 409 when deleting a product.
- [ ] No new dependencies. Tests use only the seam agreed in the spec.

## Check with requests

Apply the migrations, start the server, sign in, and add a product.

1. `POST /products/:id/movements` with `{"type":"receipt","quantity":10}`: 201 with your name in `recordedBy`.
2. The same route with `{"type":"write-off","quantity":11}`: 409 that mentions a stock of 10.
3. The same route with `{"type":"write-off","quantity":4}`: 201.
4. `GET /products`: the product has a `stock` of 6.
5. `GET /products/:id/movements`: two movements, the write-off first.
6. `DELETE /products/:id`: 409.
