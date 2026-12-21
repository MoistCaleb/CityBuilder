# CityBuilder

A phone-first medieval town builder, played as a web app. See `GAME_DESIGN.md` for the design.

**Play:** https://moistcaleb.github.io/CityBuilder/ — on iPhone, open in Safari, then Share → Add to Home Screen for full-screen play.

## Current build: device test
A grey-box test checking that iPhone Safari can handle the planned 3D town: hundreds of villagers walking (simulated in a Web Worker), a moving sun with shadows, seasons, and snow building up. The overlay shows frame rate and screen sizes; the buttons change villager count (300/600/1000), shadows, render resolution, game speed and season.

Controls: one finger pans, pinch zooms, two-finger twist rotates.

## Development
```
npm install
npm run dev      # local server (also reachable from a phone on the same network)
npm run build    # type-check and build into dist/
```
Pushing to `main` deploys to GitHub Pages.
