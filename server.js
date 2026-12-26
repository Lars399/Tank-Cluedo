import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import { MAPS, VEHICLES, AMMO_TYPES, getRoomCardsForMap } from './public/data.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Zonder verwarrende I/O

function generateRoomCode() {
  let code = '';
  do {
    code = Array.from({ length: 4 }, () =>
      LETTERS[Math.floor(Math.random() * LETTERS.length)]
    ).join('');
  } while (rooms.has(code));
  return code;
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    selectedMapId: room.selectedMapId || null,
    started: room.started,
    players: Array.from(room.players.values())
  };
}

function cleanNickname(raw, fallback) {
  const value = String(raw || '').trim().slice(0, 20);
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

io.on('connection', (socket) => {
  socket.on('createRoom', ({ nickname } = {}, callback) => {
    const code = generateRoomCode();
    const room = {
      code,
      hostId: socket.id,
      selectedMapId: null,
      started: false,
      players: new Map(),
      game: null
    };

    room.players.set(socket.id, {
      id: socket.id,
      name: cleanNickname(nickname, 'Host'),
      isHost: true
    });

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    callback?.({ ok: true, code, room: serializeRoom(room) });
    io.to(code).emit('lobbyUpdated', serializeRoom(room));
  });

  socket.on('joinRoom', ({ code, nickname } = {}, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);

    if (!room) {
      return callback?.({ ok: false, error: 'Room not found.' });
    }
    if (room.started) {
      return callback?.({ ok: false, error: 'Game already started.' });
    }

    room.players.set(socket.id, {
      id: socket.id,
      name: cleanNickname(nickname, 'Player'),
      isHost: false
    });

    socket.join(normalized);
    socket.data.roomCode = normalized;

    callback?.({ ok: true, code: normalized, room: serializeRoom(room) });
    io.to(normalized).emit('lobbyUpdated', serializeRoom(room));
  });

  socket.on('selectMap', ({ code, mapId } = {}) => {
    const room = rooms.get(String(code || '').trim().toUpperCase());
    if (!room || room.hostId !== socket.id) return;

    room.selectedMapId = mapId || null;
    io.to(room.code).emit('lobbyUpdated', serializeRoom(room));
  });

  socket.on('updateNickname', ({ code, nickname } = {}, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return callback?.({ ok: false, error: 'Room not found.' });

    if (room.hostId !== socket.id) {
      return callback?.({ ok: false, error: 'Only the host can change their name here.' });
    }

    const player = room.players.get(socket.id);
    if (!player) return callback?.({ ok: false, error: 'Player not found.' });

    const newName = cleanNickname(nickname, player.name);
    player.name = newName;

    io.to(room.code).emit('lobbyUpdated', serializeRoom(room));
    callback?.({ ok: true, name: newName });
  });

  socket.on('startGame', ({ code } = {}, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return callback?.({ ok: false, error: 'Room not found.' });
    if (room.hostId !== socket.id) {
      return callback?.({ ok: false, error: 'Only the host can start the game.' });
    }

    const playerIds = Array.from(room.players.keys());
    if (playerIds.length < 1) {
      return callback?.({ ok: false, error: 'Need at least 1 player.' });
    }

    const mapId = room.selectedMapId || MAPS[0]?.id || null;
    const roomCards = getRoomCardsForMap(mapId, MAPS);

    const vehiclePick = pickOneAndRest(VEHICLES);
    const ammoPick = pickOneAndRest(AMMO_TYPES);
    const roomPick = pickOneAndRest(roomCards);

    if (!vehiclePick.picked || !ammoPick.picked || !roomPick.picked) {
      return callback?.({ ok: false, error: 'Not enough cards to build solution.' });
    }

    const solution = {
      vehicle: { ...vehiclePick.picked, category: 'Vehicle' },
      ammo: { ...ammoPick.picked, category: 'Ammo' },
      room: { ...roomPick.picked, category: 'Room' }
    };

    const deck = shuffle([
      ...vehiclePick.rest.map((c) => ({ ...c, category: 'Vehicle' })),
      ...ammoPick.rest.map((c) => ({ ...c, category: 'Ammo' })),
      ...roomPick.rest.map((c) => ({ ...c, category: 'Room' }))
    ]);

    const MAX_CARDS_PER_PLAYER = 3;
    const hands = {};
    for (const id of playerIds) hands[id] = [];

    let deckIndex = 0;
    for (let round = 0; round < MAX_CARDS_PER_PLAYER; round++) {
      for (const id of playerIds) {
        if (deckIndex >= deck.length) break;
        hands[id].push(deck[deckIndex++]);
      }
    }

    room.started = true;
    room.game = {
      solution,
      hands,
      remainingDeck: deck.slice(deckIndex),
      turnOrder: playerIds,
      currentTurnIndex: 0,
      mapId
    };

    io.to(room.code).emit('gameStarted', {
      code: room.code,
      mapId: room.game.mapId
    });

    callback?.({ ok: true });
  });

  socket.on('selectVehicle', ({ code, vehicleId } = {}, ack) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return ack?.({ ok: false, error: 'Room not found.' });

    const player = room.players.get(socket.id);
    if (!player) return ack?.({ ok: false, error: 'Player not found.' });

    if (vehicleId) {
      const exists = VEHICLES.some((v) => v.id === vehicleId);
      if (!exists) return ack?.({ ok: false, error: 'Invalid vehicle.' });

      const players = Array.from(room.players.values());
      const taken = players.some(
        (p) => p.id !== socket.id && p.vehicleId === vehicleId
      );
      if (taken) {
        return ack?.({ ok: false, error: 'This tank is already taken.' });
      }
    }

    player.vehicleId = vehicleId || null;

    const serialized = serializeRoom(room);
    io.to(room.code).emit('lobbyUpdated', serialized);
    ack?.({ ok: true, vehicleId: player.vehicleId, room: serialized });
  });

  socket.on('joinGameBoard', ({ code, nickname } = {}, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || !room.game) {
      return callback?.({ ok: false, error: 'Game not found or not started.' });
    }

    // Annuleer eventuele lopende disconnect-timer voor deze room
    if (room.disconnectTimer) {
      clearTimeout(room.disconnectTimer);
      room.disconnectTimer = null;
    }

    const players = Array.from(room.players.values());
    const player = players.find((p) => p.name === nickname) || players[0];
    if (!player) return callback?.({ ok: false, error: 'Player not found.' });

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
        id === oldId ? socket.id : id
      );
    }

    if (wasHost) {
      room.hostId = socket.id;
      player.isHost = true;
    }

    socket.join(room.code);
    socket.data.roomCode = room.code;

    const updatedPlayers = Array.from(room.players.values());
    callback?.({
      ok: true,
      mapId: room.game.mapId,
      players: updatedPlayers.map((p) => ({
        id: p.id,
        name: p.name,
        isHost: p.isHost,
        vehicleId: p.vehicleId || null
      })),
      currentTurnId: room.game.turnOrder[room.game.currentTurnIndex],
      hand: room.game.hands[socket.id] || []
    });
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    if (!code) return;

    const room = rooms.get(code);
    if (!room) return;

    const wasHost = room.hostId === socket.id;
    room.players.delete(socket.id);

    // Tijdens een actieve game: geef navigatie tussen lobby en board even ruimte
    if (room.started && wasHost) {
      if (room.disconnectTimer) clearTimeout(room.disconnectTimer);
      room.disconnectTimer = setTimeout(() => {
        const currentRoom = rooms.get(code);
        if (!currentRoom) return;

        // Is de host inmiddels via joinGameBoard teruggekomen?
        const hostStillPresent = currentRoom.players.has(currentRoom.hostId);
        if (hostStillPresent) return;

        // Als er nog andere spelers zijn, draag host over; anders sluiten
        const nextHost = currentRoom.players.values().next().value;
        if (nextHost) {
          currentRoom.hostId = nextHost.id;
          nextHost.isHost = true;
          io.to(code).emit('lobbyUpdated', serializeRoom(currentRoom));
        } else {
          io.to(code).emit('lobbyClosed', {
            message: 'The host left the lobby. Room closed.'
          });
          rooms.delete(code);
        }
      }, 2500);
      return;
    }

    // In de lobby: host vertrekt -> direct sluiten
    if (wasHost) {
      io.to(code).emit('lobbyClosed', {
        message: 'The host left the lobby. Room closed.'
      });
      rooms.delete(code);
      return;
    }

    if (room.players.size === 0) {
      rooms.delete(code);
      return;
    }

    io.to(code).emit('lobbyUpdated', serializeRoom(room));
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Draait op ${PORT}`);
});