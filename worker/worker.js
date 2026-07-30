require('dotenv').config();
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const { Worker } = require('bullmq');

// Mongoose Notification Schema (Decoupled local model declaration)
const NotificationSchema = new mongoose.Schema(
  {
    recipientEmail: { type: String, required: true },
    subject: { type: String, required: true },
    body: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
    },
    attempts: { type: Number, default: 0 },
    errorDetails: { type: String, default: null },
  },
  { timestamps: true }
);

const Notification = mongoose.model('Notification', NotificationSchema);

// Database Connection
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/notification_engine';
mongoose
  .connect(mongoUri)
  .then(() => console.log('Worker successfully connected to MongoDB.'))
  .catch((err) => {
    console.error('Worker MongoDB connection error:', err);
    process.exit(1);
  });

// Nodemailer Transport setup (Mailtrap SMTP sandbox default configuration)
const transporter = nodemailer.createTransport({
  host: "sandbox.smtp.mailtrap.io",
  port: 465,               // Keep this at 465 to bypass your firewall
  secure: false,           // Change this from true to false
  tls: {
    rejectUnauthorized: false // Add this line to accept the connection safely
  },
  auth: {
    user: "ffc2a7a0ef7a65", 
    pass: "0fd6b11fc604c2"
  }
});

// Verify mail server connection on startup
transporter.verify((error, success) => {
  if (error) {
    console.warn('Mail Gateway warning (Could not verify SMTP credentials):', error.message);
  } else {
    console.log('Mail Gateway verified. Mailtrap SMTP sandbox is ready.');
  }
});

// Redis connection details for BullMQ
const redisConnection = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
};

// Initialize BullMQ Worker with rate limiter configuration (Max 5 jobs per 1 second)
const worker = new Worker(
  'notification-queue',
  async (job) => {
    const { notificationId, recipientEmail, subject, body } = job.data;
    console.log(`[Job ${job.id}] Processing notification for ${recipientEmail}`);

    // 1. Update status to 'processing' in MongoDB and increment attempts
    let notificationDoc;
    try {
      notificationDoc = await Notification.findByIdAndUpdate(
        notificationId,
        {
          $set: { status: 'processing' },
          $inc: { attempts: 1 },
        },
        { new: true }
      );

      if (!notificationDoc) {
        throw new Error(`Notification document not found for ID: ${notificationId}`);
      }
    } catch (dbError) {
      console.error(`[Job ${job.id}] Failed to update processing state in MongoDB:`, dbError.message);
      throw dbError; // Re-throw to fail the job and trigger BullMQ retry
    }

    // 2. Dispatch simulated email via Nodemailer
    try {
      // Artificially simulate processing latency (e.g. 100ms) to mirror external API network hop
      await new Promise((resolve) => setTimeout(resolve, 100));

      const mailOptions = {
        from: process.env.MAIL_FROM || '"Notification Engine" <no-reply@notificationengine.com>',
        to: recipientEmail,
        subject: subject,
        text: body,
        html: `<p>${body.replace(/\n/g, '<br>')}</p>`,
      };

      const info = await transporter.sendMail(mailOptions);
      console.log(`[Job ${job.id}] Email successfully sent: ${info.messageId}`);

      // 3. Mark completed in MongoDB
      await Notification.findByIdAndUpdate(notificationId, {
        $set: {
          status: 'completed',
          errorDetails: null,
        },
      });

      return { status: 'success', messageId: info.messageId };
    } catch (mailError) {
      console.error(`[Job ${job.id}] Email dispatch failed:`, mailError.message);

      // Determine if there are attempts remaining.
      // note: job.attemptsMade will match how many times this job has run *so far*.
      const isFinalAttempt = job.attemptsMade >= (job.opts.attempts || 3);

      // Update failed status in MongoDB
      await Notification.findByIdAndUpdate(notificationId, {
        $set: {
          status: isFinalAttempt ? 'failed' : 'processing', // Keep processing if retrying
          errorDetails: mailError.message,
        },
      });

      // Re-throw exception so BullMQ knows the job failed and schedules retry
      throw mailError;
    }
  },
  {
    connection: redisConnection,
    concurrency: 5, // Concurrent worker threads processing jobs
    limiter: {
      max: 5, // Process at most 5 jobs...
      duration: 1000, // ...per 1000 milliseconds
    },
  }
);

// Event Listeners for Worker lifecycle monitoring
worker.on('active', (job) => {
  console.log(`[Job ${job.id}] Active.`);
});

worker.on('completed', (job, result) => {
  console.log(`[Job ${job.id}] Completed successfully. Result:`, result);
});

worker.on('failed', (job, err) => {
  console.error(`[Job ${job?.id}] Failed with error:`, err.message);
});

worker.on('error', (err) => {
  console.error('Worker internal error:', err);
});

console.log('BullMQ Background Worker started. Listening for notification jobs...');

// Graceful Shutdown
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

async function gracefulShutdown() {
  console.log('Starting worker graceful shutdown...');
  try {
    await worker.close();
    console.log('BullMQ Worker closed.');
    await mongoose.connection.close();
    console.log('MongoDB connection closed.');
    process.exit(0);
  } catch (err) {
    console.error('Error during worker graceful shutdown:', err);
    process.exit(1);
  }
}
