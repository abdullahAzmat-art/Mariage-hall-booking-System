const mongoose = require('mongoose');
const userModel = require('../models/userModel');
const messageModel = require('../models/messageModel');

const MAX_SOCKET_MESSAGE_LENGTH = 2000;
const moderationUrl = process.env.MODERATION_URL || 'http://127.0.0.1:8000';

async function checkMessage(message) {
    const response = await fetch(new URL('/classify', moderationUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) throw new Error('Moderation service unavailable');
    const result = await response.json();
    if (result.allowed === true && result.label === 'SAFE') return true;
    if (result.allowed === false && ['CONTACT_SHARING', 'BYPASS_ATTEMPT'].includes(result.label)) return false;
    throw new Error('Invalid moderation result');
}

module.exports = function registerChat(io) {
    io.on('connection', (socket) => {
        console.log('User connected:', socket.id);

        // ✅ Users always join a room derived from their session identity
        socket.join(socket.userId);

        // ✅ Handle chat message
        socket.on('send-message', async (data, ack) => {
            let saved = false;
            const reply = typeof ack === 'function' ? ack : () => {};
            const invalid = { sent: false, error: 'Check the recipient and message (1–2000 characters).' };
            try {
                const { toUserId, message } = data || {};
                const fromUserId = socket.userId;

                if (typeof message !== 'string') return reply(invalid);
                const text = message.trim();
                if (!text || text.length > MAX_SOCKET_MESSAGE_LENGTH) return reply(invalid);
                if (!mongoose.isValidObjectId(toUserId) || toUserId === fromUserId) return reply(invalid);

                const findUser = await userModel.findById(toUserId).select('_id');

                if (!findUser) return reply(invalid);
                if (!await checkMessage(text)) {
                    return reply({ sent: false, error: 'Please keep booking discussions on Venuora and remove any contact details.' });
                }

                // ✅ Save message to database
                const newMessage = await messageModel.create({
                    fromUserId,
                    toUserId,
                    message: text,
                    timestamp: new Date()
                });

                saved = true;
                void require('../services/notificationService').notify(
                    toUserId, fromUserId, 'message', newMessage._id, 'New message', 'You received a new chat message.'
                );
                reply({ sent: true });
                const messageData = {
                    fromUserId,
                    toUserId,
                    message: text,
                    timestamp: newMessage.timestamp
                };

                // A recipient may have been revoked on another server since connecting.
                const peers = await io.local.in([toUserId, fromUserId]).fetchSockets();
                await Promise.all(peers.map(async peer => {
                    if (await peer.data.validSession()) peer.emit('receive-message', messageData);
                }));
            } catch (error) {
                if (!saved) reply({ sent: false, error: 'Unable to send right now. Please try again.' });
                console.error('Socket message error:', error.message);
            }
        });

        // ✅ Correct disconnect event
        socket.on('disconnect', () => {
            console.log('User disconnected:', socket.id);
        });
    });
};
