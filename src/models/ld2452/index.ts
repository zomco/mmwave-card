/**
 * HLK-LD2452  24 GHz presence radar adapter  (skeleton)
 *
 * Protocol reference: Hi-Link LD2452 datasheet
 *
 * Key characteristics:
 *   - Up to 3 simultaneous targets
 *   - 2-D coordinates (x, y) — no Z axis
 *   - Coordinate unit: mm  →  converted to cm here
 *   - Position update rate: ~20 Hz
 *   - Horizontal FOV: ±60° (120° total)
 *
 * Implementation status:
 *   readFromHass() reads the entity convention used by the ESPHome
 *   community LD2452 component (target_N_x / target_N_y).
 *   Extend getEntitySchema() if your component uses different names.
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
import { parseAtomicTargetFrame } from '../../fusion/frame';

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

// ── Entity schema ─────────────────────────────────────────────────────────────
// Convention: target_1_x / target_1_y  …  target_3_x / target_3_y
// plus a presence binary sensor from the ESPHome component.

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

const STRICT_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const MAX_ABS_CM = 100000;
const MAX_SPEED_CM_S = 100000;

function parseStrictNumber(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !STRICT_NUMBER_RE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function readUnit(attributes: Record<string, unknown> | undefined): string | null {
  const unitRaw = attributes?.unit_of_measurement;
  if (unitRaw == null) return '';
  if (typeof unitRaw !== 'string') return null;
  return unitRaw.trim().toLowerCase();
}

/**
 * Convert a strict numeric entity state to centimetres, or null when missing,
 * malformed, overflowing, or carrying an unknown unit.
 *
 * Omitted units preserve legacy third-party LD2452 behaviour (mm → / 10), while
 * workspace ESPHome entities publish unit_of_measurement: 'cm'.
 */
function centimetres(state: { state: string; attributes?: Record<string, unknown> }): number | null {
  const value = parseStrictNumber(state.state);
  if (value === null) return null;
  const unit = readUnit(state.attributes);
  if (unit === null) return null;

  let cm: number;
  if (unit === 'cm') cm = value;
  else if (unit === 'm') cm = value * 100;
  else if (unit === 'mm' || unit === '') cm = value / 10;
  else return null;

  if (!Number.isFinite(cm) || Math.abs(cm) > MAX_ABS_CM) return null;
  if (value !== 0 && cm === 0) return null;
  return normalizeZero(cm);
}

/**
 * Convert a target speed sensor state to cm/s magnitude, or undefined when
 * missing, malformed, overflowing, or carrying an unknown unit.
 */
function speedCmPerSec(state: { state: string; attributes?: Record<string, unknown> } | undefined): number | undefined {
  if (!state) return undefined;
  const value = parseStrictNumber(state.state);
  if (value === null) return undefined;
  const unit = readUnit(state.attributes);
  if (unit === null) return undefined;

  let cmPerS: number;
  if (unit === 'cm/s' || unit === '') cmPerS = Math.abs(value);
  else if (unit === 'mm/s') cmPerS = Math.abs(value) / 10;
  else if (unit === 'm/s') cmPerS = Math.abs(value) * 100;
  else return undefined;

  if (!Number.isFinite(cmPerS) || cmPerS > MAX_SPEED_CM_S) return undefined;
  if (value !== 0 && cmPerS === 0) return undefined;
  return normalizeZero(cmPerS);
}

function isFrameExpired(frameState: { last_updated?: string } | undefined, staleAfterRaw: unknown): boolean {
  if (staleAfterRaw == null) return false;
  const staleAfterS = typeof staleAfterRaw === 'number' ? staleAfterRaw : parseStrictNumber(String(staleAfterRaw));
  if (staleAfterS === null || !Number.isFinite(staleAfterS) || staleAfterS <= 0) return false;
  const lastUpdated = frameState?.last_updated;
  if (typeof lastUpdated !== 'string' || !lastUpdated.trim()) return true;
  const updatedMs = Date.parse(lastUpdated);
  if (!Number.isFinite(updatedMs)) return true;
  return Date.now() - updatedMs > staleAfterS * 1000;
}

// ── Adapter implementation ────────────────────────────────────────────────────

export const ld2452Adapter: RadarModelAdapter = {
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
    if (pres.state === 'unavailable') {
      return { present: false, targets: [], presenceError: 'unavailable' };
    }
    if (pres.state !== 'on' && pres.state !== 'off') {
      return { present: false, targets: [], presenceError: 'unknown' };
    }
    const present = pres.state === 'on';
    if (!present) return { present: false, targets: [] };

    const frameEntityId = typeof config.frame_entity === 'string' ? config.frame_entity.trim() : '';
    if (frameEntityId) {
      const frameState = hass.states[frameEntityId];
      if (!frameState || isFrameExpired(frameState, config.frame_stale_after_s)) {
        return { present: true, targets: [] };
      }
      const frame = parseAtomicTargetFrame(frameState.state);
      if (!frame) return { present: true, targets: [] };

      const targets: RadarTarget[] = [];
      for (const target of frame.targets) {
        if (targets.length >= INFO.maxTargets) break;
        const rawX = normalizeZero(target.x);
        const rawY = normalizeZero(target.y);
        if (
          !Number.isFinite(rawX) ||
          !Number.isFinite(rawY) ||
          Math.abs(rawX) > MAX_ABS_CM ||
          Math.abs(rawY) > MAX_ABS_CM ||
          (rawX === 0 && rawY === 0)
        ) {
          continue;
        }
        const speed =
          target.speed !== undefined && Number.isFinite(target.speed) && Math.abs(target.speed) <= MAX_SPEED_CM_S
            ? normalizeZero(Math.abs(target.speed))
            : undefined;
        targets.push({
          index: targets.length,
          rawX,
          rawY,
          rawZ: 0,
          ...(speed !== undefined ? { speed } : {}),
        });
      }
      return { present: true, targets };
    }

    const targets: RadarTarget[] = [];

    // LD2452 reports (0,0) for "slot empty"; filter only when both axes are 0.
    for (let i = 1; i <= INFO.maxTargets; i++) {
      const xs = get(`target_${i}_x_entity`);
      const ys = get(`target_${i}_y_entity`);
      if (!xs || !ys) continue;

      // This workspace's component publishes cm; common third-party variants
      // publish mm. Respect the HA unit attribute and default to legacy mm.
      const rawX = centimetres(xs);
      const rawY = centimetres(ys);
      if (rawX === null || rawY === null) continue; // slot unknown/unavailable
      if (rawX === 0 && rawY === 0) continue; // slot empty

      const speed = speedCmPerSec(get(`target_${i}_speed_entity`));

      targets.push({
        index: i - 1,
        rawX,
        rawY,
        rawZ: 0,
        ...(speed !== undefined ? { speed } : {}),
      });
    }

    return { present: true, targets };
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
