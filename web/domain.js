export const levels = { easy: "Facile", medium: "Moyen", hard: "Difficile" };
export const zones = [
  { title: "Attaquer", color: "#ac481c" },
  { title: "Se cacher", color: "#3d55a0" },
  { title: "Se soigner", color: "#227256" },
];
export const statuses = { ready: "À démarrer", active: "En cours", paused: "En pause", finished: "Terminée" };
export const maxHealth = 3;

function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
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
  return groups.map(shuffle);
}

function parseRows(text, separator) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  function endField() {
    row.push(field.trim());
    field = "";
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && (quoted || !field.trim())) {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && c === separator) {
      endField();
    } else if (!quoted && (c === "\r" || c === "\n")) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endField();
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (quoted) throw new Error("Un champ du CSV est resté entre guillemets.");
  endField();
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function importNames(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const firstLine = cleaned.trimStart().split(/\r?\n/, 1)[0].replace(/"(?:[^"]|"")*"/g, "");
  const separator = [";", "\t", ","].find(value => firstLine.includes(value)) || ";";
  const [first, ...rest] = parseRows(cleaned, separator);
  if (!first) return [];
  const labels = first.map(value => value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z]/g, ""));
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
