import { Request, Response, Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool";
import { requireAuth } from "../middleware/auth";
import { moveMoney, WalletError } from "../services/ledger";


export const walletRouter = Router();
walletRouter.use(requireAuth);

const amount = z.number().int().positive().max(10_000_000); // max ₹1,00,000
const topupBody = z.object({ amount });
const transferBody = z.object({ toEmail: z.string().trim().toLowerCase(), amount });

function getKey(req: Request) {
  const key = req.get("Idempotency-Key");
  if (!key || key.length > 100) {
    throw new WalletError(400, "Idempotency-Key header required");
  }
  return key;
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new WalletError(400, "Invalid input");
  return result.data;
}

function send(res: Response, result: { transactionId: string; replayed: boolean }) {
  if (result.replayed) res.set("Idempotent-Replayed", "true");
  res.status(201).json({ transactionId: result.transactionId });
}

async function accountOf(userId: string): Promise<string> {
  const r = await pool.query("SELECT id FROM accounts WHERE user_id = $1", [userId]);
  if (!r.rows[0]) throw new WalletError(404, "Account not found");
  return r.rows[0].id;
}

// Simulated: a real app would confirm a payment first
walletRouter.post("/topup", async (req, res) => {
  const body = parse(topupBody, req.body);
  const key = getKey(req);
  const userId: string = res.locals.userId;
  const system = await pool.query("SELECT id FROM accounts WHERE type = 'system'");

  const result = await moveMoney({
    type: "topup", userId, key, amount: body.amount,
    fromId: system.rows[0].id, toId: await accountOf(userId),
  });
  send(res, result);
});

walletRouter.post("/transfer", async (req, res) => {
  const body = parse(transferBody, req.body);
  const key = getKey(req);
  const userId: string = res.locals.userId;

  const to = await pool.query(
    `SELECT a.id, a.user_id FROM accounts a
     JOIN users u ON u.id = a.user_id WHERE u.email = $1`,
    [body.toEmail]
  );
  if (!to.rows[0]) throw new WalletError(404, "Recipient not found");
  if (to.rows[0].user_id === userId) throw new WalletError(400, "Cannot send to yourself");

  const result = await moveMoney({
    type: "transfer", userId, key, amount: body.amount,
    fromId: await accountOf(userId), toId: to.rows[0].id,
  });
  send(res, result);
});

walletRouter.get("/transactions", async (_req, res) => {
  const r = await pool.query(
    `SELECT t.id, t.type, l.amount, l.created_at
     FROM ledger_entries l
     JOIN transactions t ON t.id = l.transaction_id
     JOIN accounts a ON a.id = l.account_id
     WHERE a.user_id = $1 ORDER BY l.id DESC LIMIT 50`,
    [res.locals.userId]
  );
  res.json(r.rows);
});