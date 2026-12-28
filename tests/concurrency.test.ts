import { randomUUID } from "node:crypto";
import { Server } from "node:http";
import request from "supertest";
import { afterAll, beforeAll, expect, test } from "vitest";
import { app } from "../src/app";
import { pool } from "../src/db/pool";

let server: Server;
beforeAll(() => { server = app.listen(0); });
afterAll(async () => {
  server.close();
  await pool.end();
});

async function createUser(topup = 0) {
  const creds = { email: `${randomUUID()}@test.com`, password: "password123" };
  await request(server).post("/auth/register").send(creds).expect(201);
  const login = await request(server).post("/auth/login").send(creds).expect(200);
  const user = { email: creds.email, token: login.body.token as string };
  if (topup) await post(user, "topup", { amount: topup }).expect(201);
  return user;
}

type User = { email: string; token: string };

function post(user: User, path: string, body: object, key: string = randomUUID()) {
  return request(server)
    .post(`/wallet/${path}`)
    .set("Authorization", `Bearer ${user.token}`)
    .set("Idempotency-Key", key)
    .send(body);
}

async function balance(user: User) {
  const res = await request(server)
    .get("/me")
    .set("Authorization", `Bearer ${user.token}`);
  return Number(res.body.balance);
}

test("100 parallel transfers never overdraw", async () => {
  const a = await createUser(50000);
  const b = await createUser();

  const results = await Promise.all(
    Array.from({ length: 100 }, () =>
      post(a, "transfer", { toEmail: b.email, amount: 1000 })
    )
  );

  expect(results.filter((r) => r.status === 201)).toHaveLength(50);
  expect(results.filter((r) => r.status === 422)).toHaveLength(50);
  expect(await balance(a)).toBe(0);
  expect(await balance(b)).toBe(50000);
});

test("20 parallel retries pay only once", async () => {
  const a = await createUser(5000);
  const b = await createUser();
  const key = randomUUID();

  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      post(a, "transfer", { toEmail: b.email, amount: 1000 }, key)
    )
  );

  expect(results.every((r) => r.status === 201)).toBe(true);
  expect(new Set(results.map((r) => r.body.transactionId)).size).toBe(1);
  expect(await balance(a)).toBe(4000);
});

test("opposite transfers do not deadlock", async () => {
  const a = await createUser(10000);
  const b = await createUser(10000);

  const results = await Promise.all(
    Array.from({ length: 50 }, (_, i) =>
      i % 2
        ? post(a, "transfer", { toEmail: b.email, amount: 100 })
        : post(b, "transfer", { toEmail: a.email, amount: 100 })
    )
  );

  expect(results.every((r) => r.status === 201)).toBe(true);
  expect(await balance(a)).toBe(10000);
  expect(await balance(b)).toBe(10000);
});

test("balances match the ledger", async () => {
  const total = await pool.query("SELECT SUM(amount) AS s FROM ledger_entries");
  expect(Number(total.rows[0].s)).toBe(0);

  const mismatched = await pool.query(
    `SELECT a.id FROM accounts a
     LEFT JOIN ledger_entries l ON l.account_id = a.id
     GROUP BY a.id HAVING a.balance <> COALESCE(SUM(l.amount), 0)`
  );
  expect(mismatched.rowCount).toBe(0);
});