import { seededRandom } from "./domain.js";

function overlapsCenter(x, y, tokenWidth, tokenHeight, width, height, center) {
  return center && Math.abs(x - width / 2) < (center.width + tokenWidth) / 2 + 5 &&
    Math.abs(y - height / 2) < (center.height + tokenHeight) / 2 + 5;
}

export function arenaLayout(width, height, names, gameId, center = null) {
  if (!names.length || !width || !height) return { spots: [] };
  const inset = Math.min(16, width * .035, height * .035);
  const usableWidth = width - 2 * inset;
  const usableHeight = height - 2 * inset;
  const longest = names.reduce((length, name) => Math.max(length, Math.min(38, name.length)), 0);
  const nameWidth = Math.max(5.3, longest * .33);
  const centerShare = center ? Math.min(.8, center.width * center.height / (usableWidth * usableHeight)) : 0;
  const maxColumns = Math.min(names.length + 4, Math.ceil(Math.sqrt(names.length + 6) * 3));
  let best;

  for (let columns = 1; columns <= maxColumns; columns++) {
    const minRows = Math.ceil((names.length + Number(Boolean(center))) / columns);
    const maxRows = Math.ceil((names.length + 2) / ((1 - centerShare) * columns)) + 5;
    for (let rows = minRows; rows <= maxRows; rows++) {
      const cellWidth = usableWidth / columns;
      const cellHeight = usableHeight / rows;
      const fontSize = Math.min(27, cellWidth * .88 / nameWidth, cellHeight * .85 / 6.2);
      if (best && fontSize < best.fontSize) continue;
      const tokenWidth = fontSize * nameWidth;
      const tokenHeight = fontSize * 6.2;
      const slots = [];
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const x = inset + (column + .5) * cellWidth;
          const y = inset + (row + .5) * cellHeight;
          if (!overlapsCenter(x, y, tokenWidth, tokenHeight, width, height, center)) slots.push({ x, y });
        }
      }
      if (slots.length < names.length || (best && fontSize === best.fontSize && slots.length >= best.slots.length)) continue;
      best = { fontSize, tokenWidth, tokenHeight, slots, cellWidth, cellHeight };
    }
  }
  if (!best) return { spots: [] };

  const random = seededRandom(gameId + ":arena");
  const slots = best.slots;
  for (let index = slots.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [slots[index], slots[other]] = [slots[other], slots[index]];
  }
  const jitterX = Math.min(52, (best.cellWidth - best.tokenWidth) / 2 - 1);
  const jitterY = Math.min(45, (best.cellHeight - best.tokenHeight) / 2 - 1);
  const spots = slots.slice(0, names.length).map(slot => {
    const x = slot.x + (random() * 2 - 1) * Math.max(0, jitterX);
    const y = slot.y + (random() * 2 - 1) * Math.max(0, jitterY);
    return overlapsCenter(x, y, best.tokenWidth, best.tokenHeight, width, height, center) ? slot : { x, y };
  });
  return { spots, fontSize: best.fontSize, tokenWidth: best.tokenWidth };
}
