import { execSync } from "node:child_process";

export default function setup() {
  execSync("npm run migrate", {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: "postgres://wallet:wallet@localhost:5433/wallet_test",
    },
  });
}