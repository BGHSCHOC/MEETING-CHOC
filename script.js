// Application state
let signInEnabled = false;
let signInWindow = { start: null, end: null };
let members = [];
let signedInDevices = [];
let geofenceEnabled = false;
let allowedLocation = null;
let currentLocation = null;
let geofenceDistance = 100; // Adjustable geofence distance in meters
const OFFICER_CODE = 'CHOC12345'; // Change this to your desired code

// WebSocket connection
let socket = null;

// Initialize WebSocket connection
function initializeSocket() {
    // Check if Socket.IO is available
    if (typeof io === 'undefined') {
        console.log('⚠️ Socket.IO not available - server not running');
        showMessage('Server not running - some features may not work', 'error');
        return;
    }

    try {
        // Connect to current domain (works for both localhost and deployed URL)
        socket = io();
    } catch (error) {
        console.log('⚠️ Failed to connect to server:', error);
        showMessage('Failed to connect to server', 'error');
    }

    // Handle connection
    socket.on('connect', () => {
        console.log('🔗 Connected to CHOC server');
        showMessage('🌐 Connected - Real-time sync active across all devices', 'success');

        // Update connection status in header
        const statusBar = document.getElementById('status-bar');
        if (statusBar) {
            statusBar.style.borderColor = '#10b981';
        }
    });

    // Handle data sync from server
    socket.on('sync-data', (data) => {
        console.log('📡 Data synced from server:', data);

        // Update local state
        signInEnabled = data.settings.enabled;
        signInWindow = { start: data.settings.startTime, end: data.settings.endTime };
        geofenceEnabled = data.geofenceEnabled;
        if (data.geofenceDistance) {
            geofenceDistance = data.geofenceDistance;
            // Update slider if it exists
            const slider = document.getElementById('distance-slider');
            const valueDisplay = document.getElementById('distance-value');
            if (slider) slider.value = geofenceDistance;
            if (valueDisplay) valueDisplay.textContent = geofenceDistance;
        }
        allowedLocation = data.meetingLocation;
        members = data.members;
        signedInDevices = data.signedInDevices;

        // Update UI
        updateClock();
        updateLocationStatus();

        // Show sync indicator
        const syncIndicator = document.getElementById('sync-indicator');
        if (syncIndicator) {
            syncIndicator.style.display = 'inline';
            setTimeout(() => {
                syncIndicator.style.display = 'none';
            }, 2000);
        }
    });

    // Handle sign-in success
    socket.on('signin-success', (message) => {
        showMessage(message, 'success');

        // Reset form and return to main menu
        document.getElementById('signin-form').reset();
        setTimeout(() => {
            document.getElementById('member-signin').classList.add('hidden');
            document.getElementById('main-menu').classList.remove('hidden');
        }, 2000);
    });

    // Handle sign-in errors
    socket.on('signin-error', (message) => {
        showMessage(message, 'error');
    });

    // Handle disconnection
    socket.on('disconnect', () => {
        console.log('❌ Disconnected from server');
        showMessage('❌ Connection lost - Please refresh the page', 'error');

        // Update connection status in header
        const statusBar = document.getElementById('status-bar');
        if (statusBar) {
            statusBar.style.borderColor = '#dc2626';
        }
    });

    // Handle reconnection
    socket.on('reconnect', () => {
        console.log('🔗 Reconnected to server');
        showMessage('Reconnected to server', 'success');
    });
}

// Generate unique device ID
function getDeviceId() {
    let deviceId = localStorage.getItem('choc-device-id');
    if (!deviceId) {
        deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('choc-device-id', deviceId);
    }
    return deviceId;
}

// Check if current device has already signed in
function hasDeviceSignedIn() {
    const deviceId = getDeviceId();
    return signedInDevices.includes(deviceId);
}

// Geolocation functions
function getCurrentLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error('Geolocation is not supported by this browser'));
            return;
        }

        // Safari-specific detection
        const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

        // Safari requires HTTPS for location access
        if ((isSafari || isIOS) && location.protocol !== 'https:' && location.hostname !== 'localhost') {
            reject(new Error('Safari requires HTTPS for location access'));
            return;
        }

        const options = {
            enableHighAccuracy: true,
            timeout: isSafari || isIOS ? 20000 : 15000, // Longer timeout for Safari
            maximumAge: isSafari || isIOS ? 60000 : 30000 // Longer cache for Safari
        };

        navigator.geolocation.getCurrentPosition(
            (position) => {
                resolve({
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy
                });
            },
            (error) => {
                let errorMessage = 'Location access denied';
                switch (error.code) {
                    case error.PERMISSION_DENIED:
                        if (isSafari || isIOS) {
                            errorMessage = 'Safari blocked location. Check Settings > Safari > Location Services';
                        } else {
                            errorMessage = 'Location access denied by user';
                        }
                        break;
                    case error.POSITION_UNAVAILABLE:
                        errorMessage = 'Location information unavailable';
                        break;
                    case error.TIMEOUT:
                        errorMessage = isSafari || isIOS ? 'Safari location timeout. Try again.' : 'Location request timed out';
                        break;
                }
                reject(new Error(errorMessage));
            },
            options
        );
    });
}

async function requestLocationPermission() {
    const requestBtn = document.getElementById('location-request-btn');
    const locationStatusEl = document.getElementById('location-status-text');

    try {
        if (requestBtn) {
            requestBtn.textContent = '📍 Getting location...';
            requestBtn.disabled = true;
        }

        showMessage('Getting your location...', 'info');
        const location = await getCurrentLocation();
        currentLocation = location;

        // Load geofence settings to check if location matters
        const savedGeofenceEnabled = localStorage.getItem('choc-geofence-enabled');
        const savedLocation = localStorage.getItem('choc-meeting-location');

        if (savedGeofenceEnabled) {
            geofenceEnabled = JSON.parse(savedGeofenceEnabled);
        }
        if (savedLocation) {
            allowedLocation = JSON.parse(savedLocation);
        }

        console.log('Location obtained:', {
            currentLocation,
            geofenceEnabled,
            allowedLocation,
            isWithinGeofence: isWithinGeofence()
        });

        updateLocationStatus();

        if (geofenceEnabled && allowedLocation) {
            if (isWithinGeofence()) {
                showMessage('Great! You are at the meeting location.', 'success');
            } else {
                const distance = Math.round(calculateDistance(
                    currentLocation.latitude,
                    currentLocation.longitude,
                    allowedLocation.latitude,
                    allowedLocation.longitude
                ));
                showMessage(`You are ${distance}m from the meeting location. Please move closer to sign in.`, 'error');
            }
        } else {
            showMessage('Location detected! Geofencing is not currently enabled.', 'info');
        }

        if (requestBtn) {
            requestBtn.textContent = '📍 Refresh Location';
            requestBtn.disabled = false;
            requestBtn.style.display = 'inline-block'; // Always keep button visible
        }

    } catch (error) {
        console.log('Location error:', error.message);
        showMessage(`Location error: ${error.message}`, 'error');

        if (requestBtn) {
            requestBtn.textContent = '📍 Try Again';
            requestBtn.disabled = false;
            requestBtn.style.display = 'inline-block'; // Always keep button visible
        }
        if (locationStatusEl) {
            locationStatusEl.textContent = `Location: ${error.message} ❌`;
            locationStatusEl.style.color = '#dc2626';
        }
    }
}

function showLocationError(errorMessage) {
    const locationStatusEl = document.getElementById('location-status-text');
    const requestBtn = document.getElementById('location-request-btn');

    if (locationStatusEl) {
        locationStatusEl.textContent = `Location: ${errorMessage} ❌`;
        locationStatusEl.style.color = '#dc2626';
    }

    if (requestBtn) {
        requestBtn.style.display = 'inline-block'; // Always keep button visible
        requestBtn.textContent = '📍 Try Location Again';
        requestBtn.style.cursor = 'pointer';
        requestBtn.disabled = false;
    }
}

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) *
        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
}

function isWithinGeofence() {
    if (!geofenceEnabled || !allowedLocation || !currentLocation) {
        return true; // Allow if geofencing is disabled or no location set
    }

    const distance = calculateDistance(
        currentLocation.latitude,
        currentLocation.longitude,
        allowedLocation.latitude,
        allowedLocation.longitude
    );

    return distance <= geofenceDistance;
}

function initializeLocationStatus() {
    const locationStatusEl = document.getElementById('location-status-text');
    const requestBtn = document.getElementById('location-request-btn');

    // Load geofence settings first
    const savedGeofenceEnabled = localStorage.getItem('choc-geofence-enabled');
    if (savedGeofenceEnabled) {
        geofenceEnabled = JSON.parse(savedGeofenceEnabled);
    }

    const savedLocation = localStorage.getItem('choc-meeting-location');
    if (savedLocation) {
        allowedLocation = JSON.parse(savedLocation);
    }

    // Safari detection
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const needsHTTPS = (isSafari || isIOS) && location.protocol !== 'https:' && location.hostname !== 'localhost';

    // Debug info
    console.log('Location Debug:', {
        geofenceEnabled,
        allowedLocation,
        hasLocationSupport: !!navigator.geolocation,
        isSafari,
        isIOS,
        needsHTTPS,
        protocol: location.protocol
    });

    // Always show the button if we have geolocation support - let users enable it
    if (navigator.geolocation) {
        if (locationStatusEl) {
            if (needsHTTPS) {
                locationStatusEl.textContent = 'Location: Safari needs HTTPS ⚠️';
                locationStatusEl.style.color = '#d97706';
            } else if (isSafari || isIOS) {
                locationStatusEl.textContent = 'Location: Tap to enable (Safari) 📍';
                locationStatusEl.style.color = '#d97706';
            } else {
                locationStatusEl.textContent = 'Location: Tap to check location 📍';
                locationStatusEl.style.color = '#d97706';
            }
        }
        if (requestBtn) {
            requestBtn.style.display = 'inline-block';
            requestBtn.style.cursor = 'pointer';
            if (needsHTTPS) {
                requestBtn.textContent = '⚠️ HTTPS Required';
                requestBtn.disabled = true;
            } else if (isSafari || isIOS) {
                requestBtn.textContent = '📍 Enable Safari Location';
            }
        }
    } else {
        if (locationStatusEl) {
            locationStatusEl.textContent = 'Location: Not supported on this device ❌';
            locationStatusEl.style.color = '#dc2626';
        }
        if (requestBtn) {
            requestBtn.style.display = 'none';
        }
    }

    // Try to update location after initialization
    setTimeout(updateLocationStatus, 1000);
}

async function updateLocationStatus() {
    const locationStatusEl = document.getElementById('location-status-text');
    const requestBtn = document.getElementById('location-request-btn');

    // If geofencing is disabled, don't try to get location
    if (!geofenceEnabled) {
        if (locationStatusEl) {
            locationStatusEl.textContent = 'Location: Geofencing disabled 🔓';
            locationStatusEl.style.color = '#64748b';
        }
        if (requestBtn) {
            requestBtn.style.display = 'none';
        }
        return;
    }

    try {
        currentLocation = await getCurrentLocation();

        if (locationStatusEl) {
            if (isWithinGeofence()) {
                locationStatusEl.textContent = 'Location: At meeting location ✅';
                locationStatusEl.style.color = '#059669';
            } else {
                const distance = allowedLocation && currentLocation ?
                    Math.round(calculateDistance(
                        currentLocation.latitude,
                        currentLocation.longitude,
                        allowedLocation.latitude,
                        allowedLocation.longitude
                    )) : 'unknown';

                locationStatusEl.textContent = `Location: ${distance}m from meeting area ❌`;
                locationStatusEl.style.color = '#dc2626';
            }
        }

        if (requestBtn) {
            requestBtn.style.display = 'none';
        }

    } catch (error) {
        console.log('Location error:', error.message);
        showLocationError('Permission needed');

        if (requestBtn) {
            requestBtn.style.display = 'inline-block';
        }
    }
}

// Initialize app
document.addEventListener('DOMContentLoaded', function () {
    // Initialize WebSocket connection - REQUIRED for functionality
    initializeSocket();

    // Load geofence distance setting
    loadGeofenceDistance();

    // Start clock immediately and set up interval
    updateClock();
    setInterval(updateClock, 1000);

    // Test clock element
    setTimeout(() => {
        const timeElement = document.getElementById('current-time');
        if (!timeElement || !timeElement.textContent) {
            console.error('Clock not working - element missing or empty');
        } else {
            console.log('Clock working properly:', timeElement.textContent);
        }
    }, 2000);

    updateUI();

    // Initialize location status immediately
    initializeLocationStatus();
    setInterval(updateLocationStatus, 30000); // Update location every 30 seconds

    // Modal close functionality
    document.querySelector('.close').onclick = function () {
        document.getElementById('officer-modal').style.display = 'none';
    };

    // Close modal when clicking outside
    window.onclick = function (event) {
        const modal = document.getElementById('officer-modal');
        if (event.target === modal) {
            modal.style.display = 'none';
        }
    };

    // Form submission
    document.getElementById('signin-form').onsubmit = function (e) {
        e.preventDefault();
        submitMemberSignIn();
    };
});

function updateClock() {
    const now = new Date();
    const timeString = now.toLocaleTimeString();
    const timeElement = document.getElementById('current-time');

    if (timeElement) {
        timeElement.textContent = timeString;
        console.log('Clock updated:', timeString);
    } else {
        console.error('Clock element not found!');
    }

    // Update device status
    const deviceStatusEl = document.getElementById('device-status-text');
    if (deviceStatusEl) {
        if (hasDeviceSignedIn()) {
            deviceStatusEl.textContent = 'Device Status: Already signed in ✅';
            deviceStatusEl.style.color = '#059669';
        } else {
            deviceStatusEl.textContent = 'Device Status: Ready to sign in 🟡';
            deviceStatusEl.style.color = '#d97706';
        }
    }

    // Check if sign-in window should be active
    if (signInWindow.start && signInWindow.end && signInEnabled) {
        const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
            now.getMinutes().toString().padStart(2, '0');
        const isInWindow = currentTime >= signInWindow.start && currentTime <= signInWindow.end;
        const deviceAllowed = !hasDeviceSignedIn();
        const locationAllowed = !geofenceEnabled || isWithinGeofence();

        if (isInWindow && deviceAllowed && locationAllowed) {
            document.getElementById('sign-in-status').textContent = 'Sign-in: Open';
            document.getElementById('member-btn').disabled = false;
        } else {
            // Provide specific reason why sign-in is closed
            let reason = 'Sign-in: Closed';
            if (!isInWindow) {
                reason = 'Sign-in: Outside time window';
            } else if (!deviceAllowed) {
                reason = 'Sign-in: Device already used';
            } else if (geofenceEnabled && !locationAllowed) {
                reason = 'Sign-in: Not at meeting location';
            }

            document.getElementById('sign-in-status').textContent = reason;
            document.getElementById('member-btn').disabled = true;
        }
    } else {
        document.getElementById('sign-in-status').textContent = 'Sign-in: Closed';
        document.getElementById('member-btn').disabled = true;
    }
}

function showOfficerModal() {
    document.getElementById('officer-modal').style.display = 'block';
    document.getElementById('officer-code').focus();
}

function verifyOfficer() {
    const code = document.getElementById('officer-code').value;
    if (code === OFFICER_CODE) {
        document.getElementById('officer-modal').style.display = 'none';
        document.getElementById('main-menu').classList.add('hidden');
        document.getElementById('member-signin').classList.add('hidden');
        document.getElementById('officer-dashboard').classList.remove('hidden');
        document.getElementById('officer-code').value = '';
        loadOfficerSettings();
    } else {
        showMessage('Invalid officer code', 'error');
        document.getElementById('officer-code').value = '';
    }
}

function loadOfficerSettings() {
    // Update UI with current state
    if (signInWindow.start) document.getElementById('start-time').value = signInWindow.start;
    if (signInWindow.end) document.getElementById('end-time').value = signInWindow.end;

    document.getElementById('toggle-btn').textContent = signInEnabled ? 'Disable Sign-In' : 'Enable Sign-In';

    // Load geofencing settings
    loadGeofenceSettings();

    // Force update the UI immediately
    updateClock();
}

function updateSignInWindow() {
    const startTime = document.getElementById('start-time').value;
    const endTime = document.getElementById('end-time').value;

    if (!startTime || !endTime) {
        showMessage('Please set both start and end times', 'error');
        return;
    }

    if (startTime >= endTime) {
        showMessage('End time must be after start time', 'error');
        return;
    }

    // Update local state
    signInWindow = { start: startTime, end: endTime };

    // Send to server
    if (socket && socket.connected) {
        socket.emit('update-settings', {
            startTime: startTime,
            endTime: endTime
        });
    } else {
        showMessage('Not connected to server. Please refresh the page.', 'error');
        return;
    }

    showMessage('Sign-in window updated successfully', 'success');
    updateClock();
}

function toggleSignIn() {
    const newEnabled = !signInEnabled;
    signInEnabled = newEnabled;

    // Update button text immediately
    document.getElementById('toggle-btn').textContent = signInEnabled ? 'Disable Sign-In' : 'Enable Sign-In';

    // Send to server
    if (socket && socket.connected) {
        socket.emit('update-settings', {
            enabled: newEnabled
        });
    } else {
        showMessage('Not connected to server. Please refresh the page.', 'error');
        return;
    }

    showMessage(`Sign-in ${newEnabled ? 'enabled' : 'disabled'}`, 'info');
    updateClock();
}







function showMemberSignIn() {
    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('member-signin').classList.remove('hidden');

    // Show location help if geofencing is enabled and location might be an issue
    const locationHelp = document.getElementById('location-help');
    if (locationHelp && geofenceEnabled && (!currentLocation || !isWithinGeofence())) {
        locationHelp.style.display = 'block';
    }
}

function backToMainMenu() {
    document.getElementById('officer-dashboard').classList.add('hidden');
    document.getElementById('member-signin').classList.add('hidden');
    document.getElementById('main-menu').classList.remove('hidden');
    // Force update the status when returning to main menu
    updateClock();
}

function submitMemberSignIn() {
    const fullName = document.getElementById('full-name').value.trim();
    const studentId = document.getElementById('student-id').value.trim();
    const gradeLevel = document.getElementById('grade-level').value;

    if (!fullName || !studentId || !gradeLevel) {
        showMessage('Please fill in all fields', 'error');
        return;
    }

    // Check if this device has already signed in
    if (hasDeviceSignedIn()) {
        showMessage('This device has already been used to sign in. Please use a different device or contact staff.', 'error');
        return;
    }

    // Check geofencing
    if (geofenceEnabled && !isWithinGeofence()) {
        showMessage('You must be at the meeting location to sign in. Please move closer to the meeting area.', 'error');

        // Show location help for mobile users
        const locationHelp = document.getElementById('location-help');
        if (locationHelp) {
            locationHelp.style.display = 'block';
        }
        return;
    }

    // Check for duplicate student ID
    if (members.some(member => member.studentId === studentId)) {
        showMessage('Student ID already registered', 'error');
        return;
    }

    const deviceId = getDeviceId();

    // Send to server
    if (socket && socket.connected) {
        socket.emit('member-signin', {
            fullName,
            studentId,
            gradeLevel: parseInt(gradeLevel),
            deviceId: deviceId
        });
    } else {
        showMessage('Not connected to server. Please refresh the page to connect.', 'error');
    }

    // Reset form and return to main menu
    document.getElementById('signin-form').reset();
    setTimeout(() => {
        document.getElementById('member-signin').classList.add('hidden');
        document.getElementById('main-menu').classList.remove('hidden');
    }, 2000);
}

function viewMembers() {
    const memberList = document.getElementById('member-list');
    const container = document.getElementById('members-container');

    if (members.length === 0) {
        container.innerHTML = '<p>No members registered yet.</p>';
    } else {
        container.innerHTML = members.map(member => `
            <div class="member-item">
                <div>
                    <strong>${member.fullName}</strong><br>
                    ID: ${member.studentId} | Grade: ${member.gradeLevel}<br>
                    <small>Signed in: ${new Date(member.timestamp).toLocaleString()}</small><br>
                    <small style="color: #6c757d;">Device: ${member.deviceId || 'Legacy'}</small>
                </div>
                <button onclick="removeMember(${member.id})">Remove</button>
            </div>
        `).join('');
    }

    memberList.classList.toggle('hidden');
}

function removeMember(id) {
    if (confirm('Are you sure you want to remove this member?')) {
        if (socket && socket.connected) {
            socket.emit('remove-member', id);
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

function clearMembers() {
    if (confirm('Are you sure you want to clear all members? This cannot be undone.')) {
        if (socket && socket.connected) {
            socket.emit('clear-members');
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}

function resetDeviceSignIns() {
    if (confirm('Are you sure you want to reset all device sign-ins? This will allow all devices to sign in again.')) {
        if (socket && socket.connected) {
            socket.emit('reset-devices');
        } else {
            showMessage('Not connected to server. Please refresh the page.', 'error');
        }
    }
}





async function setMeetingLocation() {
    try {
        showMessage('Getting current location...', 'info');
        const location = await getCurrentLocation();
        allowedLocation = location;

        // Send to server
        if (socket && socket.connected) {
            socket.emit('update-geofencing', {
                enabled: geofenceEnabled,
                location: allowedLocation
            });
        }

        document.getElementById('current-location-display').textContent =
            `Meeting location set: ${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`;

        showMessage('Meeting location set successfully!', 'success');
        updateLocationStatus();
    } catch (error) {
        showMessage('Unable to get location. Please enable location services.', 'error');
    }
}

function toggleGeofencing() {
    if (!allowedLocation) {
        showMessage('Please set meeting location first', 'error');
        return;
    }

    geofenceEnabled = !geofenceEnabled;
    // Send to server
    if (socket && socket.connected) {
        socket.emit('update-geofencing', {
            enabled: geofenceEnabled,
            location: allowedLocation
        });
    }

    document.getElementById('geofence-btn').textContent =
        geofenceEnabled ? '🔓 Disable Geofencing' : '🔒 Enable Geofencing';

    document.getElementById('geofence-status').textContent =
        `Geofencing: ${geofenceEnabled ? 'Enabled' : 'Disabled'}`;

    showMessage(`Geofencing ${geofenceEnabled ? 'enabled' : 'disabled'}`, 'info');
    updateLocationStatus();
}

function loadGeofenceSettings() {
    // Update UI with current server state
    if (allowedLocation) {
        document.getElementById('current-location-display').textContent =
            `Meeting location: ${allowedLocation.latitude.toFixed(6)}, ${allowedLocation.longitude.toFixed(6)}`;
    }

    document.getElementById('geofence-btn').textContent =
        geofenceEnabled ? '🔓 Disable Geofencing' : '🔒 Enable Geofencing';
    document.getElementById('geofence-status').textContent =
        `Geofencing: ${geofenceEnabled ? 'Enabled' : 'Disabled'}`;
}

function exportSpreadsheet() {
    if (members.length === 0) {
        showMessage('No members to export', 'error');
        return;
    }

    // Sort members by grade level (9th to 12th), then alphabetically by name
    const sortedMembers = [...members].sort((a, b) => {
        if (a.gradeLevel !== b.gradeLevel) {
            return a.gradeLevel - b.gradeLevel;
        }
        return a.fullName.localeCompare(b.fullName);
    });

    // Group by grade level
    const gradeGroups = {
        9: [],
        10: [],
        11: [],
        12: []
    };

    sortedMembers.forEach(member => {
        gradeGroups[member.gradeLevel].push(member);
    });

    // Create CSV content with 4 columns: Name, ID, Grade, Time
    let csvContent = 'Name,ID,Grade,Time\n';

    // Process grades from 9th to 12th (ascending order)
    [9, 10, 11, 12].forEach(grade => {
        if (gradeGroups[grade].length > 0) {
            // Add section header
            csvContent += `\n--- ${grade}th Grade ---,,,\n`;

            // Add each member in this grade (already sorted alphabetically)
            gradeGroups[grade].forEach(member => {
                const date = new Date(member.timestamp);
                const timeOnly = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                csvContent += `${member.fullName},${member.studentId},${grade},"${timeOnly}"\n`;
            });
        }
    });

    // Create and download file
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CHOC_Members_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    showMessage('Spreadsheet exported successfully', 'success');
}

function updateUI() {
    // Update member button state based on sign-in window
    updateClock();
}

function showMessage(text, type) {
    const messageEl = document.getElementById('message');
    messageEl.textContent = text;
    messageEl.className = `message ${type}`;
    messageEl.classList.remove('hidden');

    setTimeout(() => {
        messageEl.classList.add('hidden');
    }, 4000);
}

// Allow Enter key to submit officer code
document.addEventListener('keypress', function (e) {
    if (e.key === 'Enter' && document.getElementById('officer-modal').style.display === 'block') {
        verifyOfficer();
    }
});
// Geofence distance control functions
function updateGeofenceDistance() {
    const slider = document.getElementById('distance-slider');
    const valueDisplay = document.getElementById('distance-value');

    if (slider && valueDisplay) {
        geofenceDistance = parseInt(slider.value);
        valueDisplay.textContent = geofenceDistance;

        // Save to localStorage
        localStorage.setItem('choc-geofence-distance', geofenceDistance);

        // Update location status immediately
        updateLocationStatus();

        // Sync with server if connected
        if (socket && socket.connected) {
            socket.emit('update-geofence-distance', { distance: geofenceDistance });
        }

        console.log('Geofence distance updated to:', geofenceDistance + 'm');
    }
}

function loadGeofenceDistance() {
    const saved = localStorage.getItem('choc-geofence-distance');
    if (saved) {
        geofenceDistance = parseInt(saved);
        const slider = document.getElementById('distance-slider');
        const valueDisplay = document.getElementById('distance-value');

        if (slider) slider.value = geofenceDistance;
        if (valueDisplay) valueDisplay.textContent = geofenceDistance;
    }
}