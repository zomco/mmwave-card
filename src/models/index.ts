/**
 * Model registry
 *
 * To add a new radar model:
 *   1. Create src/models/<your_model>/index.ts implementing RadarModelAdapter.
 *   2. Import the adapter here and add it to RADAR_MODELS.
 *   3. That's it — the card, editor, and all panels update automatically.
 */

import type { RadarModelAdapter } from './base';
import { r60abd1Adapter } from './r60abd1';
import { ld2450Adapter } from './ld2450';
import { ld2452Adapter } from './ld2452';
import { rd03eAdapter } from './rd03e';
import { ld2411Adapter } from './ld2411';
import { ld2451Adapter } from './ld2451';
import { ld2453Adapter } from './ld2453';
import { ld2410bAdapter } from './ld2410b';
import { ld2410cAdapter } from './ld2410c';
import { ld6002Adapter } from './ld6002';
import { ld2420Adapter } from './ld2420';
import { ld2450aAdapter } from './ld2450a';
import { ld2410Adapter } from './ld2410';
import { ld2411sAdapter } from './ld2411s';
import { ld2454Adapter } from './ld2454';
import { ld2412Adapter } from './ld2412';

/**
 * Central registry: model ID → adapter.
 * The ID string is what users write in their Lovelace YAML:
 *   radar_model: r60abd1
 */
/** First public set. Older adapters stay registered for existing YAML. */
export const PUBLIC_MODEL_IDS = [
  'r60abd1',
  'ld2450',
  'ld2452',
  'ld2453',
  'ld2454',
  'ld2410b',
  'ld2410c',
  'ld2411s',
  'ld2412',
  'ld2420',
  'rd03e',
] as const;

export const RADAR_MODELS: Record<string, RadarModelAdapter> = {
  r60abd1: r60abd1Adapter,
  ld2450: ld2450Adapter,
  ld2452: ld2452Adapter,
  rd03e: rd03eAdapter,
  ld2411: ld2411Adapter,
  ld2451: ld2451Adapter,
  ld2453: ld2453Adapter,
  ld2410b: ld2410bAdapter,
  ld2410c: ld2410cAdapter,
  ld6002: ld6002Adapter,
  ld2420: ld2420Adapter,
  ld2450a: ld2450aAdapter,
  ld2410: ld2410Adapter,
  ld2411s: ld2411sAdapter,
  ld2454: ld2454Adapter,
  ld2412: ld2412Adapter,
};

export function getAdapter(modelId: string): RadarModelAdapter | undefined {
  return RADAR_MODELS[modelId];
}

/** Editor drop-down: the public eleven only. getAdapter still resolves older ids. */
export function getModelList(): Array<{ id: string; label: string }> {
  return PUBLIC_MODEL_IDS.filter((id) => RADAR_MODELS[id])
    .map((id) => ({ id, label: RADAR_MODELS[id].info.displayName }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export type { RadarModelAdapter } from './base';
