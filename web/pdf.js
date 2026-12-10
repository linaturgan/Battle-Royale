import { levels, questionSections } from "./domain.js";

const pageWidth = 595;
const pageHeight = 842;
const scale = 2;
const margin = 44;
const ink = "#162238";
const muted = "#4d5a70";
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

function chooseSheetLayout(ctx, game) {
  const entries = questionSections(game).flatMap(section => section.questions.map(question => ({ section, question })));
  const inset = 30;
  const gutter = 18;
  const top = 118;
  const sectionHeight = 28;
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
        cumulative.push(cumulative.at(-1) + row.height + (row.section === rows[index - 1]?.section ? 0 : sectionHeight));
      }
      if (cumulative.at(-1) > 2 * (height - top - 48)) continue;
      function balance(boundariesOnly) {
        let best;
        for (let index = 1; index <= rows.length; index++) {
          const inside = rows[index - 1]?.section === rows[index]?.section;
          if (boundariesOnly && inside) continue;
          const rightHeight = cumulative.at(-1) - cumulative[index] + (inside ? sectionHeight : 0);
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
    for (const [rowIndex, row] of column.entries()) {
      const { section, question, lines } = row;
      if (column[rowIndex - 1]?.section !== section) {
        const continued = rowIndex === 0 && columns[index - 1]?.at(-1)?.section === section;
        ctx.fillStyle = section.tint;
        ctx.fillRect(x, y, columnWidth, 22);
        ctx.fillStyle = section.color;
        ctx.fillRect(x, y, 3, 22);
        write(section.title + (continued ? " (suite)" : ""), x + 9, y + 15, 12, section.color, true);
        y += sectionHeight;
      }
      const baseline = y + size + 1;
      write(question.code, x + 4, baseline, 9, section.color, true, codeWidth - 10);
      write(levels[question.level], x + 4, baseline + 10, 8, muted);
      lines.forEach((line, i) => write(line, x + codeWidth, baseline + i * lineHeight, size));
      y += row.height;
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(x, y - 2, columnWidth, .6);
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

  function heading(title, color) {
    ctx.fillStyle = "#eef1f6";
    ctx.fillRect(margin, y, width, 27);
    ctx.fillStyle = color;
    ctx.fillRect(margin, y, 4, 27);
    write(title, margin + 12, y + 18, 12, color, true);
    y += 32;
  }

  startPage();
  for (const section of questionSections(game)) {
    if (y + 61 > 770) {
      save();
      startPage();
    }
    heading(section.title, section.color);
    for (const question of [...section.questions].sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }))) {
      ctx.font = "12px Arial, sans-serif";
      const lines = wrap(ctx, question.answer, width - textStart - 4);
      let offset = 0;
      while (offset < lines.length) {
        if (y + 37 > 770 || (offset === 0 && y + lines.length * 16 + 17 > 770 && lines.length < 34)) {
          save();
          startPage();
          heading(section.title + " (suite)", section.color);
        }
        const count = Math.min(lines.length - offset, Math.floor((770 - y - 15) / 16));
        write(question.code, margin + 7, y + 15, 10, section.color, true, textStart - 14);
        for (let i = 0; i < count; i++) write(lines[offset + i], margin + textStart, y + 15 + i * 16, 12);
        offset += count;
        y += Math.max(38, count * 16 + 13);
        ctx.fillStyle = "#e3e7ed";
        ctx.fillRect(margin, y - 4, width, 0.6);
      }
    }
    y += 10;
  }
  save();
  return imagePdf(pages);
}

export function makePdf(game, answers = false) {
  return answers ? correctionSheet(game) : pupilSheet(game);
}

export function downloadPdf(game, answers) {
  const url = URL.createObjectURL(makePdf(game, answers));
  const link = document.createElement("a");
  link.href = url;
  link.download = (answers ? "Corrigé - " : "Fiche de jeu - ") + game.name.replace(/[\\/:*?"<>|]+/g, " ") + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
