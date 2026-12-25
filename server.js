import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';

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

io.on('connection', (socket) => {
  console.log('Speler verbonden:', socket.id);

  socket.on('createRoom', ({ nickname } = {}, callback) => {
    const code = generateRoomCode();
    const room = {
      code,
      hostId: socket.id,
      selectedMapId: null,
      started: false,
      players: new Map()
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

    // Alleen de host mag via dit event de naam wijzigen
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
    const room = rooms.get(String(code || '').trim().toUpperCase());
    if (!room) return callback?.({ ok: false, error: 'Room not found.' });
    if (room.hostId !== socket.id) {
      return callback?.({ ok: false, error: 'Only the host can start the game.' });
    }

    room.started = true;
    io.to(room.code).emit('gameStarted', { code: room.code, mapId: room.selectedMapId });
    callback?.({ ok: true });
  });

socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    if (!code) return;

    const room = rooms.get(code);
    if (!room) return;

    room.players.delete(socket.id);

    // Als de host vertrekt: sluit en verwijder de hele lobby
    if (room.hostId === socket.id) {
      io.to(code).emit('lobbyClosed', { message: 'The host left the lobby. Room closed.' });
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