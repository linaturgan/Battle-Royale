import { gameStatus, levels, questionSections, studentOrder } from "./domain.js";

const pageWidth = 595;
const pageHeight = 842;
const scale = 2;
const margin = 44;
const ink = "#162238";
const muted = "#4d5a70";
const sectionGap = 8;
const encoder = new TextEncoder();
const encode = value => encoder.encode(value);

function imagePdf(pages, width = pageWidth, height = pageHeight) {
  const chunks = [];
  const offsets = [0];
  let length = 0;
  function add(data) {
    const bytes = typeof data === "string" ? encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  }
  function object(content, stream) {
    offsets.push(length);
    add(offsets.length - 1 + " 0 obj\n" + content);
    if (stream) {
      add("\nstream\n");
      add(stream);
      add("\nendstream");
    }
    add("\nendobj\n");
  }
  add("%PDF-1.4\n%âãÏÓ\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  const kids = pages.map((_, index) => (3 + index * 3) + " 0 R");
  object("<< /Type /Pages /Count " + pages.length + " /Kids [" + kids.join(" ") + "] >>");
  for (const [index, jpg] of pages.entries()) {
    const id = 3 + index * 3;
    object("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Resources << /XObject << /Fiche " + (id + 2) + " 0 R >> >> /Contents " + (id + 1) + " 0 R >>");
    const content = encode("q " + width + " 0 0 " + height + " 0 0 cm /Fiche Do Q");
    object("<< /Length " + content.length + " >>", content);
    object("<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Width " + width * scale + " /Height " + height * scale + " /Length " + jpg.length + " >>", jpg);
  }
  const xref = length;
  add("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1)) add(String(offset).padStart(10, "0") + " 00000 n \n");
  add("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(chunks, { type: "application/pdf" });
}

function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const proposed = line ? line + " " + word : word;
      if (ctx.measureText(proposed).width <= width) {
        line = proposed;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const letter of word) {
        if (ctx.measureText(line + letter).width > width) {
          lines.push(line);
          line = "";
        }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

function jpegBytes(canvas) {
  const jpeg = canvas.toDataURL("image/jpeg", 0.94).split(",")[1];
  return Uint8Array.from(atob(jpeg), character => character.charCodeAt(0));
}

function writer(ctx) {
  return (text, x, top, size, color = ink, bold = false, maxWidth) => {
    ctx.font = (bold ? "700 " : "") + size + "px Arial, sans-serif";
    ctx.fillStyle = color;
    ctx.fillText(text, x, top, maxWidth);
  };
}

function drawSectionHeading(ctx, write, section, x, y, width, continued) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, 22, [8, 8, 0, 0]);
  ctx.fillStyle = section.tint;
  ctx.fill();
  write(section.title + (continued ? " (suite)" : ""), x + 10, y + 15, 12, section.color, true);
}

function drawSectionBorder(ctx, section, x, top, width, bottom) {
  ctx.beginPath();
  ctx.roundRect(x, top, width, bottom - top, 8);
  ctx.strokeStyle = section.color + "b8";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawRowDivider(ctx, x, y, width) {
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(x + 7, y, width - 14, .6);
}

function chooseSheetLayout(ctx, game) {
  const entries = questionSections(game).flatMap(section => section.questions.map(question => ({ section, question })));
  const inset = 30;
  const gutter = 18;
  const top = 118;
  const sectionHeight = 28;
  const sectionOverhead = sectionHeight + sectionGap;
  for (const [width, height, sizes] of [
    [pageWidth, pageHeight, [11, 10.5, 10, 9.5]],
    [842, 1191, [12, 11, 10, 9.5]],
    [1191, 842, [12, 11, 10, 9.5]],
  ]) {
    const columnWidth = (width - 2 * inset - gutter) / 2;
    const codeWidth = width === pageWidth ? 67 : 84;
    for (const size of sizes) {
      ctx.font = size + "px Arial, sans-serif";
      const lineHeight = size * 1.2;
      const rows = entries.map(({ section, question }) => {
        const lines = wrap(ctx, question.prompt, columnWidth - codeWidth - 8);
        return { section, question, lines, height: Math.max(26, lines.length * lineHeight + 7) };
      });
      // Try section boundaries first, then split a long section across columns if needed.
      const cumulative = [0];
      for (const [index, row] of rows.entries()) {
        cumulative.push(cumulative.at(-1) + row.height + (row.section === rows[index - 1]?.section ? 0 : sectionOverhead));
      }
      if (cumulative.at(-1) > 2 * (height - top - 48)) continue;
      function balance(boundariesOnly) {
        let best;
        for (let index = 1; index <= rows.length; index++) {
          const inside = rows[index - 1]?.section === rows[index]?.section;
          if (boundariesOnly && inside) continue;
          const rightHeight = cumulative.at(-1) - cumulative[index] + (inside ? sectionOverhead : 0);
          const tallest = Math.max(cumulative[index], rightHeight);
          if (tallest <= height - top - 48 && (!best || tallest < best.tallest)) best = { index, tallest };
        }
        return best;
      }
      const plan = balance(true) || balance(false);
      if (plan) return {
        columns: [rows.slice(0, plan.index), rows.slice(plan.index)],
        width, height, inset, gutter, top, sectionHeight, columnWidth, codeWidth, size, lineHeight,
      };
    }
  }
  throw new Error("La fiche ne tient pas lisiblement sur une page, même en A3. Réduisez le nombre de questions ou raccourcissez les énoncés.");
}

export function checkPupilSheet(game) {
  const ctx = document.createElement("canvas").getContext("2d");
  chooseSheetLayout(ctx, game);
}

function pupilSheet(game) {
  const canvas = document.createElement("canvas");
  const plan = chooseSheetLayout(canvas.getContext("2d"), game);
  const { width, height, inset, gutter, top, sectionHeight, columnWidth, codeWidth, size, lineHeight, columns } = plan;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.scale(scale, scale);
  const write = writer(ctx);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#1f2940";
  ctx.fillRect(inset, 26, width - inset * 2, 72);
  ctx.fillStyle = "#f3a75d";
  ctx.fillRect(inset, 26, 4, 72);
  write("BATTLE ROYALE   /   FICHE DE JEU", inset + 15, 44, 9.5, "#ffc28c", true);
  write(game.name, inset + 15, 68, 20, "#fff", true, width - inset * 2 - 30);
  write("Choisis une action, réponds à une question et donne son code au professeur.",
    inset + 15, 87, 10, "#e1e9fa", false, width - inset * 2 - 30);

  for (const [index, column] of columns.entries()) {
    const x = inset + index * (columnWidth + gutter);
    let y = top;
    let frameTop = y;
    for (const [rowIndex, row] of column.entries()) {
      const { section, question, lines } = row;
      if (column[rowIndex - 1]?.section !== section) {
        const continued = rowIndex === 0 && columns[index - 1]?.at(-1)?.section === section;
        frameTop = y;
        drawSectionHeading(ctx, write, section, x, y, columnWidth, continued);
        y += sectionHeight;
      }
      const baseline = y + size + 1;
      write(question.code, x + 8, baseline, 9, section.color, true, codeWidth - 12);
      write(levels[question.level], x + 8, baseline + 10, 8, muted);
      lines.forEach((line, i) => write(line, x + codeWidth, baseline + i * lineHeight, size));
      y += row.height;
      if (column[rowIndex + 1]?.section === section) drawRowDivider(ctx, x, y - 1, columnWidth);
      else {
        drawSectionBorder(ctx, section, x, frameTop, columnWidth, y);
        y += sectionGap;
      }
    }
  }
  ctx.fillStyle = "#d8dfe8";
  ctx.fillRect(inset, height - 31, width - inset * 2, 1);
  write("Battle Royale  ·  Les maths, c’est la vie !", inset, height - 17, 8.5, muted);
  return imagePdf([jpegBytes(canvas)], width, height);
}

function correctionSheet(game) {
  const canvas = document.createElement("canvas");
  canvas.width = pageWidth * scale;
  canvas.height = pageHeight * scale;
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.scale(scale, scale);
  const pages = [];
  let y = 0;
  const width = pageWidth - 2 * margin;
  ctx.font = "700 10px Arial, sans-serif";
  const longestCode = game.questions.reduce((longest, question) => Math.max(longest, ctx.measureText(question.code).width), 0);
  const textStart = Math.max(91, Math.min(width * .4, longestCode + 18));

  const write = writer(ctx);

  function save() {
    ctx.fillStyle = "#d8dfe8";
    ctx.fillRect(margin, 789, width, 1);
    write("Battle Royale  /  Corrigé professeur", margin, 808, 10, muted);
    write(String(pages.length + 1), pageWidth - margin - 14, 808, 10, muted);
    pages.push(jpegBytes(canvas));
  }

  function startPage() {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pageWidth, pageHeight);
    write("BATTLE ROYALE  /  PROFESSEUR", margin, 48, 10, "#9d421a", true);
    write("Corrigé des questions", margin, 82, 27, ink, true);
    ctx.font = "12px Arial, sans-serif";
    const title = wrap(ctx, game.name, width).slice(0, 3);
    title.forEach((line, index) => write(line, margin, 106 + index * 15, 12, muted));
    y = 109 + title.length * 15;
  }

  startPage();
  const pageBottom = 770;
  const headingHeight = 28;
  const lineHeight = 16;
  const rowHeight = lines => Math.max(30, lines * lineHeight + 10);
  const freshPageHeight = pageBottom - y - headingHeight;
  for (const section of questionSections(game)) {
    let frameTop = null;
    let continued = false;
    function finishFrame() {
      if (frameTop === null) return;
      drawSectionBorder(ctx, section, margin, frameTop, width, y);
      frameTop = null;
      y += sectionGap;
    }
    for (const question of [...section.questions].sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }))) {
      ctx.font = "12px Arial, sans-serif";
      const lines = wrap(ctx, question.answer, width - textStart - 8);
      let offset = 0;
      while (offset < lines.length) {
        const remaining = lines.length - offset;
        const needed = rowHeight(remaining) <= freshPageHeight ? rowHeight(remaining) : rowHeight(1);
        if (y + (frameTop === null ? headingHeight : 0) + needed > pageBottom) {
          finishFrame();
          save();
          startPage();
        }
        if (frameTop === null) {
          frameTop = y;
          drawSectionHeading(ctx, write, section, margin, y, width, continued);
          continued = true;
          y += headingHeight;
        } else {
          drawRowDivider(ctx, margin, y, width);
        }
        const count = Math.min(remaining, Math.floor((pageBottom - y - 10) / lineHeight));
        write(question.code, margin + 9, y + 15, 10, section.color, true, textStart - 15);
        for (let i = 0; i < count; i++) write(lines[offset + i], margin + textStart, y + 15 + i * lineHeight, 12);
        offset += count;
        y += rowHeight(count);
      }
    }
    finishFrame();
  }
  save();
  return imagePdf(pages);
}

export function makeAssessment(game) {
  if (!game || gameStatus(game) !== "finished") throw new Error("Terminez la partie pour télécharger le bilan.");

  const canvas = document.createElement("canvas");
  canvas.width = pageWidth * scale;
  canvas.height = pageHeight * scale;
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.scale(scale, scale);
  const write = writer(ctx);
  const pages = [];
  const width = pageWidth - 2 * margin;
  const questions = questionSections(game).flatMap(section => section.questions)
    .sort((a, b) => (a.topic || "").localeCompare(b.topic || "", "fr", { numeric: true }) ||
      a.code.localeCompare(b.code, "fr", { numeric: true }));
  const bottom = 755;
  const lineHeight = 15;

  function startPage(player, continued) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pageWidth, pageHeight);
    ctx.fillStyle = "#202b43";
    ctx.fillRect(margin, 36, width, 105);
    ctx.fillStyle = "#efa560";
    ctx.fillRect(margin, 36, 4, 105);
    write("BATTLE ROYALE   /   BILAN INDIVIDUEL" + (continued ? "   /   SUITE" : ""), margin + 16, 57, 10, "#ffd2a2", true);
    write(player.name, margin + 16, 93, 28, "#fff", true, width - 32);
    write(game.className + "  ·  " + game.name, margin + 16, 121, 12, "#dce6f6", false, width - 32);
  }

  function storePage() {
    ctx.fillStyle = "#d8dfe8";
    ctx.fillRect(margin, 777, width, 1);
    write("Bilan établi à partir des réponses enregistrées pendant la manche.", margin, 794, 9, muted);
    if (!game.answerTrackingComplete) write("Historique partiel : les anciennes erreurs n’ont pas été enregistrées.", margin, 809, 9, muted);
    write(String(pages.length + 1), pageWidth - margin - 14, 809, 9, muted);
    pages.push(jpegBytes(canvas));
  }

  for (const index of studentOrder(game.players.map(player => player.name))) {
    const player = game.players[index];
    startPage(player, false);
    if (player.absent) {
      write("Élève absent", margin, 180, 17, ink, true);
      write("Aucune observation pour cette manche.", margin, 204, 12, muted);
      storePage();
      continue;
    }

    if (player.departed) write("A quitté la manche avant la fin.", margin, 151, 9, muted);
    const solved = new Set(game.solvedQuestions?.[player.id] ?? []);
    const errors = game.wrongAnswers?.[player.id] ?? {};
    const observed = questions.filter(question => solved.has(question.code) || errors[question.code] > 0);
    const successes = observed.filter(question => solved.has(question.code)).length;
    const metrics = [
      [successes, "Réussies", "#e7f5ee", "#21684f"],
      [observed.length - successes, "À retravailler", "#fceee4", "#9b411f"],
      [questions.length - observed.length, "Sans réponse enregistrée", "#eef2f8", "#3b516f"],
    ];
    const cardWidth = (width - 16) / 3;
    for (const [i, [count, label, tint, color]] of metrics.entries()) {
      const x = margin + i * (cardWidth + 8);
      ctx.beginPath();
      ctx.roundRect(x, 158, cardWidth, 64, 8);
      ctx.fillStyle = tint;
      ctx.fill();
      write(String(count), x + 12, 187, 24, color, true);
      write(label, x + 12, 207, 10, color, true, cardWidth - 24);
    }

    if (!observed.length) {
      write("Aucune réponse enregistrée pour cet élève.", margin, 253, 13, muted);
      storePage();
      continue;
    }
    write("Détail des réponses enregistrées", margin, 255, 17, ink, true);
    let y = 266;
    for (const question of observed) {
      const count = errors[question.code] ?? 0;
      const errorsLabel = count + (count === 1 ? " erreur" : " erreurs");
      const correct = solved.has(question.code);
      const result = correct ? (count ? "Réussie après " + errorsLabel : "Réussie") : "À retravailler · " + errorsLabel;
      const metadata = [question.code, levels[question.level], question.topic].filter(Boolean).join("  ·  ");
      ctx.font = "12px Arial, sans-serif";
      const lines = wrap(ctx, question.prompt, width - 24);
      let offset = 0;
      do {
        if (y + 61 > bottom) {
          storePage();
          startPage(player, true);
          y = 159;
        }
        const shown = lines.slice(offset, offset + Math.floor((bottom - y - 46) / lineHeight));
        const height = 46 + shown.length * lineHeight;
        ctx.fillStyle = correct ? "#f2f8f5" : "#fcf3ed";
        ctx.fillRect(margin, y, width, height);
        write(result + (offset ? " (suite)" : ""), margin + 12, y + 16, 11, correct ? "#21684f" : "#9b411f", true, width - 24);
        write(metadata, margin + 12, y + 33, 10, muted, false, width - 24);
        shown.forEach((line, i) => write(line, margin + 12, y + 48 + i * lineHeight, 12));
        offset += shown.length;
        y += height + 6;
      } while (offset < lines.length);
    }
    storePage();
  }
  return imagePdf(pages);
}

export function makePdf(game, answers = false) {
  return answers ? correctionSheet(game) : pupilSheet(game);
}

export function downloadPdf(game, answers) {
  download(makePdf(game, answers), (answers ? "Corrigé" : "Fiche de jeu"), game.name);
}

export function downloadAssessment(game) {
  download(makeAssessment(game), "Bilan", game.name);
}

function download(pdf, title, name) {
  const url = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = url;
  link.download = title + " - " + name.replace(/[\\/:*?"<>|]+/g, " ") + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
