// Ретранслятор: хост і гравці підключаються сюди, сервер пересилає пакети між ними
const http = require('http');
const { WebSocketServer } = require('ws');

const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let players = 0;
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  if (req.url === '/nick') return res.end('Гравець' + String(++players).padStart(2, '0'));
  res.end('BomberBox relay OK');
});
const wss = new WebSocketServer({ server, maxPayload: 1 << 20 });

function newCode() {
  let code;
  do code = Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join('');
  while (rooms.has(code));
  return code;
}

wss.on('connection', (ws, req) => {
  const query = new URL(req.url, 'http://x').searchParams;
  ws.on('error', () => {});

  if (query.has('host')) {
    const code = newCode();
    const room = { host: ws, clients: new Map(), next: 1 };
    rooms.set(code, room);
    ws.send('code:' + code);
    ws.on('message', (data, binary) => {
      if (binary) room.clients.get(data[0])?.send(data.subarray(1));
      else if (data.toString().startsWith('kick:')) room.clients.get(+data.toString().slice(5))?.close();
    });
    ws.on('close', () => {
      rooms.delete(code);
      room.clients.forEach(c => c.close());
    });
    return;
  }

  const room = rooms.get((query.get('join') || '').toUpperCase());
  if (!room || room.clients.size >= 5 || room.next > 255) {
    ws.send(!room ? 'err:Лоббі не знайдено' : 'err:Лоббі заповнене');
    return ws.close();
  }
  const id = room.next++;
  room.clients.set(id, ws);
  ws.send('ok');
  room.host.send('join:' + id);
  ws.on('message', data => room.host.send(Buffer.concat([Buffer.from([id]), data])));
  ws.on('close', () => {
    if (room.clients.delete(id) && room.host.readyState === 1) room.host.send('leave:' + id);
  });
});

setInterval(() => wss.clients.forEach(c => c.ping()), 25000);
server.listen(process.env.PORT || 8080);
