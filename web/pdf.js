import { levels, zones } from "./domain.js";

const pageWidth = 595;
const pageHeight = 842;
const scale = 2;
const margin = 44;
const ink = "#162238";
const muted = "#4d5a70";
const encoder = new TextEncoder();
const encode = value => encoder.encode(value);

function imagePdf(pages) {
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
    object("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Fiche " + (id + 2) + " 0 R >> >> /Contents " + (id + 1) + " 0 R >>");
    const content = encode("q 595 0 0 842 0 0 cm /Fiche Do Q");
    object("<< /Length " + content.length + " >>", content);
    object("<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Width " + pageWidth * scale + " /Height " + pageHeight * scale + " /Length " + jpg.length + " >>", jpg);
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

export function makePdf(game, answers = false) {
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

  function write(text, x, top, size, color = ink, bold = false, maxWidth) {
    ctx.font = (bold ? "700 " : "") + size + "px Arial, sans-serif";
    ctx.fillStyle = color;
    ctx.fillText(text, x, top, maxWidth);
  }

  function save() {
    ctx.fillStyle = "#d8dfe8";
    ctx.fillRect(margin, 789, width, 1);
    write("Battle Royale  /  " + (answers ? "Corrigé professeur" : "Fiche élèves"), margin, 808, 10, muted);
    write(String(pages.length + 1), pageWidth - margin - 14, 808, 10, muted);
    const jpeg = canvas.toDataURL("image/jpeg", 0.94).split(",")[1];
    pages.push(Uint8Array.from(atob(jpeg), character => character.charCodeAt(0)));
  }

  function startPage() {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pageWidth, pageHeight);
    write("BATTLE ROYALE  /  " + (answers ? "PROFESSEUR" : "ÉLÈVES"), margin, 48, 10, "#9d421a", true);
    write(answers ? "Corrigé des questions" : "Fiche de jeu", margin, 82, 27, ink, true);
    ctx.font = "12px Arial, sans-serif";
    const title = wrap(ctx, game.name, width).slice(0, 3);
    title.forEach((line, index) => write(line, margin, 106 + index * 15, 12, muted));
    y = 109 + title.length * 15;
    if (!answers && !pages.length) {
      write("Choisis une action et indique le code de ta question au professeur.", margin, y + 3, 11, muted);
      y += 22;
    }
  }

  function heading(title, color) {
    ctx.fillStyle = "#eef1f6";
    ctx.fillRect(margin, y, width, 27);
    ctx.fillStyle = color;
    ctx.fillRect(margin, y, 4, 27);
    write(title, margin + 12, y + 18, 12, color, true);
    y += 32;
  }

  const byCode = new Map(game.questions.map(question => [question.code, question]));
  const sections = answers
    ? [{ title: "Code question  /  Réponse", color: "#435ca1", questions: [...game.questions].sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true })) }]
    : zones.map((zone, index) => ({ ...zone, questions: game.zones[index].map(code => byCode.get(code)) }));

  startPage();
  for (const section of sections) {
    if (y + 61 > 770) {
      save();
      startPage();
    }
    heading(section.title, section.color);
    for (const question of section.questions) {
      ctx.font = "12px Arial, sans-serif";
      const lines = wrap(ctx, answers ? question.answer : question.prompt, width - textStart - 4);
      let offset = 0;
      while (offset < lines.length) {
        if (y + 37 > 770 || (offset === 0 && y + lines.length * 16 + 17 > 770 && lines.length < 34)) {
          save();
          startPage();
          heading(section.title + " (suite)", section.color);
        }
        const count = Math.min(lines.length - offset, Math.floor((770 - y - 15) / 16));
        write(question.code, margin + 7, y + 15, 10, section.color, true, textStart - 14);
        if (!answers) write(levels[question.level], margin + 7, y + 29, 9, muted);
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

export function downloadPdf(game, answers) {
  const url = URL.createObjectURL(makePdf(game, answers));
  const link = document.createElement("a");
  link.href = url;
  link.download = (answers ? "Corrigé - " : "Fiche de jeu - ") + game.name.replace(/[\\/:*?"<>|]+/g, " ") + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
