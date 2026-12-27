import { desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/database.js';
import { employees, movements } from '../db/schema.js';
import { ClientError } from '../errors.js';
import { findProduct, parseProductId } from '../products/products.js';
import type { ProtectedHandler } from '../sessions/sessions.js';

const MAX_QUANTITY = 1_000_000;

function parseNewMovement(body: unknown) {
  const { type, quantity } = (body ?? {}) as Record<string, unknown>;
  return { type: parseType(type), quantity: parseQuantity(quantity) };
}

function parseType(value: unknown): 'receipt' | 'write-off' {
  if (value !== 'receipt' && value !== 'write-off') {
    throw new ClientError(400, 'type must be receipt or write-off');
  }
  return value;
}

function parseQuantity(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_QUANTITY) {
    throw new ClientError(400, `quantity must be a whole number from 1 to ${MAX_QUANTITY}`);
  }
  return value;
}

/** Selects movements as they appear in responses. */
function selectMovements(db: Pick<AppDatabase, 'select'>) {
  return db
    .select({
      id: movements.id,
      productId: movements.productId,
      type: movements.type,
      quantity: movements.quantity,
      recordedBy: { id: employees.id, name: employees.name },
      recordedAt: movements.recordedAt,
    })
    .from(movements)
    .innerJoin(employees, eq(employees.id, movements.recordedById));
}

export function recordMovementHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    // Takes the write lock before reading the stock, so it cannot change before the insert.
    const movement = db.transaction(
      (tx) => {
        // An unknown product is reported before an invalid body.
        const product = findProduct(tx, parseProductId(req.params.id));
        const { type, quantity } = parseNewMovement(req.body);
        if (type === 'write-off' && quantity > product.stock) {
          throw new ClientError(409, `quantity exceeds the current stock of ${product.stock}`);
        }
        const { id } = tx
          .insert(movements)
          .values({
            productId: product.id,
            type,
            quantity,
            recordedById: res.locals.employee.id,
          })
          .returning({ id: movements.id })
          .get();
        return selectMovements(tx).where(eq(movements.id, id)).get();
      },
      { behavior: 'immediate' },
    );

    res.status(201).json(movement);
  };
}

export function listMovementsHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    const product = findProduct(db, parseProductId(req.params.id));
    // Ids grow in recording order, also within one millisecond or when the clock is set back.
    res.json(
      selectMovements(db)
        .where(eq(movements.productId, product.id))
        .orderBy(desc(movements.id))
        .all(),
    );
  };
}
