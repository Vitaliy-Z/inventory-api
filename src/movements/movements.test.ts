import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import pino from 'pino';
import request from 'supertest';
import { expect, onTestFinished, test, vi } from 'vitest';
import { createApp } from '../app.js';
import { openDatabase } from '../db/database.js';

const ada = { email: 'ada@example.com', password: 'correct horse', name: 'Ada Lovelace' };
const bolt = { sku: 'AB-1', name: 'Bolt' };

function createTestApp() {
  const db = openDatabase(':memory:');
  migrate(db, { migrationsFolder: './drizzle' });
  return createApp({ db, logger: pino({ level: 'silent' }) });
}

/** Registers the employee and returns a client signed in as them. */
async function signIn(app: ReturnType<typeof createTestApp>, employee: typeof ada) {
  const { body: registered } = await request(app).post('/employees').send(employee);
  const signedIn = await request(app).post('/sessions').send(employee);
  const client = request.agent(app).set('Cookie', signedIn.get('Set-Cookie') ?? []);
  return { client, employee: { id: registered.id, name: registered.name } };
}

/** Builds the app with one product and returns a client signed in as Ada. */
async function setUp() {
  const app = createTestApp();
  const { client, employee } = await signIn(app, ada);
  const { body: product } = await client.post('/products').send(bolt);
  return { app, client, employee, product, movementsPath: `/products/${product.id}/movements` };
}

test.each(['receipt', 'write-off'])(
  'recording a %s responds 201 with the movement, its author and time',
  async (type) => {
    const { client, employee, product, movementsPath } = await setUp();
    await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });
    const before = Date.now();

    const response = await client.post(movementsPath).send({ type, quantity: 4 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      productId: product.id,
      type,
      quantity: 4,
      recordedBy: employee,
      recordedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
      changedBy: null,
      changedAt: null,
    });
    expect(Date.parse(response.body.recordedAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(response.body.recordedAt)).toBeLessThanOrEqual(Date.now());
  },
);

test.each([
  ['a missing type', { type: undefined }, 'type'],
  ['an unknown type', { type: 'transfer' }, 'type'],
  ['a type in another letter case', { type: 'Receipt' }, 'type'],
  ['a type in an array', { type: ['receipt'] }, 'type'],
  ['a missing quantity', { quantity: undefined }, 'quantity'],
  ['a quantity in a string', { quantity: '5' }, 'quantity'],
  ['a quantity of zero', { quantity: 0 }, 'quantity'],
  ['a negative quantity', { quantity: -1 }, 'quantity'],
  ['a fractional quantity', { quantity: 1.5 }, 'quantity'],
  ['a quantity above 1,000,000', { quantity: 1_000_001 }, 'quantity'],
])(
  'recording %s responds 400 naming the field and records nothing',
  async (_case, change, field) => {
    const { client, movementsPath } = await setUp();

    const response = await client
      .post(movementsPath)
      .send({ type: 'receipt', quantity: 5, ...change });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(response.body.error.message).toMatch(new RegExp(`^${field} `));
    expect((await client.get(movementsPath)).body).toEqual([]);
  },
);

test('recording a movement without a JSON body responds 400', async () => {
  const { client, movementsPath } = await setUp();

  const response = await client.post(movementsPath);

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
});

test.each([1, 1_000_000])('a quantity of %i is accepted', async (quantity) => {
  const { client, movementsPath } = await setUp();

  const response = await client.post(movementsPath).send({ type: 'receipt', quantity });

  expect(response.status).toBe(201);
  expect(response.body.quantity).toBe(quantity);
});

test('the author and the time of a movement cannot be sent', async () => {
  const { app, client, employee, movementsPath } = await setUp();
  const { employee: grace } = await signIn(app, {
    ...ada,
    email: 'grace@example.com',
    name: 'Grace Hopper',
  });

  const response = await client.post(movementsPath).send({
    type: 'receipt',
    quantity: 5,
    recordedBy: grace,
    recordedById: grace.id,
    recordedAt: '2000-01-01T00:00:00.000Z',
  });

  expect(response.status).toBe(201);
  expect(response.body.recordedBy).toEqual(employee);
  expect(response.body.recordedAt).not.toMatch(/^2000/);
});

test('the history shows only the movements of the product, newest first, with their authors', async () => {
  const { app, client, employee, movementsPath } = await setUp();
  const { client: graceClient, employee: grace } = await signIn(app, {
    ...ada,
    email: 'grace@example.com',
    name: 'Grace Hopper',
  });
  const { body: nut } = await client.post('/products').send({ sku: 'AB-2', name: 'Nut' });
  const { body: first } = await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });
  await client.post(`/products/${nut.id}/movements`).send({ type: 'receipt', quantity: 7 });
  const { body: second } = await graceClient
    .post(movementsPath)
    .send({ type: 'write-off', quantity: 4 });

  const response = await client.get(movementsPath);

  expect(response.status).toBe(200);
  expect(response.body).toEqual([second, first]);
  expect(response.body).toMatchObject([
    { type: 'write-off', quantity: 4, recordedBy: grace },
    { type: 'receipt', quantity: 10, recordedBy: employee },
  ]);
});

test('movements recorded in the same millisecond keep their recording order', async () => {
  const { client, movementsPath } = await setUp();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(Date.now());
  for (const quantity of [1, 2, 3]) {
    await client.post(movementsPath).send({ type: 'receipt', quantity });
  }

  const { body: history } = await client.get(movementsPath);

  expect(new Set(history.map((movement: { recordedAt: string }) => movement.recordedAt)).size).toBe(
    1,
  );
  expect(history).toMatchObject([{ quantity: 3 }, { quantity: 2 }, { quantity: 1 }]);
});

test('the history of a product without movements is empty', async () => {
  const { client, movementsPath } = await setUp();

  const response = await client.get(movementsPath);

  expect(response.status).toBe(200);
  expect(response.body).toEqual([]);
});

test('every product response shows the stock calculated from its own movements', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: nut } = await client.post('/products').send({ sku: 'AB-2', name: 'Nut' });
  const { body: washer } = await client.post('/products').send({ sku: 'AB-3', name: 'Washer' });
  await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });
  await client.post(movementsPath).send({ type: 'write-off', quantity: 4 });
  await client.post(movementsPath).send({ type: 'receipt', quantity: 1 });
  await client.post(`/products/${nut.id}/movements`).send({ type: 'receipt', quantity: 3 });

  const list = await client.get('/products');
  const opened = await client.get(`/products/${product.id}`);
  const changed = await client.patch(`/products/${product.id}`).send({ name: 'Steel bolt' });

  expect(list.body).toEqual([
    { ...product, stock: 7 },
    { ...nut, stock: 3 },
    { ...washer, stock: 0 },
  ]);
  expect(opened.body).toEqual({ ...product, stock: 7 });
  expect(changed.body).toEqual({ ...product, name: 'Steel bolt', stock: 7 });
});

test('writing off exactly the stock succeeds and leaves a stock of 0', async () => {
  const { client, product, movementsPath } = await setUp();
  await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });

  const response = await client.post(movementsPath).send({ type: 'write-off', quantity: 10 });

  expect(response.status).toBe(201);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(0);
});

test('writing off one unit more than the stock responds 409 with the stock and records nothing', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });

  const response = await client.post(movementsPath).send({ type: 'write-off', quantity: 11 });

  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('CONFLICT');
  expect(response.body.error.message).toMatch(/\b10\b/);
  expect((await client.get(movementsPath)).body).toEqual([receipt]);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(10);
});

test('of two simultaneous write-offs that together exceed the stock only one succeeds', async () => {
  const { client, product, movementsPath } = await setUp();
  await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });

  const responses = await Promise.all(
    [1, 2].map(() => client.post(movementsPath).send({ type: 'write-off', quantity: 6 })),
  );

  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(4);
});

test('deleting a product with movements responds 409 and deletes nothing', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });

  const response = await client.delete(`/products/${product.id}`);

  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('CONFLICT');
  expect((await client.get(`/products/${product.id}`)).status).toBe(200);
  expect((await client.get(movementsPath)).body).toEqual([receipt]);
});

test('movements stay with the product when its SKU changes', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });

  const response = await client.patch(`/products/${product.id}`).send({ sku: 'ZZ-9' });

  expect(response.body).toEqual({ ...product, sku: 'ZZ-9', stock: 10 });
  expect((await client.get(movementsPath)).body).toEqual([receipt]);
});

test.each([
  ['an unknown id', '999'],
  ['a word', 'abc'],
  ['a leading zero', '01'],
])('%s in place of a product id responds 404 on both movement routes', async (_case, id) => {
  const { client, product, movementsPath } = await setUp();
  expect(product.id).toBe(1);

  for (const response of [
    await client.post(`/products/${id}/movements`).send({ type: 'receipt', quantity: 5 }),
    await client.post(`/products/${id}/movements`).send({}),
    await client.get(`/products/${id}/movements`),
  ]) {
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  }
  expect((await client.get(movementsPath)).body).toEqual([]);
});

test('every movement route responds 401 without a session', async () => {
  const { client, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });
  client.set('Cookie', '');

  for (const response of [
    await client.post(movementsPath).send({ type: 'receipt', quantity: 5 }),
    await client.get(movementsPath),
    await client.patch(`/movements/${receipt.id}`).send({ quantity: 5 }),
    await client.delete(`/movements/${receipt.id}`),
  ]) {
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  }
});

test('a movement changed by another employee shows who recorded it and who changed it', async () => {
  const { app, client, employee, product, movementsPath } = await setUp();
  const { client: graceClient, employee: grace } = await signIn(app, {
    ...ada,
    email: 'grace@example.com',
    name: 'Grace Hopper',
  });
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });
  const before = Date.now();

  const response = await graceClient.patch(`/movements/${receipt.id}`).send({ quantity: 8 });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...receipt,
    quantity: 8,
    recordedBy: employee,
    changedBy: grace,
    changedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
  });
  expect(Date.parse(response.body.changedAt)).toBeGreaterThanOrEqual(before);
  expect(Date.parse(response.body.changedAt)).toBeLessThanOrEqual(Date.now());
  expect((await client.get(movementsPath)).body).toEqual([response.body]);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(8);
});

test.each([
  ['a missing quantity', {}],
  ['a quantity in a string', { quantity: '5' }],
  ['a quantity of zero', { quantity: 0 }],
  ['a negative quantity', { quantity: -1 }],
  ['a fractional quantity', { quantity: 1.5 }],
  ['a quantity above 1,000,000', { quantity: 1_000_001 }],
  ['no JSON body', undefined],
])('changing a movement with %s responds 400 and changes nothing', async (_case, body) => {
  const { client, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });

  const response = await client.patch(`/movements/${receipt.id}`).send(body);

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
  expect(response.body.error.message).toMatch(/^quantity /);
  expect((await client.get(movementsPath)).body).toEqual([receipt]);
});

test.each([
  ['an unknown id', '999'],
  ['a word', 'abc'],
  ['a leading zero', '01'],
])('%s in place of a movement id responds 404', async (_case, id) => {
  const { client, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });
  expect(receipt.id).toBe(1);

  for (const response of [
    await client.patch(`/movements/${id}`).send({ quantity: 5 }),
    await client.patch(`/movements/${id}`).send({}),
    await client.delete(`/movements/${id}`),
  ]) {
    expect(response.status).toBe(404);
    expect(response.body.error).toEqual({ code: 'NOT_FOUND', message: 'Movement not found' });
  }
  expect((await client.get(movementsPath)).body).toEqual([receipt]);
});

test('sending the current quantity leaves the movement and who last changed it as they were', async () => {
  const { app, client, movementsPath } = await setUp();
  const { client: graceClient } = await signIn(app, {
    ...ada,
    email: 'grace@example.com',
    name: 'Grace Hopper',
  });
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });

  const unchanged = await graceClient.patch(`/movements/${receipt.id}`).send({ quantity: 10 });
  const changed = await client.patch(`/movements/${receipt.id}`).send({ quantity: 8 });
  const repeated = await graceClient.patch(`/movements/${receipt.id}`).send({ quantity: 8 });

  expect(unchanged.status).toBe(200);
  expect(unchanged.body).toEqual(receipt);
  expect(repeated.status).toBe(200);
  expect(repeated.body).toEqual(changed.body);
  expect((await client.get(movementsPath)).body).toEqual([changed.body]);
});

test.each([
  ['reducing a receipt', 'receipt', 5],
  ['increasing a write-off', 'write-off', 11],
])(
  '%s below a stock of 0 responds 409 with the current stock and changes nothing',
  async (_case, type, quantity) => {
    const { client, product, movementsPath } = await setUp();
    await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });
    await client.post(movementsPath).send({ type: 'write-off', quantity: 6 });
    const { body: history } = await client.get(movementsPath);
    const movement = history.find((candidate: { type: string }) => candidate.type === type);

    const response = await client.patch(`/movements/${movement.id}`).send({ quantity });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.message).toMatch(/\b4\b/);
    expect((await client.get(movementsPath)).body).toEqual(history);
    expect((await client.get(`/products/${product.id}`)).body.stock).toBe(4);
  },
);

test.each([
  ['reducing a receipt', 'receipt', 6],
  ['increasing a write-off', 'write-off', 10],
])('%s to a stock of exactly 0 succeeds', async (_case, type, quantity) => {
  const { client, product, movementsPath } = await setUp();
  await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });
  await client.post(movementsPath).send({ type: 'write-off', quantity: 6 });
  const { body: history } = await client.get(movementsPath);
  const movement = history.find((candidate: { type: string }) => candidate.type === type);

  const response = await client.patch(`/movements/${movement.id}`).send({ quantity });

  expect(response.status).toBe(200);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(0);
});

test('only the current stock is checked when a movement changes, not the past one', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: first } = await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });
  await client.post(movementsPath).send({ type: 'write-off', quantity: 10 });
  await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });

  const response = await client.patch(`/movements/${first.id}`).send({ quantity: 1 });

  expect(response.status).toBe(200);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(1);
});

test('a change by the author is marked too, and only the quantity can be changed', async () => {
  const { client, employee, product, movementsPath } = await setUp();
  const { body: nut } = await client.post('/products').send({ sku: 'AB-2', name: 'Nut' });
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });

  const response = await client.patch(`/movements/${receipt.id}`).send({
    quantity: 8,
    type: 'write-off',
    productId: nut.id,
    recordedAt: '2000-01-01T00:00:00.000Z',
    changedAt: '2000-01-01T00:00:00.000Z',
  });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...receipt,
    quantity: 8,
    changedBy: employee,
    changedAt: expect.not.stringMatching(/^2000/),
  });
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(8);
  expect((await client.get(`/products/${nut.id}`)).body.stock).toBe(0);
});

test("deleting a colleague's movement responds 204 without a body and updates the history and the stock", async () => {
  const { app, client, product, movementsPath } = await setUp();
  const { client: graceClient } = await signIn(app, {
    ...ada,
    email: 'grace@example.com',
    name: 'Grace Hopper',
  });
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });
  const { body: writeOff } = await client
    .post(movementsPath)
    .send({ type: 'write-off', quantity: 6 });

  const response = await graceClient.delete(`/movements/${writeOff.id}`);

  expect(response.status).toBe(204);
  expect(response.text).toBe('');
  expect((await client.get(movementsPath)).body).toEqual([receipt]);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(10);
});

test('deleting a receipt below a stock of 0 responds 409 with the current stock and deletes nothing', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });
  await client.post(movementsPath).send({ type: 'write-off', quantity: 6 });
  const { body: history } = await client.get(movementsPath);

  const response = await client.delete(`/movements/${receipt.id}`);

  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('CONFLICT');
  expect(response.body.error.message).toMatch(/\b4\b/);
  expect((await client.get(movementsPath)).body).toEqual(history);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(4);
});

test('only the current stock is checked when a movement is deleted, not the past one', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: first } = await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });
  await client.post(movementsPath).send({ type: 'write-off', quantity: 10 });
  await client.post(movementsPath).send({ type: 'receipt', quantity: 10 });

  const response = await client.delete(`/movements/${first.id}`);

  expect(response.status).toBe(204);
  expect((await client.get(`/products/${product.id}`)).body.stock).toBe(0);
});

test('a product can be deleted after its last movement is deleted', async () => {
  const { client, product, movementsPath } = await setUp();
  const { body: receipt } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });
  await client.delete(`/movements/${receipt.id}`);
  expect((await client.get(movementsPath)).body).toEqual([]);

  const response = await client.delete(`/products/${product.id}`);

  expect(response.status).toBe(204);
  expect((await client.get(`/products/${product.id}`)).status).toBe(404);
});

test('deleting an already deleted movement responds 404, also after another one is recorded', async () => {
  const { client, movementsPath } = await setUp();
  const { body: deleted } = await client
    .post(movementsPath)
    .send({ type: 'receipt', quantity: 10 });
  await client.delete(`/movements/${deleted.id}`);
  const { body: next } = await client.post(movementsPath).send({ type: 'receipt', quantity: 5 });

  const response = await client.delete(`/movements/${deleted.id}`);

  expect(response.status).toBe(404);
  expect(response.body.error).toEqual({ code: 'NOT_FOUND', message: 'Movement not found' });
  expect((await client.get(movementsPath)).body).toEqual([next]);
});
