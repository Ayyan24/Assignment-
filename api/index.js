require('dotenv').config();

const app = require('../src/app');
const connectDB = require('../src/config/db');

/**
 * Serverless entry point for Vercel deployments.
 * Ensures MongoDB connection is established before delegating to Express.
 */
module.exports = async (req, res) => {
  try {
    await connectDB();
    return app(req, res);
  } catch (err) {
    console.error('Database connection error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Database connection failed',
    });
  }
};
