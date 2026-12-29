const test = require('node:test');
const assert = require('node:assert/strict');
const registerChat = require('../controllers/socketController');
const users = require('../models/userModel');
const messages = require('../models/messageModel');

const customer = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const manager = 'bbbbbbbbbbbbbbbbbbbbbbbb';

test('both chat directions require moderation before storage and delivery', async t => {
    const stored = [];
    const delivered = [];
    t.mock.method(users, 'findById', id => ({ select: async () => ({ _id: id }) }));
    t.mock.method(messages, 'create', async row => {
        stored.push(row);
        return row;
    });
    const peer = {
        data: { validSession: async () => true },
        emit: (event, data) => delivered.push([event, data])
    };
    const io = {
        on: (event, handler) => { io.connect = handler; },
        local: { in: () => ({ fetchSockets: async () => [peer] }) }
    };
    registerChat(io);
    const classify = t.mock.method(global, 'fetch', async () => {
        throw new Error('offline');
    });
    for (const [userId, toUserId] of [[customer, manager], [manager, customer]]) {
        const socket = {
            userId,
            join() {},
            on(event, handler) { this[event] = handler; }
        };
        io.connect(socket);
        const send = async (message, expected) => {
            const replies = [];
            const count = stored.length;
            await socket['send-message']({ toUserId, message }, result => replies.push(result.sent));
            assert.deepEqual(replies, [expected]);
            assert.equal(stored.length, count + Number(expected));
            assert.equal(delivered.length, stored.length);
        };
        await send('Service unavailable', false);
        for (const label of ['CONTACT_SHARING', 'BYPASS_ATTEMPT', 'UNKNOWN', 'SAFE']) {
            classify.mock.mockImplementationOnce(async (url, options) => {
                assert.equal(url.pathname, '/classify');
                assert.deepEqual(JSON.parse(options.body), { message: 'Booking question' });
                return Response.json({ label, allowed: label === 'SAFE' });
            });
            await send(' Booking question ', label === 'SAFE');
        }
        assert.equal(stored.at(-1).fromUserId, userId);
        assert.equal(delivered.at(-1)[1].toUserId, toUserId);
    }
});
