import { pool } from "../db/pool";
import { createHash } from "node:crypto";

export class WalletError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface Movement {
  type: "topup" | "transfer";
  userId: string;
  key: string;
  fromId: string;
  toId: string;
  amount: number;
}

export async function moveMoney({ type, userId, key, fromId, toId, amount }: Movement) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

        const hash = createHash("sha256")
      .update(JSON.stringify([type, fromId, toId, amount]))
      .digest("hex");

    // If another request holds this key, this waits for it to finish
    const tx = await client.query(
      `INSERT INTO transactions (type, initiated_by, idempotency_key, request_hash)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (initiated_by, idempotency_key) DO NOTHING
       RETURNING id`,
      [type, userId, key, hash]
    );

    if (!tx.rows[0]) {
      const old = await client.query(
        `SELECT id, request_hash FROM transactions
         WHERE initiated_by = $1 AND idempotency_key = $2`,
        [userId, key]
      );
      if (old.rows[0].request_hash !== hash) {
        throw new WalletError(422, "Idempotency key reused with a different request");
      }
      await client.query("COMMIT");
      return { transactionId: old.rows[0].id, replayed: true };
    }
    const txId = tx.rows[0].id;

    // Lock both accounts, always in ID order, to prevent deadlocks
    const locked = await client.query(
      `SELECT id, type, balance FROM accounts
       WHERE id IN ($1, $2) ORDER BY id FOR UPDATE`,
      [fromId, toId]
    );
    const from = locked.rows.find((a) => a.id === fromId);
    if (from.type !== "system" && BigInt(from.balance) < BigInt(amount)) {
      throw new WalletError(422, "Insufficient balance");
    }

    await client.query(
      `INSERT INTO ledger_entries (transaction_id, account_id, amount)
       VALUES ($1, $2, $3), ($1, $4, $5)`,
      [txId, fromId, -amount, toId, amount]
    );
    await client.query("UPDATE accounts SET balance = balance - $1 WHERE id = $2", [amount, fromId]);
    await client.query("UPDATE accounts SET balance = balance + $1 WHERE id = $2", [amount, toId]);

    await client.query("COMMIT");
    return { transactionId: txId, replayed: false };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}