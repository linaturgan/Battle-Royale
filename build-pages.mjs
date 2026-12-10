import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";

const source = process.env.FIREBASE_WEB_CONFIG || await readFile(new URL("./firebase-web.json", import.meta.url), "utf8");
const config = JSON.parse(source);
const required = ["apiKey", "authDomain", "projectId", "appId"];
if (required.some(key => typeof config?.[key] !== "string" || !config[key])) {
  throw new Error("La configuration doit contenir la configuration de l’application Web Firebase.");
}
await mkdir("dist/pages", { recursive: true });
await cp("web", "dist/pages", { recursive: true });
const assets = new Map();
const hash = createHash("sha256");
for (const name of (await readdir("web")).filter(name => /\.(?:js|css)$/.test(name)).sort()) {
  const contents = await readFile("web/" + name, "utf8");
  assets.set(name, contents);
  hash.update(name).update(contents);
}
const version = hash.digest("hex").slice(0, 12);
let index = await readFile("web/index.html", "utf8");
for (const asset of ["app.js", "style.css"]) {
  index = index.replace('./' + asset + '"', './' + asset + '?v=' + version + '"');
}
for (const [name, contents] of assets) {
  if (!name.endsWith(".js")) continue;
  const updated = contents.replace(/(\b(?:from\s+|import\()")\.\/([\w-]+\.js)"/g, (original, prefix, dependency) =>
    assets.has(dependency) ? prefix + "./" + dependency + "?v=" + version + '"' : original);
  await writeFile("dist/pages/" + name, updated);
}
await writeFile("dist/pages/index.html", index);
await writeFile("dist/pages/.nojekyll", "");
await writeFile("dist/pages/firebase-config.json", JSON.stringify({ config }) + "\n");
