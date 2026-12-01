/**
 * Hi-Link LD2420 24 GHz ranging radar adapter
 *
 * Protocol reference: Hi-Link LD2420
 *
 * Key characteristics:
 *   - 1-D ranging radar (outputs distance and presence)
 *   - Coordinate unit: cm
 *   - Position update rate: ~10 Hz (continuous)
 *   - Maximum Range: ~8m (800 cm)
 *   - Minimum Range: 0.2m (20 cm, per datasheet)
 *
 * Implementation status:
 *   readFromHass() maps the measured distance to the Y-axis (forward) of
 *   the radar's local coordinate system. This allows the HA Card's native
 *   calibration (yaw, pitch, roll) to project the target correctly into
 *   2D room space.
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
  id: 'ld2420',
  displayName: 'Hi-Link LD2420 (24 GHz)',
  fovDegrees: 120, // Manual specifies ±60° detection coverage
  verticalFovDegrees: 120, // Manual specifies ±60° in elevation
  maxRangeM: 8.0, // 800 cm maximum
  minRangeM: 0.2, // 20 cm minimum (manual specifies 0.2m close-range sensing, no blind zone)
  updateRateHz: 10,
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

// ── Helpers ───────────────────────────────────────────────────────────────────

const NUMERIC_LITERAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Convert an entity distance state to positive finite centimetres, or null if invalid. */
function centimetres(state: { state: string; attributes?: Record<string, unknown> }): number | null {
  const raw = typeof state.state === 'string' ? state.state.trim() : '';
  if (!raw || !NUMERIC_LITERAL.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = String(state.attributes?.unit_of_measurement ?? '')
    .trim()
    .toLowerCase();
  let cm: number;
  if (unit === 'cm' || unit === '') cm = value;
  else if (unit === 'm') cm = value * 100;
  else if (unit === 'mm') cm = value / 10;
  else return null;
  return Number.isFinite(cm) && cm > 0 ? cm : null;
}

// ── Adapter implementation ────────────────────────────────────────────────────

export const ld2420Adapter: RadarModelAdapter = {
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

    const distState = get('distance_entity');
    if (!distState) return { present: true, targets: [] };

    const distanceCm = centimetres(distState);
    if (distanceCm === null) return { present: true, targets: [] };

    const targets: RadarTarget[] = [];

    // Map the 1-D distance onto the Y-axis (forward) so the card's native
    // yaw/pitch/roll calibration transforms it into 2D room space.
    targets.push({
      index: 0,
      rawX: 0,
      rawY: distanceCm,
      rawZ: 0,
    });

    return { present: true, targets };
  },

  getDefaultCalibration(): CalibrationConfig {
    return {
      ...DEFAULT_CALIBRATION,
      radar_z: 240, // Typical ceiling mount height 240 cm
      pitch: 0,
      roll: 0,
    };
  },
};
