# Auto Rally 🛺

A simple, mobile-friendly HTML5 Canvas auto-rickshaw racing game. Dodge obstacles, collect coins and turbo power-ups, and complete 3 laps as fast as possible.

## Features

- **Smooth Controls**: Steer left and right using keyboard (`ArrowLeft` / `ArrowRight` or `A` / `D`), on-screen mobile touch buttons (`LEFT` / `RIGHT`), or by tapping/holding the left or right side of the canvas.
- **Looping Road**: Animated asphalt road, grass shoulders, red-and-white rumble strips, dashed lane markings, and a checkered lap line.
- **Obstacles & Collectibles**:
  - **Obstacles** (traffic cones, road barriers, potholes) temporarily slow you down.
  - **Coins** track your collected coin count.
  - **Turbo Boost** power-ups grant a temporary speed burst.
- **3-Lap Race & Best Time**: Live race timer (`MM:SS.cc`) across 3 laps, with your best time saved in `localStorage`.
- **Offline Sound Effects**: Web Audio API synthesized sounds for coins, collisions, turbo boosts, laps, and race finish, with a mute/unmute toggle.

## Project Structure

- `index.html` — Game layout, HUD, overlays, and touch controls
- `style.css` — Responsive mobile-first styling
- `game.js` — Canvas rendering, game loop, input handling, audio, and race logic

## How to Play

No build step, backend, or internet connection is required:

1. Open `index.html` directly in any modern desktop or mobile browser (or serve the directory locally, e.g. `python3 -m http.server`).
2. Press **START RACE** (or `Space` / `Enter` on desktop).
3. Complete 3 laps in the shortest time possible!
