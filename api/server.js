require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { Queue } = require('bullmq');
const Notification = require('./models/Notification');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Database Connections
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/notification_engine';
mongoose
  .connect(mongoUri)
  .then(() => console.log('Connected to MongoDB successfully.'))
  .catch((err) => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });

// Redis connection setup for BullMQ
const redisConnection = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
};

// Initialize BullMQ Queue
const notificationQueue = new Queue('notification-queue', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3, // Retry up to 3 times on failure
    backoff: {
      type: 'exponential',
      delay: 5000, // Wait 5 seconds, then 10s, 20s...
    },
    removeOnComplete: true, // Keep Redis clean by removing completed jobs
    removeOnFail: false, // Keep failed jobs in Redis for troubleshooting/retries
  },
});

notificationQueue.on('error', (err) => {
  console.error('BullMQ Queue connection/internal error:', err);
});

/**
 * @route POST /api/notifications/bulk
 * @desc Bulk insert notification payloads into MongoDB audit logs and dispatch to Redis BullMQ
 */
app.post('/api/notifications/bulk', async (req, res) => {
  const { notifications } = req.body;

  if (!notifications || !Array.isArray(notifications) || notifications.length === 0) {
    return res.status(400).json({ error: 'Invalid payload. "notifications" array is required.' });
  }

  // Basic validation of fields
  const validatedNotifications = [];
  const errors = [];

  notifications.forEach((item, index) => {
    const { email, subject, body } = item;
    if (!email || !subject || !body) {
      errors.push({ index, message: 'Missing email, subject, or body.' });
    } else {
      validatedNotifications.push({
        recipientEmail: email,
        subject,
        body,
        status: 'pending',
      });
    }
  });

  if (errors.length > 0) {
    return res.status(400).json({ error: 'Validation failed for some items.', details: errors });
  }

  try {
    // 1. Persist in MongoDB as 'pending' to establish audit trail (Bulk Write)
    const savedDocs = await Notification.insertMany(validatedNotifications);

    // 2. Map and push jobs to BullMQ
    const jobs = savedDocs.map((doc) => ({
      name: 'send-email',
      data: {
        notificationId: doc._id.toString(),
        recipientEmail: doc.recipientEmail,
        subject: doc.subject,
        body: doc.body,
      },
    }));

    // BullMQ supports bulk adding for high performance
    await notificationQueue.addBulk(jobs);

    return res.status(202).json({
      message: 'Batch notifications successfully queued.',
      count: savedDocs.length,
      batchId: savedDocs[0]?._id, // Reference to trace batch start
    });
  } catch (error) {
    console.error('Failed to queue notifications batch:', error);
    return res.status(500).json({ error: 'Failed to process bulk notification queue.' });
  }
});

/**
 * @route GET /api/notifications/status
 * @desc Get list of all notifications for tracking progress
 */
app.get('/api/notifications/status', async (req, res) => {
  try {
    // Limit to latest 100 for performance
    const statuses = await Notification.find().sort({ createdAt: -1 }).limit(100);
    return res.json(statuses);
  } catch (error) {
    console.error('Error fetching status logs:', error);
    return res.status(500).json({ error: 'Failed to fetch status logs.' });
  }
});

/**
 * @route GET /api/notifications/stats
 * @desc Get aggregated counts of notification states for real-time dashboard analytics
 */
app.get('/api/notifications/stats', async (req, res) => {
  try {
    const stats = await Notification.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]);

    const formattedStats = {
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
    };

    stats.forEach((item) => {
      if (formattedStats[item._id] !== undefined) {
        formattedStats[item._id] = item.count;
      }
    });

    return res.json(formattedStats);
  } catch (error) {
    console.error('Error fetching statistics:', error);
    return res.status(500).json({ error: 'Failed to fetch statistics.' });
  }
});

/**
 * @route POST /api/notifications/reset
 * @desc Clean/reset database logs and Redis queue (used for testing/sandbox environments)
 */
app.post('/api/notifications/reset', async (req, res) => {
  try {
    await Notification.deleteMany({});
    await notificationQueue.drain();
    return res.json({ message: 'Database logs and queue reset successfully.' });
  } catch (error) {
    console.error('Error resetting database:', error);
    return res.status(500).json({ error: 'Failed to reset database logs.' });
  }
});

// Start Express Server
const server = app.listen(PORT, () => {
  console.log(`Express API Producer running on port ${PORT}`);
});

// Graceful Shutdown
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

async function gracefulShutdown() {
  console.log('Starting graceful shutdown...');
  server.close(() => {
    console.log('Express API Server closed.');
  });
  try {
    await notificationQueue.close();
    console.log('BullMQ Queue connection closed.');
    await mongoose.connection.close();
    console.log('MongoDB connection closed.');
    process.exit(0);
  } catch (err) {
    console.error('Error during graceful shutdown:', err);
    process.exit(1);
  }
}
