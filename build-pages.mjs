import { cp, mkdir, writeFile } from "node:fs/promises";

const source = process.env.FIREBASE_WEB_CONFIG;
const config = source ? JSON.parse(source) : null;
const required = ["apiKey", "authDomain", "projectId", "appId"];
if (config && required.some(key => typeof config[key] !== "string" || !config[key])) {
  throw new Error("FIREBASE_WEB_CONFIG doit contenir la configuration de l’application Web Firebase.");
}
await mkdir("dist/pages", { recursive: true });
await cp("web", "dist/pages", { recursive: true });
await writeFile("dist/pages/.nojekyll", "");
await writeFile("dist/pages/firebase-config.json", JSON.stringify({ config }) + "\n");
