# PONG — Multiplayer

A classic Pong game playable solo (2 players on one keyboard) or online with a friend via a shareable link — no server required.

> **Vibecoded** — this project was entirely generated through AI-assisted development.

## Play

Open `index.html` directly in your browser. No build step, no server, no dependencies to install.

For multiplayer, the host needs to be reachable by the guest (same network, or hosted on GitHub Pages).

## Features

- Classic Pong physics: ball angle varies by hit position, speed increases each rally
- **Solo mode** — 2 players on one keyboard
- **Multiplayer** — serverless P2P via WebRTC, host shares a link to invite opponent
- Real-time score sync on both screens
- First to 7 points wins

## Controls

| Player | Keys |
|---|---|
| Left paddle (Host / Player 1) | `W` up · `S` down |
| Right paddle (Guest / Player 2) | `↑` up · `↓` down |
| Restart after game over | `R` |

## How Multiplayer Works

1. Host clicks **Host Multiplayer Game** — a shareable link is generated
2. Host copies and sends the link to the opponent
3. Opponent opens the link and clicks **Join Game**
4. WebRTC peer-to-peer connection is established — game starts

The host's browser runs the game simulation and streams state (ball position, paddles, score) to the guest at 60 fps. The guest sends only their paddle position back. No data ever touches a server after the initial handshake.

## Tech Stack

| Layer | Technology |
|---|---|
| Game engine | Vanilla JS + Canvas 2D API |
| Multiplayer transport | WebRTC data channels |
| P2P signaling (handshake only) | [PeerJS](https://peerjs.com) (free public broker) |
| Hosting | GitHub Pages (static, no backend) |
| Build | None — single `index.html` file |
