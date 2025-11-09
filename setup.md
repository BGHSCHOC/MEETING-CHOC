# CHOC Meeting Sign-In Portal - Server Setup

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Start the Server
```bash
npm start
```

### 3. Access the Portal
Open your browser to: **http://localhost:3000**

## 📱 Real-Time Sync Features

✅ **Instant synchronization** across all devices  
✅ **No localStorage limitations** - works between different browsers/devices  
✅ **Real-time member sign-ins** appear immediately on all devices  
✅ **Automatic reconnection** if connection is lost  
✅ **Server-side validation** prevents duplicate sign-ins  

## 🔧 How It Works

- **WebSocket connections** for real-time communication
- **Server stores all data** - no more localStorage sync issues
- **All devices connect to the same server** - perfect synchronization
- **Automatic updates** when anyone makes changes

## 🏥 Usage

1. **Staff sets up meeting** on any device
2. **All connected devices update instantly**
3. **Members sign in from any device**
4. **Data appears on all devices immediately**
5. **Export spreadsheet** shows all members from all devices

## 📊 Production Deployment

For production use:
- Replace in-memory storage with a database (MongoDB, PostgreSQL, etc.)
- Add authentication for staff access
- Use environment variables for configuration
- Deploy to cloud service (Heroku, AWS, etc.)

## 🔒 Security Features

- Server-side duplicate detection
- Device tracking across all clients
- Input validation and sanitization
- Automatic session management