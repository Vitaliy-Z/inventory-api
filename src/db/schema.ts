// Run `npm run db:generate` after changing the tables below.
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const employees = sqliteTable('employees', {
  id: integer().primaryKey({ autoIncrement: true }),
  /** Trimmed and lowercased. */
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const sessions = sqliteTable('sessions', {
  /** SHA-256 of the token in hex. The token itself exists only in the employee's cookie. */
  tokenHash: text('token_hash').primaryKey(),
  employeeId: integer('employee_id')
    .notNull()
    .references(() => employees.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
});

export const products = sqliteTable('products', {
  id: integer().primaryKey({ autoIncrement: true }),
  /** Trimmed and in uppercase. */
  sku: text().notNull().unique(),
  name: text().notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** The foreign keys do not cascade: a product or an employee with movements cannot be deleted. */
export const movements = sqliteTable(
  'movements',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    type: text({ enum: ['receipt', 'write-off'] }).notNull(),
    /** Always positive, also for a write-off. */
    quantity: integer().notNull(),
    recordedById: integer('recorded_by_id')
      .notNull()
      .references(() => employees.id),
    recordedAt: integer('recorded_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    /** Who last changed the movement and when. Both are empty until the first change. */
    changedById: integer('changed_by_id').references(() => employees.id),
    changedAt: integer('changed_at', { mode: 'timestamp_ms' }),
  },
  (table) => [index('movements_product_id_idx').on(table.productId)],
);
