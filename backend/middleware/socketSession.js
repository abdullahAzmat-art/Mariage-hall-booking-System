const { sessionUser } = require('./authMiddleware');

module.exports = function attachSessions(io, middleware) {
  io.engine.use(middleware);
  io.use(async (socket, next) => {
    try {
      const user = await sessionUser(socket.request.session);
      if (!user) return next(new Error('Not authorized'));
      socket.userId = String(user._id);
      socket.join('session:' + socket.request.sessionID);
      next();
    } catch {
      next(new Error('Not authorized'));
    }
  });

  io.on('connection', socket => {
    const request = socket.request;
    const expires = request.session.expiresAt;
    async function valid() {
      try {
        await new Promise((resolve, reject) => {
          request.session.reload(error => error ? reject(error) : resolve());
        });
        const user = await sessionUser(request.session);
        if (String(user?._id) === socket.userId) return true;
      } catch {
        // Fail closed if either the store or the account is unavailable.
      }
      socket.disconnect(true);
      return false;
    }
    socket.data.validSession = valid;
    socket.use(async (_, next) => {
      if (await valid()) next();
    });
    const check = setInterval(valid, 30000);
    const timeout = setTimeout(() => socket.disconnect(true), expires - Date.now());
    socket.on('disconnect', () => {
      clearInterval(check);
      clearTimeout(timeout);
    });
  });
};
