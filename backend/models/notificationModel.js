const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema({
  recipientId: { type: ObjectId, required: true },
  senderId: { type: ObjectId, default: null },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, required: true },
  referenceId: { type: ObjectId, required: true },
  isRead: { type: Boolean, default: false },
}, { timestamps: true });

schema.index({ recipientId: 1, _id: -1 });
schema.index({ recipientId: 1, isRead: 1 });
module.exports = mongoose.model('Notification', schema);
