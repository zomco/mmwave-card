/**
 * HLK-LD2452  24 GHz presence radar adapter
 *
 * Protocol reference: Hi-Link LD2452 datasheet (V1.4)
 */

import type { HomeAssistant } from 'custom-card-helpers';
import type { RadarModelAdapter } from '../base';
import type { RadarModelInfo, RadarReading, MMWaveCardConfig, CalibrationConfig } from '../../types';
import { DEFAULT_CALIBRATION } from '../../types';
import { MULTI_TARGET_2D_SCHEMA, readMultiTarget2D, validateMultiTarget2DConfig } from '../multi-target-2d';

// ── Model info ────────────────────────────────────────────────────────────────

const INFO: RadarModelInfo = {
  id: 'ld2452',
  displayName: 'Hi-Link LD2452 (24 GHz)',
  fovDegrees: 120, // Manual: azimuth ±60°
  verticalFovDegrees: 60, // Manual: elevation ±30°
  maxRangeM: 6,
  minRangeM: 0.2, // LD2452 typical blind zone ~20 cm
  updateRateHz: 10,
  maxTargets: 3,
  hasZAxis: false,
  hasBreathing: false,
  hasHeartRate: false,
  hasSleep: false,
};

// ── Adapter implementation ────────────────────────────────────────────────────

export const ld2452Adapter: RadarModelAdapter = {
  info: INFO,

  getEntitySchema: () => MULTI_TARGET_2D_SCHEMA,

  validateConfig: (config: MMWaveCardConfig) => validateMultiTarget2DConfig(config),

  readFromHass(hass: HomeAssistant, config: MMWaveCardConfig): RadarReading {
    return readMultiTarget2D(hass, config, INFO.maxTargets);
  },

  getDefaultCalibration(): CalibrationConfig {
    return {
      ...DEFAULT_CALIBRATION,
      radar_z: 250, // LD2452 is often wall-mounted higher (cm)
      pitch: 0,
      roll: 0,
    };
  },
};
