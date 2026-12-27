import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import pino from 'pino';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../app.js';
import { openDatabase } from '../db/database.js';

const ada = { email: 'ada@example.com', password: 'correct horse', name: 'Ada Lovelace' };
const bolt = { sku: 'AB-1', name: 'Bolt' };

/** Builds the app and returns a client signed in as Ada. */
async function signedInClient() {
  const db = openDatabase(':memory:');
  migrate(db, { migrationsFolder: './drizzle' });
  const app = createApp({ db, logger: pino({ level: 'silent' }) });
  await request(app).post('/employees').send(ada);
  const signedIn = await request(app).post('/sessions').send(ada);
  return request.agent(app).set('Cookie', signedIn.get('Set-Cookie') ?? []);
}

test('adding a product responds 201 with the name and SKU trimmed and the SKU in uppercase', async () => {
  const client = await signedInClient();

  const response = await client.post('/products').send({ sku: ' ab-1 ', name: '  Bolt ' });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({ id: expect.any(Number), sku: 'AB-1', name: 'Bolt', stock: 0 });
});

test.each([
  ['a missing SKU', { sku: undefined }, 'sku'],
  ['an SKU that is not a string', { sku: 42 }, 'sku'],
  ['a blank SKU', { sku: '   ' }, 'sku'],
  ['an SKU of 51 characters', { sku: 'S'.repeat(51) }, 'sku'],
  ['an SKU of over 50 characters in uppercase', { sku: 'ß'.repeat(26) }, 'sku'],
  ['a missing name', { name: undefined }, 'name'],
  ['a name that is not a string', { name: 42 }, 'name'],
  ['a blank name', { name: '   ' }, 'name'],
  ['a name of 201 characters', { name: 'n'.repeat(201) }, 'name'],
])('adding a product with %s responds 400 naming the field', async (_case, change, field) => {
  const client = await signedInClient();

  const response = await client.post('/products').send({ ...bolt, ...change });

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
  expect(response.body.error.message).toMatch(new RegExp(`^${field} `));
});

test('adding a product without a JSON body responds 400', async () => {
  const client = await signedInClient();

  const response = await client.post('/products');

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
});

test.each([
  ['one character', { sku: 'S', name: 'n' }],
  ['the maximum length', { sku: 'S'.repeat(50), name: 'n'.repeat(200) }],
  ['the maximum length in emoji', { sku: '🔩'.repeat(50), name: '🔩'.repeat(200) }],
])('an SKU and a name of %s are accepted', async (_case, product) => {
  const client = await signedInClient();

  const response = await client
    .post('/products')
    .send({ sku: ` ${product.sku} `, name: ` ${product.name} ` });

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject(product);
});

test('adding an SKU that is already taken responds 409 in any letter case', async () => {
  const client = await signedInClient();
  await client.post('/products').send(bolt);

  const response = await client.post('/products').send({ sku: 'Ab-1', name: 'Nut' });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: 'CONFLICT', message: 'sku is already taken' },
  });
});

test('products with different SKUs can share a name', async () => {
  const client = await signedInClient();
  await client.post('/products').send(bolt);

  const response = await client.post('/products').send({ ...bolt, sku: 'AB-2' });

  expect(response.status).toBe(201);
});

test('the product list is empty when there are no products', async () => {
  const client = await signedInClient();

  const response = await client.get('/products');

  expect(response.status).toBe(200);
  expect(response.body).toEqual([]);
});

test('products are listed by SKU, not in the order they were added', async () => {
  const client = await signedInClient();
  for (const sku of ['C-1', 'a-1', 'B-1']) {
    await client.post('/products').send({ sku, name: 'Bolt' });
  }

  const response = await client.get('/products');

  expect(response.status).toBe(200);
  expect(response.body).toEqual([
    { id: expect.any(Number), sku: 'A-1', name: 'Bolt', stock: 0 },
    { id: expect.any(Number), sku: 'B-1', name: 'Bolt', stock: 0 },
    { id: expect.any(Number), sku: 'C-1', name: 'Bolt', stock: 0 },
  ]);
});

test('opening a product responds 200 with that product', async () => {
  const client = await signedInClient();
  await client.post('/products').send({ sku: 'AB-2', name: 'Nut' });
  const { body: added } = await client.post('/products').send(bolt);

  const response = await client.get(`/products/${added.id}`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: added.id, ...bolt, stock: 0 });
});

test.each([
  ['the name', { name: ' Steel bolt ' }, { sku: 'AB-1', name: 'Steel bolt' }],
  ['the SKU', { sku: ' ab-2 ' }, { sku: 'AB-2', name: 'Bolt' }],
  ['both', { sku: 'ab-2', name: 'Nut' }, { sku: 'AB-2', name: 'Nut' }],
])('changing %s responds 200 with the changed product', async (_case, change, expected) => {
  const client = await signedInClient();
  const { body: added } = await client.post('/products').send(bolt);
  const { body: other } = await client.post('/products').send({ sku: 'ZZ-9', name: 'Washer' });

  const response = await client.patch(`/products/${added.id}`).send(change);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: added.id, ...expected, stock: 0 });
  expect((await client.get('/products')).body).toEqual([
    { id: added.id, ...expected, stock: 0 },
    other,
  ]);
});

test.each([
  ['neither field', {}, /name.*sku|sku.*name/],
  ['an invalid SKU', { sku: ' ', name: 'Nut' }, /^sku /],
  ['an invalid name', { sku: 'AB-2', name: null }, /^name /],
])('a change with %s responds 400 and changes nothing', async (_case, change, message) => {
  const client = await signedInClient();
  const { body: added } = await client.post('/products').send(bolt);

  const response = await client.patch(`/products/${added.id}`).send(change);

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
  expect(response.body.error.message).toMatch(message);
  expect((await client.get(`/products/${added.id}`)).body).toEqual(added);
});

test('a change without a JSON body responds 400', async () => {
  const client = await signedInClient();
  const { body: added } = await client.post('/products').send(bolt);

  const response = await client.patch(`/products/${added.id}`);

  expect(response.status).toBe(400);
});

test('changing to an SKU of another product responds 409 in any letter case', async () => {
  const client = await signedInClient();
  await client.post('/products').send(bolt);
  const { body: nut } = await client.post('/products').send({ sku: 'AB-2', name: 'Nut' });

  const response = await client.patch(`/products/${nut.id}`).send({ sku: 'Ab-1', name: 'Bolt' });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: 'CONFLICT', message: 'sku is already taken' },
  });
  expect((await client.get(`/products/${nut.id}`)).body).toEqual(nut);
});

test('a product can keep its own SKU when it changes', async () => {
  const client = await signedInClient();
  const { body: added } = await client.post('/products').send(bolt);

  const response = await client
    .patch(`/products/${added.id}`)
    .send({ sku: 'ab-1', name: 'Steel bolt' });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: added.id, sku: 'AB-1', name: 'Steel bolt', stock: 0 });
});

test('deleting a product responds 204 without a body and removes only that product', async () => {
  const client = await signedInClient();
  const { body: added } = await client.post('/products').send(bolt);
  const { body: other } = await client.post('/products').send({ sku: 'AB-2', name: 'Nut' });

  const response = await client.delete(`/products/${added.id}`);

  expect(response.status).toBe(204);
  expect(response.text).toBe('');
  expect((await client.get(`/products/${added.id}`)).status).toBe(404);
  expect((await client.get('/products')).body).toEqual([other]);
});

test.each([
  ['an unknown id', '999'],
  ['a word', 'abc'],
  ['a fraction', '1.5'],
  ['an exponent', '1e0'],
  ['a leading zero', '01'],
  ['a space', '%201'],
  ['a number too large for the database', '9'.repeat(30)],
  ['broken percent-encoding', '%ZZ'],
])('%s in place of a product id responds 404 on every route', async (_case, id) => {
  const client = await signedInClient();
  const { body: added } = await client.post('/products').send(bolt);
  expect(added.id).toBe(1);

  for (const response of [
    await client.get(`/products/${id}`),
    await client.patch(`/products/${id}`).send({ name: 'Nut' }),
    await client.patch(`/products/${id}`).send({}),
    await client.delete(`/products/${id}`),
  ]) {
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  }
  expect((await client.get('/products')).body).toEqual([added]);
});

test('every product route responds 401 without a session', async () => {
  const client = await signedInClient();
  const { body: added } = await client.post('/products').send(bolt);
  client.set('Cookie', '');

  for (const response of [
    await client.post('/products').send({ sku: 'AB-2', name: 'Nut' }),
    await client.get('/products'),
    await client.get(`/products/${added.id}`),
    await client.patch(`/products/${added.id}`).send({ name: 'Nut' }),
    await client.delete(`/products/${added.id}`),
  ]) {
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  }
});
