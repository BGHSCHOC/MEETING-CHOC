const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// Serve static files
app.use(express.static('.'));

// In-memory storage (in production, use a database)
let meetingData = {
    settings: {
        enabled: false,
        startTime: null,
        endTime: null
    },
    geofenceEnabled: false,
    geofenceDistance: 100,
    meetingLocation: null,
    members: [],
    signedInDevices: []
};

// Socket.io connection handling
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    // Send current data to new client
    socket.emit('sync-data', meetingData);

    // Handle settings updates
    socket.on('update-settings', (data) => {
        meetingData.settings = { ...meetingData.settings, ...data };
        console.log('Settings updated:', data);
        // Broadcast to all clients
        io.emit('sync-data', meetingData);
    });

    // Handle geofencing updates
    socket.on('update-geofencing', (data) => {
        meetingData.geofenceEnabled = data.enabled;
        meetingData.meetingLocation = data.location;
        console.log('Geofencing updated:', data);
        io.emit('sync-data', meetingData);
    });

    // Handle geofence distance updates
    socket.on('update-geofence-distance', (data) => {
        meetingData.geofenceDistance = data.distance;
        console.log('Geofence distance updated:', data.distance + 'm');
        io.emit('sync-data', meetingData);
    });

    // Handle member sign-in
    socket.on('member-signin', (memberData) => {
        // Check for duplicate student ID
        const existingMember = meetingData.members.find(m => m.studentId === memberData.studentId);
        if (existingMember) {
            socket.emit('signin-error', 'Student ID already registered');
            return;
        }

        // Check for duplicate device
        if (meetingData.signedInDevices.includes(memberData.deviceId)) {
            socket.emit('signin-error', 'This device has already been used to sign in');
            return;
        }

        // Add member
        const member = {
            ...memberData,
            id: Date.now(),
            timestamp: new Date().toISOString()
        };

        meetingData.members.push(member);
        meetingData.signedInDevices.push(memberData.deviceId);

        console.log('Member signed in:', member.fullName);

        // Broadcast to all clients
        io.emit('sync-data', meetingData);
        socket.emit('signin-success', 'Successfully signed in!');
    });

    // Handle member removal
    socket.on('remove-member', (memberId) => {
        const memberIndex = meetingData.members.findIndex(m => m.id === memberId);
        if (memberIndex !== -1) {
            const member = meetingData.members[memberIndex];
            meetingData.members.splice(memberIndex, 1);

            // Remove device from signed devices
            const deviceIndex = meetingData.signedInDevices.indexOf(member.deviceId);
            if (deviceIndex !== -1) {
                meetingData.signedInDevices.splice(deviceIndex, 1);
            }

            console.log('Member removed:', member.fullName);
            io.emit('sync-data', meetingData);
        }
    });

    // Handle clear all members
    socket.on('clear-members', () => {
        meetingData.members = [];
        meetingData.signedInDevices = [];
        console.log('All members cleared');
        io.emit('sync-data', meetingData);
    });

    // Handle reset device sign-ins
    socket.on('reset-devices', () => {
        meetingData.signedInDevices = [];
        console.log('Device sign-ins reset');
        io.emit('sync-data', meetingData);
    });

    // Handle disconnect
    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

// Error handling
process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`🏥 CHOC Meeting Server running on port ${PORT}`);
    console.log('📱 All devices will sync in real-time!');
    console.log('🌐 Ready for production deployment!');

    if (process.env.NODE_ENV === 'production') {
        console.log('🚀 Running in PRODUCTION mode');
    } else {
        console.log('🔧 Running in DEVELOPMENT mode');
        console.log(`   Local access: http://localhost:${PORT}`);
    }
});