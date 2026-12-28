import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { pool } from "../db/pool";
import { JWT_SECRET } from "../config";

export const authRouter = Router();

const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).refine(
    (p) => Buffer.byteLength(p) <= 72, "Password is too long"
  ),
});

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);

authRouter.post("/register", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid email and 8+ character password required" });
    return;
  }
  const { email, password } = parsed.data;
  const hash = await bcrypt.hash(password, 12);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id",
      [email, hash]
    );
    await client.query(
      "INSERT INTO accounts (user_id, type) VALUES ($1, 'user')",
      [user.rows[0].id]
    );
    await client.query("COMMIT");
    res.status(201).json({ id: user.rows[0].id, email });
  } catch (err) {
    await client.query("ROLLBACK");
    if ((err as { code?: string }).code === "23505") {
      res.status(409).json({ error: "Email already registered" });
      return;
    }
    throw err;
  } finally {
    client.release();
  }
});

authRouter.post("/login", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }
  const { email, password } = parsed.data;
  const result = await pool.query(
    "SELECT id, password_hash FROM users WHERE email = $1", [email]
  );
  const user = result.rows[0];
  // Always compare, so response time doesn't reveal which emails exist
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) {
    res.status(401).json({ error: "Wrong email or password" });
    return;
  }
  const token = jwt.sign({}, JWT_SECRET, { subject: String(user.id), expiresIn: "1h" });
  res.json({ token });
});