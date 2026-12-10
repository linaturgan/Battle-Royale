import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "./dist/server/index.js";

mkdirSync(".preview", { recursive: true });
const database = new DatabaseSync(".preview/site.sqlite");
const schema = readFileSync("drizzle/0000_workspace.sql", "utf8");
database.exec(schema.replace("CREATE TABLE", "CREATE TABLE IF NOT EXISTS"));
const DB = {
  prepare(sql) {
    return {
      bind(...values) {
        const statement = database.prepare(sql);
        return {
          first: () => statement.get(...values),
          run: () => ({ meta: statement.run(...values) }),
        };
      },
    };
  },
};

const origin = "http://127.0.0.1:4173";
createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const headers = new Headers(req.headers);
  headers.set("oai-authenticated-user-id", "loopback-teacher");
  headers.set("oai-authenticated-user-email", "prof@aperçu.local");
  const response = await worker.fetch(new Request(origin + req.url, {
    method: req.method,
    headers,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks),
  }), { DB });
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(4173, "127.0.0.1", () => console.log(origin));
