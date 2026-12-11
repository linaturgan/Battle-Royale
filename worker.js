const stateLimit = 1_850_000;
const empty = { classes: [], banks: [], games: [] };
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};

function json(data, status = 200) {
  return Response.json(data, { status, headers });
}

async function current(db, owner) {
  const row = await db.prepare("SELECT revision, state FROM teacher_workspace WHERE owner_id = ?").bind(owner).first();
  return row ? { revision: row.revision, state: JSON.parse(row.state) } : { revision: 0, state: empty };
}

async function api(request, env, pathname) {
  const owner = request.headers.get("oai-authenticated-user-id");
  if (!owner) return json({ message: "Connectez-vous pour accéder à votre espace." }, 401);

  const projection = pathname.match(/^\/api\/projection\/([0-9a-f-]{36})$/);
  if (projection && request.method === "GET") {
    const { state } = await current(env.DB, owner);
    const game = state.games.find(game => game.id === projection[1]);
    return game
      ? json({ title: game.name, status: game.status, players: game.players,
        clockStoppedAt: game.clockStoppedAt, playStartedAt: game.playStartedAt, progressiveStart: game.progressiveStart, durationMinutes: game.durationMinutes })
      : json({ message: "Cette partie est introuvable." }, 404);
  }

  if (pathname !== "/api/state") return json({ message: "Page introuvable." }, 404);
  if (request.method === "GET") {
    return json(await current(env.DB, owner));
  }
  if (request.method !== "PUT") return json({ message: "Méthode non autorisée." }, 405);
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return json({ message: "Origine non autorisée." }, 403);
  }
  if (Number(request.headers.get("Content-Length")) > stateLimit) {
    return json({ message: "L’espace a atteint sa limite de stockage." }, 413);
  }
  const body = await request.text();
  if (new TextEncoder().encode(body).length > stateLimit) {
    return json({ message: "L’espace a atteint sa limite de stockage." }, 413);
  }
  let update;
  try {
    update = JSON.parse(body);
  } catch {
    return json({ message: "Enregistrement illisible." }, 400);
  }
  if (!Number.isSafeInteger(update?.revision) || update.revision < 0 ||
      !Object.keys(empty).every(key => Array.isArray(update.state?.[key]))) {
    return json({ message: "Enregistrement invalide." }, 400);
  }

  const next = update.revision + 1;
  const serialized = JSON.stringify(update.state);
  const statement = update.revision === 0
    ? env.DB.prepare("INSERT INTO teacher_workspace (owner_id, revision, state) VALUES (?, ?, ?) ON CONFLICT(owner_id) DO NOTHING")
        .bind(owner, next, serialized)
    : env.DB.prepare("UPDATE teacher_workspace SET revision = ?, state = ? WHERE owner_id = ? AND revision = ?")
        .bind(next, serialized, owner, update.revision);
  const result = await statement.run();
  if (!result.meta.changes) {
    return json({
      ...await current(env.DB, owner),
      message: "Une modification a été enregistrée sur un autre appareil. Vérifiez le nouvel état avant de réessayer.",
    }, 409);
  }
  return json({ revision: next });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      try {
        return await api(request, env, pathname);
      } catch (error) {
        console.error("Battle Royale data request failed", error.name);
        return json({ message: "Le serveur ne répond pas. Réessayez dans un instant." }, 500);
      }
    }
    const route = pathname === "/projection" ? "/" : pathname;
    if (!Object.hasOwn(assets, route)) return new Response("Page introuvable", { status: 404, headers });
    const extension = route.split(".").at(-1);
    if (["webp", "png", "mp3"].includes(extension)) {
      const bytes = Uint8Array.from(atob(assets[route]), character => character.charCodeAt(0));
      return new Response(bytes, { headers: { ...headers, "Content-Type": extension === "mp3" ? "audio/mpeg" : "image/" + extension } });
    }
    const types = { "/": "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", webmanifest: "application/manifest+json" };
    return new Response(assets[route], { headers: {
      ...headers,
      "Content-Type": types[extension] + "; charset=utf-8",
      "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://chatgpt.com https://*.chatgpt.com",
    } });
  },
};
