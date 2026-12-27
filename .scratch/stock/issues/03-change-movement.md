# 03: Change a movement's quantity

**What to build:** A signed-in employee corrects the quantity of any movement, including a colleague's. The stock follows at once, and the history shows who last changed the movement and when. A change that would make the current stock negative is refused. See `../spec.md` and ADR 0002.

**Blocked by:** 02 (Record movements and see stock)

**Status:** ready-for-agent

- [ ] `PATCH /movements/:id` with `quantity` responds 200 with the movement. The quantity follows the same rules as when recording; a missing or invalid one responds 400 `BAD_REQUEST`.
- [ ] Every movement response, including those from ticket 02, has `changedBy` and `changedAt`. Both are `null` until the first change; after it, `changedBy` is `{ id, name }` and `changedAt` is an ISO 8601 string.
- [ ] A movement recorded by one employee and changed by another shows both. `recordedBy` and `recordedAt` never change.
- [ ] A change by the author fills `changedBy` and `changedAt` too.
- [ ] Sending the current quantity responds 200 and leaves the movement as it was, including who last changed it.
- [ ] Reducing a receipt or increasing a write-off so that the current stock would become negative responds 409 `CONFLICT` with the current stock in the message, and changes nothing. The check and the write happen in one transaction.
- [ ] Only the current stock is checked: with receipt 10, write-off 10, receipt 10, reducing the first receipt to 1 succeeds and leaves a stock of 1.
- [ ] `type` and `productId` in the body are ignored.
- [ ] An unknown or malformed movement id responds 404, and a request without a session 401.
- [ ] A generated migration adds the employee and the time of the last change, and keeps existing movements.
- [ ] The README documents the endpoint and the two new fields.
- [ ] No new dependencies. Tests use only the seam agreed in the spec.

## Check with requests

Apply the migrations, start the server, sign in, add a product, and record a receipt of 10 and a write-off of 6.

1. `PATCH /movements/:id` of the receipt with `{"quantity":8}`: 200 with your name in `changedBy`.
2. `GET /products/:id`: the `stock` is 2.
3. `PATCH /movements/:id` of the receipt with `{"quantity":5}`: 409.
4. `GET /products/:id/movements`: the receipt still has 8, and the write-off has `null` in `changedBy`.
