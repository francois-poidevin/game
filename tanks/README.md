# TANKS! — 3D Multiplayer

A 3D top-down tank battle for up to 4 players: local on one keyboard, online with friends, or against the computer. Fully client-side — no server required.

> **Vibecoded** — this project was entirely generated through AI-assisted development.

## Play

ES modules need an HTTP origin, so run a static server (or use GitHub Pages):

```bash
cd tanks && python3 -m http.server 8000   # then open http://localhost:8000
```

## Features

- Isometric 3D (Three.js), 3 levels: Jungle, Desert, Moon — each with its own layout, in 3 sizes (Small, Medium, Large)
- Game modes: first to 5 round wins, or a timed deathmatch (30 s / 1 min / 3 min): tanks respawn after 2 s (2 s shield), kills and deaths are counted, and a podium ranks players by kills, then K/D ratio, then fewer deaths
- 3 tank types: Standard, Scout, Heavy (speed, armour, firepower, range, reload)
- Hold fire to charge the shot, release to launch; per-tank reload time
- Large arena with cover: buildings, containers, crates, water tanks, rocks, trees
- Bonuses on the map: **heal**, one-shot **nuke**, **smoke grenade**, 6 s **speed boost**, blue **freeze mine** (electrifies and freezes a tank for 2 s), red **bomb mine** (blows after 5 s or on contact)
- Local game (up to 2 humans + AI), or online: host shares a room code / invite link
- AI opponents, round system — first to 5 round wins
- Touch controls (joystick + fire + smoke) on mobile

## Controls

| Player | Move | Fire | Smoke | Mine |
|---|---|---|---|---|
| Player 1 (also online) | `W A S D` | `Space` or left click | `E` or right click | `Q` |
| Player 2 (local) | Arrow keys | `Enter` | `Right Shift` | `Right Ctrl` or `.` |
| `M` | mute | | |

## How Multiplayer Works

The host's browser runs the whole simulation and streams snapshots (20 Hz) to the other players over WebRTC (PeerJS). Guests only send their inputs. Rooms are named by a 4-letter code via the public PeerJS broker. If the host leaves, the game ends.

## Structure

| File | Role |
|---|---|
| `js/levels.js` | Level layouts (3 themes x 3 sizes) |
| `js/sim.js` | Game rules, physics, AI, pickups |
| `js/view.js` | Three.js scene, models, effects, camera |
| `js/net.js` | PeerJS host/join wrapper |
| `js/audio.js` | Procedural sound and music |
| `js/main.js` | UI, input, game loop |
| `vendor/` | Three.js and PeerJS |

## License

Apache License 2.0 — see [`LICENSE`](LICENSE). Bundled third-party libraries in `vendor/` (Three.js, PeerJS) keep their own MIT licenses.
