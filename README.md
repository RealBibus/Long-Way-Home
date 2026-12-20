# Long Way Home

[![GitHub](https://img.shields.io/badge/GitHub-RealBibus%2FLong-Way-Home-181717?logo=github)](https://github.com/RealBibus/Long-Way-Home)
[![Maintained](https://img.shields.io/badge/Maintained-bug%20fixes%20%26%20critical%20patches-yellow)](https://github.com/RealBibus/Long-Way-Home)
[![JavaScript / Node.js](https://img.shields.io/badge/JavaScript%20%2F%20Node.js-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)

An endless procedural driving experience: a random road that never loops, seven scene and weather presets, live traffic, calm driving and a minimalist interface. Since version 0.4 the game supports online drives for up to 4 players by lobby code. Version 0.7 adds rebindable controls, mountain and gravel roads, physical potholes and rough surfaces, smoother traffic, and additional rain, storm, clear-day and snowy-day presets.

## How to run the game

The game is built from ES modules and runs through a local server located in the same folder. Opening `index.html` by double-clicking will not work: the browser will show a hint and will not start the game. Online mode also needs `server.mjs`; a generic static file server will not replace it.

### Windows: simplest way

1. Install Node.js (LTS version) if you do not have it yet.
2. Double-click `start-game.cmd` in the game folder.
3. A black window will open with the message `LONG WAY HOME server started`, and the game will open in your browser at <http://localhost:5173/>.
   If the browser does not open by itself, copy the address <http://localhost:5173/> from the black window into the browser address bar.
4. Do not close the black window while playing: it is the server. To stop the game, close the window or press `Ctrl+C` in it.

### Manually (Windows / macOS / Linux)

From the game folder:

```bash
node server.mjs            # starts the server and opens the browser
node server.mjs 5173       # custom port (default is 5173)
node server.mjs --no-open  # do not open the browser automatically
```

If port 5173 is busy, for example because of another server, the script will pick the next free port and print the address in the window.

Internet access is not needed for single-player play: the 3D library is bundled locally in `vendor/`. There are no Node dependencies either; the standard Node.js library is enough.

## Controls

| Key | Action |
| --- | --- |
| `W` / `Up` | Throttle |
| `S` / `Down` | Brake / reverse |
| `A` `D` / `Left` `Right` | Steering |
| `Space` | Handbrake (drift) |
| `C` | Switch view: chase view or cockpit view |
| `P` | Toggle autopilot: it follows the road, chooses a clear lane and slows down for turns and traffic. Any driving key takes back control |
| Hold left mouse button and move the mouse | Look around (the chase camera orbits the car; in the cockpit you turn your head). Release to return smoothly |
| `R` | Put the car back on the road |
| `Esc` | Pause / resume / close settings or the online window |

Key bindings are available in **Settings → Управление**. Click a key button, press the new key, and it is saved automatically in `localStorage`. `Escape` cancels capture; `Escape` remains the pause key.

## Online drive (up to 4 players)

Online mode works through the same `server.mjs`; no separate servers or accounts are needed.

1. Start the game through `start-game.cmd` and press **JOIN** in the menu.
2. Enter a name and press **CREATE LOBBY**. A 4-character code will appear, for example `K7MX`. Press **COPY CODE** and send it to your friends.
3. Your friend opens the game and also presses **JOIN**, enters a name, enters the code in the **CODE** field and presses **ENTER**. You can also give your friend a link like <http://192.168.0.210:5173/?join=K7MX>; the online window will open with the code already filled in.
4. When everyone is ready, the host (the player who created the lobby) presses **START DRIVE**. The drive starts at the same time for all players. Players who join later automatically enter the drive already in progress.

### What is synchronized and who chooses what

- **Scene and weather, traffic density:** in online mode only the lobby host chooses these, either in the lobby window or in the pause settings. The buttons of other players are disabled, with a `chosen by host` hint next to them. The choice is stored on the server and applied identically for all participants, both in the lobby and in an ongoing drive.
- **Road:** all participants have the same random seed, so they get the same turns, climbs, road section types (highway / two-lane / broken / narrow / roadworks / mountain / gravel), lamps, roadside details, potholes and markings.
- **Traffic:** a shared list of cars calculated by the server from the same seed and the same road plan. The cars, lanes, overtakes, speed and positions are the same. Personal theme and traffic density settings do not apply in online mode; only the host's choice applies.
- **Players:** each player drives their own car in their own color (orange, blue, green, yellow). The client sends positions and steering angle 20 times per second, the server forwards them to other players 10 times per second, and cars on screen smoothly catch up with the received coordinates. Nicknames are visible in the lobby, and the HUD shows `ONLINE · CODE ... · N PLAYERS`.

### Connection loss and reconnection

If the internet drops or the server shuts down, the simulation freezes and a full-screen window appears: `CONNECTION LOST · RECONNECTING...` with a large 15-second countdown. The client tries to reconnect to the server every second and re-enter its lobby by code. If the connection returns, you go back to the lobby or directly to the ongoing drive from the same place. If the connection is not restored within 15 seconds, the game returns to the menu. An empty lobby lives on the server for another 30 seconds so players can reconnect. If the host leaves, the lobby remains with the next player, and that player can start the drive.

### Playing with friends outside one apartment or Wi-Fi network

- **On the same local network (Wi-Fi or cable):** just give your friend the address printed by the server in its window (`Friend on the same network: http://192.168.x.x:5173/`) or the link from the lobby. On the computer running the server, Windows may ask for firewall permission; allow access for private networks.
- **Over the internet:** the game runs from your computer, so your friend must be able to reach it. Forward port 5173 on your router, or use a tunnel service that forwards to <http://localhost:5173>, or place the game folder on a machine with Node.js on the internet and run `node server.mjs` there. No separate database is needed; lobbies live in server memory while the server is running.

## What is in the game

- **Endless road:** generated from nodes with a 4 m step: smooth random turns, climbs and descents, without looping. The world is built in chunks 80 m ahead and unloaded behind. The road is generated from a seed, so in online mode it is the same for everyone.
- **Road variety:** the route consists of alternating sections: highway, two-lane road, broken asphalt, narrow road, roadworks, mountain serpentine and gravel road. Broken and gravel surfaces reduce grip and top speed, add rolling resistance and vibration. Deterministic potholes are shared by the visual chunk and the player physics: hitting one causes a suspension dip, a speed loss and a short wobble. The asphalt width changes smoothly at junctions, and markings follow all road bends.
- **Autopilot (`P`):** follows the road with analog steering, selects a clear lane, brakes for traffic and reduces speed before curves. Press any driving key to take back control. The HUD shows whether it is active.
- **Traffic smoothing:** lane changes use inertial lateral velocity and a smoothly rotating body. Speed targets, collision separation and online snapshot correction are smoothed too, so cars do not teleport or jerk between lanes and network updates.
- **Seven scene and weather presets** (switched in settings; in online mode by the host): `Winter · Night`, `Sunset · Fields`, `Fog · Morning`, `Rain · Night`, `Storm · Night` with lightning, `Clear · Day` and `Snow · Day`. Each preset changes sky, fog, lighting, road material, terrain and particles.
- **Traffic in both directions:** cars going the same way and oncoming cars, distance keeping, appearing out of the fog. Cars can overtake slower neighbors: on the highway in the adjacent lane, on a narrow road in the oncoming lane (with oncoming traffic checks and a return to their own lane). Collisions are always enabled: hitting a traffic car pushes your car away by the minimum penetration, kills speed and gives a short invulnerability period (no camera shake, only a short flash). Traffic cars also push each other apart and brake during collisions.
- **Shoulder and fields:** beyond the asphalt there is no snow wall and no speed limit. You can drive into the field and keep driving there as long as you like; the terrain extends 1600 m in each direction from the road. On grass and snow the car simply drives a little heavier: throttle works, speed is not cut off, and the car does not stop. `R` puts you back on the road.
- **Chase camera with fixed distance:** the camera position is calculated from the car in its coordinate system, so at any speed the distance (8.4 m), height (3.05 m) and field of view (62°) do not change. The camera does not pull away during acceleration. There is no camera shake.
- **Cockpit view (`C`):** reworked interior with a two-tone dashboard with chrome and amber trim, live gauges (speedometer, tachometer, gears, distance and time update while driving), a media screen with map and player, a three-spoke steering wheel with a top marker and rotation from wheel steering, front pillars, ceiling with dome light and sun visors, door cards with speakers and soft amber lighting, and a rearview mirror. The camera is fixed in the cockpit (66° field of view), and the body does not blink during invulnerability.
- **Cars are redrawn:** three body types (sedan, hatchback, wagon) with grille, headlights, bumpers, mirrors, wheel arches, glass and chrome. Static parts are merged by material, so traffic renders noticeably faster.
- **Look around by holding the left mouse button:** in chase view the camera orbits the car without changing distance; in the cockpit you turn your head sideways and slightly up or down. It does not work while paused or in the menu.
- **Settings:** saved in `localStorage` (`lwh.settings.v4`; old v3 settings are picked up): scene and weather, camera (chase / cockpit), steering sensitivity, traffic density, air particles and rebindable keyboard controls. In the online lobby and online drive, scene and traffic density are chosen only by the host.
- **Performance:** pixel ratio capped at 1.5 with adaptive reduction when FPS drops, instancing for lamps and spruces, merged car geometry, fewer particles, shadows only from the player's car, and reworked ribbon markings instead of many quads.
- **Menu:** **START DRIVE** (single-player drive), **JOIN** (online lobby), **SETTINGS**.

## Architecture

```text
index.html                  interface markup and styles, importmap, entry point
start-game.cmd              one-click server and browser launch (Windows)
server.mjs                  HTTP static files + WebSocket lobby (/ws) + shared traffic, no dependencies
package.json                "type": "module" (needed for Node to import js modules in server.mjs)
vendor/                     bundled 3D library and geometry utilities
js/
  main.js                   bootstrap: creates Game and starts the loop
  config.js                 constants (settings, road, player, online)
  themes.js                 scene descriptions: sky, fog, light, palette, particles, terrain
  core/
    utils.js                clamp / lerp / smoothstep / mulberry32 PRNG / angles
    settings.js             SettingsStore: validation and localStorage
    input.js                Input: saved key bindings, driving keys and one-shot actions
    mouseLook.js            MouseLook: hold-LMB look with smooth return
    textures.js             procedural canvas textures (asphalt, highlights, snowflakes, gauges, media screen)
  world/
    roadPath.js             RoadPath: centerline generation from a seed, road position lookup
    roadPlan.js             RoadPlan: road sections, surface grip/speed, deterministic potholes, width and lanes
    terrain.js              terrain and ground height around the route (up to 1600 m from the axis)
    trees.js                spruce geometry (merge) for instancing
    chunkBuilder.js         chunk assembly: asphalt, terrain, markings, lamps, guardrails, signs, roadworks and spruces
    world.js                World: streaming chunk load and unload
    environment.js          Environment: sky, lights, light, lamp pool, particles, materials
    trafficSim.js           TrafficSim: pure deterministic traffic simulation (client and server): lanes, overtakes, collisions
    traffic.js              Traffic: local traffic (through TrafficSim) and online mode from server snapshots
  online/
    onlineClient.js         OnlineClient: WebSocket lobby client (create / join / reconnect / host settings / leave)
  game/
    carModel.js             procedural car models (3 bodies), player cockpit, live gauges, color change
    player.js               Player: arcade physics, fields without barriers, traffic collisions, visuals
    autopilot.js            Autopilot: road following, lane choice, traffic clearance and speed control
    cameraRig.js            CameraRig: chase camera, cockpit view, menu camera (no shake)
    remotePlayers.js        RemotePlayers: other players' cars with interpolation
    game.js                 Game: states, HUD, settings, online UI, reconnection and main loop
```

Data flow: Game owns the state (menu / playing / paused) and updates Player, Autopilot, Traffic, RemotePlayers, World, Environment and CameraRig every frame. RoadPath is the only source of route geometry; RoadPlan defines section types and width (the same on client and server), and World and ChunkBuilder only read its nodes. In online mode the server holds rooms `{code, seed, theme, traffic, participants, TrafficSim}`: it ticks the simulation 20 times per second, sends traffic snapshots and player positions 10 times per second, accepts theme and traffic changes only from the host, and clients only extrapolate car movement between snapshots. On connection loss the client shows a full-screen 15-second countdown and tries to reconnect to the lobby by code.

---

## License

Licensed under the [RealBibus Source-Available License 1.0](LICENSE). Non-commercial use requires attribution to RealBibus. Commercial use requires prior written agreement and a revenue share of 2–5%.

---

Maintained - bug fixes and critical patches only.
