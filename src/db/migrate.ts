import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "./pool";

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)"
    );
    const dir = path.join(process.cwd(), "migrations");
    for (const file of (await readdir(dir)).sort()) {
      const done = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1", [file]
      );
      if (done.rowCount) continue;

      await client.query("BEGIN");
      try {
        await client.query(await readFile(path.join(dir, file), "utf8"));
        await client.query("INSERT INTO schema_migrations VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log(`Applied ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});