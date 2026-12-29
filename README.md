# Fog Lense

**Fog Lense** is a free, open-source, real-time WebGL fog, haze, and low-light visibility enhancement tool created by **Ravish Roshan**.

Everything runs **100% locally on your device GPU** — no logins, no tracking, and no video or photos ever leave your browser.

## Features

- **Draggable Optical Lens** — Glide a circular inspection lens across any foggy scene to reveal enhanced detail inside while keeping the original image outside.
- **Split-Screen & Full Views** — Switch cleanly between **Lens**, **Split**, and **Full** comparison modes.
- **Real-Time WebGL Engine** — Multi-pass GLSL dark-channel haze estimation, separable Gaussian blur, adaptive local contrast, night shadow lift, denoising, and amber lane-edge highlighting.
- **Visibility Presets & Fine-Tuning** — Includes Dense Fog, Light Fog, Lane Assist, Night Boost, High Contour, and Original modes with customizable sliders saved locally.
- **Light & Dark Themes** — Glare-free dark mode for low light and crisp light mode for daylight use.
- **Camera, Upload & Export** — Works with live camera streams, uploaded photos/videos, built-in test scenes, PNG snapshots, and recorded clips.

## Download & Feedback

- **Latest Free APK:** Visit the **Releases** tab on this repository to download the latest `.apk` file.
- **Live Web App:** Open the GitHub Pages link listed in this repository's **About** section.
- **Reviews & Suggestions:** Open an entry in the **Issues** tab (or **Discussions**, if enabled) to share feedback, report bugs, or request features.

## Run Locally

```bash
npm install
npm run dev
```

Build the production static site:

```bash
npm run build
```

## Safety Disclaimer

Fog Lense is an experimental visual contrast aid. It enhances details already captured by your camera sensor and cannot see through impenetrable fog or obstacles outside optical range. Never handle a device or watch a screen while driving. Always use as a passenger aid or when parked safely, and follow safe driving practices and local traffic laws.

## License

© 2026 Ravish Roshan. All rights reserved. Released under the [MIT License](LICENSE).
