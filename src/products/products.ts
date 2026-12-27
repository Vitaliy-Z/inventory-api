import Database from 'better-sqlite3';
import { asc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/database.js';
import { products } from '../db/schema.js';
import { hasLength } from '../employees/employees.js';
import { ClientError } from '../errors.js';
import type { ProtectedHandler } from '../sessions/sessions.js';

const productFields = { id: products.id, sku: products.sku, name: products.name };

function parseNewProduct(body: unknown) {
  const { sku, name } = (body ?? {}) as Record<string, unknown>;
  return { sku: parseSku(sku), name: parseName(name) };
}

function parseSku(value: unknown) {
  // Uppercase can be longer: ß becomes SS. The limit applies to the SKU as it is stored.
  const sku = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!hasLength(sku, 1, 50)) {
    throw new ClientError(400, 'sku must be a string of 1 to 50 characters');
  }
  return sku;
}

function parseName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!hasLength(name, 1, 200)) {
    throw new ClientError(400, 'name must be a string of 1 to 200 characters');
  }
  return name;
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
function parseProductId(value: unknown) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || String(id) !== value) {
    throw productNotFound();
  }
  return id;
}

function productNotFound() {
  return new ClientError(404, 'Product not found');
}

function findProduct(db: AppDatabase, id: number) {
  const product = db.select(productFields).from(products).where(eq(products.id, id)).get();
  if (!product) {
    throw productNotFound();
  }
  return product;
}

export function addProductHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    const product = db
      .insert(products)
      .values(parseNewProduct(req.body))
      .onConflictDoNothing({ target: products.sku })
      .returning(productFields)
      .get();
    if (!product) {
      throw new ClientError(409, 'sku is already taken');
    }

    res.status(201).json(product);
  };
}

export function listProductsHandler(db: AppDatabase): ProtectedHandler {
  return (_req, res) => {
    res.json(db.select(productFields).from(products).orderBy(asc(products.sku)).all());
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
      res.json(
        db.update(products).set(change).where(eq(products.id, id)).returning(productFields).get(),
      );
    } catch (error) {
      // SKU is the only unique column that a change can touch.
      if (error instanceof Database.SqliteError && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        throw new ClientError(409, 'sku is already taken');
      }
      throw error;
    }
  };
}

export function deleteProductHandler(db: AppDatabase): ProtectedHandler {
  return (req, res) => {
    const { id } = findProduct(db, parseProductId(req.params.id));
    db.delete(products).where(eq(products.id, id)).run();
    res.status(204).end();
  };
}
