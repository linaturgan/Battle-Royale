import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";

const assets = {};
for (const file of await readdir("web")) {
  const route = file === "index.html" ? "/" : "/" + file;
  assets[route] = await readFile("web/" + file, /\.(webp|png|mp3)$/.test(file) ? "base64" : "utf8");
}

await mkdir("dist/server", { recursive: true });
await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
const worker = await readFile("worker.js", "utf8");
await writeFile("dist/server/index.js", "const assets = " + JSON.stringify(assets) + ";\n" + worker);
