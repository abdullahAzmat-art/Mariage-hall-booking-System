const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Notification = require('../models/notificationModel');
const service = require('../services/notificationService');
const auth = require('../middleware/authMiddleware');

const owner = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const other = 'bbbbbbbbbbbbbbbbbbbbbbbb';

test('offline storage, reconnect history, live session checks and scoped reads', async t => {
  const rows = [];
  const events = [];
  const rooms = [];
  let online = false;
  service.initialize({ local: { in(room) {
    rooms.push(room);
    return { fetchSockets: async () => online ? [true, false].map(valid => ({
      data: { validSession: async () => valid },
      emit: (event, data) => events.push([event, data]),
    })) : [] };
  } } });
  t.mock.method(Notification, 'create', async data => {
    const row = new Notification(data).toObject();
    rows.push(row);
    return row;
  });
  await service.notify(owner, other, 'message', other, 'New message', 'Hello');
  assert.equal(events.length, 0);
  online = true;
  await service.notify(owner, other, 'booking', other, 'Booking', 'Approved');
  assert.deepEqual(rooms, [owner, owner]);
  assert.deepEqual(events, [['notification', rows[1]]]);

  t.mock.method(auth, 'protect', (req, res, next) => {
    req.user = { _id: owner };
    next();
  });
  const app = express();
  app.use(require('../routes/notificationRoutes'));
  const server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  t.after(() => server.close());
  const call = (path, method = 'GET') => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method });
  t.mock.method(Notification, 'find', filter => {
    assert.deepEqual(filter, { recipientId: owner });
    return { sort: () => ({ limit: () => ({ lean: async () => rows }) }) };
  });
  const history = await (await call('/?recipientId=' + other)).json();
  assert.equal(history.items[0]._id, String(rows[0]._id));
  t.mock.method(Notification, 'updateOne', async filter => {
    assert.deepEqual(filter, { recipientId: owner, _id: other });
    return { matchedCount: 0 };
  });
  assert.equal((await call('/' + other + '/read', 'PATCH')).status, 404);
  t.mock.method(Notification, 'updateMany', async filter => {
    assert.deepEqual(filter, { recipientId: owner, isRead: false });
  });
  assert.equal((await call('/read-all', 'PATCH')).status, 204);
});
