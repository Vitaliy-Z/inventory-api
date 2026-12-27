# Stock

Status: ready-for-agent

## Problem Statement

Employees can register and sign in, but the API does not yet help them run the warehouse. They cannot record which products the warehouse keeps, what came in, what went out, or how much is left. When a number looks wrong, they cannot see how it came about or who recorded it.

## Solution

Signed-in employees keep a list of products and record movements against them: a receipt when a product arrives, a write-off when it leaves. The API shows the current stock of every product and the movement history of each one, including who recorded each movement. It refuses anything that would make the current stock negative. Mistakes can be fixed by changing or deleting a movement.

## User Stories

### Products

1. As an employee, I want to add a product with a name and an SKU, so that I can record its movements.
2. As an employee, I want the API to refuse an SKU that is already taken, so that one SKU always means one product.
3. As an employee, I want `ab-1` and `AB-1` to count as the same SKU, so that typing style does not create duplicates.
4. As an employee, I want spaces around a name or an SKU to be dropped, so that pasted values work.
5. As an employee, I want several products to be able to share a name, so that similar products differ by SKU alone.
6. As an employee, I want a clear error when a name or an SKU is missing or too long, so that I can correct it.
7. As an employee, I want to open one product, so that I can check its details and stock.
8. As an employee, I want to change a product's name, so that I can fix a typo or follow a rename.
9. As an employee, I want to change a product's SKU even when it has movements, so that a wrong SKU does not stay forever.
10. As an employee, I want a product's movements to stay with it when its SKU changes, so that the history remains complete.
11. As an employee, I want to change the name and the SKU separately or together, so that I send only what changes.
12. As an employee, I want to delete a product without movements, so that a product added by mistake disappears.
13. As an employee, I want the API to refuse to delete a product that has movements, so that history is not lost by accident.
14. As an employee, I want to delete a product after all its movements are deleted, so that I can undo a wrong entry completely.

### Stock

15. As an employee, I want to see the current stock of all products in one list, so that I know what the warehouse holds.
16. As an employee, I want products with zero stock in that list, so that I can see what has run out.
17. As an employee, I want the list sorted by SKU, so that I can find a product quickly.
18. As an employee, I want stock to reflect every recorded, changed and deleted movement at once, so that I can trust the number.
19. As an employee, I want stock to never be negative, so that it always describes something physically possible.

### Recording movements

20. As an employee, I want to record a receipt of a product, so that its stock grows.
21. As an employee, I want to record a write-off of a product for any reason, so that its stock shrinks.
22. As an employee, I want to write off exactly all the stock, so that the product can reach zero.
23. As an employee, I want the API to refuse a write-off larger than the stock, so that I notice the mistake.
24. As an employee, I want that refusal to tell me the current stock, so that I know how much I can write off.
25. As an employee, I want only whole quantities of at least one accepted, so that meaningless movements are not recorded.
26. As an employee, I want absurdly large quantities refused, so that a barcode scanned into the quantity field does no harm.
27. As an employee, I want the movement to carry my name automatically, so that I do not enter it and nobody can record in another person's name.
28. As an employee, I want the time of recording set automatically, so that the order of movements is reliable.

### Movement history

29. As an employee, I want to see all movements of one product, newest first, so that I understand how its stock came about.
30. As an employee, I want to see who recorded each movement and when, so that I know whom to ask.
31. As an employee, I want to see who last changed a movement and when, so that a changed quantity is not taken for the author's own.
32. As an employee, I want to tell movements that were never changed from those that were, so that I know which numbers are original.
33. As an employee, I want an empty history for a product without movements, so that it is not mistaken for an error.

### Correcting movements

34. As an employee, I want to change the quantity of any movement, so that I can fix a typo.
35. As an employee, I want to delete any movement, so that I can remove one recorded by mistake.
36. As an employee, I want to correct a colleague's movement, so that a mistake does not wait for its author.
37. As an employee, I want the API to refuse a change or a deletion that would make the current stock negative, so that corrections keep stock valid.
38. As an employee, I want a correction accepted when only past stock would have been negative, so that the order of recording does not block a valid fix.
39. As an employee, I want sending the same quantity again to change nothing, so that the history does not show a change that never happened.

### Access

40. As a warehouse owner, I want every product and movement request to require a session, so that outsiders cannot read or change stock.
41. As a warehouse owner, I want all signed-in employees to have equal access, so that work does not depend on roles that do not exist yet.
42. As a frontend developer, I want errors in the API's existing shape, so that I handle them in one way.

## Implementation Decisions

### Modules

- Two new modules, products and movements, follow the structure of the existing employees and sessions modules: request handlers built from the database, with small parsing functions for input.
- All routes are mounted after the session guard. Handlers take the current employee from the request context that the guard fills.
- No new dependencies.
- The README describes the new endpoints and no longer says that there is no inventory logic.

### Schema

- **Products**: id, SKU (unique, stored trimmed and in uppercase), name, creation time.
- **Movements**: id, product, type (`receipt` or `write-off`), quantity, the employee who recorded it, time of recording, the employee who last changed it, time of the last change. The last two are empty until the first change.
- Foreign keys do not cascade: neither a product nor an employee with movements can be deleted.
- Movements are indexed by product, because stock and history both look them up that way.
- Tables are created by a generated migration, like the existing ones.
- Stock is not stored. It is calculated from movements on each request, so it cannot drift from the history.

### API contract

| Route                          | Action                            | Success |
| ------------------------------ | --------------------------------- | ------- |
| `POST /products`               | Add a product                     | 201     |
| `GET /products`                | List all products with stock      | 200     |
| `GET /products/:id`            | Get one product with stock        | 200     |
| `PATCH /products/:id`          | Change the name, the SKU, or both | 200     |
| `DELETE /products/:id`         | Delete a product                  | 204     |
| `POST /products/:id/movements` | Record a movement                 | 201     |
| `GET /products/:id/movements`  | List the product's movements      | 200     |
| `PATCH /movements/:id`         | Change the quantity               | 200     |
| `DELETE /movements/:id`        | Delete a movement                 | 204     |

- A product in a response has `id`, `sku`, `name` and `stock`. A new product has a stock of 0.
- A movement in a response has `id`, `productId`, `type`, `quantity`, `recordedBy`, `recordedAt`, `changedBy` and `changedAt`. An employee appears as `{ id, name }`, without the email. Times are ISO 8601 strings. `changedBy` and `changedAt` are `null` until the first change.
- Lists are plain arrays. Products are sorted by SKU, movements from the newest to the oldest; movements recorded in the same millisecond keep their recording order.
- Recording a movement takes `type` and `quantity`. Changing one takes `quantity` only: a wrong type or product is fixed by deleting the movement and recording a new one.
- Fields that a route does not accept are ignored, as in the existing endpoints.

### Input rules

| Field      | Rules                                                             |
| ---------- | ----------------------------------------------------------------- |
| `name`     | 1 to 200 characters after trimming; may repeat                    |
| `sku`      | 1 to 50 characters after trimming; unique regardless of case      |
| `type`     | `receipt` or `write-off`                                          |
| `quantity` | A JSON number, whole, from 1 to 1,000,000; strings are not accepted |

Characters are counted as Unicode code points, as for employee names.

### Errors

- 400: a field is invalid, or a product change contains neither a name nor an SKU.
- 401: there is no valid session.
- 404: the product or the movement does not exist. A malformed id counts as one that does not exist.
- 409: the SKU is taken, the product has movements, or the current stock would become negative. The message about stock includes the current stock.

### Rules for stock

- Recording a write-off, changing a quantity and deleting a movement are each refused when the resulting current stock would be negative. Deleting or reducing a receipt can cause this, not only a write-off.
- Only the current stock is checked, not the stock after each past movement (ADR 0002).
- The check and the write happen in one transaction, so simultaneous requests cannot make the stock negative.
- Any employee can change or delete any movement. A change sets who changed it and when, even when that is the author.
- A change to the same quantity succeeds and leaves the movement as it was, including who last changed it.
- When two employees change one movement, the last change wins.

## Testing Decisions

- A good test sends HTTP requests to the app and checks the responses. It does not call module functions or depend on how stock is calculated.
- There is one seam, and it already exists: the app built with an in-memory database that has all migrations applied, driven over HTTP. The employees and sessions tests are the prior art. Tests sign in through the API and pass the session cookie.
- State is checked through the API too, for example by reading the stock after a movement. Direct database access is only for what the API cannot produce.
- Products and movements each get a test file next to the module.
- Cases that deserve particular attention:
  - Writing off exactly the stock succeeds; one more unit is refused with the current stock in the message, and nothing is recorded.
  - Reducing or deleting a receipt, and increasing a write-off, are refused when the current stock would become negative, and leave the movement unchanged.
  - With receipt 10, write-off 10, receipt 10, deleting the first receipt succeeds and leaves a stock of 0.
  - Of two simultaneous write-offs that together exceed the stock, only one succeeds.
  - A movement recorded by one employee and changed by another shows both.
  - Sending the same quantity does not mark the movement as changed.
  - An SKU conflicts in any letter case, both when adding and when changing; a product can keep its own SKU.
  - A product with movements cannot be deleted; it can once they are deleted.
  - Each route responds 401 without a session.

## Out of Scope

- Units of measure. Every quantity is a whole number of units, and there is no unit field.
- A minimum stock level that marks products for reordering.
- Documents that group several movements, such as delivery notes.
- Notes or reasons on a movement.
- The date when goods actually moved, as opposed to when it was recorded.
- A full log of changes and deletions (ADR 0002).
- Stock after each movement in the history.
- Pagination, filters and search.
- Roles and permissions, which are a separate planned feature.

## Further Notes

- The terms are defined in `GLOSSARY.md`; a write-off covers any departure from the warehouse, not only loss or damage.
- A movement history grows without limit, so pagination is the likeliest later addition.
- A deleted movement leaves no trace. If stock ever has to be audited, ADR 0002 needs to be revisited first.
