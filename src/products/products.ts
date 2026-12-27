import Database from 'better-sqlite3';
import { asc, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '../db/database.js';
import { movements, products } from '../db/schema.js';
import { ClientError } from '../errors.js';
import type { ProtectedHandler } from '../sessions/sessions.js';
import { parseText } from '../validation.js';

/** Selects products as they appear in responses, with the stock calculated from movements. */
function selectProducts(db: Pick<AppDatabase, 'select'>) {
  return db
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      stock: sql<number>`coalesce(sum(case ${movements.type} when 'receipt' then ${movements.quantity} else -${movements.quantity} end), 0)`,
    })
    .from(products)
    .leftJoin(movements, eq(movements.productId, products.id))
    .groupBy(products.id);
}

function parseNewProduct(body: unknown) {
  const { sku, name } = (body ?? {}) as Record<string, unknown>;
  return { sku: parseSku(sku), name: parseName(name) };
}

function parseSku(value: unknown) {
  // Uppercase can be longer: ß becomes SS. The limit applies to the SKU as it is stored.
  return parseText(typeof value === 'string' ? value.toUpperCase() : value, 'sku', 50);
}

function parseName(value: unknown) {
  return parseText(value, 'name', 200);
}

/** Takes only the fields that were sent. */
function parseProductChange(body: unknown) {
  const { sku, name } = (body ?? {}) as Record<string, unknown>;
  if (sku === undefined && name === undefined) {
    throw new ClientError(400, 'name or sku is required');
  }
  return {
    ...(sku !== undefined && { sku: parseSku(sku) }),
    ...(name !== undefined && { name: parseName(name) }),
  };
}

/** A malformed id counts as one that does not exist. */
export function parseProductId(value: unknown) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || String(id) !== value) {
    throw productNotFound();
  }
  return id;
}

function productNotFound() {
  return new ClientError(404, 'Product not found');
}

export function findProduct(db: Pick<AppDatabase, 'select'>, id: number) {
  const product = selectProducts(db).where(eq(products.id, id)).get();
  if (!product) {
    throw productNotFound();
  }
  return product;
}

export function addProductHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    const added = db
      .insert(products)
      .values(parseNewProduct(req.body))
      .onConflictDoNothing({ target: products.sku })
      .returning({ id: products.id })
      .get();
    if (!added) {
      throw new ClientError(409, 'sku is already taken');
    }

    res.status(201).json(findProduct(db, added.id));
  };
}

export function listProductsHandler(db: AppDatabase): ProtectedHandler {
  return (_req, res) => {
    res.json(selectProducts(db).orderBy(asc(products.sku)).all());
  };
}

export function getProductHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    res.json(findProduct(db, parseProductId(req.params.id)));
  };
}

export function changeProductHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    // An unknown product is reported before an invalid body.
    const { id } = findProduct(db, parseProductId(req.params.id));
    const change = parseProductChange(req.body);
    try {
      db.update(products).set(change).where(eq(products.id, id)).run();
    } catch (error) {
      // SKU is the only unique column that a change can touch.
      if (error instanceof Database.SqliteError && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        throw new ClientError(409, 'sku is already taken');
      }
      throw error;
    }
    res.json(findProduct(db, id));
  };
}

export function deleteProductHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    const { id } = findProduct(db, parseProductId(req.params.id));
    try {
      db.delete(products).where(eq(products.id, id)).run();
    } catch (error) {
      // Only movements refer to products.
      if (error instanceof Database.SqliteError && error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
        throw new ClientError(409, 'Product has movements');
      }
      throw error;
    }
    res.status(204).end();
  };
}
