export const levels = { easy: "Facile", medium: "Moyen", hard: "Difficile" };
export const zones = [
  { title: "Attaquer", color: "#ac481c" },
  { title: "Se cacher", color: "#3d55a0" },
  { title: "Se soigner", color: "#227256" },
];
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

export function playerAvatars(count, gameId) {
  // The random game ID seeds the same draw on the teacher's device and the projector.
  let seed = 2166136261;
  for (const character of gameId) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  if (!seed) seed = 1;
  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  const draw = shuffle(avatars, random);
  return Array.from({ length: count }, (_, index) => draw[index % draw.length]);
}

export function assignZones(questions) {
  const groups = zones.map(() => []);
  const order = shuffle([0, 1, 2]);
  let cursor = 0;
  for (const level of Object.keys(levels)) {
    for (const question of shuffle(questions.filter(question => question.level === level))) {
      groups[order[cursor % zones.length]].push(question.code);
      cursor++;
    }
  }
  return groups.map(group => shuffle(group));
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
