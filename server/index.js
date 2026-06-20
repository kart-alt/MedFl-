const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const queueState = require('./queueState');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

const PORT = process.env.PORT || 3000;

// Serve static assets from the public folder
app.use(express.static(path.join(__dirname, '../public')));

// Explicit page routes
app.get('/reception', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/reception.html'));
});

app.get('/wait', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/wait.html'));
});

app.get('/', (req, res) => {
  res.redirect('/wait');
});

// Socket.IO event handler
io.on('connection', (socket) => {
  // 1. Immediately emit current state to newly connected client
  socket.emit('queue:update', queueState.getState());

  // 2. Handle patient:add
  socket.on('patient:add', (data, callback) => {
    try {
      if (!data || !data.name) {
        throw new Error('Name is required');
      }
      const newPatient = queueState.addPatient(data.name, data.phoneNumber);
      
      // Broadcast update to all clients
      io.emit('queue:update', queueState.getState());
      
      // Acknowledge to sender with created patient details
      if (typeof callback === 'function') {
        callback({ success: true, patient: newPatient });
      }
    } catch (err) {
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  // 3. Handle queue:callNext
  socket.on('queue:callNext', (data, callback) => {
    try {
      queueState.callNext();
      
      const currentState = queueState.getState();
      
      // Broadcast update to all clients
      io.emit('queue:update', currentState);
      
      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  // 4. Handle settings:setAvgTime
  socket.on('settings:setAvgTime', (data, callback) => {
    try {
      if (!data || typeof data.minutes === 'undefined') {
        throw new Error('Minutes duration is required');
      }
      queueState.setAvgTime(data.minutes);
      
      // Broadcast update to all clients
      io.emit('queue:update', queueState.getState());
      
      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  // 5. Handle patient:remove
  socket.on('patient:remove', (data, callback) => {
    try {
      if (!data || !data.id) {
        throw new Error('Patient ID is required');
      }
      const success = queueState.removePatient(data.id);
      if (!success) {
        throw new Error('Patient not found');
      }
      
      // Broadcast update to all clients
      io.emit('queue:update', queueState.getState());
      
      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  // 6. Handle settings:setTheme
  socket.on('settings:setTheme', (data, callback) => {
    try {
      if (!data || !data.theme) {
        throw new Error('Theme name is required');
      }
      queueState.setTheme(data.theme);
      
      // Broadcast update to all clients
      io.emit('queue:update', queueState.getState());
      
      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  socket.on('disconnect', () => {
    // Socket.IO cleans up connection automatically
  });
});

// Start the server
server.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🚀 Queue Cure '26 Server listening on port ${PORT}`);
  console.log(`   - Reception Board: http://localhost:${PORT}/reception`);
  console.log(`   - Waiting Board  : http://localhost:${PORT}/wait`);
  console.log(`==================================================`);
});
