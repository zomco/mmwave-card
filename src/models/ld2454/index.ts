/**
 * HLK-LD2454  24 GHz 2-D multi-target tracking radar adapter
 *
 * Reference: Hi-Link LD2454 datasheet (V1.00) & communication protocol (V1.00)
 *
 * Key characteristics:
 *   - Up to 3 simultaneous targets (0x0080 single / 0x0090 multi)
 *   - 2-D coordinates (x, y) — no Z axis
 *   - Position update rate: 10 Hz
 *   - Horizontal FOV: ±60° (120°), Vertical FOV: ±30° (60°)
 *   - Maximum range: 8 m (Table 4 / §2.1); 6 m in §7 wall-mount 1.5–2 m diagram
 *   - Blind zone / min range: not published in manual (0 here)
 */

import type { HomeAssistant } from 'custom-card-helpers';
import type { RadarModelAdapter } from '../base';
import type { RadarModelInfo, RadarReading, MMWaveCardConfig, CalibrationConfig } from '../../types';
import { DEFAULT_CALIBRATION } from '../../types';
import { MULTI_TARGET_2D_SCHEMA, readMultiTarget2D, validateMultiTarget2DConfig } from '../multi-target-2d';

// ── Model info ────────────────────────────────────────────────────────────────

const INFO: RadarModelInfo = {
  id: 'ld2454',
  displayName: 'Hi-Link LD2454 (24 GHz)',
  fovDegrees: 120, // Manual §2.1 & Table 4: azimuth ±60°
  verticalFovDegrees: 60, // Manual §2.1 & Table 4: elevation ±30°
  maxRangeM: 8, // Manual §2.1 & Table 4 max range 8 m (wall-mount tracking diagram §7 shows 6 m)
  minRangeM: 0, // Not published in official LD2454 manuals
  updateRateHz: 10, // Manual Table 4 & protocol spec: 10 Hz
  maxTargets: 3,
  hasZAxis: false,
  hasBreathing: false,
  hasHeartRate: false,
  hasSleep: false,
};

// ── Adapter implementation ────────────────────────────────────────────────────

export const ld2454Adapter: RadarModelAdapter = {
  info: INFO,

  getEntitySchema: () => MULTI_TARGET_2D_SCHEMA,

  validateConfig: (config: MMWaveCardConfig) => validateMultiTarget2DConfig(config),

  readFromHass(hass: HomeAssistant, config: MMWaveCardConfig): RadarReading {
    return readMultiTarget2D(hass, config, INFO.maxTargets);
  },

  getDefaultCalibration(): CalibrationConfig {
    return {
      ...DEFAULT_CALIBRATION,
      radar_z: 150, // Manual §7 wall-mount height 1.5–2 m (matches shared ESPHome default 150 cm)
      pitch: 0,
      roll: 0,
    };
  },
};
