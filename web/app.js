import {
  answerGroups, answerRestriction, answerTurn, assignZones, canBeAttacked, canUseZone, defaultBlockMinutes, defaultDurationMinutes, defaultHideMinutes, defaultQuestionCounts, defaultRestMinutes,
  detectChapterNumber, gameDeadline, gameDurationMinutes, gameStatus, gameTime, gradeCode, importNames, importQuestions, isParticipating,
  isPlayerHidden, levels, maxHealth, numberQuestions, playerAvatars, playerBlockEnd, questionSections, questionTextLimit,
  recordAnswer, restartGame, restrictionMessages, resurrectionQuestionCount, statuses, studentOrder, zones,
} from "./domain.js";
import { checkPupilSheet, downloadAssessment, downloadPdf } from "./pdf.js";
import { arenaLayout } from "./arena.js";
import { createArenaAudio } from "./arena-audio.js";

const app = document.querySelector("#app");
const dialog = document.querySelector("#dialog");
const notice = document.querySelector("#notice");
const icons = {
  bolt: '<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m5 9v-2a4 4 0 0 0-3-4"/>',
  cards: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h3"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2"/>',
  hidden: '<path d="m3 3 18 18M10 6a9 9 0 0 1 2 0c6 0 10 6 10 6a19 19 0 0 1-3 3m-2 2c-2 1-3 1-5 1-6 0-10-6-10-6a18 18 0 0 1 4-4"/>',
  full: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
  shield: '<path d="M12 22c5-2.5 8-6 8-11V5l-8-3-8 3v6c0 5 3 8.5 8 11Z"/>',
  "shield-off": '<path d="m3 3 18 18M10 3l2-1 8 3v6c0 2-.4 3.6-1.2 5M4 5v6c0 5 3 8.5 8 11 1.4-.7 2.7-1.6 3.7-2.5"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
  "sound-off": '<path d="M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  heart: '<path d="M12 21S2 15 2 8.7C2 4 8 2 12 7c4-5 10-3 10 1.7C22 15 12 21 12 21Z"/>',
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + "</svg>";
const h = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const plural = (number, noun, multiple = noun + "s") => number + " " + (number === 1 ? noun : multiple);
const heading = (title, description) => '<header class="section-title"><h1>' + title + '</h1><p>' + description + '</p></header>';
const badge = status => '<span class="badge ' + status + '">' + statuses[status] + "</span>";
const uuid = () => crypto.randomUUID();
const subtitle = "Les maths, c’est la vie !";
const bankMetadata = bank => [
  bank.grade,
  bank.chapterNumber && detectChapterNumber(bank.chapter) !== bank.chapterNumber
    ? "Chapitre " + bank.chapterNumber + " — " + bank.chapter
    : bank.chapter,
].filter(Boolean).join(" · ");
const bankLabel = bank => [bank.name, bankMetadata(bank)].filter(Boolean).join(" — ");
const gameBankIds = game => game?.bankIds || (game?.bankId ? [game.bankId] : []);
const projectionId = new URLSearchParams(location.search).get("game");
const isProjection = location.pathname.endsWith("/projection") || Boolean(projectionId);

const tabs = [
  ["home", "Vue d’ensemble", "bolt"], ["classes", "Classes", "users"],
  ["banks", "Questions", "cards"], ["games", "Parties", "play"],
];
const storage = { classes: [], banks: [], games: [] };
let state = storage;
let revision = 0;
let writeInProgress = false;
let noticeTimer;
let questionDraft = [];
let firebase;
let activeSession = 0;
let unsubscribe = () => {};
let gameTimer;
const gameViewScroll = new Map();

function toast(message, error = false) {
  const dialogNotice = dialog.querySelector(".dialog-notice");
  if (dialog.open && dialogNotice && error) {
    dialogNotice.textContent = message;
    dialogNotice.hidden = false;
    return;
  }
  if (dialogNotice) dialogNotice.hidden = true;
  notice.textContent = message;
  notice.className = error ? "visible error" : "visible";
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.className = ""; }, error ? 8500 : 3600);
}

async function request(path, options) {
  if (firebase) return firebase.request(path, options);
  const response = await fetch(path, options);
  return { status: response.status, data: await response.json() };
}

function route() {
  const [tab, id, view] = location.hash.slice(1).split("/");
  return { tab: tabs.some(([code]) => tab === code) ? tab : "home", id, view };
}

function find(group, id) { return state[group].find(item => item.id === id); }
function replace(target, group, item) {
  const index = target[group].findIndex(candidate => candidate.id === item.id);
  if (index >= 0) target[group][index] = item;
  else target[group].unshift(item);
}

async function save(change, success) {
  if (writeInProgress) return false;
  writeInProgress = true;
  app.setAttribute("aria-busy", "true");
  const focus = document.activeElement?.dataset;
  const session = activeSession;
  const submissions = [...dialog.querySelectorAll('button[type="submit"]:enabled')];
  for (const submit of submissions) submit.disabled = true;
  try {
    const next = structuredClone(state);
    change(next);
    const result = await request("/api/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, state: next }),
    });
    if (session !== activeSession) return false;
    if (result.status === 409) {
      ({ revision, state } = result.data);
      render();
      throw new Error(result.data.message);
    }
    if (result.status !== 200) throw new Error(result.data.message);
    state = next;
    revision = result.data.revision;
    render();
    if (!dialog.open && focus?.action && focus.id) {
      app.querySelector('[data-action="' + CSS.escape(focus.action) + '"][data-id="' + CSS.escape(focus.id) + '"]')?.focus({ preventScroll: true });
    }
    toast(success);
    return true;
  } catch (error) {
    toast(error.message || "Enregistrement impossible.", true);
    return false;
  } finally {
    writeInProgress = false;
    app.removeAttribute("aria-busy");
    if (firebase && !isProjection) refreshWorkspace();
    for (const submit of submissions) submit.disabled = false;
  }
}

function button(label, action, id = "", css = "", symbol = "") {
  return '<button type="button" class="btn ' + css + '" data-action="' + action + '" data-id="' + h(id) + '">' + (symbol ? icon(symbol) : "") + label + "</button>";
}
function link(label, href, css = "", symbol = "") {
  return '<a class="btn ' + css + '" href="' + href + '">' + (symbol ? icon(symbol) : "") + label + "</a>";
}

function rows(group, showDownloads = false) {
  const now = Date.now();
  const collection = state[group];
  if (!collection.length) {
    const content = {
      classes: ["users", "Aucune classe enregistrée", "Importez un CSV ou saisissez les noms un par un.", "Créer une classe"],
      banks: ["cards", "Aucune liste enregistrée", "Ajoutez vos questions et leurs réponses, puis choisissez leur difficulté.", "Créer une liste"],
      games: ["play", "Aucune partie enregistrée", "Choisissez une classe et une ou plusieurs listes de questions.", "Générer une partie"],
    }[group];
    return '<div class="empty"><span class="tile-icon">' + icon(content[0]) + "</span><h2>" + content[1] + "</h2><p>" + content[2] + "</p>" +
      button(content[3], "edit-" + group, "", "subtle", "plus") + "</div>";
  }
  return '<ul class="rows">' + collection.map(item => {
    const isGame = group === "games";
    const status = isGame ? gameStatus(item, now) : null;
    const detail = group === "classes" ? plural(item.names.length, "élève") :
      group === "banks" ? [h(bankMetadata(item)), plural(item.questions.length, "question")].filter(Boolean).join(" · ") :
      h(item.className) + " · " + h(item.bankName) + " · " + plural(item.players.length, "élève");
    const downloads = showDownloads && isGame ?
      button("PDF élèves", "pdf", item.id, "outline", "download") +
      button("Corrigé prof (PDF)", "answers", item.id, "outline", "download") +
      (status === "finished" ? button("Bilan (PDF)", "assessment", item.id, "outline", "download") : "") : "";
    return (showDownloads ? '<li class="game-list-row">' : '<li>') + '<div class="row-text"><div class="row-name">' +
      h(item.name) + (isGame ? badge(status) : "") + '</div><div class="muted">' + detail + '</div></div><div class="row-actions">' +
      (isGame ? link(status === "paused" || status === "active" ? "Reprendre la partie" : "Ouvrir", "#games/" + item.id, "subtle") : "") +
      downloads +
      button("Modifier", "edit-" + group, item.id, "quiet") +
      button("Supprimer", "delete-" + group, item.id, "quiet danger") + "</div></li>";
  }).join("") + "</ul>";
}

function dashboard() {
  const cards = [["Classes", "classes", "users", "Gérer les classes", "roster"],
    ["Listes de questions", "banks", "cards", "Gérer les listes", "questions"],
    ["Parties", "games", "play", "Voir les parties", "games"]];
  return '<section class="hero dashboard-hero"><div class="hero-copy"><div class="hero-heading"><h1>Battle Royale</h1><p class="hero-tagline">' +
    subtitle + '</p></div><p>Préparez vos questions, lancez la partie et suivez votre classe en direct.</p>' +
    button("Générer une partie", "edit-games", "", "primary", "plus") +
    '</div></section><div class="overview">' + cards.map(([title, group, symbol, label, css]) =>
      '<section class="overview-card ' + css + '"><span class="tile-icon">' + icon(symbol) + '</span><div class="metric">' + state[group].length + "</div><h2>" + title + "</h2>" +
      link(label, "#" + group, "subtle") + "</section>").join("") +
    '</div><section class="panel"><div class="panel-heading"><h2>Parties enregistrées</h2>' + (state.games.length ? link("Toutes les parties", "#games", "quiet") : "") +
    "</div>" + rows("games") + "</section>";
}

function hearts(player) {
  return '<span class="hearts" role="img" aria-label="' + plural(player.health, "point") + " de vie sur " + maxHealth + '">' +
    Array.from({ length: maxHealth }, (_, i) => '<span class="' + (i < player.health ? "heart-on" : "") + '">' + icon("heart") + "</span>").join("") + "</span>";
}

function avatarIcon(avatar) {
  return '<span class="avatar-icon" data-tone="' + h(avatar.tone) + '" aria-hidden="true">' + h(avatar.emoji) + "</span>";
}

function countdownText(until, time) {
  const seconds = Math.max(0, Math.ceil((until - time) / 1000));
  return String(Math.floor(seconds / 60)) + ":" + String(seconds % 60).padStart(2, "0");
}

function countdown(until, time) {
  return Number.isFinite(until) ? '<span class="game-countdown" data-countdown-until="' + until + '">' + countdownText(until, time) + '</span>' : "";
}

function turnBanner(turn, time) {
  return '<div class="turn-banner turn-' + turn.key + '"><span>' + turn.label + '</span>' + countdown(turn.endsAt, time) + '</div>';
}

function matchClock(game, status, time) {
  const deadline = gameDeadline(game);
  const elapsed = deadline !== null && time >= deadline;
  const label = elapsed ? "Temps écoulé" : status === "finished" ? "Partie terminée" :
    status === "paused" ? "En pause" : "Temps de jeu";
  const remaining = deadline === null ? (status === "finished" ? 0 : Math.round(gameDurationMinutes(game) * 60_000)) : deadline - time;
  const digits = status === "active" && deadline !== null ? countdown(deadline, time) : countdownText(remaining, 0);
  return '<div class="match-clock"><span>' + label + '</span><strong>' + digits + '</strong></div>';
}

const zoneIcons = ["bolt", "hidden", "heart", "plus"];
const restrictionLabels = { blocked: "Bloqué", resting: "Repos", waiting: "Attend son tour" };
const restSymbol = '<span class="rest-symbol" aria-hidden="true">ZzZ</span>';

function playerRow(player, { active, canTogglePenalty, canBlock, avatar, restriction, time, availableZones }) {
  const status = player.health === 0 ? '<span class="badge">Éliminé</span>' :
    player.hidden ? '<span class="badge hidden-label">' + icon("hidden") + "Caché" + countdown(player.hiddenUntil, time) + "</span>" : "";
  const condition = restriction ? '<span class="badge ' + (restriction.reason === "resting" ? "rest-label" : "blocked-label") + '">' +
    (restriction.reason === "resting" ? restSymbol : icon("close")) + restrictionLabels[restriction.reason] +
    countdown(restriction.until, time) + "</span>" : "";
  const style = player.health === 0 ? "eliminated" : "";
  const penaltyLabel = player.penaltyExempt ? "Retirer le bouclier" : "Attribuer un bouclier";
  const penalty = canTogglePenalty ? '<button type="button" class="icon-button penalty-toggle' +
    (player.penaltyExempt ? ' penalty-exempt' : '') + '" data-action="toggle-penalty" data-id="' + h(player.id) +
    '" aria-label="' + penaltyLabel + ' · ' + h(player.name) + '" title="' + penaltyLabel + '">' +
    icon(player.penaltyExempt ? "shield" : "shield-off") + '</button>' : "";
  const manualBlock = canTogglePenalty ? '<button type="button" class="icon-button penalty-toggle manual-block' +
    (player.manualBlockedUntil > time ? ' engaged' : '') + '" data-action="manual-block" data-id="' + h(player.id) +
    '" aria-label="Blocage manuel · ' + h(player.name) + '" title="Blocage manuel">' + icon("close") + '</button>' : "";
  const detail = '<div class="row-text player-identity"><span class="' + style + '">' + avatarIcon(avatar) + '</span>' +
    '<div class="row-name"><span class="player-name"><span class="' + style + '">' + h(player.name) + '</span>' + penalty + manualBlock + '</span>' +
    status + condition + '</div></div>';
  const actionButtons = zones.map((zone, index) =>
    '<button type="button" class="btn zone-action zone-' + index + '" data-action="answer-zone" data-id="' + h(player.id) +
    '" data-zone="' + index + '"' + (!active || (restriction && restriction.reason !== "waiting") || !availableZones[index] || !canUseZone(player, index) ? " disabled" : "") +
    '>' + icon(zoneIcons[index]) + zone.title + '</button>').join("");
  const offTurn = active && canBlock && !player.penaltyExempt && restriction?.reason === "waiting"
    ? button("Erreur hors tour", "wrong", player.id, "wrong-answer", "close") : "";
  return "<li>" + detail + '<div class="row-actions player-actions">' + hearts(player) + actionButtons + offTurn + "</div></li>";
}

function correctionPage(game) {
  return '<section class="panel"><div class="panel-heading"><h2>Corrigé prof</h2>' +
    button("Télécharger le corrigé (PDF)", "answers", game.id, "outline", "download") +
    '</div><div class="correction-sections">' + questionSections(game).map(section =>
      '<section class="correction-section"><h3>' + section.title + '</h3><dl>' + [...section.questions]
        .sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }))
        .map(question => '<div><dt>' + h(question.code) + '</dt><dd>' + h(question.answer) + '</dd></div>').join("") +
      '</dl></section>').join("") + '</div></section>';
}

function gamePage(game, view, now) {
  const time = gameTime(game, now);
  const status = gameStatus(game, now);
  const turn = answerTurn(game, now);
  const groups = turn.endsAt ? answerGroups(game.players) : new Map();
  const active = status === "active";
  const canTogglePenalty = active || status === "paused";
  const next = { ready: ["Démarrer la partie", "active"], active: ["Mettre en pause", "paused"], paused: ["Reprendre la partie", "active"] }[status];
  const statusButton = next ? button(next[0], "status-" + next[1], game.id, "primary", next[1] === "active" ? "play" : "") :
    button("Recommencer la partie", "restart", game.id, "primary", "play");
  const completed = status === "finished";
  const present = game.players.filter(isParticipating);
  const remaining = present.filter(player => player.health > 0).length;
  const absences = game.players.filter(player => player.absent).length;
  const departures = game.players.filter(player => player.departed).length;
  const avatars = playerAvatars(game.players.length, game.id);
  const correction = view === "corrige";
  const gameHref = "#games/" + game.id;
  const gameTabs = '<div class="game-tabs" aria-label="Vues de la partie"><a class="btn" href="' + gameHref + '"' +
    (correction ? "" : ' aria-current="page"') + '>Suivi des élèves</a><a class="btn" href="' + gameHref + '/corrige"' +
    (correction ? ' aria-current="page"' : "") + '>Corrigé prof</a></div>';
  const tools = '<div class="back">' + link("Toutes les parties", "#games", "quiet") + '</div><div class="page-heading"><div>' +
    heading(h(game.name), h(game.className) + " · " + h(game.bankName)) + '</div>' + badge(status) + '</div><div class="game-tools">' + statusButton +
    button("Règles du jeu", "rules", game.id, "outline", "cards") +
    (canTogglePenalty ? button("Réglages de la partie", "live-settings", game.id, "outline") : "") +
    button("", "toggle-sound", "", "outline") +
    '<a class="btn outline" href="./?game=' + game.id + '" target="_blank" rel="noopener">' + icon("monitor") + "Afficher au tableau</a>" +
    button("Fiche élèves (PDF)", "pdf", game.id, "outline", "download") +
    (completed ? button("Bilan (PDF)", "assessment", game.id, "outline", "download") : "") + '</div>' + gameTabs + '<div class="game-timing">' + turnBanner(turn, time) + matchClock(game, status, time) + '</div>';
  if (correction) return tools + correctionPage(game);
  const availableZones = zones.map((_, index) => game.zones[index]?.length > 0);
  return tools + '<section class="panel"><div class="panel-heading"><div><h2>Suivi des élèves</h2><p class="muted">' +
    plural(remaining, "élève en jeu", "élèves en jeu") + " sur " + present.length +
    (absences ? " · " + plural(absences, "absent") : "") +
    (departures ? " · " + plural(departures, "départ") : "") + "</p></div>" +
    (canTogglePenalty ? button("Terminer la partie", "finish", game.id, "quiet danger") : "") +
    "</div>" + (!active && !completed ? '<p class="play-hint">' + (status === "paused" ? "Reprenez la partie pour modifier les points de vie." : "Démarrez la partie pour activer les commandes.") + "</p>" : "") +
    '<ul class="rows player-rows">' + studentOrder(game.players.map(player => player.name)).map(index => {
      const player = game.players[index];
      if (!isParticipating(player)) return "";
      const group = groups.get(player.id);
      return playerRow({ ...player, hidden: !completed && isPlayerHidden(player, game, now) },
        { active, canTogglePenalty, canBlock: (game.blockMinutes ?? defaultBlockMinutes) > 0, avatar: player.avatar || avatars[index], restriction: answerRestriction(player, game, group, now), time, availableZones });
    }).join("") + "</ul></section>";
}

function listPage(group) {
  const details = {
    classes: ["Classes", "Gérez les élèves qui participent à vos parties.", "Créer une classe"],
    banks: ["Listes de questions", "Organisez vos listes par niveau de classe et par chapitre.", "Créer une liste"],
    games: ["Parties", "Générez une partie ou reprenez une session enregistrée.", "Générer une partie"],
  }[group];
  return '<div class="page-heading">' + heading(details[0], details[1]) + button(details[2], "edit-" + group, "", "primary", "plus") +
    '</div><section class="panel">' + rows(group, group === "games") + "</section>";
}

function render() {
  const { tab, id, view } = route();
  const game = tab === "games" && id ? find("games", id) : null;
  const now = Date.now();
  const content = game ? gamePage(game, view, now) : tab === "home" ? dashboard() : listPage(tab);
  app.innerHTML = '<header class="topbar"><div class="top-inner"><a class="brand" href="#home"><span class="brand-mark">' + icon("bolt") +
    '</span><span>Battle Royale<small>Espace professeur</small></span></a><nav aria-label="Navigation principale">' +
    tabs.map(([code, label, symbol]) => '<a href="#' + code + '"' + (tab === code ? ' aria-current="page"' : "") + ">" + icon(symbol) + "<span>" + label + "</span></a>").join("") +
    '</nav><div class="account">' +
    (firebase ? '<button class="account-signout" type="button" data-action="signout">Déconnexion</button>' :
      '<a href="/signout-with-chatgpt?return_to=/" target="_top">Déconnexion</a>') + "</div></div></header>" +
    '<main class="shell">' + content + "</main>";
  updateGameAudio(game?.id ?? null, game ? gameStatus(game, now) : null);
  updateSoundButton();
  scheduleGameClock(game, render, now);
  if (!game && (tab === "games" || tab === "home")) {
    const nextEnd = Math.min(...state.games.filter(item => item.status === "active")
      .map(gameDeadline).filter(deadline => deadline > now));
    if (Number.isFinite(nextEnd)) gameTimer = setTimeout(render, Math.min(2_147_483_647, nextEnd - now + 10));
  }
}

function showDialog(title, body, submitLabel, handler, actions) {
  const submit = actions ?? '<button class="btn primary" type="submit">' + submitLabel + "</button>";
  const cancel = '<button class="btn outline" type="button" data-close>Annuler</button>';
  dialog.innerHTML = '<form><div class="dialog-heading"><h2 id="dialog-title">' + title +
    '</h2><button class="icon-button" type="button" aria-label="Fermer" data-close>' + icon("close") + "</button></div>" +
    '<div class="dialog-body">' + body + '</div><p class="dialog-notice" role="alert" hidden></p><div class="dialog-actions">' +
    (actions ? submit + cancel : cancel + submit) + "</div></form>";
  for (const close of dialog.querySelectorAll("[data-close]")) close.onclick = () => dialog.close();
  dialog.querySelector("form").onsubmit = async event => {
    event.preventDefault();
    if (writeInProgress) return;
    try {
      if (await handler(new FormData(event.currentTarget), event.submitter)) dialog.close();
    } catch (error) {
      toast(error.message, true);
    }
  };
  if (!dialog.open) dialog.showModal();
}

function ensureUnchanged(target, group, item) {
  if (item && JSON.stringify(target[group].find(candidate => candidate.id === item.id)) !== JSON.stringify(item)) {
    throw new Error("Cet élément a changé sur un autre appareil. Fermez cette fenêtre et rouvrez l’élément pour voir sa dernière version.");
  }
}

function inputName(name) {
  return '<label>Nom<input name="name" maxlength="100" required value="' + h(name) + '"></label>';
}

function bindCsvImport(input, apply) {
  const form = input.form;
  const submit = form.querySelector('button[type="submit"]');
  const feedback = form.querySelector("[data-csv-feedback]");
  input.onchange = async () => {
    if (!input.files.length) return;
    input.disabled = true;
    submit.disabled = true;
    if (feedback) feedback.textContent = "";
    try {
      const file = input.files[0];
      if (file.size > 1_000_000) throw new Error("Ce fichier CSV dépasse 1 Mo.");
      const bytes = await file.arrayBuffer();
      if (!input.isConnected || !dialog.open) return;
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
      catch { text = new TextDecoder("windows-1252").decode(bytes); }
      const message = apply(text);
      form.querySelector(".dialog-notice").hidden = true;
      if (feedback) feedback.textContent = message;
      else toast(message);
    } catch (error) {
      if (input.isConnected && dialog.open) toast(error.message, true);
    } finally {
      input.value = "";
      input.disabled = false;
      submit.disabled = false;
    }
  };
}

function editClass(id) {
  const item = find("classes", id);
  showDialog(item ? "Modifier la classe" : "Créer une classe", inputName(item?.name) +
    '<label>Importer un CSV<input type="file" id="csv" accept=".csv,text/csv,text/tab-separated-values"></label>' +
    '<p class="field-help">Une colonne « Nom complet » ou deux colonnes « Nom » et « Prénom ».</p>' +
    '<label>Élèves <span class="field-help">Prénom Nom, un élève par ligne</span><textarea name="names" rows="8" required placeholder="Camille Martin">' +
    h(item?.names.join("\n")) + "</textarea></label>", "Enregistrer", fields => {
    const names = String(fields.get("names")).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const name = String(fields.get("name")).trim();
    if (!name || !names.length) throw new Error("Indiquez le nom de la classe et ajoutez au moins un élève.");
    if (names.some(name => name.length > 120)) throw new Error("Chaque nom d’élève doit tenir en 120 caractères.");
    return save(next => {
      ensureUnchanged(next, "classes", item);
      replace(next, "classes", { id: id || uuid(), name, names });
    }, "Classe enregistrée.");
  });
  bindCsvImport(dialog.querySelector("#csv"), text => {
    const names = importNames(text);
    if (!names.length) throw new Error("Le CSV ne contient aucun nom.");
    const textarea = dialog.querySelector('textarea[name="names"]');
    textarea.value = [textarea.value.trim(), names.join("\n")].filter(Boolean).join("\n");
    return plural(names.length, "élève importé", "élèves importés") + ".";
  });
}

function newQuestion() {
  return { draftId: uuid(), level: "easy", prompt: "", answer: "" };
}

function questionFields(question) {
  return '<fieldset class="question"><legend>' + h(question.code || "Code à l’enregistrement") +
    '</legend><div class="question-tools"><label>Difficulté<select name="level">' +
    Object.entries(levels).map(([key, label]) => '<option value="' + key + '"' + (key === question.level ? " selected" : "") + ">" + label + "</option>").join("") +
    "</select></label>" + button("Retirer", "remove-question", question.draftId, "quiet danger") +
    '</div><label>Question<textarea name="prompt" rows="2" required maxlength="' + questionTextLimit + '">' + h(question.prompt) +
    '</textarea></label><label>Réponse<textarea name="answer" rows="2" required maxlength="' + questionTextLimit + '">' + h(question.answer) +
    "</textarea></label></fieldset>";
}

function readQuestions() {
  return [...dialog.querySelectorAll(".question")].map((element, index) => {
    const question = { ...questionDraft[index] };
    for (const field of ["prompt", "answer", "level"]) question[field] = element.querySelector('[name="' + field + '"]').value;
    return question;
  });
}

function updateQuestionFields() {
  dialog.querySelector("#question-fields").innerHTML = questionDraft.map(questionFields).join("");
}

function bindCodePreview() {
  const grade = dialog.querySelector('[name="grade"]');
  const code = dialog.querySelector('[name="levelCode"]');
  const chapter = dialog.querySelector('[name="chapterNumber"]');
  const preview = dialog.querySelector("#level-code-preview");
  function update() {
    const suggested = gradeCode(grade.value);
    code.placeholder = suggested || "Ex. 5";
    const prefix = code.value.trim().toUpperCase() || suggested;
    const chapterNumber = Number(chapter.value);
    const valid = code.validity.valid && prefix && Number.isSafeInteger(chapterNumber) && chapterNumber > 0;
    preview.textContent = valid ? "Exemple de code généré : " + prefix + "C" + chapterNumber + "001." :
      "Le code du niveau est proposé automatiquement. Tu peux le personnaliser.";
  }
  for (const field of [grade, code, chapter]) field.addEventListener("input", update);
  update();
}

function editBank(id) {
  const item = find("banks", id);
  questionDraft = item ? item.questions.map(question => ({ ...question, draftId: uuid() })) : [newQuestion()];
  const initialDraftId = item ? null : questionDraft[0].draftId;
  const chapterNumber = item?.chapterNumber || detectChapterNumber(item?.chapter);
  showDialog(item ? "Modifier la liste" : "Créer une liste", inputName(item?.name) +
    '<div class="bank-metadata"><label>Niveau de classe<input name="grade" maxlength="60" required list="bank-grades" value="' +
    h(item?.grade) + '" placeholder="Ex. Seconde"></label>' +
    '<label>Code<input name="levelCode" maxlength="60" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" title="Lettres, chiffres et traits d’union" ' +
    'autocapitalize="characters" aria-describedby="level-code-preview" value="' + h(item?.levelCode) + '"></label>' +
    '<label>Chapitre<input name="chapter" maxlength="100" required list="bank-chapters" value="' +
    h(item?.chapter) + '" placeholder="Ex. Fonctions affines"></label>' +
    '<label>N° du chapitre<input name="chapterNumber" inputmode="numeric" pattern="[0-9]+" required value="' +
    h(chapterNumber) + '" placeholder="Ex. 1"></label></div>' +
    '<p class="field-help" id="level-code-preview"></p>' +
    '<datalist id="bank-grades">' + [...new Set(state.banks.map(bank => bank.grade).filter(Boolean))].map(grade => '<option value="' + h(grade) + '"></option>').join("") + '</datalist>' +
    '<datalist id="bank-chapters">' + [...new Set(state.banks.map(bank => bank.chapter).filter(Boolean))].map(chapter => '<option value="' + h(chapter) + '"></option>').join("") + '</datalist>' +
    '<label>Importer des questions (CSV)<input type="file" id="question-csv" accept=".csv,text/csv,text/tab-separated-values" aria-describedby="question-csv-help"></label>' +
    '<p class="field-help" id="question-csv-help">Colonnes dans l’ordre : Question, Réponse, Difficulté (Facile, Moyen ou Difficile).</p>' +
    '<p class="csv-feedback" data-csv-feedback role="status"></p>' +
    '<div id="question-fields"></div>' + button("Ajouter une question", "add-question", "", "subtle", "plus"), "Enregistrer", fields => {
    const name = String(fields.get("name")).trim();
    const grade = String(fields.get("grade") || "").trim();
    const chapter = String(fields.get("chapter") || "").trim();
    const chapterNumber = Number(fields.get("chapterNumber"));
    const levelCode = String(fields.get("levelCode") || "").trim().toUpperCase();
    const prefix = levelCode || gradeCode(grade);
    const questions = readQuestions().map(question => ({ ...question, prompt: question.prompt.trim(), answer: question.answer.trim() }));
    if (!grade || !chapter || !prefix) throw new Error("Indiquez le niveau de classe et le chapitre.");
    if (levelCode && !/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(levelCode)) {
      throw new Error("Le code du niveau peut contenir des lettres, des chiffres et des traits d’union.");
    }
    if (!Number.isSafeInteger(chapterNumber) || chapterNumber < 1) throw new Error("Indiquez un numéro de chapitre supérieur à zéro.");
    if (!name || !questions.length || questions.some(question => !question.prompt || !question.answer)) {
      throw new Error("Indiquez un nom, puis complétez chaque question et sa réponse.");
    }
    return save(next => {
      ensureUnchanged(next, "banks", item);
      const numbered = numberQuestions(questions, prefix + "C" + chapterNumber, item?.questions || [],
        next.banks.filter(bank => bank.id !== id), next.games);
      replace(next, "banks", { id: id || uuid(), name, grade, levelCode, chapter, chapterNumber, questions: numbered });
    }, "Liste enregistrée.");
  });
  bindCodePreview();
  updateQuestionFields();
  bindCsvImport(dialog.querySelector("#question-csv"), text => {
    const questions = importQuestions(text);
    questionDraft = readQuestions().filter(question =>
      question.draftId !== initialDraftId || question.prompt.trim() || question.answer.trim() || question.level !== "easy");
    questionDraft.push(...questions.map(question => ({ ...newQuestion(), ...question })));
    updateQuestionFields();
    return plural(questions.length, "question ajoutée", "questions ajoutées") + ".";
  });
}

function selectItems(label, field, items, selected) {
  return '<label>' + label + '<select required name="' + field + '"><option value="">Choisir…</option>' +
    items.map(item => '<option value="' + item.id + '"' + (selected === item.id ? " selected" : "") + ">" + h(item.name) + "</option>").join("") +
    "</select></label>";
}

function bankChoices(item) {
  const selectedIds = gameBankIds(item);
  const candidates = [...state.banks].sort((a, b) => bankLabel(a).localeCompare(bankLabel(b), "fr", { numeric: true }));
  for (const [index, id] of selectedIds.entries()) {
    if (!candidates.some(bank => bank.id === id)) {
      candidates.push({ id, name: item.bankNames?.[index] || item.bankName, missing: true });
    }
  }
  return '<fieldset class="bank-choices"><legend>Listes de questions</legend>' +
    '<p class="field-help">Cochez une ou plusieurs listes de questions.</p>' +
    candidates.map(bank => '<label class="bank-choice"><input type="checkbox" name="bankIds" value="' + h(bank.id) + '"' +
      (selectedIds.includes(bank.id) ? " checked" : "") + '><span><strong>' + h(bank.name) + "</strong><small>" +
      (bank.missing ? "Liste supprimée" : [h(bankMetadata(bank)), plural(bank.questions.length, "question")].filter(Boolean).join(" · ")) +
      "</small></span></label>").join("") + "</fieldset>";
}

function sameSelection(a, b) {
  return a.length === b.length && a.every(id => b.includes(id));
}

function minuteField(name, label, value, min = 0, placeholder = "") {
  return '<label>' + label + ' (minutes)<input type="number" step="any" min="' + min +
    '" name="' + name + '" value="' + h(value) + '" placeholder="' + h(placeholder) + '"></label>';
}

function gameTimingValues(item) {
  return {
    durationMinutes: item ? gameDurationMinutes(item) : defaultDurationMinutes,
    restMinutes: item?.restMinutes ?? defaultRestMinutes,
    blockMinutes: item?.blockMinutes ?? defaultBlockMinutes,
    hideMinutes: item?.hideMinutes ?? defaultHideMinutes,
    progressiveStart: Boolean(item && item.progressiveStart !== false),
  };
}

function timingFields(item) {
  const values = gameTimingValues(item);
  return minuteField("durationMinutes", "Temps de jeu", values.durationMinutes, .1, defaultDurationMinutes) +
    minuteField("restMinutes", "Repos après une bonne réponse", values.restMinutes) +
    minuteField("blockMinutes", "Blocage après une erreur", values.blockMinutes) +
    minuteField("hideMinutes", "Cachette", values.hideMinutes, .01);
}

function progressiveOption(item) {
  return '<label class="progressive-option"><input type="checkbox" name="progressiveStart"' +
    (gameTimingValues(item).progressiveStart ? " checked" : "") +
    '><span>Démarrage progressif <small class="field-help">Tours de parole pendant les cinq premières minutes</small></span></label>';
}

function readMinutes(fields, name, label, fallback, min = 0) {
  const input = fields.get(name);
  const minutes = input === "" ? fallback : Number(input);
  if (!Number.isFinite(minutes) || minutes < min || !Number.isSafeInteger(Math.round(minutes * 60_000))) {
    throw new Error("Indiquez une durée valide pour « " + label + " ».");
  }
  return minutes;
}

function readGameTiming(fields) {
  return {
    durationMinutes: readMinutes(fields, "durationMinutes", "Temps de jeu", defaultDurationMinutes, .1),
    restMinutes: readMinutes(fields, "restMinutes", "Repos", defaultRestMinutes),
    blockMinutes: readMinutes(fields, "blockMinutes", "Blocage", defaultBlockMinutes),
    hideMinutes: readMinutes(fields, "hideMinutes", "Cachette", defaultHideMinutes, .01),
    progressiveStart: fields.has("progressiveStart"),
  };
}

function gameSettings(item) {
  const counts = item ? zones.slice(0, 3).map((_, index) => item.zones[index]?.length || 0) : defaultQuestionCounts;
  return '<fieldset class="game-settings"><legend>Réglages de la partie</legend><div class="game-settings-fields">' +
    zones.slice(0, 3).map((zone, index) => '<label>' + zone.title + ' (nombre de questions)' +
      '<input type="number" min="0" step="1" required name="zone-' + index + '" value="' + counts[index] + '"></label>').join("") +
    timingFields(item) + '</div>' + progressiveOption(item) +
    '<p class="field-help">Ressusciter comprend 3 questions : 1 moyenne et 2 difficiles.</p>' +
    '<p id="question-total" class="field-help" role="status"></p></fieldset>';
}

function bindQuestionTotal(item) {
  const form = dialog.querySelector("form");
  function displayTotal() {
    const data = new FormData(form);
    const available = new Set(data.getAll("bankIds").flatMap(id => (find("banks", id)?.questions || []).map(question => question.code))).size;
    const counts = defaultQuestionCounts.map((_, index) => Number(data.get("zone-" + index)));
    const reusePrevious = item && sameSelection(data.getAll("bankIds"), gameBankIds(item)) &&
      counts.every((count, index) => count === (item.zones[index]?.length || 0));
    const required = counts.reduce((sum, count) => sum + count,
      reusePrevious ? item.zones[3]?.length || 0 : resurrectionQuestionCount);
    form.querySelector("#question-total").textContent = reusePrevious
      ? plural(required, "question dans la partie", "questions dans la partie")
      : plural(available, "question disponible", "questions disponibles") + " sur " + required + " nécessaires.";
  }
  form.addEventListener("input", displayTotal);
  displayTotal();
}

function bindAbsencePicker(item, classes) {
  const select = dialog.querySelector('select[name="classId"]');
  const picker = dialog.querySelector("#absence-picker");
  const choices = new Map();
  if (item) choices.set(item.classId, new Set(item.players.flatMap((player, index) => player.absent ? [String(index)] : [])));
  let classId = select.value;
  function draw() {
    const names = classId === item?.classId ? item.players.map(player => player.name) :
      classes.find(klass => klass.id === classId)?.names || [];
    picker.hidden = !names.length;
    picker.innerHTML = names.length ? '<fieldset class="absence-choices"><legend>Élèves absents</legend>' +
      '<div class="absence-options">' + studentOrder(names).map(index => '<label><input type="checkbox" name="absent" value="' + index + '"' +
        (choices.get(classId)?.has(String(index)) ? " checked" : "") + "><span>" + h(names[index]) + "</span></label>").join("") +
      "</div></fieldset>" : "";
  }
  select.onchange = () => {
    choices.set(classId, new Set([...picker.querySelectorAll("input:checked")].map(input => input.value)));
    classId = select.value;
    draw();
  };
  draw();
}

function editGame(id) {
  const item = find("games", id);
  if (item && ["active", "paused"].includes(gameStatus(item))) return editLiveGame(id);
  const renameOnly = item && item.status !== "ready";
  const questionCount = state.banks.reduce((count, bank) => count + bank.questions.length, 0);
  if (!item && (!state.classes.length || questionCount < 3)) {
    const message = !state.classes.length ? "Créez une classe avec au moins un élève." : "Ajoutez des questions à vos listes. Ressusciter demande une question moyenne et deux difficiles.";
    toast(message, true);
    location.hash = !state.classes.length ? "#classes" : "#banks";
    return;
  }
  const classes = item && !find("classes", item.classId)
    ? [...state.classes, { id: item.classId, name: item.className }]
    : state.classes;
  const selectors = renameOnly ? "" :
    selectItems("Classe", "classId", classes, item?.classId) + '<div id="absence-picker" hidden></div>' + bankChoices(item) + gameSettings(item);

  showDialog(item ? "Modifier la partie" : "Générer une partie", inputName(item?.name) + selectors,
    item ? "Enregistrer" : "Générer", async fields => {
      const name = String(fields.get("name")).trim();
      if (!name) throw new Error("Indiquez le nom de la partie.");
      const existing = id ? find("games", id) : null;
      if (id && !existing) throw new Error("Cette partie a été supprimée.");
      if (renameOnly) return save(next => replace(next, "games", { ...existing, name }), "Partie enregistrée.");
      if (existing?.status && existing.status !== "ready") {
        throw new Error("Cette partie a démarré sur un autre appareil. Rouvrez la fenêtre pour la renommer.");
      }
      ensureUnchanged(state, "games", item);
      const classId = String(fields.get("classId"));
      const bankIds = fields.getAll("bankIds");
      const counts = defaultQuestionCounts.map((_, index) => Number(fields.get("zone-" + index)));
      const timing = readGameTiming(fields);
      if (counts.some(count => !Number.isSafeInteger(count) || count < 0)) throw new Error("Indiquez un nombre entier de questions pour chaque action.");
      const klass = find("classes", classId);
      const keepClass = existing?.classId === classId;
      const keepBanks = existing && sameSelection(bankIds, gameBankIds(existing));
      const keepQuestions = keepBanks && counts.every((count, index) => count === (existing.zones[index]?.length || 0));
      if (!keepQuestions && !bankIds.length) throw new Error("Sélectionnez des listes de questions.");
      if (!keepClass && !klass) throw new Error("Sélectionnez une classe.");
      if (!keepClass) ensureUnchanged(state, "classes", classes.find(candidate => candidate.id === classId));
      const banks = bankIds.map(bankId => find("banks", bankId));
      if (!keepQuestions && banks.some(bank => !bank)) throw new Error("Décochez les listes supprimées pour modifier la sélection.");
      const pool = keepQuestions ? existing.questions : [...new Map(banks.flatMap(bank => bank.questions.map(question => [question.code, { ...question, topic: bank.chapter || bank.name }]))).values()];
      const assigned = keepQuestions ? existing.zones : assignZones(pool, counts);
      const used = new Set(assigned.flat());
      const questions = keepQuestions ? pool : pool.filter(question => used.has(question.code));
      const bankNames = keepBanks ? (existing.bankNames || [existing.bankName]) : banks.map(bankLabel);
      const absent = new Set(fields.getAll("absent"));
      const players = keepClass ? existing.players : klass.names.map(name => ({ id: uuid(), name, health: maxHealth, hidden: false }));
      const gameId = existing?.id || uuid();
      const avatars = playerAvatars(players.length, gameId);
      const game = {
        ...(existing || { id: gameId, status: "ready" }), name, classId,
        bankIds: keepBanks ? gameBankIds(existing) : bankIds, bankNames, bankName: bankNames.join(" / "),
        className: keepClass ? existing.className : klass.name,
        players: players.map((player, index) => ({ ...player, absent: absent.has(String(index)), avatar: player.avatar || avatars[index] })),
        questions, ...timing,
        zones: assigned,
      };
      if (!keepQuestions) checkPupilSheet(game);
      const ok = await save(next => replace(next, "games", game), "Partie enregistrée.");
      if (ok) location.hash = "#games/" + game.id;
      return ok;
    });
  if (!renameOnly) {
    bindAbsencePicker(item, classes);
    bindQuestionTotal(item);
  }
}

function liveSettingsSnapshot(game) {
  return JSON.stringify([game.name, gameTimingValues(game), game.players.map(player => [player.id, isParticipating(player)])]);
}

function editLiveGame(id) {
  const item = find("games", id);
  if (!item || !["active", "paused"].includes(gameStatus(item))) return;
  const snapshot = liveSettingsSnapshot(item);
  const participants = studentOrder(item.players.map(player => player.name)).map(index => {
    const player = item.players[index];
    return '<label><input type="checkbox" name="participants" value="' + h(player.id) + '"' +
      (isParticipating(player) ? " checked" : "") + '><span>' + h(player.name) + '</span></label>';
  }).join("");
  showDialog("Réglages de la partie", inputName(item.name) +
    '<fieldset class="game-settings"><legend>Durées</legend><div class="game-settings-fields">' + timingFields(item) +
    '</div>' + progressiveOption(item) +
    '<p class="field-help">Le temps de jeu se compte depuis le départ. Une durée déjà écoulée termine la manche. Les nouvelles durées de repos, de blocage et de cachette s’appliquent aux prochains décomptes.</p></fieldset>' +
    '<fieldset class="absence-choices"><legend>Élèves qui participent</legend><div class="absence-options">' + participants +
    '</div></fieldset><label>Ajouter des élèves<textarea name="newStudents" rows="2" placeholder="Un prénom et un nom par ligne"></textarea></label>',
    "Enregistrer", fields => {
      const name = String(fields.get("name")).trim();
      if (!name) throw new Error("Indiquez le nom de la partie.");
      const timing = readGameTiming(fields);
      const selected = new Set(fields.getAll("participants"));
      const additions = String(fields.get("newStudents")).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      if (additions.some(name => name.length > 120)) throw new Error("Chaque nom d’élève doit tenir en 120 caractères.");
      return save(next => {
        const game = next.games.find(entry => entry.id === id);
        const now = Date.now();
        if (!game || !["active", "paused"].includes(gameStatus(game, now))) {
          throw new Error("Cette partie n’est plus en cours.");
        }
        if (liveSettingsSnapshot(game) !== snapshot) throw new Error("Les réglages ont changé sur un autre appareil. Rouvrez cette fenêtre.");
        if (!game.playStartedAt) game.playStartedAt = gameTime(game, now);
        Object.assign(game, { name, ...timing });
        for (const player of game.players) {
          if (selected.has(player.id)) {
            player.absent = false;
            delete player.departed;
          } else if (isParticipating(player)) {
            player.departed = true;
          }
        }
        const avatars = playerAvatars(game.players.length + additions.length, game.id);
        for (const name of additions) {
          game.players.push({ id: uuid(), name, health: maxHealth, hidden: false, avatar: avatars[game.players.length] });
        }
      }, "Réglages de la partie enregistrés.");
    });
}

function remove(group, id) {
  const item = find(group, id);
  if (!item) return;
  showDialog("Supprimer cet élément",
    "<p>Confirmer la suppression de <strong>" + h(item.name) + "</strong> ?</p>", "Supprimer",
    () => save(next => { next[group] = next[group].filter(candidate => candidate.id !== id); }, "Élément supprimé."));
}

function statusChange(id, status) {
  const allowed = { ready: ["active"], active: ["paused", "finished"], paused: ["active", "finished"] };
  return save(next => {
    const game = next.games.find(candidate => candidate.id === id);
    const now = Date.now();
    if (!game || !allowed[gameStatus(game, now)]?.includes(status)) throw new Error("Cette action n’est plus disponible.");
    if (status === "active" && game.clockStoppedAt) {
      const pausedFor = Math.max(0, now - game.clockStoppedAt);
      if (game.playStartedAt) game.playStartedAt += pausedFor;
      for (const player of game.players) {
        if (player.hidden && player.health > 0 && player.hiddenUntil > game.clockStoppedAt) {
          player.hiddenUntil += pausedFor;
        } else if (player.hiddenUntil) {
          player.hidden = false;
          delete player.hiddenUntil;
        }
        for (const key of ["blockedUntil", "manualBlockedUntil", "restUntil"]) {
          if (player[key] > game.clockStoppedAt) player[key] += pausedFor;
          else delete player[key];
        }
      }
      delete game.clockStoppedAt;
    }
    if (game.status === "ready" && status === "active") game.answerTrackingComplete = true;
    if (status === "active" && (game.status === "ready" || !game.playStartedAt)) game.playStartedAt = now;
    if (status === "paused" || status === "finished") game.clockStoppedAt ||= now;
    game.status = status;
  }, "État de la partie enregistré.");
}

function penalizeOffTurn(playerId) {
  const gameId = route().id;
  return save(next => {
    const game = next.games.find(item => item.id === gameId);
    const player = game?.players.find(item => item.id === playerId);
    const now = Date.now();
    const group = player && answerGroups(game.players).get(playerId);
    const duration = game?.blockMinutes ?? defaultBlockMinutes;
    if (!player || gameStatus(game, now) !== "active" || player.penaltyExempt || duration === 0 ||
        answerRestriction(player, game, group, now)?.reason !== "waiting") throw new Error("Cette action n’est plus disponible.");
    player.blockedUntil = now + Math.round(duration * 60_000);
  }, "Élève bloqué.");
}

function togglePenalty(playerId) {
  const gameId = route().id;
  return save(next => {
    const game = next.games.find(item => item.id === gameId);
    const player = game?.players.find(item => item.id === playerId);
    if (!player || !isParticipating(player) || !["active", "paused"].includes(gameStatus(game))) {
      throw new Error("Cette action n’est plus disponible.");
    }
    player.penaltyExempt = !player.penaltyExempt;
    if (player.penaltyExempt) delete player.blockedUntil;
  }, "Réglage du blocage enregistré.");
}

function editManualBlock(playerId) {
  const gameId = route().id;
  const game = find("games", gameId);
  const player = game?.players.find(item => item.id === playerId);
  if (!player || !isParticipating(player) || !["active", "paused"].includes(gameStatus(game))) return;
  const remaining = player.manualBlockedUntil - gameTime(game);
  const value = remaining > 0 ? Math.ceil(remaining / 600) / 100 : game.blockMinutes || defaultBlockMinutes;
  showDialog("Blocage manuel · " + h(player.name),
    minuteField("manualMinutes", "Durée du blocage", value) +
    '<p class="field-help">Saisissez 0 pour lever le blocage manuel. Le bouclier protège contre les blocages automatiques.</p>',
    "Appliquer", fields => {
      const minutes = readMinutes(fields, "manualMinutes", "Durée du blocage", value);
      return save(next => {
        const current = next.games.find(entry => entry.id === gameId);
        const target = current?.players.find(item => item.id === playerId);
        if (!target || !isParticipating(target) || !["active", "paused"].includes(gameStatus(current))) {
          throw new Error("Cette action n’est plus disponible.");
        }
        if (minutes > 0) target.manualBlockedUntil = gameTime(current) + Math.round(minutes * 60_000);
        else delete target.manualBlockedUntil;
      }, "Blocage manuel mis à jour.");
    });
}

function showAnswerZone(gameId, playerId, zone) {
  const game = find("games", gameId);
  const player = game?.players.find(item => item.id === playerId);
  if (!player || gameStatus(game) !== "active" || !canUseZone(player, zone)) return;
  const title = zones[zone].title + " · " + h(player.name);
  const codes = game.zones[zone] ?? [];
  const solved = game.solvedQuestions?.[playerId] ?? [];
  const questions = game.questions.filter(question => codes.includes(question.code))
    .sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }));

  function commit(code, correct, targetId) {
    return save(next => recordAnswer(next.games.find(item => item.id === gameId), playerId, zone, code, correct, targetId),
      correct ? "Bonne réponse enregistrée." : "Mauvaise réponse enregistrée.");
  }

  function showTargets(question) {
    const current = find("games", gameId);
    const targets = current?.players.filter(target => canBeAttacked(target, playerId, current)) ?? [];
    const options = studentOrder(targets.map(target => target.name)).map(index =>
      '<option value="' + h(targets[index].id) + '">' + h(targets[index].name) + '</option>').join("");
    const body = options
      ? '<label>Élève attaqué<select name="target" required><option value="">Choisir…</option>' + options + '</select></label>'
      : "<p>Aucun autre élève ne peut être attaqué pour le moment.</p>";
    showDialog(title, body, "Confirmer l’attaque", fields => commit(question.code, true, fields.get("target")), options ? undefined : "");
    (dialog.querySelector("select") ?? dialog.querySelector("[data-close]")).focus();
  }

  function showVerdict(question) {
    const actions = '<button class="btn verdict wrong-answer" type="submit" value="wrong" aria-label="Mauvaise réponse" title="Mauvaise réponse">' + icon("close") + '</button>' +
      '<button class="btn verdict correct-answer" type="submit" value="correct" aria-label="Bonne réponse" title="Bonne réponse">' + icon("check") + '</button>';
    showDialog(title, '<button class="btn quiet answer-back" type="button">← Questions</button>' +
      '<div class="answer-detail"><strong class="answer-code">' + h(question.code) + '</strong><p>' + h(question.prompt) +
      '</p><p><strong>Réponse attendue</strong> ' + h(question.answer) + '</p></div>', "", (_, submitter) => {
        if (submitter?.value === "wrong") return commit(question.code, false);
        if (submitter?.value !== "correct") return false;
        if (zone !== 0) return commit(question.code, true);
        const current = find("games", gameId);
        const attacker = current?.players.find(item => item.id === playerId);
        if (!attacker || gameStatus(current) !== "active" || !canUseZone(attacker, zone)) {
          throw new Error("Cette action n’est plus disponible pour cet élève.");
        }
        const now = Date.now();
        const group = answerGroups(current.players).get(playerId);
        const restriction = answerRestriction(attacker, current, group, now);
        if (restriction) throw new Error(restrictionMessages[restriction.reason]);
        showTargets(question);
        return false;
      }, actions);
    dialog.querySelector(".answer-back").onclick = () => showAnswerZone(gameId, playerId, zone);
    dialog.querySelector(".answer-back").focus();
  }

  const choices = questions.map(question =>
    '<button type="submit" class="answer-question" value="' + h(question.code) + '"' +
    (solved.includes(question.code) ? ' disabled' : '') + '><strong class="answer-code">' + h(question.code) + '</strong><span>' +
    h(question.answer) + '</span>' + (solved.includes(question.code) ? '<small>' + icon("check") + ' Déjà réussie</small>' : '') + '</button>').join("");
  showDialog(title, '<p>Choisissez le code donné par l’élève.</p><div class="answer-questions">' + choices + '</div>', "", (_, submitter) => {
    const question = questions.find(question => question.code === submitter?.value);
    if (question && !solved.includes(question.code)) showVerdict(question);
    return false;
  }, "");
  (dialog.querySelector(".answer-question:enabled") ?? dialog.querySelector("[data-close]")).focus();
}

function showRules(game) {
  const minutes = game.hideMinutes ?? defaultHideMinutes;
  const duration = new Intl.NumberFormat("fr-FR").format(minutes) + (minutes > 1 ? " minutes" : " minute");
  const rules = [
    ["bolt", "Après validation de ta réponse, fais perdre un cœur à un autre élève encore en jeu qui n’est pas caché."],
    ["hidden", "Reste caché pendant " + duration + " de jeu. Le décompte s’arrête quand la partie est en pause."],
    ["heart", "Récupère un cœur, avec un maximum de trois."],
    ["plus", "Si tu es éliminé, utilise la zone Ressusciter. Le professeur valide ton retour avec un cœur."],
  ];
  dialog.innerHTML = '<div class="rules-dialog"><div class="rules-cover"><span class="brand-mark">' + icon("bolt") +
    '</span><div><h2 id="dialog-title">Règles du jeu</h2><p>' + h(game.name) +
    '</p></div><button class="icon-button" type="button" aria-label="Fermer">' + icon("close") + '</button></div>' +
    '<div class="rules-body"><p>Tu commences avec trois cœurs. Choisis une action sur ta fiche, réponds à une question et donne son code au professeur.</p>' +
    '<section class="rules-turns"><h3>Tours de parole</h3><p>' + (game.progressiveStart === false
      ? "Tout le monde peut répondre dès le départ."
      : "La première minute est réservée à la lecture. Une moitié de la classe répond pendant deux minutes, puis l’autre pendant deux minutes. Ensuite, tout le monde peut répondre. La croix rouge indique quand attendre.") + '</p>' +
    '<p>Une bonne réponse est suivie d’un temps de repos indiqué au tableau. Une mauvaise réponse peut déclencher un blocage. Une question réussie ne peut être utilisée qu’une fois par élève.</p></section>' +
    '<div class="rules-grid">' + rules.map(([symbol, text], index) => game.zones[index]?.length ? '<section style="--rule-color:' + zones[index].color +
      '"><h3>' + icon(symbol) + h(zones[index].title) + '</h3><p>' + h(text) + '</p></section>' : "").join("") +
    '</div></div></div>';
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.showModal();
}

document.addEventListener("click", event => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  const { action, id } = control.dataset;
  if (action === "toggle-sound") {
    toggleSound();
    return;
  }
  if (writeInProgress) return;
  if (action === "signin") {
    control.disabled = true;
    firebase.signIn().catch(error => {
      const hints = {
        "auth/popup-blocked": "Autorisez les fenêtres pop-up pour ce site, puis réessayez.",
        "auth/unauthorized-domain": "Le domaine de ce site doit être autorisé dans Firebase Authentication.",
      };
      if (error.code !== "auth/popup-closed-by-user") toast(hints[error.code] || "La connexion Google a échoué. Réessayez.", true);
    }).finally(() => { control.disabled = false; });
  }
  if (action === "signout") firebase.signOut().catch(() => toast("La déconnexion a échoué.", true));
  if (action === "edit-classes") editClass(id);
  if (action === "edit-banks") editBank(id);
  if (action === "edit-games") editGame(id);
  if (action.startsWith("delete-")) remove(action.slice(7), id);
  if (action === "add-question" || action === "remove-question") {
    questionDraft = readQuestions();
    if (action === "add-question") questionDraft.push(newQuestion());
    else questionDraft = questionDraft.filter(question => question.draftId !== id);
    updateQuestionFields();
    if (action === "add-question") dialog.querySelector(".question:last-child textarea").focus();
  }
  if (action === "pdf" || action === "answers" || action === "assessment") {
    try {
      const game = find("games", id);
      if (action === "assessment") downloadAssessment(game);
      else downloadPdf(game, action === "answers");
    }
    catch (error) { toast(error.message || "Le PDF n’a pas pu être généré.", true); }
  }
  if (action === "rules") showRules(find("games", id));
  if (action.startsWith("status-")) statusChange(id, action.slice(7));
  if (action === "restart") showDialog("Recommencer la partie",
    "<p>Chaque élève repart avec trois cœurs. Les réponses, les pénalités et les décomptes sont réinitialisés. Téléchargez le bilan de cette manche avant de recommencer si vous souhaitez le conserver.</p>",
    "Recommencer", () => save(next => restartGame(next.games.find(game => game.id === id)), "La partie a recommencé."));
  if (action === "finish") showDialog("Terminer la partie", "<p>L’état final des élèves sera conservé.</p>", "Terminer", () => statusChange(id, "finished"));
  if (action === "answer-zone") showAnswerZone(route().id, id, Number(control.dataset.zone));
  if (action === "wrong") penalizeOffTurn(id);
  if (action === "toggle-penalty") togglePenalty(id);
  if (action === "manual-block") editManualBlock(id);
  if (action === "live-settings") editLiveGame(id);
});

function showLogin(message, control = "") {
  app.innerHTML = '<main class="shell welcome"><section class="hero welcome-hero"><div class="hero-copy"><h1>Battle Royale</h1>' +
    '<p class="hero-tagline">' + subtitle + '</p><p>' + h(message) + '</p>' + control +
    '</div><div class="hero-picture"><img src="./arene-trophee.webp" width="1440" height="810" alt=""></div></section></main>';
}

function signIn() {
  scheduleGameClock(null);
  updateGameAudio(null, null);
  const returnTo = encodeURIComponent(location.pathname + location.search + location.hash);
  const control = firebase ? button("Se connecter avec Google", "signin", "", "primary") :
    '<a class="btn primary" target="_top" href="/signin-with-chatgpt?return_to=' + returnTo + '">Se connecter avec ChatGPT</a>';
  showLogin("Connectez-vous pour retrouver votre espace professeur.", control);
}

function unavailable(message) {
  showLogin(message);
}

const gameAudio = createArenaAudio();
let audioGameId = null;
let loadingAudio = false;

function updateGameAudio(gameId, phase) {
  if (gameId !== audioGameId) {
    gameAudio.disable();
    gameAudio.update(null);
    audioGameId = gameId;
  }
  gameAudio.update(phase);
}

function updateSoundButton() {
  const control = app.querySelector('[data-action="toggle-sound"]');
  if (!control) return;
  const enabled = gameAudio.enabled;
  const label = loadingAudio ? "Chargement du son…" : enabled ? "Couper le son" : "Activer le son";
  control.title = label;
  control.setAttribute("aria-label", label);
  control.disabled = loadingAudio;
  control.innerHTML = icon(enabled ? "sound" : "sound-off") + '<span>' + label + '</span>';
}

async function toggleSound() {
  if (loadingAudio) return;
  if (gameAudio.enabled) {
    gameAudio.disable();
    updateSoundButton();
    return;
  }
  loadingAudio = true;
  updateSoundButton();
  try {
    await gameAudio.enable();
  } catch {
    toast("Le son n’a pas pu démarrer. Réessayez.", true);
  } finally {
    loadingAudio = false;
    updateSoundButton();
  }
}

let projectionText = "";
let projectionData = null;
function scheduleGameClock(game, redraw, now = Date.now()) {
  clearTimeout(gameTimer);
  if (!game || gameStatus(game, now) !== "active") return;
  const deadlines = [gameDeadline(game), answerTurn(game, now).endsAt];
  for (const player of game.players) {
    if (isPlayerHidden(player, game, now)) deadlines.push(player.hiddenUntil);
    if (isParticipating(player)) deadlines.push(playerBlockEnd(player), player.restUntil);
  }
  const active = deadlines.filter(deadline => deadline > now);
  if (!active.length) return;
  const nextSecond = Math.min(...active.map(deadline => (deadline - now) % 1000 || 1000));
  gameTimer = setTimeout(() => {
    const time = Date.now();
    if (active.some(deadline => time >= deadline)) {
      redraw();
    } else {
      for (const clock of app.querySelectorAll("[data-countdown-until]")) {
        clock.textContent = countdownText(Number(clock.dataset.countdownUntil), time);
      }
      scheduleGameClock(game, redraw);
    }
  }, Math.max(0, now + nextSecond - Date.now()) + 10);
}

function fitProjection() {
  const arena = document.querySelector(".projection-arena");
  if (!arena || !projectionData) return;
  const names = projectionData.players.filter(isParticipating).map(player => player.name);
  const clock = arena.querySelector(".match-clock");
  const width = arena.clientWidth;
  const height = arena.clientHeight;
  // The drawing is centered with background-size: cover.
  const scale = Math.max(width / 1800, height / 1014);
  const trophyTop = height / 2 - 84 * scale;
  const trophyBase = height / 2 + 8 * scale;
  const clockTop = trophyBase + Math.min(9, Math.max(5, height * .012));
  clock.style.top = clockTop + "px";
  const bottom = clockTop + clock.offsetHeight;
  const center = { y: (trophyTop + bottom) / 2, width: Math.max(100 * scale, clock.offsetWidth), height: bottom - trophyTop };
  const layout = arenaLayout(width, height, names, projectionId, center);
  if (!layout.spots.length) return;
  arena.style.setProperty("--player-font", layout.fontSize + "px");
  arena.style.setProperty("--player-width", layout.tokenWidth + "px");
  for (const [index, player] of [...arena.querySelectorAll(".project-player")].entries()) {
    const spot = layout.spots[index];
    player.style.setProperty("--position-x", spot.x + "px");
    player.style.setProperty("--position-y", spot.y + "px");
  }
}

function projectionMarker(label, symbol, css, until, time) {
  return '<span class="project-condition ' + css + '"><span class="condition-icon" role="img" aria-label="' + label + '">' +
    symbol + '</span>' + countdown(until, time) + '</span>';
}

function projectionPlayer(player, avatar, gameStatus, time) {
  const concealed = player.hidden;
  const eliminated = player.health === 0;
  const stateClass = eliminated ? " eliminated" : gameStatus === "finished" ? " survivor" : concealed ? " concealed" : "";
  return '<article class="project-player' + stateClass + '" data-tone="' + h(avatar.tone) + '">' +
    '<div class="project-name">' + h(player.name) + '</div><div class="project-avatar">' + avatarIcon(avatar) +
    (concealed ? projectionMarker("Caché", icon("hidden"), "conceal-icon", player.hiddenUntil, time) : "") +
    (player.restriction ? projectionMarker(restrictionLabels[player.restriction.reason],
      player.restriction.reason === "resting" ? restSymbol : icon("close"),
      player.restriction.reason === "resting" ? "rest-icon" : "blocked-icon", player.restriction.until, time) : "") +
    (eliminated && gameStatus !== "finished" ? '<span class="resurrection-ribbon">Tente de<br>ressusciter</span>' : '') +
    hearts(player) + '</div></article>';
}

function renderProjection({ status, data }, fresh = true) {
  if (status === 401) {
    signIn();
    return;
  }
  if (status === 404) {
    scheduleGameClock(null);
    updateGameAudio(null, null);
    projectionText = "";
    app.innerHTML = '<main class="login"><h1>Partie introuvable</h1><a class="btn outline" href="./#games">Revenir aux parties</a></main>';
    return;
  }
  if (status !== 200) {
    projectionOffline();
    return;
  }
  const offline = !fresh && app.querySelector(".projection-offline")?.hidden === false;
  const now = Date.now();
  const time = gameTime(data, now);
  const phase = gameStatus(data, now);
  updateGameAudio(projectionId, phase);
  const turn = answerTurn(data, now);
  const groups = turn.endsAt ? answerGroups(data.players) : new Map();
  const displayedPlayers = data.players.map(player =>
    ({ ...player, hidden: phase !== "finished" && isPlayerHidden(player, data, now), restriction: answerRestriction(player, data, groups.get(player.id), now) }));
  const fingerprint = JSON.stringify({ ...data, players: displayedPlayers, phase, turn: turn.key });
  if (fingerprint !== projectionText) {
    projectionText = fingerprint;
    projectionData = data;
    document.title = data.title + " · Projection";
    const present = data.players.filter(isParticipating);
    const inPlay = present.filter(player => player.health > 0).length;
    const avatars = playerAvatars(data.players.length, projectionId);
    app.innerHTML = '<main class="projection"><header class="projection-heading"><div class="projection-title"><span class="brand-mark">' + icon("bolt") +
      '</span><h1>' + h(data.title) + '</h1></div>' +
      '<div class="projection-objective"><span>Objectif</span><strong>Survivre jusqu’à la fin</strong></div>' +
      '<div class="projection-status"><span>' + inPlay + " / " + present.length + " en jeu</span>" +
      button("", "toggle-sound", "", "subtle sound-btn") + button("Plein écran", "fullscreen", "", "subtle screen-btn", "full") +
      '</div></header><div class="projection-arena">' + matchClock(data, phase, time) +
      displayedPlayers.map((player, index) => isParticipating(player) ? projectionPlayer(player, player.avatar || avatars[index], phase, time) : "").join("") +
      '</div><p class="projection-offline" hidden>Connexion interrompue. Reconnexion en cours…</p></main>';
    updateSoundButton();
    fitProjection();
  }
  scheduleGameClock(data, () => renderProjection({ status: 200, data }, false), now);
  app.querySelector(".projection-offline").hidden = !offline;
}

function projectionOffline() {
  const offline = app.querySelector(".projection-offline");
  if (offline) offline.hidden = false;
  else app.innerHTML = '<p class="loading">Connexion à la partie…</p>';
}

async function project() {
  try {
    const result = await request("/api/projection/" + encodeURIComponent(projectionId || ""));
    renderProjection(result);
    if (result.status === 401 || result.status === 404) return;
  } catch { projectionOffline(); }
  setTimeout(project, 2000);
}

async function refreshWorkspace(initial = false) {
  if (writeInProgress || (!initial && document.visibilityState === "hidden")) return;
  const startRevision = revision;
  const session = activeSession;
  try {
    const { status, data } = await request("/api/state");
    if (session !== activeSession) return;
    if (status === 401) {
      signIn();
      return;
    }
    if (status !== 200) throw new Error(data.message);
    if (!writeInProgress && revision === startRevision && (initial || data.revision > revision || !app.querySelector(".topbar"))) {
      ({ revision, state } = data);
      render();
    }
  } catch {
    if (initial && session === activeSession) app.innerHTML = '<main class="login"><h1>Connexion interrompue</h1><p>Votre espace n’a pas pu être chargé.</p><button class="btn primary" type="button" data-action="reload">Réessayer</button></main>';
  }
}

async function connectionMode() {
  const response = await fetch("./firebase-config.json", { cache: "no-cache" });
  if (response.status === 404 && !location.hostname.endsWith(".github.io")) return "sites";
  if (!response.ok) throw new Error("La configuration du site ne répond pas.");
  const { config } = await response.json();
  if (!config) return "pending";
  const { connectFirebase } = await import("./firebase.js");
  firebase = await connectFirebase(config);
  return "firebase";
}

if (isProjection) {
  window.addEventListener("resize", fitProjection);
  document.addEventListener("click", async event => {
    if (!event.target.closest('[data-action="fullscreen"]')) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    } catch { toast("Le plein écran est indisponible sur ce navigateur.", true); }
  });
} else {
  window.addEventListener("hashchange", event => {
    if (!app.querySelector(".topbar")) return;
    const previous = new URL(event.oldURL).hash;
    const current = new URL(event.newURL).hash;
    if (previous.startsWith("#games/")) gameViewScroll.set(previous, window.scrollY);
    render();
    window.scrollTo(0, gameViewScroll.get(current) || 0);
  });
  document.addEventListener("click", event => {
    if (event.target.closest('[data-action="reload"]')) location.reload();
  });
}

try {
  const mode = await connectionMode();
  if (mode === "pending") {
    unavailable("La connexion Google et la sauvegarde sont en attente de configuration.");
  } else if (mode === "firebase") {
    firebase.onAuth(user => {
      unsubscribe();
      activeSession++;
      scheduleGameClock(null);
      updateGameAudio(null, null);
      if (dialog.open) dialog.close();
      state = storage;
      revision = 0;
      projectionText = "";
      projectionData = null;
      if (!user) {
        signIn();
      } else if (isProjection) {
        if (!/^[0-9a-f-]{36}$/.test(projectionId || "")) renderProjection({ status: 404 });
        else unsubscribe = firebase.watchProjection(projectionId, renderProjection, projectionOffline);
      } else {
        const session = activeSession;
        refreshWorkspace(true).then(() => {
          if (session === activeSession) {
            unsubscribe = firebase.watchWorkspace(() => refreshWorkspace(), () => toast("Synchronisation indisponible.", true));
          }
        });
      }
    });
    if (!isProjection) document.addEventListener("visibilitychange", () => refreshWorkspace());
  } else if (isProjection) {
    project();
  } else {
    await refreshWorkspace(true);
    setInterval(() => refreshWorkspace(), 5000);
    document.addEventListener("visibilitychange", () => refreshWorkspace());
  }
} catch {
  unavailable("Le service de connexion ne répond pas. Rechargez la page dans un instant.");
}
