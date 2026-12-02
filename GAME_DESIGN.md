# Game Design — Coin Factory: Idle Bounce

## 1. Reference analysis (Coin Bounce, MOBSMILE)
Genre: hybrid idle + physics toy. Core appeal: a self-running machine where coins drop, bounce off platforms
and each bounce produces money; the player's job is to add coins/platforms, merge coins and optimise layout.
Key takeaways adopted: (1) the field is always moving — pleasant to watch passively; (2) three big
always-visible actions (add platform / add coin / merge); (3) merge as the main value multiplier;
(4) cost growth per purchase; (5) frequent small rewards (+$ popups), periodic big ones (levels).
Our differences: real fixed-step physics with validated hits, a recycling generator loop with visible
return tube, 9 platform types with gameplay effects, an editable machine with snapping/tilt/overlap rules,
8 themed locations, prestige, quests, events, collection, skins. Nothing (name, art, code, sounds) is copied.

## 2. Core loop
1. Generator emits coins (queue; interval upgradeable; tap generator to emit now).
2. Coins fall under gravity, spin, collide with each other, walls, bumpers and platforms.
3. Each validated coin→platform impact pays `coinValue × platformMult × multipliers` (+ crit).
4. Coins below the conveyor return to the generator through the tube.
5. Money → coins, platforms, upgrades, platform upgrades → more/faster/better hits.
6. Hopper full → merge (two equal coins → next tier, ×3 value) → room for more coins.
7. Levels by money earned → rewards, unlocks, new locations (income ×), prestige.

## 3. Physics (src/scenes/GameScene.ts, src/config/physics.ts)
- Matter.js, gravity 1.15, fixed 60 Hz step with accumulator (≤5 steps/frame, no spiral of death).
- Coin: circle r=19, restitution 0.35, friction 0.02, air friction 0.004; random angular velocity.
- Platforms: static rectangles, restitution per type (0.55–0.85) + “Spring tension” upgrade, tilt −30…30°.
- Spawn: random direction within ±50° of vertical, speed 1.5–4.5 px/step → varied trajectories.
- Max speed clamp 22 px/step. Collision categories: WALL, COIN, PLATFORM, BUMPER (coins don't test against each other's categories needlessly; platforms only collide with coins).
- Hit validation: normal approach speed ≥ 1.2 px/step AND 260 ms cooldown per coin+platform pair → no
  infinite payouts from resting/jittering contact.
- Anti-stuck: displacement < 30 px per 1 s window → nudge; 3 windows → recycle into the generator.
- Escape guard: NaN / outside walls / above ceiling → recycle.
- Placement rules guarantee ≥46 px clearance (coin Ø 38) between platforms, walls and bumpers → no wedge traps.
- Hard limit 60 coins; normal cap via “Hopper expansion” upgrades (8 → 40). Beyond the cap the player must merge
  (clear, visible mechanic: button shows “Max 20/20”, merge button gets a badge).
- Calibration: `scripts/calibrate-physics.mjs` measures real hits/s for coins × platforms × generator level
  (docs/physics-calibration.json) — used by the economy simulation.

## 4. Coins (15 tiers, value ×3 per tier)
Copper 1 · Bronze 3 · Silver 9 · Gold 27 · Platinum 81 · Emerald 243 · Ruby 729 · Diamond 2 187 · Plasma 6 561 ·
Quantum 19 683 · Cosmic 59 049 · Antimatter 177 147 · Galactic 531 441 · Singularity 1 594 323 · Infinity 4 782 969.
Each has its own sprite, colours, embossed symbol, rarity (rim gems from Emerald, animated trail from tier 6,
special rims for Antimatter/Singularity/Infinity), hit-spark colour and hit sound (5 timbre groups × pitch).

## 5. Merge
Manual (tap a coin → it is pulled to its pair), mass merge button (every available pair once), auto-merge
upgrade (+speed upgrade) and a temporary auto-merge boost (ad/gems). Attraction tween + spin, flash, ring,
sparks, stars, sound, camera shake for high tiers, popup with the income change per hit (`+$X per hit`),
optional merge cash bonus upgrade. Merging is always worth it: 2·v → 3·v and frees a hopper slot.

## 6. Platforms (9 types, upgrade in Factory mode)
| Type | Mult | Effect | Level |
|---|---|---|---|
| Metal | ×1 | — | 1 |
| Spring | ×1.5 | extra bounce impulse | 2 |
| Reinforced | ×2.2 | longer | 4 |
| Double | ×3.2 | “×2” popup | 6 |
| Electric | ×4.8 | chance to arc to a nearby coin (+50%) | 9 |
| Magnetic | ×7 | pulls coins horizontally toward itself | 11 |
| Plasma | ×10 | +crit chance | 14 |
| Golden | ×15 | chance of a cash bundle (+10×) | 17 |
| Quantum | ×22 | chance to teleport the coin back to the top | 20 |

Factory mode: slot grid 5×6, drag with live ghost preview (green/red), rotate ±10° steps, upgrade with
cost/level requirement, overlap & clearance checks, auto-reposition when a longer type doesn't fit.

## 7. Levels & locations
24 levels; level-up when money earned during the level reaches the target (excess carries over). Rewards:
money + gems, unlock notes. 8 locations (Garage, Workshop, Mint, Bank Vault, Tech Lab, Cyberpunk Factory,
Space Station, Quantum Reactor) unlock at levels 1/4/7/10/13/16/19/22; each changes background, palette,
generator, decorations, wall accents, field tint, bumper layout (deflectors/pegs) and gives an income
multiplier (×1 … ×17). Relocation is a deliberate action in the Locations tab (natural pause for an interstitial).
Prestige from level 15: reset run for permanent +5% income per point.

## 8. Upgrades (35)
Income per hit ×4 tiers, global multipliers ×3, spring tension, hopper ×2, mounting rails (platform slots),
generator ×3, auto-merge, auto-merge speed, merge bonus, high-grade minting (new coins start at higher tier),
offline efficiency, offline cap, crit chance, crit power, booster duration, event frequency, coin/platform/
upgrade discounts, level speed, level reward, prospector (gems), 5 platform-type specialisations.
Unlock levels spread over 1–20.

## 9. Retention
7-day daily rewards (streak resets after a missed day), 3 daily quests (deterministic per date), 30
achievements incl. financial goals ($1K…$1Qi), coin collection, level rewards, prestige, offline income
(≤8 h, credited immediately; ad doubles), boosts (income ×2, auto-merge, overclock), random events every
6–10 min (Gold Rush ×3, Overload generator ×3, Meteor shower bonus coins), 6 factory skins (achievement,
gems, level, premium purchase), leaderboard “factoryRating”.

## 10. UI
Portrait 720×1280 logical, FIT scaling, safe-area insets. Top HUD: balance (smooth counter), income/sec,
level + progress bar with numbers, gems (opens shop), settings, leaderboard; boost chips row; event banner.
Centre: field. Bottom: three big buttons with cost/state, nav bar (Shop, Upgrades, Factory, Locations, Tasks)
with badges. Everything one-finger. Desktop: centred field + DOM side panels (tips, keys, stats) and keyboard
shortcuts C/P/M/F/Esc. Pause overlay on tab switch / platform pause.

## 11. Audio
All synthesized: 5 coin-hit timbres, clink, bounce, cash, buy, upgrade, merge, level-up, reward, click, error,
generator, crit, event, zap; calm 96 BPM industrial loop. Per-sound voice limits + 14-voice cap + compressor.
Separate music/SFX toggles and volumes.
