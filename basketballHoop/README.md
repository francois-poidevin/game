# 🏀 Basketball Hoop — Multiplayer

A browser-based 2-player basketball game built with WebRTC peer-to-peer networking and 2D physics.

> **Vibecoding project** — built iteratively through natural language prompts, no manual code writing.

---

## Concept

Two players compete to score into a hoop mounted on the right wall of the court. First to **10 points** wins.

Each player controls their own ball. Click to freeze it, drag forward in the direction you want to shoot, release to launch. Balls obey gravity, bounce off walls and each other, and must pass cleanly through the hoop rim to score.

---

## How to Play

1. **Host** opens the game and clicks **Host Game** — a shareable link is generated
2. **Guest** opens that link — the game auto-connects, no extra steps
3. Click your ball (red = you, blue = opponent) to freeze it
4. Drag forward toward the hoop
5. Release to shoot — the further you drag, the more power
6. First to **10 points** wins — press **R** to restart

---

## Technologies

| Layer | Technology |
|---|---|
| Networking | [PeerJS](https://peerjs.com/) (WebRTC data channels) |
| Physics | [Matter.js](https://brm.io/matter-js/) (rigid body, gravity, collision) |
| Rendering | HTML5 Canvas 2D API |
| Signaling | PeerJS cloud signaling server (no backend needed) |
| Stack | Vanilla HTML/CSS/JS — single file, zero build step |

### WebRTC / PeerJS

PeerJS wraps the browser's native WebRTC API and provides a free signaling server. The host gets a unique peer ID embedded in a URL hash (`#peer=<id>`). The guest opens that URL and connects directly — after the handshake all game data flows peer-to-peer with no server in the middle.

Game state (ball position, velocity, score) is sent at ~30 fps over an unreliable data channel for low latency.

### Matter.js Physics

Each player's ball is a full rigid body with gravity, restitution (bounciness), friction, and air drag. The hoop rims are static circle bodies. Ball-to-ball collision is enabled via Matter.js collision filters so the two balls can knock each other off course. Scoring is detected by tracking when a ball crosses the hoop plane downward within the gap between the two rims.

---

## Running Locally

Open `http://localhost:8080/basketballHoop/index.html`.

---

## Future Features

- 🌬️ **Wind** — a directional force applied each round that curves the ball's trajectory, shown as an on-screen indicator
- 🌧️ **Rain** — increases ball weight (gravity multiplier), making high arcs harder and requiring more power
- ⚡ **Random disturbance events** — mid-flight gusts, sudden gravity shifts, or slippery rims that trigger unpredictably during a round
- 🏟️ More court layouts and hoop positions
- 📱 Better mobile / touch support
