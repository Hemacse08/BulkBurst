# BulkBurst: Scalable Notification Engine with Redis Queues

This is a production-grade, decoupled notification engine architecture that splits workloads between an API Producer (Express server) and a Background Worker Consumer (BullMQ/Redis) with audit trails in MongoDB.

## Architecture Directory Layout
```
BulkBurst/
├── README.md
├── api/
│   ├── .env.example
│   ├── package.json
│   ├── server.js
│   └── models/
│       └── Notification.js
├── worker/
│   ├── .env.example
│   ├── package.json
│   └── worker.js
└── frontend/
    └── NotificationDashboard.jsx
```

## Setup & Running

### Prerequisites
1. **Node.js** (v16+)
2. **Redis** (running locally or accessible via URI)
3. **MongoDB** (running locally or accessible via URI)
4. **Mailtrap Account** (or any SMTP server for test email capture)

---

### Step 1: Install Dependencies
Open two terminal windows/tabs:

For the **API Producer**:
```bash
cd api
npm install
```

For the **Background Worker**:
```bash
cd worker
npm install
```

---

### Step 2: Configuration
Create a `.env` file in both the `api` and `worker` directories using their respective `.env.example` templates.

For `api/.env`:
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/notification_engine
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
```

For `worker/.env`:
```env
MONGODB_URI=mongodb://127.0.0.1:27017/notification_engine
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
MAIL_HOST=sandbox.smtp.mailtrap.io
MAIL_PORT=465
MAIL_USER=your_mailtrap_username
MAIL_PASS=your_mailtrap_password
MAIL_FROM="Notification Engine <no-reply@notificationengine.com>"
```

---

### Step 3: Run the Services
Make sure your MongoDB and Redis instances are running.

**Start the API Server:**
```bash
cd api
node server.js
```

**Start the Worker Process:**
```bash
cd worker
node worker.js
```

---

### Step 4: Testing & Monitoring
You can send a bulk notification request to the producer endpoint:
```bash
curl -X POST http://localhost:5000/api/notifications/bulk \
  -H "Content-Type: application/json" \
  -d '{
    "notifications": [
      {
        "email": "recipient1@example.com",
        "subject": "System Warning",
        "body": "Your resource usage is high."
      },
      {
        "email": "recipient2@example.com",
        "subject": "Welcome aboard",
        "body": "Thanks for signing up to our services!"
      }
    ]
  }'
```

You can then track progress via the status endpoint:
```bash
curl http://localhost:5000/api/notifications/status
```
Or check the database status directly in MongoDB.
