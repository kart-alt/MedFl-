const fs = require('fs');
const path = require('path');
const { calculateETAs } = require('./waitTime');

const DB_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DB_DIR, 'queue_db.json');

const state = {
  patients: [],
  currentPatientId: null,
  avgConsultTimeMinutes: 10,
  recentConsultDurations: [], // Holds last 5 actual consult durations in minutes
  nextTokenNumber: 1,
  theme: 'default'
};

// Ensure data directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

function loadState() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(data);
      state.patients = parsed.patients || [];
      state.currentPatientId = parsed.currentPatientId || null;
      state.avgConsultTimeMinutes = parsed.avgConsultTimeMinutes || 10;
      state.recentConsultDurations = parsed.recentConsultDurations || [];
      state.nextTokenNumber = parsed.nextTokenNumber || 1;
      state.theme = parsed.theme || 'default';
    } else {
      saveState();
    }
  } catch (err) {
    console.error('Failed to load state from queue_db.json, using defaults:', err.message);
  }
}

function saveState() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save state to queue_db.json:', err.message);
  }
}

// Initialize state from local database file on boot
loadState();

/**
 * Returns the current state with recalculated ETAs.
 */
function getState() {
  return calculateETAs(state);
}

/**
 * Adds a new patient to the queue.
 * @param {string} name 
 * @param {string} phoneNumber 
 * @returns {Object} The added patient
 */
function addPatient(name, phoneNumber = '') {
  if (!name || !name.trim()) {
    throw new Error('Patient name cannot be empty');
  }

  const patient = {
    id: `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    tokenNumber: state.nextTokenNumber++,
    name: name.trim(),
    phoneNumber: (phoneNumber || '').trim(),
    status: 'waiting',
    joinedAt: Date.now(),
    consultStartedAt: null,
    consultEndedAt: null
  };

  state.patients.push(patient);
  saveState();
  return patient;
}

/**
 * Promotes the next waiting patient to current, and marks current as done.
 */
function callNext() {
  const now = Date.now();
  const currentPatient = state.patients.find(p => p.status === 'current');

  // 1. Mark previous current patient as done and record duration
  if (currentPatient) {
    currentPatient.status = 'done';
    currentPatient.consultEndedAt = now;
    
    if (currentPatient.consultStartedAt) {
      const durationMinutes = (now - currentPatient.consultStartedAt) / 60000;
      // Safeguard against negative or ridiculously short values (e.g. less than 0.1s from double clicks)
      const sanitizedDuration = Math.max(0.1, durationMinutes);
      
      state.recentConsultDurations.push(sanitizedDuration);
      // Keep only the last 5 consults
      if (state.recentConsultDurations.length > 5) {
        state.recentConsultDurations.shift();
      }
    }
  }

  // 2. Find next waiting patient
  const nextPatient = state.patients
    .filter(p => p.status === 'waiting')
    .sort((a, b) => a.joinedAt - b.joinedAt)[0];

  if (nextPatient) {
    nextPatient.status = 'current';
    nextPatient.consultStartedAt = now;
    state.currentPatientId = nextPatient.id;
  } else {
    state.currentPatientId = null;
  }

  saveState();
  return nextPatient || null;
}

/**
 * Removes a patient from the queue (for no-shows).
 * @param {string} id 
 * @returns {boolean} Whether the patient was found and removed
 */
function removePatient(id) {
  const index = state.patients.findIndex(p => p.id === id);
  if (index !== -1) {
    const patient = state.patients[index];
    
    // If we're removing the current patient, we need to clear currentPatientId
    if (patient.status === 'current') {
      state.currentPatientId = null;
    }
    
    state.patients.splice(index, 1);
    saveState();
    return true;
  }
  return false;
}

/**
 * Sets the average default consult time.
 * @param {number} minutes 
 */
function setAvgTime(minutes) {
  const parsed = parseInt(minutes, 10);
  if (isNaN(parsed) || parsed <= 0) {
    throw new Error('Average consult time must be a positive integer');
  }
  state.avgConsultTimeMinutes = parsed;
  saveState();
}

/**
 * Sets the active clinic color theme accent.
 * @param {string} themeName
 */
function setTheme(themeName) {
  state.theme = themeName || 'default';
  saveState();
}

/**
 * Resets the queue state (useful for tests or starting a new day)
 */
function resetState() {
  state.patients = [];
  state.currentPatientId = null;
  state.avgConsultTimeMinutes = 10;
  state.recentConsultDurations = [];
  state.nextTokenNumber = 1;
  state.theme = 'default';
  saveState();
}

module.exports = {
  getState,
  addPatient,
  callNext,
  removePatient,
  setAvgTime,
  setTheme,
  resetState
};
