import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import {
  MAPS,
  VEHICLES,
  AMMO_TYPES,
  getRoomCardsForMap,
} from "./public/data.js";
import {
  getGridConfig,
  cellKey,
  reachableCells,
  startPosition,
} from "./public/grid.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

const rooms = new Map();
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // Zonder verwarrende I/O

function generateRoomCode() {
  let code = "";
  do {
    code = Array.from(
      { length: 4 },
      () => LETTERS[Math.floor(Math.random() * LETTERS.length)],
    ).join("");
  } while (rooms.has(code));
  return code;
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    selectedMapId: room.selectedMapId || null,
    started: room.started,
    players: Array.from(room.players.values()),
  };
}

function cleanNickname(raw, fallback) {
  const value = String(raw || "")
    .trim()
    .slice(0, 20);
  return value || fallback;
}

function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickOneAndRest(items) {
  const shuffled = shuffle(items);
  const picked = shuffled.pop();
  return { picked, rest: shuffled };
}

// Twee spelers mogen niet dezelfde naam hebben, want op het bord herkennen we ze eraan
function uniqueName(room, wanted, selfId) {
  const taken = new Set(
    [...room.players.values()]
      .filter((p) => p.id !== selfId)
      .map((p) => p.name),
  );
  let name = wanted;
  for (let n = 2; taken.has(name); n++) name = `${wanted.slice(0, 17)} ${n}`;
  return name;
}

// ---------- Spelverloop ----------

// Wat iedereen mag weten (dus geen handkaarten of oplossing)
function gameState(room) {
  const { game } = room;
  return {
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      vehicleId: p.vehicleId || null,
      position: p.position,
      roomId: p.roomId || null,
      canSuggest: Boolean(p.canSuggest),
      eliminated: Boolean(p.eliminated),
      cardCount: game.hands[p.id]?.length || 0,
    })),
    currentTurnId: game.turnOrder[game.currentTurnIndex],
    stepsLeft: game.stepsLeft,
    roomNames: Object.fromEntries(
      (getGridConfig(game.mapId).rooms || []).map((r, i) => [
        r.id,
        game.roomCards[i]?.name || r.name,
      ]),
    ),
    roomCards: game.roomCards.map((c) => ({ id: c.id, name: c.name })),
    notice: game.notice || null,
    // De oplossing gaat pas naar iedereen als het spel voorbij is
    result: game.over
      ? { winner: game.winner, solution: Object.values(game.solution) }
      : null,
    suggestion: game.suggestion && {
      ...game.suggestion,
      waiting: Boolean(game.pending),
    },
    hasRolled: game.hasRolled,
  };
}

function sendGameState(room) {
  io.to(room.code).emit("gameState", gameState(room));
}

// ---------- Verdenkingen ----------

function askToChoose(room) {
  const { asker, chooser, options } = room.game.pending;
  io.to(chooser.id).emit("chooseCard", { asker: asker.name, options });
}

// Eén kaart laten zien: alleen de vrager ziet welke
function showCard(room, card) {
  const { asker, chooser } = room.game.pending;
  asker.lastShown = {
    by: chooser.name,
    card,
    suggestionId: room.game.suggestion.id,
  };
  room.game.pending = null;
  io.to(asker.id).emit("cardShown", asker.lastShown);
  sendGameState(room);
}

function nextTurn(room) {
  const { game } = room;
  const current = room.players.get(game.turnOrder[game.currentTurnIndex]);
  if (current) current.canSuggest = false;
  game.pending = null;
  // Volgende speler die nog meedoet, liefst een die verbonden is
  const count = game.turnOrder.length;
  const after = Array.from(
    { length: count },
    (_, i) => (game.currentTurnIndex + 1 + i) % count,
  );
  const active = after.filter(
    (i) => room.players.get(game.turnOrder[i])?.eliminated === false,
  );
  const next =
    active.find((i) => !room.players.get(game.turnOrder[i]).disconnected) ??
    active[0];
  if (next !== undefined) game.currentTurnIndex = next;
  game.stepsLeft = 0;
  game.hasRolled = false;
}

// Geeft de room terug als deze socket nu aan de beurt is
function roomIfMyTurn(socket) {
  const room = rooms.get(socket.data.roomCode);
  if (!room?.game || room.game.over) return null;
  return room.game.turnOrder[room.game.currentTurnIndex] === socket.id
    ? room
    : null;
}

io.on("connection", (socket) => {
  socket.on("createRoom", ({ nickname } = {}, callback) => {
    const code = generateRoomCode();
    const room = {
      code,
      hostId: socket.id,
      selectedMapId: null,
      started: false,
      players: new Map(),
      game: null,
    };

    room.players.set(socket.id, {
      id: socket.id,
      name: cleanNickname(nickname, "Host"),
      isHost: true,
    });

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    callback?.({ ok: true, code, room: serializeRoom(room) });
    io.to(code).emit("lobbyUpdated", serializeRoom(room));
  });

  socket.on("joinRoom", ({ code, nickname } = {}, callback) => {
    const normalized = String(code || "")
      .trim()
      .toUpperCase();
    const room = rooms.get(normalized);

    if (!room) {
      return callback?.({ ok: false, error: "Room not found." });
    }
    if (room.started) {
      return callback?.({ ok: false, error: "Game already started." });
    }

    room.players.set(socket.id, {
      id: socket.id,
      name: uniqueName(room, cleanNickname(nickname, "Player"), socket.id),
      isHost: false,
    });

    socket.join(normalized);
    socket.data.roomCode = normalized;

    callback?.({ ok: true, code: normalized, room: serializeRoom(room) });
    io.to(normalized).emit("lobbyUpdated", serializeRoom(room));
  });

  socket.on("selectMap", ({ code, mapId } = {}) => {
    const room = rooms.get(
      String(code || "")
        .trim()
        .toUpperCase(),
    );
    if (!room || room.hostId !== socket.id) return;

    room.selectedMapId = mapId || null;
    io.to(room.code).emit("lobbyUpdated", serializeRoom(room));
  });

  socket.on("updateNickname", ({ code, nickname } = {}, callback) => {
    const normalized = String(code || "")
      .trim()
      .toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return callback?.({ ok: false, error: "Room not found." });

    if (room.hostId !== socket.id) {
      return callback?.({
        ok: false,
        error: "Only the host can change their name here.",
      });
    }

    const player = room.players.get(socket.id);
    if (!player) return callback?.({ ok: false, error: "Player not found." });

    const newName = uniqueName(
      room,
      cleanNickname(nickname, player.name),
      socket.id,
    );
    player.name = newName;

    io.to(room.code).emit("lobbyUpdated", serializeRoom(room));
    callback?.({ ok: true, name: newName });
  });

  socket.on("startGame", ({ code } = {}, callback) => {
    const normalized = String(code || "")
      .trim()
      .toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return callback?.({ ok: false, error: "Room not found." });
    if (room.hostId !== socket.id) {
      return callback?.({
        ok: false,
        error: "Only the host can start the game.",
      });
    }

    const playerIds = Array.from(room.players.keys());
    if (playerIds.length < 1) {
      return callback?.({ ok: false, error: "Need at least 1 player." });
    }

    const mapId = room.selectedMapId || MAPS[0]?.id || null;
    const roomCards = getRoomCardsForMap(mapId, MAPS);

    const vehiclePick = pickOneAndRest(VEHICLES);
    const ammoPick = pickOneAndRest(AMMO_TYPES);
    const roomPick = pickOneAndRest(roomCards);

    if (!vehiclePick.picked || !ammoPick.picked || !roomPick.picked) {
      return callback?.({
        ok: false,
        error: "Not enough cards to build solution.",
      });
    }

    const solution = {
      vehicle: { ...vehiclePick.picked, category: "Vehicle" },
      ammo: { ...ammoPick.picked, category: "Ammo" },
      room: { ...roomPick.picked, category: "Room" },
    };

    const deck = shuffle([
      ...vehiclePick.rest.map((c) => ({ ...c, category: "Vehicle" })),
      ...ammoPick.rest.map((c) => ({ ...c, category: "Ammo" })),
      ...roomPick.rest.map((c) => ({ ...c, category: "Room" })),
    ]);

    // Alle kaarten verdelen, anders is het moordraadsel niet op te lossen
    const hands = {};
    for (const id of playerIds) hands[id] = [];
    deck.forEach((card, i) =>
      hands[playerIds[i % playerIds.length]].push(card),
    );

    // Iedereen een startvakje geven
    const grid = getGridConfig(mapId);
    const blocked = new Set(grid.walls);
    Array.from(room.players.values()).forEach((player, index) => {
      player.position = startPosition(index, grid, blocked);
      player.roomId = null;
      player.canSuggest = false;
      player.eliminated = false;
      player.lastShown = null;
      blocked.add(cellKey(player.position.x, player.position.y));
    });

    room.started = true;
    room.game = {
      stepsLeft: 0,
      hasRolled: false,
      roomCards,
      suggestion: null,
      pending: null,
      solution,
      hands,
      turnOrder: playerIds,
      currentTurnIndex: 0,
      mapId,
    };

    io.to(room.code).emit("gameStarted", {
      code: room.code,
      mapId: room.game.mapId,
    });

    callback?.({ ok: true });
  });

  socket.on("selectVehicle", ({ code, vehicleId } = {}, ack) => {
    const normalized = String(code || "")
      .trim()
      .toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return ack?.({ ok: false, error: "Room not found." });

    const player = room.players.get(socket.id);
    if (!player) return ack?.({ ok: false, error: "Player not found." });

    if (vehicleId) {
      const exists = VEHICLES.some((v) => v.id === vehicleId);
      if (!exists) return ack?.({ ok: false, error: "Invalid vehicle." });

      const players = Array.from(room.players.values());
      const taken = players.some(
        (p) => p.id !== socket.id && p.vehicleId === vehicleId,
      );
      if (taken) {
        return ack?.({ ok: false, error: "This tank is already taken." });
      }
    }

    player.vehicleId = vehicleId || null;

    const serialized = serializeRoom(room);
    io.to(room.code).emit("lobbyUpdated", serialized);
    ack?.({ ok: true, vehicleId: player.vehicleId, room: serialized });
  });

  socket.on("joinGameBoard", ({ code, nickname } = {}, callback) => {
    const normalized = String(code || "")
      .trim()
      .toUpperCase();
    const room = rooms.get(normalized);
    if (!room || !room.game) {
      return callback?.({ ok: false, error: "Game not found or not started." });
    }

    // Iemand is terug, dus de room niet opruimen
    clearTimeout(room.cleanupTimer);

    // Zoek op naam, bij voorkeur iemand die niet verbonden is
    const players = Array.from(room.players.values());
    const away = players.filter((p) => p.disconnected);
    const player =
      away.find((p) => p.name === nickname) ||
      players.find((p) => p.name === nickname) ||
      (!nickname && away.length === 1 ? away[0] : null);
    if (!player) return callback?.({ ok: false, error: "Player not found." });
    player.disconnected = false;

    const oldId = player.id;
    const wasHost = room.hostId === oldId || player.isHost;

    // Verplaats speler-entry & hand naar de nieuwe socket.id
    if (oldId !== socket.id) {
      room.players.delete(oldId);
      player.id = socket.id;
      room.players.set(socket.id, player);

      if (room.game.hands?.[oldId]) {
        room.game.hands[socket.id] = room.game.hands[oldId];
        delete room.game.hands[oldId];
      }

      room.game.turnOrder = room.game.turnOrder.map((id) =>
        id === oldId ? socket.id : id,
      );
    }

    if (wasHost) {
      room.hostId = socket.id;
      player.isHost = true;
    }

    socket.join(room.code);
    socket.data.roomCode = room.code;

    callback?.({
      ok: true,
      mapId: room.game.mapId,
      hand: room.game.hands[socket.id] || [],
      ...gameState(room),
    });
    sendGameState(room);

    // Na verversen opnieuw sturen wat alleen deze speler mag zien
    if (player.lastShown) socket.emit("cardShown", player.lastShown);
    if (room.game.pending?.chooser === player) askToChoose(room);
  });

  socket.on("rollDice", (callback) => {
    const room = roomIfMyTurn(socket);
    if (!room) return callback?.({ ok: false, error: "It is not your turn." });
    if (room.game.hasRolled)
      return callback?.({ ok: false, error: "You already rolled." });

    const dice = [1, 2].map(() => Math.floor(Math.random() * 6) + 1);
    room.game.hasRolled = true;
    room.game.stepsLeft = dice[0] + dice[1];
    callback?.({ ok: true, dice });
    sendGameState(room);
  });

  socket.on("movePlayer", ({ x, y } = {}, callback) => {
    const room = roomIfMyTurn(socket);
    if (!room) return callback?.({ ok: false, error: "It is not your turn." });

    const player = room.players.get(socket.id);
    const grid = getGridConfig(room.game.mapId);
    const move = reachableCells(player, room.game.stepsLeft, grid, [
      ...room.players.values(),
    ]).get(cellKey(x, y));
    if (!move)
      return callback?.({ ok: false, error: "You cannot move there." });

    player.position = { x: Number(x), y: Number(y) };
    player.roomId = move.roomId;
    player.canSuggest = Boolean(move.roomId);
    room.game.stepsLeft = 0; // één zet per worp, de rest vervalt
    callback?.({ ok: true });
    sendGameState(room);
  });

  socket.on("suggest", ({ vehicleId, ammoId } = {}, callback) => {
    const room = roomIfMyTurn(socket);
    if (!room) return callback?.({ ok: false, error: "It is not your turn." });

    const { game } = room;
    const player = room.players.get(socket.id);
    if (!player.roomId || !player.canSuggest || game.pending) {
      return callback?.({
        ok: false,
        error: "You cannot make a suggestion now.",
      });
    }

    const rooms9 = getGridConfig(game.mapId).rooms;
    const index = rooms9.findIndex((r) => r.id === player.roomId);
    const vehicle = VEHICLES.find((v) => v.id === vehicleId);
    const ammo = AMMO_TYPES.find((a) => a.id === ammoId);
    const roomCard = game.roomCards[index];
    if (!vehicle) return callback?.({ ok: false, error: "Onbekende tank." });
    if (!ammo) return callback?.({ ok: false, error: "Onbekende munitie." });
    if (!roomCard) {
      return callback?.({
        ok: false,
        error: `${rooms9[index].name} heeft geen kamerkaart: data.js heeft er ${game.roomCards.length}, het bord ${rooms9.length} kamers.`,
      });
    }

    player.canSuggest = false;
    game.hasRolled = true; // na een verdenking loop je niet meer
    game.stepsLeft = 0;

    // De speler met de verdachte tank wordt de kamer in gehaald
    for (const other of room.players.values()) {
      if (
        other !== player &&
        other.vehicleId === vehicle.id &&
        other.roomId !== player.roomId
      ) {
        const [x, y] = rooms9[index].doors[0];
        other.position = { x, y };
        other.roomId = player.roomId;
        other.canSuggest = true;
      }
    }

    game.suggestionCount = (game.suggestionCount || 0) + 1;
    game.suggestion = {
      id: game.suggestionCount,
      cards: [
        {
          category: "Vehicle",
          id: vehicle.id,
          name: vehicle.name,
          image: vehicle.image,
        },
        { category: "Ammo", id: ammo.id, name: ammo.name, image: ammo.image },
        {
          category: "Room",
          id: roomCard.id,
          name: roomCard.name,
          image: roomCard.image,
        },
      ],
      passed: [], // spelers die niets konden laten zien
      asker: player.name,
      vehicle: vehicle.name,
      ammo: ammo.name,
      room: roomCard.name,
      shownBy: null,
    };
    player.lastShown = null;
    callback?.({ ok: true });

    // Vanaf de volgende speler: de eerste met een passende kaart moet er een tonen
    const wanted = new Set([
      `Vehicle:${vehicle.id}`,
      `Ammo:${ammo.id}`,
      `Room:${roomCard.id}`,
    ]);
    const order = game.turnOrder;
    for (let i = 1; i < order.length; i++) {
      const chooser = room.players.get(
        order[(game.currentTurnIndex + i) % order.length],
      );
      const options = (game.hands[chooser?.id] || []).filter((c) =>
        wanted.has(`${c.category}:${c.id}`),
      );
      if (!options.length) {
        if (chooser) game.suggestion.passed.push(chooser.name);
        continue;
      }

      game.suggestion.shownBy = chooser.name;
      game.pending = { asker: player, chooser, options };
      // Niets te kiezen, of de speler is weg: meteen tonen
      if (options.length === 1 || chooser.disconnected)
        return showCard(room, options[0]);
      sendGameState(room);
      return askToChoose(room);
    }
    sendGameState(room);
  });

  socket.on("accuse", ({ vehicleId, ammoId, roomId } = {}, callback) => {
    const room = roomIfMyTurn(socket);
    if (!room) return callback?.({ ok: false, error: "It is not your turn." });

    const { game } = room;
    const player = room.players.get(socket.id);
    if (game.pending) {
      return callback?.({
        ok: false,
        error: "Wait until a card has been shown.",
      });
    }
    if (
      !VEHICLES.some((v) => v.id === vehicleId) ||
      !AMMO_TYPES.some((a) => a.id === ammoId) ||
      !game.roomCards.some((r) => r.id === roomId)
    ) {
      return callback?.({ ok: false, error: "Ongeldige beschuldiging." });
    }

    const { vehicle, ammo, room: solutionRoom } = game.solution;
    const correct =
      vehicle.id === vehicleId &&
      ammo.id === ammoId &&
      solutionRoom.id === roomId;
    callback?.({ ok: true, correct });

    if (correct) {
      game.over = true;
      game.winner = player.name;
    } else {
      player.eliminated = true;
      player.canSuggest = false;
      game.notice = `${player.name} heeft fout beschuldigd en doet niet meer mee met beurten.`;
      if ([...room.players.values()].every((p) => p.eliminated)) {
        game.over = true;
        game.winner = null;
      } else {
        nextTurn(room);
      }
    }
    sendGameState(room);
  });

  socket.on("showCard", ({ id, category } = {}) => {
    const room = rooms.get(socket.data.roomCode);
    const pending = room?.game?.pending;
    if (!pending || pending.chooser.id !== socket.id) return;

    const card = pending.options.find(
      (c) => c.id === id && c.category === category,
    );
    if (card) showCard(room, card);
  });

  socket.on("endTurn", (callback) => {
    const room = roomIfMyTurn(socket);
    if (!room) return callback?.({ ok: false, error: "It is not your turn." });
    if (room.game.pending) {
      return callback?.({
        ok: false,
        error: "Wait until a card has been shown.",
      });
    }

    nextTurn(room);
    callback?.({ ok: true });
    sendGameState(room);
  });

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    if (!code) return;

    const room = rooms.get(code);
    if (!room) return;

    const wasHost = room.hostId === socket.id;

    // Tijdens een spel: speler bewaren, want hij wisselt van pagina of ververst
    if (room.started) {
      const player = room.players.get(socket.id);
      if (!player) return;
      player.disconnected = true;

      // Na 5 seconden nog weg en aan de beurt? Dan is de volgende
      setTimeout(() => {
        const isCurrent =
          room.game.turnOrder[room.game.currentTurnIndex] === player.id;
        if (player.disconnected && isCurrent) {
          nextTurn(room);
          sendGameState(room);
        } else if (
          player.disconnected &&
          room.game.pending?.chooser === player
        ) {
          showCard(room, room.game.pending.options[0]);
        }
      }, 5000);

      // Iedereen weg? Na 30 seconden de room opruimen
      if ([...room.players.values()].every((p) => p.disconnected)) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = setTimeout(() => rooms.delete(code), 30000);
      }
      return;
    }

    room.players.delete(socket.id);

    // In de lobby: host vertrekt -> direct sluiten
    if (wasHost) {
      io.to(code).emit("lobbyClosed", {
        message: "The host left the lobby. Room closed.",
      });
      rooms.delete(code);
      return;
    }

    if (room.players.size === 0) {
      rooms.delete(code);
      return;
    }

    io.to(code).emit("lobbyUpdated", serializeRoom(room));
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Draait op ${PORT}`);
});
