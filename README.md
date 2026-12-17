<div align="center">
  <img src="./assets/mmwave_logo.svg" alt="MMWave Logo" width="200"/>
  <h1>MMWave Radar HA Card</h1>
</div>

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![GitHub Release](https://img.shields.io/github/release/zomco/mmwave-card.svg)](https://github.com/zomco/mmwave-card/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[中文文档](./README_CN.md)

Home Assistant card for the radars at [mmwave.owkor.com](https://mmwave.owkor.com/). It shows presence, distance or position, and the settings that model actually supports.

<img src="./assets/screenshot-live.gif" alt="Live view panel" width="600">

Flash the board on that page first. Then:

1. Install via HACS as a **Lovelace** plugin, then restart Home Assistant.

   [![Open your Home Assistant instance and open a repository inside HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=zomco&repository=mmwave-card&category=plugin)

2. Edit a dashboard, **Add Card**, search **MMWave Radar Card**. Pick the model. The editor lists the entities that model needs. No YAML required.
3. Calibrate in order. This is the step that makes the coordinates mean anything.

| Tab | Do this | Why |
| --- | --- | --- |
| ① Geometry & boundary | Enter the radar's position and draw the room | Targets outside the outline stop driving presence |
| ② Yaw | Pause in at least three guided areas | Solves which way the radar faces |
| ③ Live view | Walk and watch the dot | Checks the other two |

A mirrored dot is yaw 180° out. A dot moving at right angles to you is 90° out. Redo tab ②. Do not nudge the number by hand. 1D radars hide direction calibration and use a min/max distance instead of a room polygon.

Optional floor plan: in the editor, set an image URL such as `/local/floorplans/room.png` (file at `/config/www/floorplans/room.png`), or upload a PNG, JPEG, or GIF under 9 MB. `width_cm` is the physical width of the whole image. The image does not change the detection filter.

1D cards draw a distance arc. 2D cards draw targets on the floor. Older cards still load if you already picked a model that is no longer in the public list.

## License

MIT © zomco
