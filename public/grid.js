// Grid en loopmechaniek voor het speelbord.

// Aantal vakjes (de echte Cluedo heeft 24 x 25).
// walls = vakjes waar je niet op mag, als "x,y". Vul per map in via ?edit=1.
const DEFAULT_GRID = { cols: 24, rows: 25, walls: [] };
export const GRID_CONFIG = {
  normandy: {
    cols: 24,
    rows: 25,
    walls: [
      "0,13",
      "1,13",
      "2,13",
      "4,12",
      "4,11",
      "3,11",
      "2,12",
      "3,12",
      "3,13",
      "2,11",
      "1,11",
      "0,11",
      "0,12",
      "1,12",
      "0,22",
      "0,21",
      "1,21",
      "2,21",
      "3,21",
      "4,21",
      "3,14",
      "4,14",
      "4,13",
      "2,14",
      "1,14",
      "0,14",
      "0,10",
      "1,10",
      "2,10",
      "3,10",
      "4,10",
      "4,3",
      "4,2",
      "4,1",
      "4,0",
      "3,0",
      "1,0",
      "0,0",
      "0,1",
      "0,3",
      "0,2",
      "1,3",
      "3,2",
      "2,3",
      "3,3",
      "2,2",
      "3,1",
      "2,1",
      "2,0",
      "1,1",
      "1,2",
      "9,0",
      "9,1",
      "9,3",
      "9,2",
      "10,3",
      "11,3",
      "12,3",
      "13,3",
      "14,3",
      "14,2",
      "14,1",
      "14,0",
      "13,0",
      "10,0",
      "11,0",
      "12,0",
      "12,2",
      "13,1",
      "12,1",
      "13,2",
      "11,1",
      "10,1",
      "10,2",
      "11,2",
      "9,12",
      "9,11",
      "9,10",
      "10,10",
      "11,10",
      "12,10",
      "13,10",
      "14,10",
      "14,12",
      "14,11",
      "14,13",
      "14,14",
      "13,14",
      "12,14",
      "10,14",
      "11,14",
      "9,14",
      "9,13",
      "10,13",
      "10,12",
      "10,11",
      "11,11",
      "12,11",
      "13,11",
      "13,12",
      "13,13",
      "12,13",
      "12,12",
      "11,12",
      "11,13",
      "9,24",
      "9,23",
      "9,21",
      "9,22",
      "10,21",
      "11,21",
      "12,21",
      "14,21",
      "13,21",
      "14,22",
      "14,23",
      "14,24",
      "13,24",
      "12,24",
      "11,24",
      "10,24",
      "10,23",
      "10,22",
      "11,22",
      "12,22",
      "13,22",
      "13,23",
      "12,23",
      "11,23",
      "4,24",
      "4,23",
      "4,22",
      "3,22",
      "2,22",
      "1,22",
      "1,23",
      "0,24",
      "0,23",
      "2,24",
      "3,24",
      "3,23",
      "2,23",
      "1,24",
      "19,24",
      "19,23",
      "19,22",
      "19,21",
      "20,21",
      "21,21",
      "22,21",
      "23,21",
      "23,22",
      "23,23",
      "23,24",
      "22,24",
      "21,24",
      "20,24",
      "20,23",
      "20,22",
      "21,23",
      "22,23",
      "22,22",
      "21,22",
      "19,16",
      "19,17",
      "20,17",
      "21,17",
      "22,17",
      "23,17",
      "23,16",
      "23,15",
      "23,14",
      "23,13",
      "22,13",
      "21,13",
      "20,13",
      "19,13",
      "19,14",
      "19,15",
      "20,15",
      "20,14",
      "22,14",
      "21,14",
      "22,15",
      "22,16",
      "21,16",
      "21,15",
      "20,16",
      "19,10",
      "19,11",
      "20,11",
      "21,11",
      "22,11",
      "23,11",
      "23,10",
      "23,8",
      "23,7",
      "22,7",
      "21,7",
      "19,7",
      "20,7",
      "19,8",
      "20,9",
      "20,10",
      "21,9",
      "21,8",
      "20,8",
      "19,9",
      "22,10",
      "21,10",
      "22,9",
      "22,8",
      "23,9",
      "23,3",
      "22,3",
      "21,3",
      "20,3",
      "19,3",
      "19,2",
      "19,1",
      "19,0",
      "20,0",
      "22,0",
      "23,0",
      "21,0",
      "21,1",
      "21,2",
      "20,2",
      "20,1",
      "22,1",
      "23,1",
      "23,2",
      "22,2",
    ],
  },
};

export function getGridConfig(mapId) {
  return GRID_CONFIG[mapId] || DEFAULT_GRID;
}

export const cellKey = (x, y) => `${x},${y}`;

// Alle vakjes die je binnen `steps` stappen kunt bereiken (niet schuin).
// Geeft een Map van "x,y" -> aantal stappen.
export function reachableCells(start, steps, { cols, rows }, blocked) {
  const startKey = cellKey(start.x, start.y);
  const dist = new Map([[startKey, 0]]);
  const queue = [start];

  while (queue.length) {
    const { x, y } = queue.shift();
    const d = dist.get(cellKey(x, y));
    if (d >= steps) continue;

    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = cellKey(nx, ny);
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (blocked.has(key) || dist.has(key)) continue;
      dist.set(key, d + 1);
      queue.push({ x: nx, y: ny });
    }
  }

  dist.delete(startKey);
  return dist;
}

// Startplek voor speler nummer `index`, verdeeld langs de randen.
export function startPosition(index, { cols, rows }, blocked) {
  const spots = [
    [0, 0.25],
    [0.3, 0],
    [0.7, 0],
    [1, 0.25],
    [1, 0.75],
    [0.3, 1],
    [0.7, 1],
    [0, 0.75],
  ];
  const [fx, fy] = spots[index % spots.length];
  const wanted = {
    x: Math.round(fx * (cols - 1)),
    y: Math.round(fy * (rows - 1)),
  };

  // Is de plek een muur of bezet, neem dan het dichtstbijzijnde vrije vakje.
  let best = wanted;
  let bestDistance = Infinity;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const distance = Math.abs(x - wanted.x) + Math.abs(y - wanted.y);
      if (!blocked.has(cellKey(x, y)) && distance < bestDistance) {
        best = { x, y };
        bestDistance = distance;
      }
    }
  }
  return best;
}
