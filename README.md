# Queue Cure '26 🩺

A real-time clinic queue management system designed to replace physical paper token slips in local clinics. Built to run on lightweight hardware (such as a front desk Android tablet and a waiting room TV) over a single persistent Node.js process.

---

## 🚀 Key Features

* **Real-time Live Sync (WebSocket):** Built on Socket.IO, updates broadcast to all connected views in real time without refreshing.
* **Blended Wait Time ETA:** Computes live ETAs server-side using a blended formula: $40\%$ receptionist-configured default + $60\%$ rolling average of the last 5 actual consultation durations.
* **Mistake-Proofed Reception UI:** Implements button debouncing (immediate disable on click), input validation (whitespace checking), and empty-queue protections to prevent race conditions or double clicks.
* **glanceable Airport-Style Wait Board:** High-contrast layout designed for smart TVs or wall-mounted tablets.
* **Voice & Audio Announcements:** Emits a pleasant chime followed by a Text-to-Speech callout (e.g., *"Token number 3, Priya, please proceed to the doctor"*) automatically when the receptionist calls the next patient.
* **Robust Reconnection:** Instantly pushes the complete current state upon connection/reconnection to prevent blank states.

---

## 📁 Directory Structure

```
queue-cure/
├── server/
│   ├── index.js             # Main server bootstrap (Express + Socket.IO)
│   ├── queueState.js        # In-memory queue state & mutation handlers
│   └── waitTime.js          # Blended rolling ETA calculation logic
├── public/
│   ├── reception.html       # Reception control board HTML
│   ├── wait.html            # Waiting room TV display HTML
│   ├── style.css            # Dark glassmorphism stylesheet
│   └── client.js            # Shared Socket.IO client logic (announcements, routing)
├── package.json             # NPM dependencies & scripts
├── SOCKET_EVENTS.md         # WebSocket event schema & diagram
├── THOUGHT_PROCESS.md       # Edge cases, clock trust, & recovery documentation
└── README.md                # This instructions file
```

---

## 🛠️ Local Setup & Execution

### Prerequisites
Make sure [Node.js](https://nodejs.org/) (v16+) is installed on your computer.

### 1. Install Dependencies
Run the following command in the project root directory:
```bash
npm install
```

### 2. Start the Server
Run the development command:
```bash
npm start
```

This starts the application on port `3000`.

### 3. Open the Screens
* **Receptionist Dashboard:** [http://localhost:3000/reception](http://localhost:3000/reception)
* **Waiting Room Display:** [http://localhost:3000/wait](http://localhost:3000/wait)

---

## 🧪 Quick Test Guide

1. Open **two browser windows side-by-side**: one on the `/reception` route and one on the `/wait` route.
2. Click anywhere on the `/wait` route page (this registers user interaction, enabling the browser to play chimes and voice announcements).
3. On the `/reception` page, type a name and click **Add to Queue**. Verify the token immediately appears on both screens.
4. Click **Call Next Patient** on `/reception`.
   - Verify that the wait screen displays the name in large text under "Now Serving".
   - Listen for the audio chime and text-to-speech announcement.
5. Add several patients. Note how their wait times increase dynamically based on the configured average consult duration.
6. Trigger the "Remove" button next to a patient in the reception view and verify that wait times update in real-time for subsequent patients.
7. Change the **Average Consultation Duration** setting and verify that all wait ETAs update instantly on both screens.
8. Unplug your network or refresh either page; observe how the application automatically retrieves the current state and restores visual alignment immediately.
