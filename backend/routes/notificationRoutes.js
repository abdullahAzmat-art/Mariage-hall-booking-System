const router = require('express').Router();
const { isObjectIdOrHexString } = require('mongoose');
const Notification = require('../models/notificationModel');
const { protect } = require('../middleware/authMiddleware');
const { readChanged } = require('../services/notificationService');

router.use(protect);

const unread = req => ({ recipientId: req.user._id, isRead: false });

router.get('/', async (req, res) => {
  const filter = { recipientId: req.user._id };
  if (req.query.before !== undefined) {
    if (!isObjectIdOrHexString(req.query.before)) return res.sendStatus(400);
    filter._id = { $lt: req.query.before };
  }
  const items = await Notification.find(filter).sort({ _id: -1 }).limit(31).lean();
  res.json({ items: items.slice(0, 30), hasMore: items.length > 30 });
});

router.get('/unread-count', async (req, res) => {
  res.json({ count: await Notification.countDocuments(unread(req)) });
});

router.patch('/read-all', async (req, res) => {
  await Notification.updateMany(unread(req), { $set: { isRead: true } });
  await readChanged(req.user._id);
  res.sendStatus(204);
});

router.patch('/:id/read', async (req, res) => {
  if (!isObjectIdOrHexString(req.params.id)) return res.sendStatus(400);
  const result = await Notification.updateOne(
    { recipientId: req.user._id, _id: req.params.id }, { $set: { isRead: true } }
  );
  if (!result.matchedCount) return res.sendStatus(404);
  await readChanged(req.user._id);
  res.sendStatus(204);
});

module.exports = router;
