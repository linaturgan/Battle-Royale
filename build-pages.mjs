import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

const source = process.env.FIREBASE_WEB_CONFIG || await readFile(new URL("./firebase-web.json", import.meta.url), "utf8");
const config = JSON.parse(source);
const required = ["apiKey", "authDomain", "projectId", "appId"];
if (required.some(key => typeof config?.[key] !== "string" || !config[key])) {
  throw new Error("La configuration doit contenir la configuration de l’application Web Firebase.");
}
await mkdir("dist/pages", { recursive: true });
await cp("web", "dist/pages", { recursive: true });
await writeFile("dist/pages/.nojekyll", "");
await writeFile("dist/pages/firebase-config.json", JSON.stringify({ config }) + "\n");
