# 04: Delete a movement

**What to build:** A signed-in employee deletes any movement recorded by mistake, including a colleague's. The stock follows at once. A deletion that would make the current stock negative is refused. A product whose movements are all deleted can be deleted again. See `../spec.md` and ADR 0002.

**Blocked by:** 02 (Record movements and see stock)

**Status:** ready-for-agent

- [ ] `DELETE /movements/:id` responds 204 without a body. The movement disappears from the history, and the stock changes accordingly.
- [ ] An employee can delete a movement that another employee recorded.
- [ ] Deleting a receipt so that the current stock would become negative responds 409 `CONFLICT` with the current stock in the message, and deletes nothing. The check and the deletion happen in one transaction.
- [ ] Only the current stock is checked: with receipt 10, write-off 10, receipt 10, deleting the first receipt succeeds and leaves a stock of 0.
- [ ] After its last movement is deleted, a product can be deleted.
- [ ] An unknown, malformed or already deleted movement id responds 404, and a request without a session 401.
- [ ] The README documents the endpoint.
- [ ] No new dependencies and no migration. Tests use only the seam agreed in the spec.

## Check with requests

Start the server, sign in, add a product, and record a receipt of 10 and a write-off of 6.

1. `DELETE /movements/:id` of the receipt: 409.
2. `DELETE /movements/:id` of the write-off: 204, and `GET /products/:id` shows a `stock` of 10.
3. `DELETE /movements/:id` of the receipt: 204, and `GET /products/:id/movements` returns `[]`.
4. `DELETE /products/:id`: 204.
