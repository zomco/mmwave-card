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
  id: 'ld2411s',
  displayName: 'Hi-Link LD2411S (24 GHz 1-D)',
  fovDegrees: 45,
  verticalFovDegrees: 20,
  maxRangeM: 6.0,
  minRangeM: 0.3,
  updateRateHz: 20,
  maxTargets: 1,
  hasZAxis: false,
  hasBreathing: false,
  hasHeartRate: false,
  hasSleep: false,
  is1DRanging: true,
};

// ── Entity schema ─────────────────────────────────────────────────────────────

const ENTITY_SCHEMA: EntitySchemaField[] = [
  { key: 'presence_entity', labelKey: 'editor.presence_entity', required: true, domain: 'binary_sensor' },
  { key: 'distance_entity', labelKey: 'editor.distance_entity', required: true, domain: 'sensor' },
];

// ── Adapter implementation ────────────────────────────────────────────────────

export const ld2411sAdapter: RadarModelAdapter = {
  info: INFO,

  getEntitySchema: () => ENTITY_SCHEMA.filter((field) => field.key !== 'polygon_entity'),

  validateConfig(config: MMWaveCardConfig): string[] {
    const errors: string[] = [];
    for (const field of ENTITY_SCHEMA) {
      if (field.required && !config[field.key]) {
        errors.push(`Missing required entity: ${field.key}`);
      }
    }
    return errors;
  },

  readFromHass(hass: HomeAssistant, config: MMWaveCardConfig): RadarReading {
    const get = (key: string) => {
      const eid = config[key] as string | undefined;
      return eid ? hass.states[eid] : undefined;
    };

    const pres = get('presence_entity');
    if (!pres) return { present: false, targets: [], presenceError: 'missing' };
    if (pres.state === 'unavailable') {
      return { present: false, targets: [], presenceError: 'unavailable' };
    }
    if (pres.state !== 'on' && pres.state !== 'off') {
      return { present: false, targets: [], presenceError: 'unknown' };
    }
    const present = pres.state === 'on';
    if (!present) return { present: false, targets: [] };

    const targets: RadarTarget[] = [];

    const distState = get('distance_entity');
    if (!distState) return { present: true, targets };

    const distance = parseFloat(distState.state);
    if (!Number.isFinite(distance) || distance <= 0) {
      return { present: true, targets };
    }

    // Map the 1-D distance onto the Y-axis (forward) so the card's native
    // yaw/pitch/roll calibration transforms it into room space.
    targets.push({ index: 0, rawX: 0, rawY: distance, rawZ: 0 });

    return { present: true, targets };
  },

  getDefaultCalibration(): CalibrationConfig {
    return {
      ...DEFAULT_CALIBRATION,
      radar_z: 100,
      pitch: 0,
      roll: 0,
    };
  },
};
