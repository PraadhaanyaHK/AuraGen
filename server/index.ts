import { startApiServer } from "./api.js";

const port = Number(process.env.AURAGEN_API_PORT ?? "3001");
const server = await startApiServer({
  host: process.env.AURAGEN_API_HOST ?? "127.0.0.1",
  port,
});
const address = server.address();
if (address === null || typeof address === "string") {
  throw new Error("HTTP API did not bind to a TCP port");
}
console.info("AuraGen HTTP API listening", { port: address.port });

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  server.close();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
