import { desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { AppDatabase } from '../db/database.js';
import { employees, movements } from '../db/schema.js';
import { ClientError } from '../errors.js';
import { findProduct } from '../products/products.js';
import type { ProtectedHandler } from '../sessions/sessions.js';
import { parseId } from '../validation.js';

const MAX_QUANTITY = 1_000_000;

/** The employees who changed movements, joined separately from those who recorded them. */
const changers = alias(employees, 'changers');

function parseNewMovement(body: unknown) {
  const { type, quantity } = (body ?? {}) as Record<string, unknown>;
  return { type: parseType(type), quantity: parseQuantity(quantity) };
}

function parseMovementChange(body: unknown) {
  const { quantity } = (body ?? {}) as Record<string, unknown>;
  return { quantity: parseQuantity(quantity) };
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
      changedBy: { id: changers.id, name: changers.name },
      changedAt: movements.changedAt,
    })
    .from(movements)
    .innerJoin(employees, eq(employees.id, movements.recordedById))
    .leftJoin(changers, eq(changers.id, movements.changedById));
}

function findMovement(db: Pick<AppDatabase, 'select'>, id: number) {
  const movement = selectMovements(db).where(eq(movements.id, id)).get();
  if (!movement) {
    throw new ClientError(404, 'Movement not found');
  }
  return movement;
}

export function recordMovementHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    // Takes the write lock before reading the stock, so it cannot change before the insert.
    const movement = db.transaction(
      (tx) => {
        // An unknown product is reported before an invalid body.
        const product = findProduct(tx, parseId(req.params.id, 'Product'));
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
    const product = findProduct(db, parseId(req.params.id, 'Product'));
    // Ids grow in recording order, also within one millisecond or when the clock is set back.
    res.json(
      selectMovements(db)
        .where(eq(movements.productId, product.id))
        .orderBy(desc(movements.id))
        .all(),
    );
  };
}

export function changeMovementHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    // Takes the write lock before reading the stock, so it cannot change before the update.
    const changed = db.transaction(
      (tx) => {
        // An unknown movement is reported before an invalid body.
        const movement = findMovement(tx, parseId(req.params.id, 'Movement'));
        const { quantity } = parseMovementChange(req.body);
        if (quantity === movement.quantity) {
          return movement;
        }
        const { stock } = findProduct(tx, movement.productId);
        const difference = quantity - movement.quantity;
        const newStock = movement.type === 'receipt' ? stock + difference : stock - difference;
        if (newStock < 0) {
          throw new ClientError(
            409,
            `quantity would make the stock negative, the current stock is ${stock}`,
          );
        }
        tx.update(movements)
          .set({ quantity, changedById: res.locals.employee.id, changedAt: new Date() })
          .where(eq(movements.id, movement.id))
          .run();
        return findMovement(tx, movement.id);
      },
      { behavior: 'immediate' },
    );

    res.json(changed);
  };
}

export function deleteMovementHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    // Takes the write lock before reading the stock, so it cannot change before the deletion.
    db.transaction(
      (tx) => {
        const movement = findMovement(tx, parseId(req.params.id, 'Movement'));
        const { stock } = findProduct(tx, movement.productId);
        if (movement.type === 'receipt' && movement.quantity > stock) {
          throw new ClientError(
            409,
            `deletion would make the stock negative, the current stock is ${stock}`,
          );
        }
        tx.delete(movements).where(eq(movements.id, movement.id)).run();
      },
      { behavior: 'immediate' },
    );

    res.status(204).end();
  };
}
