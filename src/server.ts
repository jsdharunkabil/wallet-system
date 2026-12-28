import { app } from "./app";

const port = Number(process.env.PORT) || 3000;

app.listen(port, (error) => {
  if (error) {
    console.error("Server failed to start:", error);
    process.exit(1);
  }
  console.log(`Listening on ${port}`);
});