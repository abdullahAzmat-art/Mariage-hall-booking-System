const Notification = require('../models/notificationModel');
const Hall = require('../models/hallModel');

let server;
exports.initialize = io => { server = io; };

async function deliver(recipientId, event, payload) {
  if (!server) return;
  const peers = await server.local.in(String(recipientId)).fetchSockets();
  await Promise.allSettled(peers.map(async peer => {
    if (await peer.data.validSession()) peer.emit(event, payload);
  }));
}

// A failed alert must not cause clients to retry a committed business operation.
exports.notify = async (recipientId, senderId, type, referenceId, title, message) => {
  try {
    const item = await Notification.create({ recipientId, senderId, type, referenceId, title, message });
    await deliver(recipientId, 'notification', item);
  } catch (error) {
    console.error('Notification failed', error.message);
  }
};

exports.readChanged = recipientId => deliver(recipientId, 'notifications-read');

exports.bookingChange = async (booking, actor, message, type = 'booking') => {
  try {
    let recipient = booking.customerId;
    if (String(recipient) === String(actor)) {
      const hall = booking.hallId.manager ? booking.hallId : await Hall.findById(booking.hallId).select('manager');
      recipient = hall.manager;
    }
    await exports.notify(recipient, actor, type, booking._id,
      type === 'payment' ? 'Booking payment' : 'Booking update', message.replaceAll('_', ' '));
  } catch (error) {
    console.error('Booking notification failed', error.message);
  }
};
