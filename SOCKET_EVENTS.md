# Socket.IO Event Reference

This document visualizes the real-time bidirectional communication channels between the thin-client browsers and the centralized Express Node.js server.

---

## Interactive Flow Sequence

```mermaid
sequenceDiagram
    participant Client as Client (Reception or Wait Board)
    participant Server as Node + Socket.IO Server

    Note over Client, Server: 1. Initialization
    Client->>Server: HTTP GET /wait or /reception
    Server-->>Client: Serve HTML/CSS/JS Assets
    Client->>Server: io.connect() (WebSocket)
    Server-->>Client: emit 'queue:update' with full state

    Note over Client, Server: 2. Operation: Add Patient (Receptionist)
    Client->>Server: emit 'patient:add' { name: "Rohan" }
    Note over Server: Server validates name, creates patient,<br/>recalculates live ETAs
    Server-->>Client: callback { success: true }
    Server->>Client: broadcast 'queue:update' { full state }

    Note over Client, Server: 3. Operation: Call Next (Receptionist)
    Client->>Server: emit 'queue:callNext' {}
    Note over Server: Server sets current done, moves next waiting to current,<br/>records consult duration, recalculates ETAs
    Server-->>Client: callback { success: true }
    Server->>Client: broadcast 'queue:update' { full state } (Triggers voice chime on wait board!)

    Note over Client, Server: 4. Operation: Adjust Average Time (Receptionist)
    Client->>Server: emit 'settings:setAvgTime' { minutes: 12 }
    Note over Server: Server updates default time,<br/>recalculates all waiting ETAs
    Server-->>Client: callback { success: true }
    Server->>Client: broadcast 'queue:update' { full state }

    Note over Client, Server: 5. Operation: Remove No-show (Receptionist)
    Client->>Server: emit 'patient:remove' { id: "p_123" }
    Note over Server: Server deletes patient,<br/>recalculates remaining wait times
    Server-->>Client: callback { success: true }
    Server->>Client: broadcast 'queue:update' { full state }
```

---

## Detailed Event Catalog

### 1. `connection` (Client -> Server)
* **Description:** Fired automatically when a browser tab loads the client script and establishes a socket handshake.
* **Server Action:** Queries the in-memory data store, executes a live wait-time computation loop, and returns the full JSON state back to the connection socket *only* (avoiding full-room broadcasts on simple joins).

### 2. `patient:add` (Client -> Server)
* **Payload Structure:**
  ```json
  { "name": "Patient Name" }
  ```
* **Mistake-proofing:** Validation catches empty or space-only strings on both the front-end and the server.
* **Server Action:** Stamps `joinedAt`, assigns token number, appends to the patient array, recalculates wait list ETAs, and emits `queue:update` to all connections.

### 3. `queue:callNext` (Client -> Server)
* **Payload Structure:** `{}` (Empty)
* **Server Action:**
  - Converts active current patient status to `done`.
  - Stamps end time and calculates actual consult duration in minutes.
  - Appends the duration to a rolling memory list (size 5 limit).
  - Selects the earliest waiting patient, converts status to `current`, and stamps `consultStartedAt`.
  - Recalculates remaining wait times using the blended average, then broadcasts.

### 4. `settings:setAvgTime` (Client -> Server)
* **Payload Structure:**
  ```json
  { "minutes": 15 }
  ```
* **Server Action:** Sets the base consultation duration, recalculates waiting ETAs, and broadcasts the state.

### 5. `patient:remove` (Client -> Server)
* **Payload Structure:**
  ```json
  { "id": "p_1718700000000_3a8" }
  ```
* **Server Action:** Deletes the specified patient from memory, recalculates wait lists, and broadcasts.
