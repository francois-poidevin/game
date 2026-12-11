# Games

A collection of browser games — vibecoded with AI assistance.

No build step, no framework, no server. Every game runs directly from its `index.html`.

## Play

Open `index.html` at the root to browse the collection, or go straight to a game folder.

Hosted on **GitHub Pages** → `https://<user>.github.io/game/`

## Games

| Game | Folder | Description |
|---|---|---|
| 🏓 Pong | [`pong/`](pong/) | Classic arcade Pong — solo (1 keyboard) or multiplayer P2P via WebRTC |
| 🏀 Basketball Hoop | [`basketballHoop/`](basketballHoop/) | Shoot into the hoop — 2-player P2P via WebRTC, 2D physics with Matter.js |
| 🪖 Tanks | [`tanks/`](tanks/) | 3D tank battle for up to 4 — local, vs AI, or P2P via WebRTC, with bonuses (heal, nuke, smoke) |

## Tech

- Vanilla JS + Canvas 2D — no framework (Tanks uses [Three.js](https://threejs.org) for 3D)
- WebRTC (via [PeerJS](https://peerjs.com)) for serverless P2P multiplayer
- Static hosting on GitHub Pages

## Vibecoded

This project was entirely generated through AI-assisted development (vibecoding).
