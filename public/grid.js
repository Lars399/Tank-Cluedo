// Grid en loopmechaniek voor het speelbord.

// Aantal vakjes (de echte Cluedo heeft 24 x 25).
// walls = vakjes waar je niet op mag, als "x,y". Vul per map in via ?edit=1.
const DEFAULT_GRID = { cols: 24, rows: 25, walls: [] };
export const GRID_CONFIG = {
  normandy: {
    cols: 24,
    rows: 24,
    // Het rode middenblok waar iedereen start: eruit mag, terug erin niet
    startZone: { x1: 10, y1: 10, x2: 13, y2: 13 },
    // area = [x1, y1, x2, y2]. doors = vakjes aan de rand van de kamer.
    // Je mag meer deuren per kamer zetten: [[3, 2], [4, 1]]
    rooms: [
      { id: "room1", name: "Kamer 1", area: [0, 0, 4, 2], doors: [[3, 2]] },
      { id: "room2", name: "Kamer 2", area: [10, 0, 13, 2], doors: [[11, 2]] },
      { id: "room3", name: "Kamer 3", area: [19, 0, 23, 2], doors: [[20, 2]] },
      { id: "room4", name: "Kamer 4", area: [19, 7, 23, 10], doors: [[19, 8]] },
      { id: "room5", name: "Kamer 5", area: [0, 10, 4, 13], doors: [[4, 11]] },
      {
        id: "room6",
        name: "Kamer 6",
        area: [19, 13, 23, 15],
        doors: [[19, 14]],
      },
      { id: "room7", name: "Kamer 7", area: [0, 21, 4, 23], doors: [[3, 21]] },
      {
        id: "room8",
        name: "Kamer 8",
        area: [10, 21, 13, 23],
        doors: [[12, 21]],
      },
      {
        id: "room9",
        name: "Kamer 9",
        area: [19, 21, 23, 23],
        doors: [[20, 21]],
      },
    ],
    walls: [
      "0,0",
      "1,0",
      "2,0",
      "3,0",
      "4,0",
      "10,0",
      "11,0",
      "12,0",
      "13,0",
      "19,0",
      "20,0",
      "21,0",
      "22,0",
      "23,0",
      "0,1",
      "1,1",
      "2,1",
      "3,1",
      "4,1",
      "10,1",
      "11,1",
      "12,1",
      "13,1",
      "19,1",
      "20,1",
      "21,1",
      "22,1",
      "23,1",
      "0,2",
      "1,2",
      "2,2",
      "3,2",
      "4,2",
      "10,2",
      "11,2",
      "12,2",
      "13,2",
      "19,2",
      "20,2",
      "21,2",
      "22,2",
      "23,2",
      "19,7",
      "20,7",
      "21,7",
      "22,7",
      "23,7",
      "19,8",
      "20,8",
      "21,8",
      "22,8",
      "23,8",
      "19,9",
      "20,9",
      "21,9",
      "22,9",
      "23,9",
      "0,10",
      "1,10",
      "2,10",
      "3,10",
      "4,10",
      "19,10",
      "20,10",
      "21,10",
      "22,10",
      "23,10",
      "0,11",
      "1,11",
      "2,11",
      "3,11",
      "4,11",
      "0,12",
      "1,12",
      "2,12",
      "3,12",
      "4,12",
      "0,13",
      "1,13",
      "2,13",
      "3,13",
      "4,13",
      "19,13",
      "20,13",
      "21,13",
      "22,13",
      "23,13",
      "19,14",
      "20,14",
      "21,14",
      "22,14",
      "23,14",
      "19,15",
      "20,15",
      "21,15",
      "22,15",
      "23,15",
      "0,21",
      "1,21",
      "2,21",
      "3,21",
      "4,21",
      "10,21",
      "11,21",
      "12,21",
      "13,21",
      "19,21",
      "20,21",
      "21,21",
      "22,21",
      "23,21",
      "0,22",
      "1,22",
      "2,22",
      "3,22",
      "4,22",
      "10,22",
      "11,22",
      "12,22",
      "13,22",
      "19,22",
      "20,22",
      "21,22",
      "22,22",
      "23,22",
      "0,23",
      "1,23",
      "2,23",
      "3,23",
      "4,23",
      "10,23",
      "11,23",
      "12,23",
      "13,23",
      "19,23",
      "20,23",
      "21,23",
      "22,23",
      "23,23",
    ],
  },
};

function inZone(x, y, zone) {
  return (
    Boolean(zone) &&
    x >= zone.x1 &&
    x <= zone.x2 &&
    y >= zone.y1 &&
    y <= zone.y2
  );
}

export function getGridConfig(mapId) {
  const config = GRID_CONFIG[mapId] || DEFAULT_GRID;
  // De startzone telt niet als muur, ook al staan die vakjes in de lijst
  const walls = config.walls.filter((key) => {
    const [x, y] = key.split(",").map(Number);
    return !inZone(x, y, config.startZone);
  });
  return { ...config, walls };
}

export const cellKey = (x, y) => `${x},${y}`;

// Waar kan deze speler heen met `steps` stappen? Niet schuin.
// Geeft een Map van "x,y" -> { steps, roomId }. roomId is gevuld bij een deur.
export function reachableCells(player, steps, grid, players) {
  const { cols, rows, startZone, walls, rooms = [] } = grid;

  const doors = new Map(); // "x,y" -> kamer-id
  for (const room of rooms) {
    for (const [x, y] of room.doors) doors.set(cellKey(x, y), room.id);
  }

  // Muren en spelers op de gang blokkeren. Spelers in een kamer niet.
  const blocked = new Set(walls);
  for (const other of players) {
    if (
      other.id !== player.id &&
      !other.roomId &&
      !other.eliminated &&
      other.position
    ) {
      blocked.add(cellKey(other.position.x, other.position.y));
    }
  }

  // Vanuit een kamer vertrek je via een van de deuren van die kamer
  const starts = player.roomId
    ? rooms
        .find((r) => r.id === player.roomId)
        .doors.map(([x, y]) => ({ x, y }))
    : [player.position];

  const dist = new Map(starts.map((s) => [cellKey(s.x, s.y), 0]));
  const queue = [...starts];
  const result = new Map();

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
      if (dist.has(key)) continue;

      const roomId = doors.get(key);
      if (roomId) {
        // Een kamer in: daar stopt de zet. Niet terug in dezelfde kamer.
        if (roomId !== player.roomId) {
          dist.set(key, d + 1);
          result.set(key, { steps: d + 1, roomId });
        }
        continue;
      }

      if (blocked.has(key)) continue;
      // Van buiten de startzone mag je er niet meer in
      if (inZone(nx, ny, startZone) && !inZone(x, y, startZone)) continue;

      dist.set(key, d + 1);
      result.set(key, { steps: d + 1, roomId: null });
      queue.push({ x: nx, y: ny });
    }
  }

  return result;
}

// Startplek voor speler nummer `index`, in het middenblok als de map er een heeft.
export function startPosition(index, { cols, rows, startZone }, blocked) {
  const zone = startZone || { x1: 0, y1: 0, x2: cols - 1, y2: rows - 1 };
  const { x1, y1, x2, y2 } = zone;
  const xMid = Math.floor((x1 + x2) / 2);
  const yMid = Math.floor((y1 + y2) / 2);
  const spots = [
    [x1, y1],
    [x2, y2],
    [x2, y1],
    [x1, y2], // hoeken
    [xMid, y1],
    [xMid, y2],
    [x1, yMid],
    [x2, yMid], // zijkanten
  ];
  const [x0, y0] = spots[index % spots.length];

  // Is de plek bezet, neem dan het dichtstbijzijnde vrije vakje.
  let best = { x: x0, y: y0 };
  let bestDistance = Infinity;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const distance = Math.abs(x - x0) + Math.abs(y - y0);
      if (!blocked.has(cellKey(x, y)) && distance < bestDistance) {
        best = { x, y };
        bestDistance = distance;
      }
    }
  }
  return best;
}
