# LD2454 Lovelace Configuration Guide

[中文文档 (Chinese)](./README_CN.md)

This guide explains how to use the configuration file located in
`tests/ld2454.yaml` within Home Assistant.

## 1. Introduction

`ld2454.yaml` contains the basic Lovelace card configuration for the Hi-Link
LD2454 mmWave multi-target tracking radar using
[mmwave-card](https://github.com/zomco/mmwave-card). It enables visual
real-time tracking of up to 3 targets and geometric boundary calibration
display for this radar in Home Assistant.

Based on the official HLK-LD2454 datasheet (V1.00) and communication protocol
(V1.00), LD2454 is a 24 GHz 2-D tracking radar with ±60° (120°) horizontal
FOV, ±30° (60°) elevation FOV, up to 8 m max range (6 m in §7 wall-mount
1.5–2 m diagram), 10 Hz refresh rate, `256000 bps` UART (`8N1`, 3.3 V TTL), and
`J1 Pin1 5 V (>200 mA)` / `J2 Pin1 3.3 V` supply options (blind zone, angular
resolution, and range accuracy are not published in the official manual).
Because it reports 2-D position rather than range alone, it can participate in
[multi-radar fusion](https://github.com/zomco/mmwave-fusion).

## 2. Everyday View vs. Live Calibration View

- By default, the everyday occupancy card respects privacy mode and shows
  occupancy status, target count, and boundaries without drawing live target
  dots on the floor canvas.
- Open Calibration Step 3 (**Live Verification**) to inspect real-time
  transformed target dots alongside room coordinates without writing device
  calibration settings.

## 3. How to Use

### Method A: Via UI Editor (Recommended)

1. Open the dashboard where you want to add the card.
2. Click **"Edit Dashboard"** (the pencil icon) in the top right corner.
3. Click **"Add Card"** in the bottom right corner.
4. Search for **"MMWave Radar Card"** and select `ld2454` from the model
   drop-down (or select the ESPHome LD2454 device for auto-matching).

### Method B: Via YAML Mode

Copy the configuration below into your view's `cards` array:

```yaml
cards:
  - type: custom:mmwave-card
    radar_model: ld2454
    presence_entity: binary_sensor.ld2454_presence
    frame_entity: sensor.ld2454_target_frame
    target_1_x_entity: sensor.ld2454_target_1_x
    target_1_y_entity: sensor.ld2454_target_1_y
    target_1_speed_entity: sensor.ld2454_target_1_speed
    target_2_x_entity: sensor.ld2454_target_2_x
    target_2_y_entity: sensor.ld2454_target_2_y
    target_2_speed_entity: sensor.ld2454_target_2_speed
    target_3_x_entity: sensor.ld2454_target_3_x
    target_3_y_entity: sensor.ld2454_target_3_y
    target_3_speed_entity: sensor.ld2454_target_3_speed
    polygon_entity: text.ld2454_zone_polygon
    room_w: 400
    room_d: 350
```

## 4. Modifying Entity IDs

All `entity_id` values above are examples matching the shared ESPHome config.
Check **Developer Tools → States** in Home Assistant and replace them with your
actual entity IDs.

## 5. Configuration Options

- **`type`**: `custom:mmwave-card` (fixed value)
- **`radar_model`**: `ld2454` (fixed value)
- **`presence_entity`**: [Required] Binary sensor indicating whether any target
  is present (`missing` / `unavailable` / non-`on`/`off` states are surfaced
  explicitly rather than treated as valid clear).
- **`frame_entity`**: [Optional, Recommended] Atomic JSON target-frame sensor
  (`sensor.<device>_target_frame`) emitted in `cm` and `cm/s`. When configured,
  the card reads multi-target frames strictly from this entity (with optional
  `frame_stale_after_s` expiry) and never falls back to split X/Y entities.
  Exclude it from the HA Recorder.
- **`target_n_x_entity` / `target_n_y_entity`**: [Required unless `frame_entity`
  is configured] Local X/Y coordinates (`cm`, `m`, or `mm`; omitted unit
  defaults to `mm` for third-party compatibility).
- **`target_n_speed_entity`**: [Optional] Target speed (`cm/s`, `mm/s`, or
  `m/s`; omitted unit defaults to `cm/s`).
- **`polygon_entity`**: [Optional] Text entity (`text.<device>_zone_polygon`)
  storing and syncing the boundary polygon.
- **`room_w` / `room_d`**: Physical room width and depth (`cm`), used for canvas
  scaling only.
