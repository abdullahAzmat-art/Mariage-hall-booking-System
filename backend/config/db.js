const mongoose = require('mongoose');

const connectDB = async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing');
  let delay = 2000;
  while (true) {
    try {
      await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
      console.log('MongoDB connected');
      return;
    } catch (error) {
      const temporary = ['MongooseServerSelectionError', 'MongoServerSelectionError',
        'MongoNetworkError', 'MongoNetworkTimeoutError'].includes(error.name)
        || ['EAI_AGAIN', 'ETIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET'].includes(error.code);
      if (!temporary || error.code === 18) throw error;
      console.warn(`MongoDB unavailable (${error.code || error.name}). Retrying in ${delay / 1000}s. Check network and Atlas IP access.`);
      await new Promise(resolve => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 30000);
    }
  }
};

module.exports = connectDB;
