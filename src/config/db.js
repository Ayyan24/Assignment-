const mongoose = require('mongoose');

let cachedConnection = null;

/**
 * Connect to MongoDB using Mongoose.
 * Reuses an active connection (helpful for serverless deployments such as Vercel).
 */
const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (cachedConnection) {
    return cachedConnection;
  }

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    throw new Error('MONGO_URI is not defined in environment variables');
  }

  cachedConnection = mongoose
    .connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
    })
    .then((conn) => {
      console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
      return conn.connection;
    })
    .catch((err) => {
      cachedConnection = null;
      throw err;
    });

  return cachedConnection;
};

module.exports = connectDB;
