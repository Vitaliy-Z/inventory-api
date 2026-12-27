import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { expect, onTestFinished, test } from 'vitest';
import { openDatabase } from './database.js';

test('opens a database file, creating its folder, with WAL and foreign keys on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inventory-api-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'nested', 'inventory.db');

  const db = openDatabase(path);
  onTestFinished(() => {
    db.$client.close();
  });

  expect(existsSync(path)).toBe(true);
  expect(db.get(sql`pragma journal_mode`)).toEqual({ journal_mode: 'wal' });
  expect(db.get(sql`pragma foreign_keys`)).toEqual({ foreign_keys: 1 });
});
