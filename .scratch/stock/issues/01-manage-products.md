# 01: Manage products

**What to build:** A signed-in employee adds products, lists them, opens one, changes its name or SKU, and deletes it. Products have no `stock` field yet; ticket 02 adds it together with movements. See `../spec.md` for the full contract.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `POST /products` responds 201 with `id`, `sku` and `name`. The name and the SKU are trimmed, and the SKU is stored in uppercase.
- [ ] An SKU that is already taken, in any letter case, responds 409 `CONFLICT`, both when adding and when changing; a unique constraint in the database decides this. A product can keep its own SKU. Names may repeat.
- [ ] A name of 1 to 200 characters and an SKU of 1 to 50 are accepted, counted in Unicode code points after trimming. Anything else responds 400 `BAD_REQUEST` with a message that names the field.
- [ ] `GET /products` responds 200 with an array sorted by SKU, empty when there are no products.
- [ ] `GET /products/:id` responds 200 with the product.
- [ ] `PATCH /products/:id` changes the name, the SKU, or both, and responds 200 with the product. A body with neither responds 400.
- [ ] `DELETE /products/:id` responds 204 without a body.
- [ ] An unknown or malformed product id responds 404 `NOT_FOUND` on every route that takes one.
- [ ] Every product route responds 401 without a session.
- [ ] A generated migration creates the products table.
- [ ] The README documents the endpoints and no longer says that there is no inventory logic.
- [ ] No new dependencies. Tests use only the seam agreed in the spec.

## Check with requests

Apply the migrations, start the server with `npm run dev`, register, sign in, and send the session cookie with each request.

1. `POST /products` with `{"sku":" ab-1 ","name":"Bolt"}`: 201 with `sku` equal to `AB-1`.
2. The same request with the SKU `Ab-1`: 409.
3. `GET /products`: 200 with one product.
4. `PATCH /products/1` with `{"name":"Steel bolt"}`: 200 with the new name and the same SKU.
5. `DELETE /products/1`: 204, then `GET /products/1`: 404.
6. `GET /products` without the cookie: 401.
