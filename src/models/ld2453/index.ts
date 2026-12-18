/**
 * HLK-LD2453 24 GHz multi-target tracking radar adapter
 *
 * Protocol reference: Hi-Link LD2453
 *
 * Key characteristics:
 *   - Up to 3 simultaneous targets
 *   - 2-D coordinates (x, y) — no Z axis
 *   - Coordinate unit: cm
 *   - Position update rate: ~10 Hz
 *   - Horizontal FOV: ±60° (120° total)
 *
 * Implementation status:
 *   readFromHass() reads the entity convention used by the ESPHome
 *   LD2453 component (target_N_x / target_N_y).
 */

import type { HomeAssistant } from 'custom-card-helpers';
import type { RadarModelAdapter } from '../base';
import type {
  RadarModelInfo,
  EntitySchemaField,
  RadarReading,
  RadarTarget,
  MMWaveCardConfig,
  CalibrationConfig,
} from '../../types';
import { DEFAULT_CALIBRATION } from '../../types';

// ── Model info ────────────────────────────────────────────────────────────────

const INFO: RadarModelInfo = {
  id: 'ld2453',
  displayName: 'Hi-Link LD2453 (24 GHz)',
  fovDegrees: 80, // Manual: azimuth ±40°
  verticalFovDegrees: 60, // Manual: elevation ±30°
  maxRangeM: 6,
  minRangeM: 0.2,
  updateRateHz: 10,
  maxTargets: 3,
  hasZAxis: false,
  hasBreathing: false,
  hasHeartRate: false,
  hasSleep: false,
};

// ── Entity schema ─────────────────────────────────────────────────────────────

const ENTITY_SCHEMA: EntitySchemaField[] = [
  { key: 'presence_entity', labelKey: 'editor.presence_entity', required: true, domain: 'binary_sensor' },
  { key: 'frame_entity', labelKey: 'editor.target_frame', required: false, domain: 'sensor' },
  { key: 'target_1_x_entity', labelKey: 'editor.target_1_x', required: true, domain: 'sensor' },
  { key: 'target_1_y_entity', labelKey: 'editor.target_1_y', required: true, domain: 'sensor' },
  { key: 'target_1_speed_entity', labelKey: 'editor.target_1_speed', required: false, domain: 'sensor' },
  { key: 'target_2_x_entity', labelKey: 'editor.target_2_x', required: false, domain: 'sensor' },
  { key: 'target_2_y_entity', labelKey: 'editor.target_2_y', required: false, domain: 'sensor' },
  { key: 'target_2_speed_entity', labelKey: 'editor.target_2_speed', required: false, domain: 'sensor' },
  { key: 'target_3_x_entity', labelKey: 'editor.target_3_x', required: false, domain: 'sensor' },
  { key: 'target_3_y_entity', labelKey: 'editor.target_3_y', required: false, domain: 'sensor' },
  { key: 'target_3_speed_entity', labelKey: 'editor.target_3_speed', required: false, domain: 'sensor' },
  { key: 'polygon_entity', labelKey: 'editor.polygon_entity', required: false, domain: 'text' },
];

/**
 * Parse a numeric entity state, or null when it does not hold a number.
 *
 * `parseFloat(s) || 0` must not be used here: it turns "unknown" into 0, and
 * the component publishes x and y as two separate state updates, so there is
 * always a moment where one of them has already gone unknown while the other
 * still carries its last coordinate. Coerced to 0 that reads as a target on
 * the boresight, and the marker jumps to the centre line for a frame every
 * single time a track is lost.
 */
function numericState(state: { state: string } | undefined): number | null {
  if (!state) return null;
  const value = parseFloat(state.state);
  return Number.isFinite(value) ? value : null;
}

// ── Adapter implementation ────────────────────────────────────────────────────

export const ld2453Adapter: RadarModelAdapter = {
  info: INFO,

  getEntitySchema: () => ENTITY_SCHEMA,

  validateConfig(config: MMWaveCardConfig): string[] {
    const errors: string[] = config.presence_entity ? [] : ['Missing required entity: presence_entity'];
    if (!config.frame_entity && (!config.target_1_x_entity || !config.target_1_y_entity))
      errors.push('Missing frame_entity or target_1 X/Y entities');
    return errors;
  },

  readFromHass(hass: HomeAssistant, config: MMWaveCardConfig): RadarReading {
    const get = (key: string) => {
      const eid = config[key] as string | undefined;
      return eid ? hass.states[eid] : undefined;
    };

    const pres = get('presence_entity');
    if (!pres) return { present: false, targets: [], presenceError: 'missing' };
    if (pres.state === 'unavailable') return { present: false, targets: [], presenceError: 'unavailable' };
    if (pres.state !== 'on' && pres.state !== 'off') {
      return { present: false, targets: [], presenceError: 'unknown' };
    }
    const present = pres.state === 'on';
    if (!present) return { present: false, targets: [] };

    const targets: RadarTarget[] = [];

    for (let i = 1; i <= INFO.maxTargets; i++) {
      const xs = get(`target_${i}_x_entity`);
      const ys = get(`target_${i}_y_entity`);
      if (!xs || !ys) continue;

      // LD2453 unit is cm natively from ESPHome
      const rawX = numericState(xs);
      const rawY = numericState(ys);
      if (rawX === null || rawY === null) continue; // slot unknown/unavailable
      if (rawX === 0 && rawY === 0) continue; // slot empty

      const speedState = get(`target_${i}_speed_entity`);
      const speed = speedState ? Math.abs(parseFloat(speedState.state) || 0) : undefined;

      targets.push({ index: i - 1, rawX, rawY, rawZ: 0, speed });
    }

    return { present: true, targets };
  },

  getDefaultCalibration(): CalibrationConfig {
    return {
      ...DEFAULT_CALIBRATION,
      radar_z: 240,
      pitch: 0,
      roll: 0,
    };
  },
};
