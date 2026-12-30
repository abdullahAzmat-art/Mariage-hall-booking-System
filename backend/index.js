const express = require('express');
const path = require('path');
const dotenv = require('dotenv');
const cors = require('cors');
const configureSessions = require('./config/session');
const connectDB = require('./config/db');
const { Server } = require('socket.io');
const Booking = require('./models/bookingModel');
const { expireStaleBookings } = require('./services/availabilityService');
const { createServer } = require('http');
const { notFoundHandler, globalErrorHandler } = require('./middleware/errorMiddleware');

dotenv.config({ path: path.join(__dirname, '.env') });

// Surface index build problems instead of crashing when a deployment already
// contains duplicate active bookings. Run scripts/ensureBookingIndexes.js once
// to resolve duplicates and build the unique slot/transaction indexes.
Booking.on('index', (error) => {
    if (error) console.error('Booking index build failed:', error.message);
});

// Release date slots whose payment window has expired.
const PAYMENT_EXPIRY_INTERVAL_MS = 15 * 60 * 1000;
const expiryTimer = setInterval(() => {
    expireStaleBookings().catch((error) => console.error('Booking expiry job failed:', error.message));
}, PAYMENT_EXPIRY_INTERVAL_MS);
expiryTimer.unref();

const app = express();

const { middleware, csrf, corsOptions, allowed, maxAge } = configureSessions(app);
app.locals.sessionTTL = maxAge;
app.use(cors(corsOptions));
app.use('/api', csrf, middleware);
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api', require('./routes/authRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/halls', require('./routes/hallRoutes'));
app.use('/api/bookings', require('./routes/bookingRoutes'));
app.use('/api/packages', require('./routes/packageRoutes'));
app.use('/api/complaints', require('./routes/complaintRoutes'));
app.use('/api/chat', require('./routes/chatRoutes'));
app.use('/api/commissions', require('./routes/commissionRoutes'));
app.use('/api/utility', require('./routes/utilityRoutes'));
app.use('/api/rag', require('./routes/ragRoutes'));

// Keep these last: the 404 catches every unmatched route, and the error
// handler must be the final middleware so it receives errors from all routes.
app.use(notFoundHandler);
app.use(globalErrorHandler);

const server = createServer(app);

// ✅ Correct Socket.IO initialization
const io = new Server(server, {
    cors: corsOptions,
    allowRequest: (req, done) => done(null, allowed.includes(req.headers.origin))
});


require('./middleware/socketSession')(io, middleware);
app.locals.disconnectSession = id => io.in('session:' + id).disconnectSockets(true);

require('./services/notificationService').initialize(io);
require('./controllers/socketController')(io);

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
    server.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}).catch(error => {
    console.error('MongoDB startup failed. Check MONGO_URI and credentials.', error.code || error.name);
    process.exit(1);
});
