/**
 * Shared 2-D multi-target reader for position-reporting Hi-Link radars
 * (e.g. LD2452, LD2454) supporting both atomic target_frame JSON and
 * legacy split target_N_x/y/speed entities.
 */

import type { HomeAssistant } from 'custom-card-helpers';
import type { EntitySchemaField, MMWaveCardConfig, RadarReading, RadarTarget } from '../types';
import { parseAtomicTargetFrame } from '../fusion/frame';

export const MULTI_TARGET_2D_SCHEMA: EntitySchemaField[] = [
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

export function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function parseStrictNumber(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !STRICT_NUMBER_RE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export function readUnit(attributes: Record<string, unknown> | undefined): string | null {
  const unitRaw = attributes?.unit_of_measurement;
  if (unitRaw == null) return '';
  if (typeof unitRaw !== 'string') return null;
  return unitRaw.trim().toLowerCase();
}

/**
 * Convert a strict numeric entity state to centimetres, or null when missing,
 * malformed, overflowing, or carrying an unknown unit.
 *
 * Omitted units preserve legacy third-party defaults (mm -> / 10), while
 * workspace ESPHome entities publish unit_of_measurement: 'cm'.
 */
export function centimetres(state: { state: string; attributes?: Record<string, unknown> }): number | null {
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
export function speedCmPerSec(
  state: { state: string; attributes?: Record<string, unknown> } | undefined,
): number | undefined {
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

export function isFrameExpired(frameState: { last_updated?: string } | undefined, staleAfterRaw: unknown): boolean {
  if (staleAfterRaw == null) return false;
  const staleAfterS = typeof staleAfterRaw === 'number' ? staleAfterRaw : parseStrictNumber(String(staleAfterRaw));
  if (staleAfterS === null || !Number.isFinite(staleAfterS) || staleAfterS <= 0) return false;
  const lastUpdated = frameState?.last_updated;
  if (typeof lastUpdated !== 'string' || !lastUpdated.trim()) return true;
  const updatedMs = Date.parse(lastUpdated);
  if (!Number.isFinite(updatedMs)) return true;
  return Date.now() - updatedMs > staleAfterS * 1000;
}

export function validateMultiTarget2DConfig(config: MMWaveCardConfig): string[] {
  const errors: string[] = config.presence_entity ? [] : ['Missing required entity: presence_entity'];
  if (!config.frame_entity && (!config.target_1_x_entity || !config.target_1_y_entity)) {
    errors.push('Missing frame_entity or target_1 X/Y entities');
  }
  return errors;
}

function readAtomicTargets(
  hass: HomeAssistant,
  frameEntityId: string,
  staleAfterRaw: unknown,
  maxTargets: number,
): RadarTarget[] {
  const frameState = hass.states[frameEntityId];
  if (!frameState || isFrameExpired(frameState, staleAfterRaw)) return [];
  const frame = parseAtomicTargetFrame(frameState.state);
  if (!frame) return [];

  const targets: RadarTarget[] = [];
  for (const target of frame.targets) {
    if (targets.length >= maxTargets) break;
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
  return targets;
}

export function readMultiTarget2D(hass: HomeAssistant, config: MMWaveCardConfig, maxTargets: number): RadarReading {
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
  if (pres.state !== 'on') return { present: false, targets: [] };

  // Never fall back to split per-axis entities when frame_entity is configured.
  const frameEntityId = typeof config.frame_entity === 'string' ? config.frame_entity.trim() : '';
  if (frameEntityId) {
    return {
      present: true,
      targets: readAtomicTargets(hass, frameEntityId, config.frame_stale_after_s, maxTargets),
    };
  }

  const targets: RadarTarget[] = [];
  for (let i = 1; i <= maxTargets; i++) {
    const xs = get(`target_${i}_x_entity`);
    const ys = get(`target_${i}_y_entity`);
    if (!xs || !ys) continue;

    const rawX = centimetres(xs);
    const rawY = centimetres(ys);
    if (rawX === null || rawY === null) continue;
    if (rawX === 0 && rawY === 0) continue; // (0,0) marks an empty target slot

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
}
