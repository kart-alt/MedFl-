/**
 * Queue Cure '26 — Client Controller
 * 
 * Manages socket connection, user actions, mistake-proofing, and page-specific rendering.
 * Implements a synthesizer voice call-out on the wait board.
 */

const socket = io();

// State variables
let localState = null;
let lastCurrentPatientId = null;
let audioContext = null;

// Determine page context
const isReceptionPage = window.location.pathname.includes('/reception');
const isWaitPage = window.location.pathname.includes('/wait');

// Initialize Web Audio Context on first interaction to bypass browser policies
function initAudio() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
}

// Register Service Worker for Offline-First PWA Capabilities
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('SW registered successfully with scope:', reg.scope))
      .catch(err => console.warn('SW registration failed:', err));
  });
}

// ----------------------------------------------------
// LIVE CLOCK COMPONENT
// ----------------------------------------------------
function startClock() {
  const clockTime = document.getElementById('clockTime');
  const clockDate = document.getElementById('clockDate');
  if (!clockTime || !clockDate) return;

  function update() {
    const now = new Date();
    
    // Format Time: HH:MM:SS AM/PM
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const hoursStr = String(hours).padStart(2, '0');
    clockTime.textContent = `${hoursStr}:${minutes}:${seconds} ${ampm}`;

    // Format Date: Short Day, Mon DD, YYYY
    const options = { weekday: 'short', month: 'short', day: '2-digit', year: 'numeric' };
    clockDate.textContent = now.toLocaleDateString('en-US', options);
  }
  
  update();
  setInterval(update, 1000);
}

document.addEventListener('DOMContentLoaded', startClock);

// ----------------------------------------------------
// CONNECTION STATUS HANDLERS
// ----------------------------------------------------
socket.on('connect', () => {
  updateNetworkBadge(true);
});

socket.on('disconnect', () => {
  updateNetworkBadge(false);
});

window.addEventListener('online', () => {
  updateNetworkBadge(socket.connected);
});

window.addEventListener('offline', () => {
  updateNetworkBadge(false);
});

function updateNetworkBadge(isConnected) {
  const badge = document.getElementById('networkStatus');
  const text = document.getElementById('networkText');
  if (badge && text) {
    const dot = badge.querySelector('.network-dot');
    
    if (!navigator.onLine) {
      // Offline mode
      badge.classList.add('disconnected');
      text.textContent = 'Offline Mode';
      badge.style.borderColor = 'rgba(245, 158, 11, 0.4)';
      badge.style.color = 'var(--color-warning)';
      badge.style.background = 'rgba(245, 158, 11, 0.1)';
      if (dot) {
        dot.style.backgroundColor = 'var(--color-warning)';
        dot.style.boxShadow = '0 0 8px var(--color-warning)';
      }
    } else if (isConnected) {
      // Online and connected to Socket
      badge.classList.remove('disconnected');
      text.textContent = 'Connected';
      badge.style.borderColor = '';
      badge.style.color = '';
      badge.style.background = '';
      if (dot) {
        dot.style.backgroundColor = '';
        dot.style.boxShadow = '';
      }
    } else {
      // Online but socket server is down
      badge.classList.add('disconnected');
      text.textContent = 'Disconnected';
      badge.style.borderColor = '';
      badge.style.color = '';
      badge.style.background = '';
      if (dot) {
        dot.style.backgroundColor = '';
        dot.style.boxShadow = '';
      }
    }
  }
}

// ----------------------------------------------------
// SOUND & VOICE ANNOUNCEMENT UTILITIES
// ----------------------------------------------------
function getAudioSettings() {
  return {
    volume: parseFloat(localStorage.getItem('qc_volume') ?? '0.7'),
    rate: parseFloat(localStorage.getItem('qc_rate') ?? '0.9'),
    pitch: parseFloat(localStorage.getItem('qc_pitch') ?? '1.0'),
    voiceURI: localStorage.getItem('qc_voiceURI') ?? ''
  };
}

function playChimeAndVoice(token, name) {
  try {
    initAudio();
    if (audioContext && audioContext.state === 'suspended') {
      audioContext.resume();
    }

    const settings = getAudioSettings();

    // Play synthesized bell chime
    if (audioContext) {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      
      osc.connect(gain);
      gain.connect(audioContext.destination);
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, audioContext.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, audioContext.currentTime + 0.15); // E5
      osc.frequency.setValueAtTime(783.99, audioContext.currentTime + 0.3); // G5
      
      // Use configured volume setting
      gain.gain.setValueAtTime(settings.volume * 0.35, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.8);
      
      osc.start(audioContext.currentTime);
      osc.stop(audioContext.currentTime + 0.85);
    }

    // Speak patient name after chime
    setTimeout(() => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        
        const utterance = new SpeechSynthesisUtterance(
          `Token number ${token}. ${name}. Please proceed to the doctor.`
        );
        utterance.volume = settings.volume;
        utterance.rate = settings.rate;
        utterance.pitch = settings.pitch;
        
        const voices = window.speechSynthesis.getVoices();
        let targetVoice = null;
        if (settings.voiceURI) {
          targetVoice = voices.find(v => v.voiceURI === settings.voiceURI);
        }
        if (!targetVoice) {
          // Fallback to standard English voice
          targetVoice = voices.find(v => v.lang.includes('en-IN') || v.lang.includes('en-GB') || v.lang.includes('en-US'));
        }
        if (targetVoice) {
          utterance.voice = targetVoice;
        }
        
        window.speechSynthesis.speak(utterance);
      }
    }, 450);
  } catch (err) {
    console.warn('Audio/Speech announcement failed:', err);
  }
}

// Listen for updates from the server
socket.on('queue:update', (state) => {
  localState = state;
  
  // Apply color theme dynamically on both views
  if (state.theme) {
    document.body.setAttribute('data-theme', state.theme);
    
    // On reception page, mark the active theme selector button
    if (isReceptionPage) {
      document.querySelectorAll('.theme-btn').forEach(btn => {
        if (btn.getAttribute('data-theme-name') === state.theme) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });
    }
  }
  
  if (isReceptionPage) {
    renderReceptionPage(state);
  } else if (isWaitPage) {
    renderWaitPage(state);
  }
});

// Allow voice initialization on click anywhere on wait page
if (isWaitPage) {
  document.addEventListener('click', () => {
    initAudio();
    console.log('Audio Context initialized via user gesture');
  }, { once: true });
}

// ----------------------------------------------------
// RECEPTIONIST SCREEN MODULE
// ----------------------------------------------------
if (isReceptionPage) {
  const btnCallNext = document.getElementById('btnCallNext');
  const btnAddPatient = document.getElementById('btnAddPatient');
  const addPatientForm = document.getElementById('addPatientForm');
  const patientNameInput = document.getElementById('patientName');
  const avgTimeInput = document.getElementById('avgTimeInput');
  const queueTableBody = document.getElementById('queueTableBody');
  const tableEmptyState = document.getElementById('tableEmptyState');
  
  const statWaiting = document.getElementById('statWaiting');
  const statServing = document.getElementById('statServing');

  // Submit new patient (mistake-proofed)
  addPatientForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = patientNameInput.value.trim();
    if (!name) return;

    btnAddPatient.disabled = true;
    const originalContent = btnAddPatient.innerHTML;
    btnAddPatient.innerHTML = '<div class="spinner"></div> <span>Adding...</span>';

    socket.emit('patient:add', { name }, (response) => {
      btnAddPatient.disabled = false;
      btnAddPatient.innerHTML = originalContent;
      
      if (response && response.success) {
        patientNameInput.value = '';
        patientNameInput.focus();
      } else {
        alert('Error adding patient: ' + (response ? response.error : 'Unknown error'));
      }
    });
  });

  // Call next patient (mistake-proofed)
  btnCallNext.addEventListener('click', () => {
    const waitingPatients = localState.patients.filter(p => p.status === 'waiting');
    if (waitingPatients.length === 0) return;

    btnCallNext.disabled = true;
    const originalContent = btnCallNext.innerHTML;
    btnCallNext.innerHTML = '<div class="spinner"></div> <span>Calling Next...</span>';

    socket.emit('queue:callNext', {}, (response) => {
      btnCallNext.disabled = false;
      btnCallNext.innerHTML = originalContent;
      
      if (response && !response.success) {
        alert('Error calling next patient: ' + response.error);
      }
    });
  });

  // Average time configuration
  avgTimeInput.addEventListener('change', () => {
    const minutes = parseInt(avgTimeInput.value, 10);
    if (isNaN(minutes) || minutes <= 0) return;
    
    socket.emit('settings:setAvgTime', { minutes }, (response) => {
      if (response && !response.success) {
        alert('Error setting default time: ' + response.error);
      }
    });
  });

  // Color theme selection listener
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosenTheme = btn.getAttribute('data-theme-name');
      socket.emit('settings:setTheme', { theme: chosenTheme }, (response) => {
        if (response && !response.success) {
          alert('Error setting theme: ' + response.error);
        }
      });
    });
  });

  function renderReceptionPage(state) {
    // 1. Update stats
    const waitingCount = state.patients.filter(p => p.status === 'waiting').length;
    statWaiting.textContent = waitingCount;

    const currentPatient = state.patients.find(p => p.status === 'current');
    if (currentPatient) {
      statServing.textContent = `#${currentPatient.tokenNumber}`;
      statServing.style.color = 'var(--color-success)';
    } else {
      statServing.textContent = 'None';
      statServing.style.color = 'var(--text-secondary)';
    }

    // 2. Enable/disable buttons based on state
    btnCallNext.disabled = (waitingCount === 0);

    // Sync manual avg time input
    if (avgTimeInput && state.avgConsultTimeMinutes) {
      avgTimeInput.value = state.avgConsultTimeMinutes;
    }

    // 3. Render patient list
    queueTableBody.innerHTML = '';
    
    if (state.patients.length === 0) {
      tableEmptyState.style.display = 'block';
    } else {
      tableEmptyState.style.display = 'none';
      
      const current = state.patients.filter(p => p.status === 'current');
      const waiting = state.patients.filter(p => p.status === 'waiting').sort((a,b) => a.joinedAt - b.joinedAt);
      const done = state.patients.filter(p => p.status === 'done').sort((a,b) => b.consultEndedAt - a.consultEndedAt).slice(0, 5);

      const combined = [...current, ...waiting, ...done];

      combined.forEach(p => {
        const tr = document.createElement('tr');
        
        if (p.status === 'current') {
          tr.style.background = 'rgba(16, 185, 129, 0.04)';
        }

        // Token column
        const tdToken = document.createElement('td');
        tdToken.innerHTML = `<span class="token-pill">${p.tokenNumber}</span>`;
        tr.appendChild(tdToken);

        // Name column
        const tdName = document.createElement('td');
        tdName.style.fontWeight = '600';
        tdName.textContent = p.name;
        tr.appendChild(tdName);

        // Status column
        const tdStatus = document.createElement('td');
        let badgeText = p.status;
        if (p.status === 'current') badgeText = 'Serving';
        tdStatus.innerHTML = `
          <span class="status-badge ${p.status}">
            <span class="badge-dot"></span>
            ${badgeText}
          </span>
        `;
        tr.appendChild(tdStatus);

        // ETA column
        const tdETA = document.createElement('td');
        if (p.status === 'current') {
          tdETA.innerHTML = `<span style="color: var(--color-success); font-weight: 500;">Active</span>`;
        } else if (p.status === 'done') {
          tdETA.innerHTML = `<span style="color: var(--text-muted);">Ended</span>`;
        } else {
          tdETA.innerHTML = `<span style="color: var(--color-warning); font-weight: 600;">~${p.estimatedWaitMinutes}m</span>`;
        }
        tr.appendChild(tdETA);

        // Actions column (for no-shows / removals)
        const tdActions = document.createElement('td');
        if (p.status === 'waiting' || p.status === 'current') {
          const btnRemove = document.createElement('button');
          btnRemove.className = 'action-btn-sm';
          btnRemove.title = 'Remove Patient';
          btnRemove.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              <line x1="10" y1="11" x2="10" y2="17"></line>
              <line x1="14" y1="11" x2="14" y2="17"></line>
            </svg>
          `;
          btnRemove.addEventListener('click', () => {
            if (confirm(`Are you sure you want to remove patient "${p.name}" (Token #${p.tokenNumber}) from the queue?`)) {
              btnRemove.disabled = true;
              socket.emit('patient:remove', { id: p.id }, (response) => {
                if (response && !response.success) {
                  alert('Error removing patient: ' + response.error);
                  btnRemove.disabled = false;
                }
              });
            }
          });
          tdActions.appendChild(btnRemove);
        } else {
          tdActions.innerHTML = `<span style="color: var(--text-muted); font-size: 0.8rem;">—</span>`;
        }
        tr.appendChild(tdActions);

        queueTableBody.appendChild(tr);
      });
    }
  }
}

// ----------------------------------------------------
// WAITING ROOM BOARD MODULE (TV SCREEN)
// ----------------------------------------------------
if (isWaitPage) {
  const servingToken = document.getElementById('servingToken');
  const servingName = document.getElementById('servingName');
  const servingBadge = document.getElementById('servingBadge');
  const totalWaitingCount = document.getElementById('totalWaitingCount');
  const queueCardsContainer = document.getElementById('queueCardsContainer');
  const cardsEmptyState = document.getElementById('cardsEmptyState');

  // Floating Settings Controls
  const floatingSettingsBtn = document.getElementById('floatingSettingsBtn');
  const settingsDrawer = document.getElementById('settingsDrawer');
  const voiceSelect = document.getElementById('voiceSelect');
  const volumeRange = document.getElementById('volumeRange');
  const volumeValue = document.getElementById('volumeValue');
  const rateRange = document.getElementById('rateRange');
  const rateValue = document.getElementById('rateValue');
  const pitchRange = document.getElementById('pitchRange');
  const pitchValue = document.getElementById('pitchValue');
  const btnTestSpeech = document.getElementById('btnTestSpeech');

  // Announcement Overlay Elements
  const announcementOverlay = document.getElementById('announcementOverlay');
  const overlayToken = document.getElementById('overlayToken');
  const overlayName = document.getElementById('overlayName');

  function showAnnouncementOverlay(token, name) {
    if (!announcementOverlay || !overlayToken || !overlayName) return;
    
    overlayToken.textContent = `#${token}`;
    overlayName.textContent = name;
    
    announcementOverlay.style.display = 'flex';
    
    // Automatically hide called patient overlay after 5.5s
    setTimeout(() => {
      announcementOverlay.style.display = 'none';
    }, 5500);
  }

  // Toggle drawer open/close
  floatingSettingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    settingsDrawer.classList.toggle('open');
  });

  document.addEventListener('click', (e) => {
    if (settingsDrawer && !settingsDrawer.contains(e.target) && e.target !== floatingSettingsBtn) {
      settingsDrawer.classList.remove('open');
    }
  });

  // Populate list of speech synthesis voices
  function populateVoiceList() {
    if (typeof speechSynthesis === 'undefined') return;
    const voices = speechSynthesis.getVoices();
    voiceSelect.innerHTML = '<option value="">System Default</option>';
    
    // Sort and filter for english languages primarily
    const englishVoices = voices.filter(v => v.lang.toLowerCase().includes('en'));
    const list = englishVoices.length > 0 ? englishVoices : voices;
    
    list.forEach(voice => {
      const option = document.createElement('option');
      option.textContent = `${voice.name} (${voice.lang})`;
      option.value = voice.voiceURI;
      voiceSelect.appendChild(option);
    });

    const savedVoice = localStorage.getItem('qc_voiceURI');
    if (savedVoice) {
      voiceSelect.value = savedVoice;
    }
  }

  populateVoiceList();
  if (typeof speechSynthesis !== 'undefined' && speechSynthesis.onvoiceschanged !== undefined) {
    speechSynthesis.onvoiceschanged = populateVoiceList;
  }

  // Load configuration from LocalStorage
  const savedVol = localStorage.getItem('qc_volume');
  if (savedVol) {
    volumeRange.value = savedVol;
    volumeValue.textContent = `${Math.round(savedVol * 100)}%`;
  }
  const savedRate = localStorage.getItem('qc_rate');
  if (savedRate) {
    rateRange.value = savedRate;
    rateValue.textContent = `${savedRate}x`;
  }
  const savedPitch = localStorage.getItem('qc_pitch');
  if (savedPitch) {
    pitchRange.value = savedPitch;
    pitchValue.textContent = savedPitch;
  }

  // Save changes to localStorage on adjustments
  voiceSelect.addEventListener('change', () => {
    localStorage.setItem('qc_voiceURI', voiceSelect.value);
  });
  volumeRange.addEventListener('input', () => {
    localStorage.setItem('qc_volume', volumeRange.value);
    volumeValue.textContent = `${Math.round(volumeRange.value * 100)}%`;
  });
  rateRange.addEventListener('input', () => {
    localStorage.setItem('qc_rate', rateRange.value);
    rateValue.textContent = `${rateRange.value}x`;
  });
  pitchRange.addEventListener('input', () => {
    localStorage.setItem('qc_pitch', pitchRange.value);
    pitchValue.textContent = pitchRange.value;
  });

  // Test current configuration
  btnTestSpeech.addEventListener('click', () => {
    playChimeAndVoice("99", "Test Patient");
  });

  function renderWaitPage(state) {
    // 1. Update Current Serving Patient
    const currentPatient = state.patients.find(p => p.status === 'current');
    if (currentPatient) {
      servingToken.textContent = `#${currentPatient.tokenNumber}`;
      servingName.textContent = currentPatient.name;
      servingBadge.style.display = 'inline-flex';
      
      // Trigger overlay and announcements if a new patient has been called
      if (lastCurrentPatientId !== currentPatient.id) {
        showAnnouncementOverlay(currentPatient.tokenNumber, currentPatient.name);
        playChimeAndVoice(currentPatient.tokenNumber, currentPatient.name);
        lastCurrentPatientId = currentPatient.id;
      }
    } else {
      servingToken.textContent = '—';
      servingName.textContent = 'No Active Consultation';
      servingBadge.style.display = 'none';
      lastCurrentPatientId = null;
    }

    // 2. Render Waiting Queue Cards
    const waitingPatients = state.patients
      .filter(p => p.status === 'waiting')
      .sort((a,b) => a.joinedAt - b.joinedAt);

    totalWaitingCount.textContent = `${waitingPatients.length} waiting`;
    queueCardsContainer.innerHTML = '';

    if (waitingPatients.length === 0) {
      cardsEmptyState.style.display = 'block';
    } else {
      cardsEmptyState.style.display = 'none';

      waitingPatients.forEach((p, idx) => {
        const card = document.createElement('div');
        card.className = 'queue-card-item';
        
        const isNextUp = (idx === 0);
        if (isNextUp) {
          card.classList.add('next-up-card');
        }

        card.innerHTML = `
          <div class="queue-card-left">
            <div class="queue-card-token">#${p.tokenNumber}</div>
            <div class="queue-card-details">
              <div class="queue-card-name">${p.name}</div>
              <div class="queue-card-position">
                ${isNextUp ? '⚡ Next Up' : `Position ${idx + 1} in line`}
              </div>
            </div>
          </div>
          <div class="queue-card-eta">
            <div class="eta-time">~${p.estimatedWaitMinutes}m</div>
            <div class="eta-label">Estimated Wait</div>
          </div>
        `;
        queueCardsContainer.appendChild(card);
      });
    }
  }
}

