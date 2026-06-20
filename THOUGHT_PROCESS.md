# Architectural Thought Process Sheet

This document outlines the engineering rationale behind Queue Cure '26, explaining how the system addresses race conditions, network lag, clock skew, and reliability concerns under constraints.

---

## 1. Concurrency & Rapid Clicks

### The Problem
If a receptionist double-clicks the **Call Next** or **Add Patient** button rapidly, or has a slow network connection and clicks multiple times out of frustration, duplicate socket events will reach the server. This could result in skipping multiple patients in a row or registering the same patient multiple times.

### The Solution
We address this in two layers:
1. **Client-Side Safeguard (Mistake-proofing):**
   When the button is clicked, it immediately disables (`disabled = true`) and switches its visual state to show a loading spinner. The button is only re-enabled after the server acknowledges the transaction via the Socket.IO event callback.
2. **Server-Side Thread Safety:**
   Node.js runs on a single-threaded event loop. By ensuring that our state mutation functions (in `server/queueState.js`) are fully synchronous (i.e. they do not include any asynchronous operations or `await` clauses), each socket event handler runs to completion before the next one starts. This guarantees that event operations are serialized, eliminating race conditions.

---

## 2. Clock Trust & Skew Prevention

### The Problem
Patients and receptionists might have devices (mobiles, tablets, smart TVs) with local clocks that are out of sync by seconds or hours. If the client calculated the elapsed wait time, the display would differ between devices.

### The Solution
We treat the **Node.js server as the single source of truth for time**:
- All timestamps (`joinedAt`, `consultStartedAt`, `consultEndedAt`) are generated using the server's clock via `Date.now()`.
- Wait ETAs and elapsed durations are calculated server-side in `server/waitTime.js`.
- The frontend clients only render the pre-calculated numbers.

---

## 3. Persistent Connection & Reconnect Handling

### The Problem
Clinics in remote or low-infrastructure areas often experience intermittent Wi-Fi drops. A page refresh or reconnect should not wipe the page blank.

### The Solution
- Socket.IO has built-in auto-reconnect logic.
- Upon a new connection (or reconnection) event, the server automatically fires the latest queue state via `queue:update` *only* to the newly joined client. This guarantees that a device recovering from a network dip or a page refresh immediately displays the correct queue state.

---

## 4. State Persistence & Server Restarts

### Known Scope Limitation
Since this project is scoped as a lightweight hackathon prototype, all patient state is stored **fully in-memory** as a JavaScript object.
- **Limitation:** If the Node service crashes, restarts, or auto-sleeps, all active queue data is lost.
- **Mitigation & Future Enhancements:** In a production setting, this in-memory store should be backed by a simple embedded database:
  1. **SQLite (via `better-sqlite3`):** Excellent choice for single-process, local installations as it writes to a local file with ACID compliance and zero external service overhead.
  2. **Lowdb:** A lightweight JSON-file-backed database, ideal for simple JavaScript object state persistence.

---

## 5. Wait Time Blending Rationale

### The Problem
Relying entirely on a hardcoded "Average Consultation Time" (e.g. 10 minutes) doesn't capture the doctor's actual speed (which varies based on patient severity or time of day). Relying entirely on a simple rolling average is volatile and inaccurate at the start of the day.

### The Solution
We use a **weighted blending algorithm**:
$$T_{avg} = (0.4 \times T_{manual}) + (0.6 \times T_{rolling})$$
- We maintain a rolling array of the last 5 actual consultation durations.
- Blending provides stability when the queue starts, but adapts dynamically as the doctor works through patients.
- Changing the default time at the front desk instantly recalculates wait times for all waiting patients, ensuring immediate feedback.
