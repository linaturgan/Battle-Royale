export const levels = { easy: "Facile", medium: "Moyen", hard: "Difficile" };
export const zones = [
  { title: "Attaquer", color: "#9b411f", tint: "#fceee4" },
  { title: "Se cacher", color: "#3b5295", tint: "#ecf0fc" },
  { title: "Se soigner", color: "#21684f", tint: "#e7f5ee" },
  { title: "Ressusciter", color: "#6b419e", tint: "#f2ebfa" },
];
export const defaultQuestionCounts = [15, 6, 10];
export const resurrectionQuestionCount = 3;
export const defaultHideMinutes = 3;
export const defaultDurationMinutes = 30;
export const defaultBlockMinutes = 1;
export const defaultRestMinutes = 1;
const readingDuration = 60_000;
const firstTurnEnd = 180_000;
const progressiveEnd = 300_000;
export const statuses = { ready: "À démarrer", active: "En cours", paused: "En pause", finished: "Terminée" };
export const maxHealth = 3;
export const questionTextLimit = 2500;

const avatarPalette = {
  gold: ["⚡", "🏆", "⭐", "🌻", "👑", "🥇", "🔔", "☀️", "🌙", "✨"],
  orange: ["🔥", "🎯", "🧡", "🔶", "🏀", "🪁", "🦊", "🪙", "📙", "🍊"],
  violet: ["💜", "🟣", "🔮", "🪄", "🌌", "🦄", "👾", "🧞", "🎆", "☂️"],
  teal: ["💎", "🧩", "🎮", "🧪", "🌊", "🐬", "🐉", "💠", "🍀", "🌍"],
  blue: ["📐", "📏", "🧮", "📘", "🧠", "🧲", "🎲", "⏳", "🧭", "🔢"],
};
const avatars = Object.entries(avatarPalette).flatMap(([tone, icons]) => icons.map(emoji => ({ emoji, tone })));

function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function seededRandom(key) {
  let seed = 2166136261;
  for (const character of key) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  if (!seed) seed = 1;
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

export function playerAvatars(count, gameId) {
  // The random game ID seeds the same draw on the teacher's device and the projector.
  const draw = shuffle(avatars, seededRandom(gameId));
  return Array.from({ length: count }, (_, index) => draw[index % draw.length]);
}

export function assignZones(questions, counts = defaultQuestionCounts) {
  const keys = Object.keys(levels);
  const pools = Object.fromEntries(keys.map(level => [level, shuffle(questions.filter(question => question.level === level))]));
  const total = counts.reduce((sum, count) => sum + count, resurrectionQuestionCount);
  if (pools.medium.length < 1 || pools.hard.length < 2) {
    throw new Error("Sélectionnez des listes de questions avec au moins une question moyenne et deux difficiles pour Ressusciter.");
  }
  if (questions.length < total) {
    throw new Error("Il faut " + total + " questions distinctes avec ces réglages. La sélection en contient " + questions.length + ".");
  }
  const resurrection = [pools.medium.pop(), pools.hard.pop(), pools.hard.pop()];
  const groups = counts.map(() => []);
  const used = counts.map(() => ({ easy: 0, medium: 0, hard: 0 }));
  const order = shuffle(counts.map((_, index) => index));
  for (let round = 0; round < Math.max(...counts); round++) {
    for (const index of order) {
      if (round >= counts[index]) continue;
      const available = shuffle(keys.filter(level => pools[level].length));
      const level = available.reduce((best, candidate) => used[index][candidate] < used[index][best] ? candidate : best);
      groups[index].push(pools[level].pop());
      used[index][level]++;
    }
  }
  return [...groups.map(group => shuffle(group)), resurrection].map(group => group.map(question => question.code));
}

export function questionSections(game) {
  const byCode = new Map(game.questions.map(question => [question.code, question]));
  return zones.map((zone, index) => ({
    ...zone,
    questions: (game.zones[index] || []).map(code => byCode.get(code)).filter(Boolean),
  })).filter(section => section.questions.length);
}

export function gameTime(game, now = Date.now()) {
  return game.clockStoppedAt || now;
}

export function gameDurationMinutes(game) {
  return game.durationMinutes > 0 ? game.durationMinutes : defaultDurationMinutes;
}

export function gameDeadline(game) {
  return game.playStartedAt ? game.playStartedAt + Math.round(gameDurationMinutes(game) * 60_000) : null;
}

export function gameStatus(game, now = Date.now()) {
  const deadline = gameDeadline(game);
  return deadline !== null && gameTime(game, now) >= deadline ? "finished" : game.status;
}

export function restartGame(game, now = Date.now()) {
  if (!game || gameStatus(game, now) !== "finished") throw new Error("Cette partie doit être terminée pour être recommencée.");
  game.status = "active";
  game.playStartedAt = now;
  delete game.clockStoppedAt;
  delete game.solvedQuestions;
  delete game.wrongAnswers;
  game.answerTrackingComplete = true;
  for (const player of game.players) {
    player.health = maxHealth;
    player.hidden = false;
    delete player.hiddenUntil;
    delete player.blockedUntil;
    delete player.manualBlockedUntil;
    delete player.restUntil;
    delete player.penaltyExempt;
  }
}

export function isParticipating(player) {
  return !player.absent && !player.departed;
}

export function isPlayerHidden(player, game, now = Date.now()) {
  return Boolean(isParticipating(player) && player.health > 0 && player.hidden && (!player.hiddenUntil || player.hiddenUntil > gameTime(game, now)));
}

export function playerBlockEnd(player) {
  return Math.max(player.manualBlockedUntil || 0, player.penaltyExempt ? 0 : player.blockedUntil || 0);
}

export function answerTurn(game, now = Date.now()) {
  if (game.status === "ready") return { key: "ready", label: game.progressiveStart === false
    ? "Tout le monde répond dès le départ" : "Démarrage progressif" };
  if (gameStatus(game, now) === "finished") return { key: "finished", label: "Partie terminée" };
  if (game.progressiveStart !== false && game.playStartedAt) {
    const elapsed = gameTime(game, now) - game.playStartedAt;
    if (elapsed < readingDuration) return { key: "reading", label: "Lecture · Personne ne répond", endsAt: game.playStartedAt + readingDuration };
    if (elapsed < firstTurnEnd) return { key: "A", label: "Première moitié · À vous de répondre", endsAt: game.playStartedAt + firstTurnEnd };
    if (elapsed < progressiveEnd) return { key: "B", label: "Seconde moitié · À vous de répondre", endsAt: game.playStartedAt + progressiveEnd };
  }
  return { key: "all", label: "Tout le monde peut répondre" };
}

export function answerGroups(players) {
  const present = players.filter(isParticipating);
  const midpoint = Math.ceil(present.length / 2);
  return new Map(studentOrder(present.map(player => player.name)).map((index, rank) =>
    [present[index].id, rank < midpoint ? "A" : "B"]));
}

export function answerRestriction(player, game, group, now = Date.now()) {
  if (!isParticipating(player) || !["active", "paused"].includes(gameStatus(game, now))) return null;
  const time = gameTime(game, now);
  const blockedUntil = playerBlockEnd(player);
  if (blockedUntil > time) return { until: blockedUntil, reason: "blocked" };
  if (player.restUntil > time) return { until: player.restUntil, reason: "resting" };
  if (game.progressiveStart === false || !game.playStartedAt || !group) return null;
  const start = game.playStartedAt;
  const until = group === "B" ? start + firstTurnEnd :
    time < start + readingDuration ? start + readingDuration :
    time >= start + firstTurnEnd ? start + progressiveEnd : time;
  return until > time ? { until, reason: "waiting" } : null;
}

export const restrictionMessages = {
  blocked: "Cet élève est encore bloqué.",
  resting: "Cet élève est encore en pause de repos.",
  waiting: "Ce n’est pas encore le tour de cet élève.",
};

export function canUseZone(player, zone) {
  if (!isParticipating(player)) return false;
  if (zone === 3) return player.health === 0;
  if (zone === 2) return player.health > 0 && player.health < maxHealth;
  return (zone === 0 || zone === 1) && player.health > 0;
}

export function canBeAttacked(player, attackerId, game, now = Date.now()) {
  return player.id !== attackerId && isParticipating(player) && player.health > 0 && !isPlayerHidden(player, game, now);
}

export function recordAnswer(game, playerId, zone, code, correct, targetId, now = Date.now()) {
  const player = game?.players.find(item => item.id === playerId);
  if (!player || gameStatus(game, now) !== "active") throw new Error("La partie doit être en cours pour enregistrer une réponse.");
  if (!canUseZone(player, zone)) throw new Error("Cette action n’est plus disponible pour cet élève.");
  if (!game.zones[zone]?.includes(code) || !game.questions.some(question => question.code === code)) {
    throw new Error("Cette question n’est plus disponible.");
  }
  const solved = game.solvedQuestions?.[playerId] ?? [];
  if (solved.includes(code)) throw new Error("Cet élève a déjà réussi cette question.");
  const group = answerTurn(game, now).endsAt ? answerGroups(game.players).get(playerId) : null;
  const restriction = answerRestriction(player, game, group, now);
  if (restriction && (correct || restriction.reason !== "waiting")) {
    throw new Error(restrictionMessages[restriction.reason]);
  }
  if (!correct) {
    game.wrongAnswers ??= {};
    const errors = game.wrongAnswers[playerId] ??= {};
    errors[code] = (errors[code] ?? 0) + 1;
    const duration = game.blockMinutes ?? defaultBlockMinutes;
    if (!player.penaltyExempt && duration > 0) player.blockedUntil = now + Math.round(duration * 60_000);
    return;
  }
  if (zone === 0) {
    const target = game.players.find(item => item.id === targetId);
    if (!target || !canBeAttacked(target, playerId, game, now)) throw new Error("Choisissez un élève qui peut être attaqué.");
    target.health--;
    if (target.health === 0) {
      target.hidden = false;
      delete target.hiddenUntil;
    }
  } else if (zone === 1) {
    player.hidden = true;
    player.hiddenUntil = now + (game.hideMinutes ?? defaultHideMinutes) * 60_000;
  } else {
    player.health++;
    if (zone === 3) {
      player.hidden = false;
      delete player.hiddenUntil;
    }
  }
  game.solvedQuestions ??= {};
  game.solvedQuestions[playerId] = [...solved, code];
  const rest = game.restMinutes ?? defaultRestMinutes;
  if (rest > 0) player.restUntil = now + Math.round(rest * 60_000);
}

function parseRows(text, separator) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let rowLine = line;
  function endField() {
    row.push(field.trim());
    field = "";
  }
  function endRow() {
    endField();
    if (row.some(Boolean)) rows.push({ fields: row, line: rowLine });
    row = [];
  }
  text = text.replace(/\r\n?/g, "\n");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") line++;
    if (c === '"' && (quoted || !field.trim())) {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && c === separator) {
      endField();
    } else if (!quoted && c === "\n") {
      endRow();
      rowLine = line;
    } else {
      field += c;
    }
  }
  if (quoted) throw new Error("Ligne " + rowLine + " du CSV : un champ entre guillemets n’est pas fermé.");
  endRow();
  return rows;
}

const separators = [";", "\t", ","];
const labelKey = value => value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
const firstCsvRow = text => text.replace(/"(?:[^"]|"")*"/g, "").trimStart().split(/\r\n?|\n/, 1)[0];

const studentCollator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

function studentSortKey(name) {
  const [family, given] = name.split(",", 2).map(part => part.trim());
  if (given) return given + " " + family;
  const words = name.trim().split(/\s+/);
  const firstMixedCase = words.findIndex(word => word !== word.toUpperCase());
  if (firstMixedCase > 0) return [...words.slice(firstMixedCase), ...words.slice(0, firstMixedCase)].join(" ");
  return words.join(" ");
}

export function studentOrder(names) {
  return names.map((name, index) => ({ index, key: studentSortKey(name) }))
    .sort((a, b) => studentCollator.compare(a.key, b.key)).map(({ index }) => index);
}

const gradeAliases = new Map([
  ["sixieme", "6"], ["cinquieme", "5"], ["quatrieme", "4"], ["troisieme", "3"],
  ["seconde", "2"], ["premiere", "1"], ["terminale", "T"], ["term", "T"],
]);

export function gradeCode(grade) {
  const key = labelKey(grade).replace(/[^a-z0-9]/g, "");
  const ordinal = key.match(/^([1-6])(?:e|eme|nde|er|ere|re)$/);
  return gradeAliases.get(key) || ordinal?.[1] || key.toUpperCase();
}

export function detectChapterNumber(title = "") {
  const match = title.match(/^\s*(?:(?:chapitre|chap\.?|c)\s*)?(\d+)(?=\s|[.:–—-]|$)/i);
  return match && Number(match[1]) > 0 ? Number(match[1]) : "";
}

export function numberQuestions(questions, prefix, previous, otherBanks, games) {
  const codesFrom = records => records.flatMap(record => record.questions.map(question => question.code));
  const others = new Set(codesFrom(otherBanks));
  const used = new Set([...others, ...codesFrom(games), ...previous.map(question => question.code)]);
  const kept = new Set();
  let number = 1;
  return questions.map(({ code, prompt, answer, level }) => {
    const suffix = code?.startsWith(prefix) ? code.slice(prefix.length) : "";
    if (/^\d{3}$/.test(suffix) && suffix !== "000" && !others.has(code) && !kept.has(code)) {
      kept.add(code);
      used.add(code);
      return { code, prompt, answer, level };
    }
    let next;
    do {
      if (number > 999) throw new Error("Tous les numéros de question de ce chapitre sont utilisés.");
      next = prefix + String(number++).padStart(3, "0");
    } while (used.has(next));
    used.add(next);
    return { code: next, prompt, answer, level };
  });
}

export function importNames(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const firstLine = firstCsvRow(cleaned);
  const separator = separators.find(value => firstLine.includes(value)) || ";";
  const [first, ...rest] = parseRows(cleaned, separator).map(row => row.fields);
  if (!first) return [];
  const labels = first.map(value => labelKey(value).replace(/[^a-z]/g, ""));
  const given = labels.findIndex(value => ["prenom", "prenoms", "firstname"].includes(value));
  const family = labels.findIndex(value => ["nom", "nomdefamille", "lastname"].includes(value));
  const full = labels.findIndex(value => ["nomcomplet", "nometprenom", "prenometnom", "nomprenom", "prenomnom", "eleve", "eleves", "fullname"].includes(value));
  if (full >= 0) return rest.map(row => row[full]).filter(Boolean);
  if (given >= 0 || family >= 0) {
    return rest.map(row => [row[given], row[family]].filter(Boolean).join(" ")).filter(Boolean);
  }
  if (first.length > 2) throw new Error("Ajoutez une colonne « Nom complet » ou deux colonnes « Nom » et « Prénom ».");
  return [first, ...rest].map(row => row.filter(Boolean).join(" ")).filter(Boolean);
}

export function importQuestions(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const firstLine = firstCsvRow(cleaned);
  const candidates = separators.filter(separator => firstLine.split(separator).length === 3);
  const difficulty = new Map(Object.entries(levels).map(([key, label]) => [labelKey(label), key]));
  difficulty.set("moyenne", "medium");
  const choices = candidates.length ? candidates : [separators.find(separator => firstLine.includes(separator)) || ";"];
  const formats = choices.map(separator => parseRows(cleaned, separator));
  const rows = formats.find(([first]) => first && (labelKey(first.fields[2] || "") === "difficulte" ||
    difficulty.has(labelKey(first.fields[2] || "")))) || formats[0];
  const headings = ["question", "reponse", "difficulte"];
  if (rows[0]?.fields.length === 3 && rows[0].fields.every((field, index) => labelKey(field) === headings[index])) rows.shift();
  if (!rows.length) throw new Error("Le CSV ne contient aucune question.");
  return rows.map(({ fields, line }) => {
    const [prompt, answer, difficultyLabel] = fields;
    const error = message => new Error("Ligne " + line + " du CSV : " + message);
    if (fields.length !== 3) throw error("trois colonnes sont attendues, dans l’ordre Question, Réponse, Difficulté.");
    if (!prompt || !answer) throw error("la question et la réponse sont obligatoires.");
    if (prompt.length > questionTextLimit || answer.length > questionTextLimit) {
      throw error("la question et la réponse sont limitées à " + questionTextLimit + " caractères chacune.");
    }
    const level = difficulty.get(labelKey(difficultyLabel));
    if (!level) throw error("la difficulté doit être Facile, Moyen ou Difficile.");
    return { prompt, answer, level };
  });
}
