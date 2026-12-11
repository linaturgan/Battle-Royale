import { seededRandom } from "./domain.js";

function overlapsObjective(x, y, tokenWidth, tokenHeight, width, height, objective) {
  return Math.abs(x - width / 2) < (objective.width + tokenWidth) / 2 + 5 &&
    Math.abs(y - height / 2) < (objective.height + tokenHeight) / 2 + 5;
}

export function arenaLayout(width, height, names, gameId, timed = false) {
  const objective = {
    width: Math.min(timed ? 240 : 212, width * .42),
    height: Math.min(timed ? 152 : 124, height * .43),
  };
  if (!names.length || !width || !height) return { objective, spots: [] };
  const inset = Math.min(16, width * .035, height * .035);
  const usableWidth = width - 2 * inset;
  const usableHeight = height - 2 * inset;
  const longest = names.reduce((length, name) => Math.max(length, Math.min(38, name.length)), 0);
  const nameWidth = Math.max(5.3, longest * .33);
  const objectiveShare = objective.width * objective.height / (usableWidth * usableHeight);
  const maxColumns = Math.min(names.length + 4, Math.ceil(Math.sqrt(names.length + 6) * 3));
  let best;

  for (let columns = 1; columns <= maxColumns; columns++) {
    const minRows = Math.ceil((names.length + 1) / columns);
    const maxRows = Math.ceil((names.length + 2) / ((1 - objectiveShare) * columns)) + 5;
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
          if (!overlapsObjective(x, y, tokenWidth, tokenHeight, width, height, objective)) slots.push({ x, y });
        }
      }
      if (slots.length < names.length || (best && fontSize === best.fontSize && slots.length >= best.slots.length)) continue;
      best = { fontSize, tokenWidth, tokenHeight, slots, cellWidth, cellHeight };
    }
  }
  if (!best) return { objective, spots: [] };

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
    return overlapsObjective(x, y, best.tokenWidth, best.tokenHeight, width, height, objective) ? slot : { x, y };
  });
  return { objective, spots, fontSize: best.fontSize, tokenWidth: best.tokenWidth };
}
