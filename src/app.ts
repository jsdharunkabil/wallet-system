import express, { ErrorRequestHandler } from "express";
import { pool } from "./db/pool";
import { authRouter } from "./routes/auth";
import { requireAuth } from "./middleware/auth";
import { walletRouter } from "./routes/wallet";
import { rateLimit } from "express-rate-limit";

export const app = express();
app.set("trust proxy", 1);
app.use(express.json());

app.get("/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok" });
});

const authLimiter = rateLimit({
   windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
});
app.use("/auth", authLimiter, authRouter);
app.use("/wallet", walletRouter);

app.get("/me", requireAuth, async (_req, res) => {
  const result = await pool.query(
    `SELECT u.email, a.balance FROM users u
     JOIN accounts a ON a.user_id = u.id WHERE u.id = $1`,
    [res.locals.userId]
  );
  if (!result.rows[0]) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(result.rows[0]);
});

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "Server error" : err.message });
};
app.use(onError);