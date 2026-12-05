# Road Clucker

A modern, hyper-animated, 60FPS Three.js endless road-crossing arcade game built with **TypeScript + Vite + Three.js**, engineered for both **mobile touchscreens** and **PC**.

**Play Live:** [https://ahmedalmagraby.github.io/road-clucker/](https://ahmedalmagraby.github.io/road-clucker/)

## Features

- **Modern Stylized Toy-Diorama 3D World**: Smooth beveled procedural models, dynamic directional shadows, and zero external asset latency.
- **Dynamic Urban Zones & Time-of-Day Cycle**: Seamless transitions every 28 rows through *Morning Suburbs*, *Golden-Hour Downtown*, *Sunset Expressway*, and *Twilight Neon Strip* — complete with glowing vehicle headlight beams, streetlights, and illuminated city buses at dusk.
- **Lively Traffic & City Rail Crossings**: 8 stylized animated vehicle archetypes (hatchbacks, taxis, sports coupes, courier vans, city buses, semi-trucks, police cruisers, ambulances) with rotating wheels, bouncy suspension, exhaust puffs, proximity honks, and city light-rail crossings with animated lowering boom gates and flashing bells.
- **Expressive Articulated Chicken & 7 Unlockable Skins**: Hold-to-crouch anticipation squish, flapping hop arcs, curious traffic-glancing idle, spring comb physics, comedy crash physics (pancake squash + dizzy stars or bumper tumble + swirling 3D feathers), plus 7 procedural 3D characters unlocked with Golden Corn.
- **Risk-Reward Arcade Depth**: Near-Miss Combo multiplier (`×2` to `×8`), Golden Corn collectibles, rare Power-Ups (*Feather Shield*, *Corn Magnet*, *Time-Slow*), and a creeping anti-camp camera with an animated swooping 3D Hawk.
- **60FPS Mobile + PC Polish**: Fixed-60Hz simulation loop, `InstancedMesh` zero-GC particle pools, adaptive quality governor (`Auto` / `High` / `Saver`), procedural Web Audio synthesizer + mobile haptics, PWA manifest, and toggleable on-screen D-Pad.

## Controls

- **PC**: `WASD`, `Arrow Keys`, or `Space` to hop (hold to crouch), `P` / `Esc` to pause, `R` or `Space` to retry on Game Over.
- **Mobile**: Tap anywhere to hop forward, Swipe in 4 directions to steer, Hold to crouch, or enable the **On-Screen D-Pad** in Settings.

## Development

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```
