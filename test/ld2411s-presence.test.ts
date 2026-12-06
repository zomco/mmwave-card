// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { HomeAssistant } from 'custom-card-helpers';
import { ld2411sAdapter } from '../src/models/ld2411s';

const presenceId = 'binary_sensor.ld2411s_presence';
const distanceId = 'sensor.ld2411s_distance';

const config = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2411s',
  presence_entity: presenceId,
  distance_entity: distanceId,
  room_w: 400,
  room_d: 600,
};

function hass(presence: string | undefined, distance: string | null = '57.0'): HomeAssistant {
  const states: Record<string, unknown> = {};
  if (presence !== undefined) {
    states[presenceId] = { entity_id: presenceId, state: presence, attributes: {} };
  }
  if (distance !== null) {
    states[distanceId] = {
      entity_id: distanceId,
      state: distance,
      attributes: { unit_of_measurement: 'cm' },
    };
  }
  return { states, language: 'zh-Hans', user: { is_admin: true } } as unknown as HomeAssistant;
}

describe('LD2411S adapter presence and distance validity', () => {
  it.each(['missing', 'unavailable', 'unknown', 'foo', ''] as const)(
    'reports presenceError for %s presence instead of valid nobody',
    (kind) => {
      const reading = ld2411sAdapter.readFromHass(
        hass(kind === 'missing' ? undefined : kind, '57.0'),
        config,
      );
      expect(reading.presenceError).toBe(kind === 'missing' || kind === 'unavailable' ? kind : 'unknown');
      expect(reading.present).toBe(false);
      expect(reading.targets).toEqual([]);
    },
  );

  it('keeps valid off as nobody and treats on with unusable distance as unlocated', () => {
    const off = ld2411sAdapter.readFromHass(hass('off', '57.0'), config);
    expect(off.presenceError).toBeUndefined();
    expect(off.present).toBe(false);
    expect(off.targets).toEqual([]);

    for (const badDistance of [null, 'unknown', 'unavailable', '0', '-5', '1e999', 'nan'] as const) {
      const unlocated = ld2411sAdapter.readFromHass(hass('on', badDistance), config);
      expect(unlocated.presenceError).toBeUndefined();
      expect(unlocated.present).toBe(true);
      expect(unlocated.targets).toEqual([]);
    }
  });

  it('maps valid on distances in cm along the 1D forward axis', () => {
    expect(ld2411sAdapter.info.is1DRanging).toBe(true);
    for (const [raw, expectedCm] of [
      ['57.0', 57],
      ['69.0', 69],
    ] as const) {
      const reading = ld2411sAdapter.readFromHass(hass('on', raw), config);
      expect(reading.presenceError).toBeUndefined();
      expect(reading.present).toBe(true);
      expect(reading.targets).toEqual([{ index: 0, rawX: 0, rawY: expectedCm, rawZ: 0 }]);
    }
  });

  it('requires both presence and distance entities', () => {
    expect(ld2411sAdapter.validateConfig({ ...config, presence_entity: undefined } as never)).toContain(
      'Missing required entity: presence_entity',
    );
    expect(ld2411sAdapter.validateConfig({ ...config, distance_entity: undefined } as never)).toContain(
      'Missing required entity: distance_entity',
    );
    expect(ld2411sAdapter.validateConfig(config)).toEqual([]);
  });
});
