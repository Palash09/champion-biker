# Dirt Bike Game — Plan

Status: **approved 2026-12-06.** Decisions: physics first · always realistic art · Supercross stadium first · desktop browser only · 6 riders per race (single gate row; was 10) · ~600 Tripo credits budget.

Previous status: draft for approval. Nothing below is built yet except the v0 prototype
(one loop track, Tripo-made 85cc bike, arcade physics).

## 1. What real dirt bike racing gives us

| Discipline | Venue | What makes it distinct | Fit for the game |
|---|---|---|---|
| **Supercross** | Football/baseball stadium, night, lights | Tight man-made track: rhythm sections, whoops, triples, sand section, finish-line jump, tuff-block borders, ~22 riders, gate start, 20 min + 1 lap mains | **Core venue.** Compact, spectacular, one enclosed model |
| **Motocross** | Outdoor natural terrain | Long laps, big hills, uphill/downhill jumps, ruts, mud, ~40 riders, two motos | **Second venue.** Mostly terrain + trees, cheap in models |
| **Arenacross** | Indoor arena | Very short, tight, small jumps | Cheap variant of the Supercross kit |
| **Endurocross / Enduro** | Indoor or forest | Logs, rocks, tyres, water | Later: obstacle physics |
| **Freestyle (FMX)** | Arena ramps | Tricks, scoring | Later: trick mode on top of air control |

Race weekend format (borrowed for game modes): practice → qualifying (fastest lap)
→ heat races → last-chance qualifier → main event → podium. Gate drop start, holeshot,
blue flags for lapped riders, points championship across rounds.

## 2. Components

### A. Environments and venues (models)
**Stadium shell (Blender, procedural):** oval bowl of stands, roof rim, light towers,
tunnel entrance, big screens. Tripo is weak at large architecture, so I'll build the
shell from simple meshes in Blender and use Tripo only for detail props.

**Track kit (procedural in code, not Tripo):** the track is a spline with a width
profile, plus jump "pieces" placed along it:
start straight · start gate · first turn · flat turn · berm (banked) · rut ·
tabletop · double · triple · step-up · step-down · rhythm section · whoops ·
sand section · finish-line jump · mechanics' area. One spline file = one track,
so new tracks are cheap.

**Props (Tripo):**

| Prop | Use | Instances |
|---|---|---|
| Start gate (8-wide section) | Gate start | ~3 |
| Tuff block (track border) | Supercross borders | hundreds, instanced |
| Hay bale, tyre stack | Borders, crash barriers | instanced |
| Banner / sponsor board (generic, invented brands) | Atmosphere | instanced |
| Light tower | Stadium + night lighting | 6–8 |
| Pit tent, team truck/trailer | Paddock | 4–6 |
| Track marshal with flag | Flag signals | 6–10 |
| Podium + finish arch | Results | 1 each |
| Trees, rocks, logs | Motocross / enduro venues | instanced |

**Crowd:** instanced low-poly people or billboards with simple animation
(thousands of them cannot be individual Tripo models).

### B. Gameplay physics (the most important part for "feel")
Replace the v0 heightfield hack with:
- **Physics engine:** Rapier (WASM) with a mesh collider of the track, so any track
  shape works (berms, overhangs, step-ups).
- **Bike model:** raycast wheels with suspension (≈300 mm travel front and rear,
  spring + damper), separate front/rear brake, throttle traction limited by surface.
- **Rider weight:** lean forward/back changes pitch on the ground and in the air
  (preload jumps, wheelies, nose-down landings). Stand vs sit.
- **Jumps:** the landing angle matters: smooth landing on the downslope keeps speed,
  casing the jump or flat landing costs speed, a big miss is a crash.
- **Berms and ruts:** extra grip and a pull along the berm; ruts lock the line.
- **Surfaces:** hard-pack, loam, sand, mud: different grip and drag.
- **Crash:** rider separates (simple ragdoll or a canned fall), respawn on track.
- **Air tricks (later):** whip and scrub as style moves.
- **Track wear (later):** ruts and braking bumps develop during a race.

### C. Race gameplay
- Gate start with reaction timing, holeshot.
- Position tracking from track progress, lap counter, checkpoint anti-cut.
- **AI riders:** follow a racing line along the spline with skill/aggression
  settings, brake for turns, pick lines, avoid other riders, can crash.
- Modes: Quick race · Time trial with ghost · Championship (rounds = tracks,
  points table) · later Freestyle.
- HUD: position, lap, gap, minimap, speed, holeshot / lap banners.
- Replay camera, photo mode (later).

### D. Bikes (Tripo)
Classes from real racing, all **invented designs, no real brands**:

| Class | Character | Engine sound |
|---|---|---|
| 85cc (have one, KTM-derived, needs repaint) | Light, slow, nimble | High 2-stroke |
| 125cc 2-stroke | Peaky, light | 2-stroke |
| 250F | Balanced | 4-stroke |
| 450F | Powerful, heavy | Deep 4-stroke |

Each bike = text or image prompt → Tripo parts + colour → `make_game_bike.py`.
Then team liveries and number plates as texture swaps (no new models).

### E. Riders (Tripo)
- One generic rider in full gear (helmet, goggles, jersey, pants, boots) from Tripo,
  rigged with `tripo_rig_model`.
- Poses/animations: seated, standing, leaning into turns, braking, jump/air,
  whip, crash fall, celebration. Tripo motion presets + text-to-motion + retarget,
  blended in three.js and driven by the physics (lean, pitch, suspension).
- Riders get liveries (jersey colour, number) as texture swaps.

### F. Sound (Web Audio, synthesized: Tripo does not do audio)
- Engine: RPM-driven synth per engine type (2-stroke "ring-ding", 4-stroke thump),
  plus a gear/RPM model so it revs and shifts.
- Dirt roost, landing thud, suspension bottoming, crash, gate drop clank.
- Crowd ambience that swells on jumps and finishes; announcer stingers (optional,
  needs recorded or generated voice).
- Menu music (optional, licensed or generated).

### G. Miscellaneous
- Menus: main, bike/rider select, track select, settings, results, championship table.
- Controls: keyboard, gamepad, touch for mobile; rebinding.
- Performance: LODs, instancing for crowds and props, texture budgets, target
  60 fps on a laptop.
- Save: best laps, championship progress, settings (localStorage).
- Legal: no real brand logos, rider names, or series names (Supercross® /
  Monster Energy / AMA). Repaint the current bike.
- Deploy to the web when ready.
- Multiplayer: out of scope for now (needs a server).

## 3. Milestones (proposed order)

The physics and the track kit decide whether the game is fun, and every venue
depends on them, so I'd do those before spending most of the model credits.

| # | Milestone | Output | Tripo credits (reference) |
|---|---|---|---|
| **M1** ✅ | Physics + track kit | Rapier bike with suspension, rider weight, berms, jumps graded by landing; spline track with jump pieces; one test Supercross layout | 0 |
| **M2** ✅ | Supercross stadium v1 | Stadium shell (Blender), tuff blocks, start gate, banners, light towers, night lighting, simple crowd | ~150 (6 props × ~25) |
| **M3** ✅ | Rider | Rigged rider on the bike, poses blended from physics, crash fall | ~25 model + 20 rig + ~60 motions ≈ 105 |
| **M4** ✅ | Race | Gate start, 9–11 AI riders, positions, lap/holeshot, results, podium | ~25 (podium) |
| **M5** ✅ | Sound | Engine synth, roost, landings, crowd, gate | 0 |
| **M6** ✅ | Bikes and liveries | 3 more bike classes, repaint the 85, liveries and number plates | ~210 (3 × 70) |
| **M7** ✅ | Outdoor motocross venue | Terrain, trees, rocks, paddock, 1 track | ~100 |
| **M8** | Game shell and polish | Menus, championship, settings, touch controls, performance, deploy (in progress: intro poster, menu + music, settings, championship, 3 stadium tracks done; next: touch controls, performance, deploy) | 0 |
| Later | Endurocross, freestyle tricks, track wear, replays | | |

Total for M1–M8: roughly **615 Tripo credits** (reference prices; actual charges
depend on your plan). I'll still confirm before each paid batch.

## 4. Decisions needed from you
1. **Order:** physics first (my recommendation), or models first as you listed?
2. **Art style:** realistic (like the current bike) or stylized/cartoony? Realistic
   costs more polish effort per prop.
3. **First venue:** Supercross stadium (recommended) or outdoor motocross?
4. **Platform:** desktop browser only, or mobile too (affects performance and controls)?
5. **Riders per race:** 10 (light) up to 22 (real Supercross, heavier on performance).
6. **Credit budget:** is ~600 credits over the whole plan OK?

## Progress log
- **2026-12-06 — M1 done (pending your playtest).** `src/track.js` (spline track kit: tabletop, gap/triple/double,
  rhythm, whoops, sand, step-up, step-down, auto berms), `src/bike.js` (Rapier rigid body, raycast suspension
  with rebound damping and bump stop, friction-circle tyres, lean-into-turn balance, rider weight, air control,
  landing grading, crashes), `src/main.js` (loop, chase cameras, HUD, sector-checked laps, `game.sim` test hook),
  `tools/autopilot.js` (scripted test rider). Autopilot completes laps in ~73 s at section speeds.
- **2026-12-06 — M1 fixes from playtest.** Bike rebuilt at full-size 450 scale (1.48 m wheelbase, 2.19 m long,
  21" front wheel; 180 kg with rider). Landing bounce cut (bump-stop hysteresis, more rebound damping, rider
  soak for 0.4 s after landing). Tuff blocks are solid Rapier colliders (bike body + a low guard hit them; the
  wheels ignore them); auto-reset after 3 s wedged. Track uses procedural dirt textures (ruts, clods, stones,
  wet patches; colour + normal + roughness) and the rear tyre throws dirt roost.
- **2026-12-06 — M2 done.** `src/stadium.js` (procedural bowl: 2 tiers, concourses, LED ribbon board with invented
  sponsors, roof ring + light rigs, 2 video screens with live timing, tunnel), `src/venue.js` (night lighting + bloom,
  Tripo props instanced: 770 tuff blocks, 165 padded barrier walls with sponsor banners, 5,130 3D spectators in
  the front 12 rows + painted crowd behind, hay bales; procedural 8-slot start gate with hinged panels for M4;
  colliders for blocks and walls). `tools/make_prop.py` / `tools/preview_prop.py` normalise and preview Tripo props.
  Tripo: 5 props, ~125 credits (running total ~195). The Tripo start gate was unusable, so the gate is procedural.
  Scene ~3.6 M triangles.
- 2026-12-06 — Feedback after M2: perimeter boards now a readable, scrolling palasharma.com promo (LED ribbon + floor wall + screen footer); calmer speed-sensitive steering (gentle turn-in, quick centring, softer gamepad curve); no automatic resets — after a crash the game shows "Press R to reset", and R respawns at the nearest flat spot behind.
- **2026-12-06 — M3 done (pending your playtest).** Tripo rider in full gear (HD v3.1, no logos), rigged (Mixamo
  skeleton), decimated to 16k tris by `tools/make_rider.py`. `src/rider.js` poses it every frame with two-bone IK:
  feet on the pegs, hands on the grips (they turn with the bars), hips on the seat or up off it when standing (air,
  rough ground, fast straights), torso pitched into attack position, ↑/↓ shifts weight. Crash: the rider leaves the
  bike and plays a Tripo text-to-motion fall clip while sliding along the dirt; R (or the bike staying upright) puts
  them back on. A Tripo "victory celebration" clip is baked in for the M4 podium. Tripo: model 25 + rig 20 +
  motion 20 + 2 retargets 20 ≈ 85 credits (running total ~280 of 600).
- **2026-12-06 — M4 done (pending your playtest).** `src/race.js` + race loop in `src/main.js`: 10 riders (you + 9
  invented AI riders, each with its own Rapier bike, bike model clone and IK rider in a team-colour tint). Gate start:
  5-slot procedural gate with a second row behind; "Riders ready…", then the gate drops at a random moment and the
  panels fall. AI follows its own line along the spline at section speeds with skill variation, moves over for slower
  riders ahead, gets itself back on track after crashes. Bikes now collide with each other. HUD: position P#/10, lap
  x/3, race time, live leaderboard, holeshot callout, big screens show the top 3. Finish → results table → procedural
  podium with the top 3 playing the Tripo celebration clip. Enter restarts; `?laps=N` sets the race length (default
  3). Race timing runs on a physics clock. No Tripo credits (podium is procedural; a Tripo podium is optional).
- **2026-12-06 — M4 playtest fixes.** Field cut to 6 riders so the start is a single gate row (6 slots). The bikes are
  held exactly on their slots until the drop (no creeping or rolling back) with "Riders ready… 3, 2, 1, GO!". Start
  line, gate panels and podium are matte off-white instead of glowing white. AI riders each have one team colour
  (blue, green, red, purple, yellow) across helmet, suit and bike plastics via a hue-swap shader on the textures.
- **2026-12-06 — M5 done (pending your listen).** `src/audio.js`, all synthesised with Web Audio (no samples, no
  credits). Every rider has a single-cylinder 4-stroke engine voice (firing frequency from rpm, harmonic wave +
  saw + sub through a distortion and throttle-opened filter, intake rasp) with a 5-speed gearbox and clutch slip;
  free revving in the air or when the rear spins. AI engines are positional (panned and quieter with distance from
  the camera) and blip the throttle on the gate. Roost hiss from the rear tyre, landing thumps scaled by impact,
  crash impacts, crowd bed that swells on the gate drop, holeshot, big jumps and the finish, countdown beeps and a
  metallic gate clank. M mutes. Audio starts on the first key or click (browser rule).
- **2026-12-06 — Sound feedback.** Only your own engine plays now (six at once was a buzz), with a softer, thumpier
  timbre (steeper harmonic fall-off, gentler distortion, lower filter) at a lower level. New crowd: low rumble plus
  four voice-band layers fluttering at syllable rate, swelling on cheers; levelled so the bike sits just above it on
  the throttle. Announcer via the browser's speech voice, intermittent with a cooldown: riders on the gate, gate
  drop, holeshot, lead changes, white flag, your crashes and big air, the finish, and filler lines (including a
  palasharma.com plug).
- Announcer parked (switched off): the browser voice sounded robotic. Revisit with recorded human-like lines (ElevenLabs/OpenAI, Piper, or a Mac Enhanced voice).

- **2026-12-07 playtest fixes:** turning no longer spins out (steering limited to what the tyres can hold, cornering grip before throttle, yaw stability assist). AI rides a speed profile (corner limits, braking/accel) with jump speeds trained in simulation (`tools/train_ai.js` → `src/ai_trained.js`): about 3 crashes in 2 full races vs ~2 per rider per lap before. Crowd rebuilt from ~40 synthesized voices + claps/whistles + stadium reverb (`src/crowd.js`); engine +3 dB. Esc pauses (camera cuts between riders and wide shots), Enter resumes. Announcer now plays ElevenLabs clips: run `tools/make_voice.mjs` with your key; silent until then. Dev server is `tools/serve.py` (no caching).


- **2026-12-07 playtest 2:** turning rebuilt the way riders turn: the input asks for a turn rate (up to ~2 g at speed), the bike leans to match, tyres follow that arc; holding a hard turn on level ground rolls off the gas and slides off speed so the turn tightens instead of running wide. AI: rider weight (balances pitch on drops, saves nose dives), straight and steady over jumps, no traffic braking into jumps, jump speeds retrained, speed plan snaps to trained clean speeds; traffic avoidance with extra room for the player, tuned by self-play (`tools/tune_ai.js`). Respawns pick a free spot (across, then back) and ghost through bikes until clear. Crowd = user's recording (`assets/crowd.mp3`), looped seamlessly, swells on events. Announcer = 57 clips by id (`src/lines.js`, script in `docs/announcer-script.md`); missing clips are skipped.

- **2026-12-07 — Announcer + M6 done.** Announcer: all 57 clips (12 ElevenLabs, 45 VoiceStudio clones), random picks never repeat the last clip (fixes the repeated "number one" line). M6: three new Tripo bikes (~210 credits): 125cc 2-stroke (red), 250F (yellow), 450F (red/white), each a parts model + colour twin through `tools/make_game_bike.py` (now detects which way the model faces and turns it). Classes in `BIKE_SPECS` (85 / 125 / 250F / 450F; default 450F): pick with `?bike=mx125` or B on the gate. 2-strokes get their own engine voice (fires every rev, brighter). Number plates (rider number, team-colour border) on the front and both side panels of every bike, found by raycasting the bodywork. 450F kept at the power the AI was trained on; AI self-play per class (5 AI × 2 races): 125 2 crashes, 250F 5, 450F 4 — per-class jump training would tighten the 250F.

- **2026-12-07 — AI per class.** Jump speeds trained for each class (`src/ai_trained.js` keyed mx85/mx125/mx250/mx450; the tables barely differ because jumps depend on approach speed, not power). The speed plan's acceleration scales with each class's power-to-weight. New fallback: when the AI can't reach the planned speed by the lip (traffic, the gate, after a crash), it picks the fastest trained clean speed it can make and holds it up the face and through the section, instead of arriving in between and casing it. Self-play crashes, 5 AI × 4 races of 120 s: 85 23 → 1, 125 4, 250F 7 (was 5 in 2), 450F 5 (was 4 in 2). What remains is mostly the gap at sample 823, which only lands clean at 42–44 km/h, so a bike slow out of traffic can't make it.

- **2026-12-07 — Tougher AI.** AI riders ride at 96–100% of their speed plan (was 90–98%). The jump trainer is stricter: a speed only counts as clean if the bike keeps at least 45% of its entry speed (no landing short against the next face and stopping), which removed fake clean speeds in the rhythm, whoops and step-up. Solo AI lap on the 450F: 57.3 s → 51.7 s, no crashes; in traffic about 6% faster with the same crash rate. AI settings are in `DIFF` in `src/race.js` (grip share, braking, skill range) for a difficulty option later. More corner grip (92%) gained little and added crashes, so it stays at 85%.
- **2026-12-07 — M7 done (procedural, 0 credits).** Outdoor motocross venue at `?venue=mx` (B still changes bike): `MX1` in `src/track.js`, a 985 m loop over rolling ground (16 m of elevation; the track follows the ground smoothed over ±12 m so crests don't launch), table, double, rhythm, whoops, sand, step-up and step-down on the straight, level stretches. `src/outdoor.js`: sky and sun, terrain carved under the track (own collider; off-track surface is grass with less grip), forest that closes off the edges plus infield groves (~2,000 instanced trees), rocks, course stakes and red/white tape, palasharma.com banner on the start straight, paddock with pit tents and transporters, spectators on the hillsides at the jumps. Best lap stored per track. AI jump speeds trained per track and class (`ai_trained.js` → sx1 / mx1); 4 races each: 450F 2 crashes, 85 none, laps about 72 s. Same frame rate as the stadium.
- **2026-12-07 — Outdoor playtest fixes.** Camera: the minimum height is now measured from the ground under the camera, with a lift when terrain blocks the view, a snap when it falls 30 m behind, and outdoors it leads a little at speed, so it sits close behind the rider like in the stadium. Mini-map (`src/minimap.js`, top right, both venues): track route with jump sections in orange and the start/finish line; riders shown as dots in team colours, you with a white outline. Tripo props (~100 credits): pine, oak, rock and pit tent (`assets/props/`, sources in `tripo/`), with the procedural ones as fallback. Tents are tinted in team colours. Ground: worn dirt edge along the track, 26k clumped grass tufts, finer grass texture.
- Backlog: bike/rider selection menu (asked for after M6 playtest), part of the M8 menus. A Tripo transporter would replace the procedural trucks (about 10 credits left).

- **2026-12-07 — Crowd, stands, no cutting.** Spectator rebuilt from the Tripo source (was decimated to ~340 triangles and faced backwards in both venues): 2,000 triangles for the two front rows, `spectator_lo.glb` (600) behind, facing the track; the shader tints only the shirt and varies skin tone per fan (`loadFan` in `src/venue.js`). Outdoor: three covered grandstands (stepped bleachers, roof on columns, palasharma.com boards, seated crowd, colliders) on the start straight and the back section, ground levelled under them; hillside spectators removed. Far forest uses procedural trees (Tripo trees cost ~10 ms a frame). Off-track rule for every rider (`Racer.update`): position freezes off the track; rejoining further on than the ground covered = course cut, put back where they left (player sees "COURSE CUT"); AI off the track over 4 s is put back; resets while off go to the exit point. Step-down moved onto the straight (it launched riders wide into a corner), retrained for all classes; AI slows for corners right after landings outdoors. Self-play: outdoor 1 crash in 4 races, 0 cuts, 1.8 s off track per rider per race (was ~5); stadium 2 crashes, 0 cuts.

- **2026-12-07 — M8 started: menu, three stadium tracks, flicker fix.** Flicker in the stand area fixed: the sun's shadow camera snaps to whole shadow-map texels as it follows the rider (`followSun` in `src/main.js`), normal bias 0.03, and the stand boards no longer z-fight the wall. Start menu (`src/menu.js`): track cards with a layout preview, bike cards with power/weight/pace bars, Enter or Start to race; Q (or Esc → Q) returns to it. The choice is kept in the URL (`?track=sx2&bike=mx250`). Stadium tracks, inspired by real Supercross layouts: **Classic** (`sx1`, redesigned: start straight into a sweeper, triple, sand, whoops, step-up, double, finish table), **Anaheim** (`sx2`, tight snake, 7 short sections), **Daytona** (`sx3`, long sand sections and a hairpin, 8 sections). Outdoor MX is in the menu too. Holeshot and best lap are per track. AI: corner speeds take surface grip into account (no more sliding off in sand turns) and the jump speed cap starts 7 m before the face. Jump speeds trained per track and class. Self-play, 450F, 3 races: Classic 2 crashes / lap ~50 s, Anaheim 0 / ~43 s, Daytona 2 / ~48 s, 0 cuts, under 1 s off track per rider per race.
- **2026-12-08 — Champion Biker menu.** Game renamed Champion Biker. Menu split into two steps: track (layout maps with length) and bike, a turntable carousel showing each bike with the rider on it (rendered in its own canvas over the stadium; ←/→, arrows or tabs), number-plate badge for the class, power/pace/weight bars. Picks stay local; Start reloads with `go=1` only if the track or bike changed, and that load skips the menu. Styled with the unslop pass: graphite neutrals, one orange accent, Barlow / Barlow Condensed, sentence case, keycaps.
- **2026-12-08 — Intro poster, menu music, settings.** Intro screen before the menu: a live in-engine poster (the player's bike frozen mid-whip over the first gap jump, low camera on the landing, photographer's spot light, rider in the right third) with "Champion Biker" set big on the left; any key or click continues (and unlocks sound). Menu music (`src/music.js`): a synthesized rock loop, 132 bpm, E minor (Em–C–D–B), drums, distorted palm-muted power chords, bass, lead on the second pass; plays through the menu with the crowd turned down under it, fades out at the gate. Settings (gear in the menu header, `src/settings.js`, saved in localStorage): music volume, sound volume, AI riders Easy / Normal / Hard (Normal = the trained values; Easy rides 86–92% of the speed plan, Hard 99–101% and a little more corner grip). Changing difficulty reloads on Start.
- **2026-12-08 — Championship mode.** Menu now starts with a mode step: Single race (mode → track → bike) or Championship (mode → bike), plus "Continue championship" when a series is in progress. A series is four rounds, Classic → Anaheim → Daytona → Outdoor MX, on one bike class, points 25-22-20-18-16-15 (`src/champ.js`, saved in localStorage). Each round's results show the series table (points gained, totals); Enter goes to the next round; after round 4 the champion is named and Enter returns to the menu. Retrying a round mid-race (Enter) is allowed; each round is scored once, when its results first show. B (change bike) is off during a series.
- **2026-12-08 — Speedometer, minimap, three stadium styles.** Speed is shown on an analogue dial (`src/speedo.js`, 0–120 km/h, sprung needle, red zone from 100, digital readout). The minimap has no panel behind it (the route keeps its dark outline). Stadium styles (`track.def.stadium`, `buildStadium({ style })`): Classic stays the indoor dome; Anaheim is an open-air ballpark at dusk (no roof, gradient dusk sky, six floodlight towers, green seats, screens on legs); Daytona is the infield of a speedway in daylight (one long grandstand on the start-straight side, striped grass infield, banked asphalt oval with wall and catch fence, main grandstand across the far straight).
- **2026-12-08 — Touch controls (M8).** On phones and tablets (`pointer: coarse`, or `?touch=1`), `src/touch.js` adds a floating thumb stick on the left (x steers, y leans), Gas and Brake pads on the right, and reset / camera / pause buttons at the top. The buttons send the same key events as the keyboard, so all game rules apply unchanged. Touch mode hides the key hints, adds tap buttons to the pause screen (Resume, Menu) and a Continue button on results, moves the speedometer to bottom centre, compacts the HUD for short landscape screens, asks for fullscreen and landscape lock on the first tap, and shows a "turn your phone sideways" screen in portrait. Tested in an emulated 844×390 viewport, not yet on a real phone.
- **2026-12-08 — Launch prep.** Touch controls are in the first launch. Auto quality: if a race averages under ~45 fps for 3 s, the renderer drops to pixel ratio 1, then turns off bloom and shadows (measured on an M-series Mac: 60 fps on the stadium tracks, 53 fps outdoor, no step needed). Browsers without WebGL 2 get a plain message instead of a blank page. Link preview (`assets/og.jpg`, the intro poster at 1200×630), description and tab icon (`assets/icon.svg`); site address championbiker.palasharma.com.
- **2026-12-08 — Round loading, minimap, speed, analytics.** Between championship rounds (and any race loaded from the menu) the loading screen now shows a still of the intro poster (`assets/poster.jpg`) with the round and track ("Championship · Round 2 of 4 · Anaheim") instead of a black screen. Minimap 190 → 240 px, white route with a dark edge, orange jump sections, green start line, bigger rider dots, a halo on yours. Speed: static instances (crowd, trees, rocks, barriers, bales) are split into 60 m grid cells so the camera and shadow camera skip what they can't see (outdoor: ~3.5M → ~2.4M triangles a frame); pixel ratio capped at 1.5; the 2048 bike textures are 1024 now (`tools/shrink_textures.py`); browsers cache `assets/` for an hour and `src/` for 10 minutes; the announcer no longer sends 58 requests at load. Esc also resumes from pause. Analytics (`src/analytics.js`, `api/track.js`, `api/stats.js`, Upstash Redis `championbiker-analytics` on Vercel's free plan): anonymous visitor id, events visit / start / finish / quit (left mid-race) / restart / champ_done with track, bike, mode, lap and position, stored as daily counters; off on localhost, in the demo and under automation. Dashboard: `dashboard/` (its own Vercel project, `championbiker-stats`, at stats.palasharma.com, behind Vercel Authentication on all deployments, so only someone signed in to the Vercel account can open it; its `api/stats` reads Redis directly, no key; `?sample` previews the layout). Play-test scripts in `tools/playtest/`.
