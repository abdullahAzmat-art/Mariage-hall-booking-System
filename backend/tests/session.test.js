const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createServer } = require('node:http');
const { Server } = require('socket.io');
const { io } = require('socket.io-client');
const User = require('../models/userModel');
const configure = require('../config/session');
const attachSessions = require('../middleware/socketSession');
const auth = require('../routes/authRoutes');

test('production fails closed without store or signing key', () => {
  assert.throws(() => configure(express(), {
    NODE_ENV: 'production', CLIENT_ORIGINS: 'https://example.org',
  }), /SESSION_SECRET/);
});

test('session lifecycle, role, suspension, CSRF and chat', { timeout: 15000 }, async t => {
  let user;
  t.mock.method(User, 'findOne', () => ({
    collation() { return user ? this : null; },
    select: () => user,
  }));
  t.mock.method(User, 'create', data => {
    user = new User(data);
    return user;
  });
  t.mock.method(User, 'findById', () => ({ select: () => user }));
  t.mock.method(User, 'updateOne', () => { user.sessionVersion++; });

  const app = express();
  const origin = 'http://localhost:5173';
  const { middleware, csrf } = configure(app, {});
  app.locals.sessionTTL = 60000;
  app.use(csrf, middleware, express.json(), auth);
  const server = createServer(app);
  const sockets = new Server(server);
  attachSessions(sockets, middleware);
  const Message = require('../models/messageModel');
  t.mock.method(Message, 'create', data => new Message(data));
  require('../controllers/socketController')(sockets);
  app.locals.disconnectSession = id => sockets.in('session:' + id).disconnectSockets(true);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => sockets.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const data = { email: 'session@example.org', password: 'testing123', name: 'Ali', phone: '03001234567' };
  const login = { email: data.email, password: data.password };
  async function request(path, status, cookie = '', body, headers = {}) {
    const response = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, origin, 'Content-Type': 'application/json', 'X-CSRF': '1', ...headers },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, path);
    return response;
  }
  const sid = response => response.headers.get('set-cookie').split(';')[0];
  await request('/auth/register', 403, '', data, { 'X-CSRF': '' });
  await request('/auth/register', 403, '', data, { origin: 'https://other.example' });
  const registered = await request('/auth/register', 201, '', data);
  assert.match(registered.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.notEqual(user.password, data.password);
  const original = sid(registered);
  const cookie = sid(await request('/auth/login', 200, original, login));
  assert.notEqual(original, cookie);
  await request('/auth/me', 401, original);
  const me = await request('/auth/me', 200, cookie);
  assert.equal((await me.json())._id, user.id);
  await request('/users', 403, cookie);
  await request('/auth/logout', 403, cookie, {}, { 'X-CSRF': '' });

  const socket = io(url, {
    transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false,
  });
  t.after(() => socket.disconnect());
  await Promise.race([once(socket, 'connect'), once(socket, 'connect_error').then(([e]) => { throw e; })]);
  const notifications = require('../services/notificationService');
  notifications.initialize(sockets);
  const Notification = require('../models/notificationModel');
  t.mock.method(Notification, 'create', data => new Notification(data));
  const live = once(socket, 'notification');
  await notifications.notify(user.id, null, 'booking', user._id, 'Booking', 'Approved');
  const [alert] = await live;
  assert.equal(alert.recipientId, user.id);
  assert.equal(alert.message, 'Approved');

  const originalFetch = global.fetch;
  t.mock.method(global, 'fetch', async (target, options) => {
    if (target instanceof URL && target.pathname === '/classify') {
      return Response.json({ allowed: true, label: 'SAFE' });
    }
    return originalFetch(target, options);
  });
  const received = once(socket, 'receive-message');
  const toUserId = String(new User()._id);
  socket.emit('send-message', { toUserId, message: 'hello', fromUserId: toUserId });
  const [message] = await received;
  assert.equal(message.fromUserId, user.id);
  assert.equal(message.message, 'hello');
  const closed = once(socket, 'disconnect');
  await request('/auth/logout', 204, cookie, {});
  await closed;
  await request('/auth/me', 401, cookie);
  const other = sid(await request('/auth/login', 200, '', login));
  const current = sid(await request('/auth/login', 200, '', login));
  await request('/auth/revoke-all', 204, current, {});
  await request('/auth/me', 401, other);
  const active = sid(await request('/auth/login', 200, '', login));
  user.accountSuspended = true;
  await request('/auth/me', 401, active);
  await request('/auth/login', 403, '', login);
  user.accountSuspended = false;
  app.locals.sessionTTL = 10;
  const short = sid(await request('/auth/login', 200, '', login));
  await new Promise(resolve => setTimeout(resolve, 30));
  await request('/auth/me', 401, short);
});
