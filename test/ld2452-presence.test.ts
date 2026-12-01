// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { HomeAssistant } from 'custom-card-helpers';
import { ld2452Adapter } from '../src/models/ld2452';
import type { MMWaveCardConfig, RadarTarget } from '../src/types';
import '../src/mmwave-card';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ld2452ExamplePath = resolve(__dirname, '../tests/ld2452.yaml');

const presenceId = 'binary_sensor.ld2452_presence';
const frameId = 'sensor.ld2452_target_frame';
const t1xId = 'sensor.ld2452_target_1_x';
const t1yId = 'sensor.ld2452_target_1_y';
const t1sId = 'sensor.ld2452_target_1_speed';
const t2xId = 'sensor.ld2452_target_2_x';
const t2yId = 'sensor.ld2452_target_2_y';
const t2sId = 'sensor.ld2452_target_2_speed';
const t3xId = 'sensor.ld2452_target_3_x';
const t3yId = 'sensor.ld2452_target_3_y';
const t3sId = 'sensor.ld2452_target_3_speed';

const splitConfig: MMWaveCardConfig = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2452',
  presence_entity: presenceId,
  target_1_x_entity: t1xId,
  target_1_y_entity: t1yId,
  target_1_speed_entity: t1sId,
  target_2_x_entity: t2xId,
  target_2_y_entity: t2yId,
  target_2_speed_entity: t2sId,
  target_3_x_entity: t3xId,
  target_3_y_entity: t3yId,
  target_3_speed_entity: t3sId,
  room_w: 400,
  room_d: 350,
};

const frameConfig: MMWaveCardConfig = {
  ...splitConfig,
  frame_entity: frameId,
};

const frameOnlyConfig: MMWaveCardConfig = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2452',
  presence_entity: presenceId,
  frame_entity: frameId,
  room_w: 400,
  room_d: 350,
};

interface EntitySpec {
  state: string;
  unit?: string;
  lastUpdated?: string;
}

function makeHass(entries: Record<string, EntitySpec | undefined>): HomeAssistant {
  const states: Record<string, unknown> = {};
  for (const [eid, spec] of Object.entries(entries)) {
    if (!spec) continue;
    states[eid] = {
      entity_id: eid,
      state: spec.state,
      attributes: spec.unit === undefined ? {} : { unit_of_measurement: spec.unit },
      ...(spec.lastUpdated !== undefined ? { last_updated: spec.lastUpdated } : {}),
    };
  }
  return { states, language: 'zh-Hans', user: { is_admin: true } } as unknown as HomeAssistant;
}

type CardElement = HTMLElement & {
  hass: unknown;
  setConfig: (value: unknown) => void;
  updateComplete: Promise<boolean>;
  _targets: RadarTarget[];
  _cal: { radar_x: number; radar_y: number; radar_z: number };
};

async function flushCard(el: CardElement) {
  await el.updateComplete;
  const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as
    | (HTMLElement & { updateComplete?: Promise<boolean> })
    | null;
  if (panel?.updateComplete) await panel.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 30));
  await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
}

async function renderCard(config: MMWaveCardConfig, hass: HomeAssistant): Promise<CardElement> {
  const el = document.createElement('mmwave-card') as unknown as CardElement;
  el.setConfig(config);
  el.hass = hass;
  document.body.appendChild(el);
  await flushCard(el);
  return el;
}

function textOf(el: HTMLElement): string {
  const root = el.shadowRoot;
  if (!root) return '';
  const nested = [...root.querySelectorAll('*')]
    .map((node) => (node as HTMLElement).shadowRoot?.textContent ?? '')
    .join(' ');
  return (root.textContent ?? '') + ' ' + nested;
}

describe('LD2452 adapter, unit parsing, atomic frames, and real card UI', () => {
  it('exposes verified LD2452 specs, entity schema, validateConfig, and consistent example YAML', () => {
    expect(ld2452Adapter.info).toMatchObject({
      id: 'ld2452',
      fovDegrees: 120,
      verticalFovDegrees: 60,
      maxRangeM: 6,
      minRangeM: 0.2,
      updateRateHz: 10,
      maxTargets: 3,
      hasZAxis: false,
    });
    expect(ld2452Adapter.info.is1DRanging).toBeFalsy();

    const keys = ld2452Adapter.getEntitySchema().map((f) => f.key);
    expect(keys).toEqual([
      'presence_entity',
      'frame_entity',
      'target_1_x_entity',
      'target_1_y_entity',
      'target_1_speed_entity',
      'target_2_x_entity',
      'target_2_y_entity',
      'target_2_speed_entity',
      'target_3_x_entity',
      'target_3_y_entity',
      'target_3_speed_entity',
      'polygon_entity',
    ]);

    expect(ld2452Adapter.validateConfig({ type: 'custom:mmwave-card', room_w: 400, room_d: 350 })).toEqual([
      'Missing required entity: presence_entity',
      'Missing frame_entity or target_1 X/Y entities',
    ]);
    expect(ld2452Adapter.validateConfig(frameOnlyConfig)).toEqual([]);
    expect(ld2452Adapter.validateConfig(splitConfig)).toEqual([]);

    const yamlText = readFileSync(ld2452ExamplePath, 'utf8');
    expect(yamlText).toContain('radar_model: ld2452');
    expect(yamlText).toContain(`presence_entity: ${presenceId}`);
    expect(yamlText).toContain(`frame_entity: ${frameId}`);
    expect(yamlText).toContain(`target_1_x_entity: ${t1xId}`);
    expect(yamlText).toContain(`target_1_y_entity: ${t1yId}`);
  });

  it.each(['missing', 'unavailable', 'unknown', 'foo', ''] as const)(
    'reports explicit presenceError for %s presence even when coordinates or atomic frame exist',
    (kind) => {
      const stateSpec = kind === 'missing' ? undefined : { state: kind };
      const splitReading = ld2452Adapter.readFromHass(
        makeHass({
          [presenceId]: stateSpec,
          [t1xId]: { state: '45', unit: 'cm' },
          [t1yId]: { state: '180', unit: 'cm' },
        }),
        splitConfig,
      );
      const expectedError = kind === 'missing' || kind === 'unavailable' ? kind : 'unknown';
      expect(splitReading).toEqual({ present: false, targets: [], presenceError: expectedError });

      const frameReading = ld2452Adapter.readFromHass(
        makeHass({
          [presenceId]: stateSpec,
          [frameId]: { state: '{"v":1,"f":12,"ts":1000,"t":[[45,180,15]]}' },
        }),
        frameOnlyConfig,
      );
      expect(frameReading).toEqual({ present: false, targets: [], presenceError: expectedError });
    },
  );

  it('parses strict 2D coordinates across cm/m/mm/omitted-mm default, allows negatives and single-axis 0, and drops only (0,0)', () => {
    expect(
      ld2452Adapter.readFromHass(
        makeHass({
          [presenceId]: { state: 'off' },
          [t1xId]: { state: '45', unit: 'cm' },
          [t1yId]: { state: '180', unit: 'cm' },
        }),
        splitConfig,
      ),
    ).toEqual({ present: false, targets: [] });

    const multi = ld2452Adapter.readFromHass(
      makeHass({
        [presenceId]: { state: 'on' },
        [t1xId]: { state: '-120', unit: 'cm' },
        [t1yId]: { state: '0', unit: 'cm' },
        [t2xId]: { state: '0', unit: 'cm' },
        [t2yId]: { state: '1.5', unit: 'm' },
        [t3xId]: { state: ' 1500 ' }, // omitted unit -> default mm (/ 10)
        [t3yId]: { state: '2000', unit: 'mm' },
      }),
      splitConfig,
    );
    expect(multi.presenceError).toBeUndefined();
    expect(multi.present).toBe(true);
    expect(multi.targets).toEqual([
      { index: 0, rawX: -120, rawY: 0, rawZ: 0 },
      { index: 1, rawX: 0, rawY: 150, rawZ: 0 },
      { index: 2, rawX: 150, rawY: 200, rawZ: 0 },
    ]);

    const negZero = ld2452Adapter.readFromHass(
      makeHass({
        [presenceId]: { state: 'on' },
        [t1xId]: { state: '-0', unit: 'cm' },
        [t1yId]: { state: '150', unit: 'cm' },
        [t2xId]: { state: '-0', unit: 'cm' },
        [t2yId]: { state: '0', unit: 'cm' },
      }),
      splitConfig,
    );
    expect(negZero.targets).toHaveLength(1);
    expect(Object.is(negZero.targets[0].rawX, 0)).toBe(true);
    expect(negZero.targets[0].rawY).toBe(150);

    for (const [badVal, unit] of [
      ['', 'cm'],
      ['   ', 'cm'],
      ['\t\n', 'cm'],
      ['57abc', 'cm'],
      ['1.5m', 'cm'],
      ['12.3.4', 'cm'],
      ['0x10', 'cm'],
      ['unknown', 'cm'],
      ['unavailable', 'cm'],
      ['NaN', 'cm'],
      ['Infinity', 'cm'],
      ['-Infinity', 'cm'],
      ['1e999', 'cm'],
      ['1.5e307', 'm'],
      ['1e4', 'm'],
      ['5e-324', 'mm'],
      ['120', 'ft'],
      ['120', 'km'],
    ] as const) {
      const invalid = ld2452Adapter.readFromHass(
        makeHass({
          [presenceId]: { state: 'on' },
          [t1xId]: { state: badVal, unit },
          [t1yId]: { state: '120', unit: 'cm' },
        }),
        splitConfig,
      );
      expect(invalid).toEqual({ present: true, targets: [] });
    }
  });

  it('parses per-axis speed in cm/s, mm/s, and m/s, preserves literal 0, and rejects malformed/unknown speeds to undefined', () => {
    const validSpeeds = ld2452Adapter.readFromHass(
      makeHass({
        [presenceId]: { state: 'on' },
        [t1xId]: { state: '50', unit: 'cm' },
        [t1yId]: { state: '100', unit: 'cm' },
        [t1sId]: { state: '-35', unit: 'cm/s' },
        [t2xId]: { state: '-40', unit: 'cm' },
        [t2yId]: { state: '180', unit: 'cm' },
        [t2sId]: { state: '350', unit: 'mm/s' },
        [t3xId]: { state: '20', unit: 'cm' },
        [t3yId]: { state: '220', unit: 'cm' },
        [t3sId]: { state: '1.2', unit: 'm/s' },
      }),
      splitConfig,
    );
    expect(validSpeeds.targets.map((t) => t.speed)).toEqual([35, 35, 120]);

    const zeroAndDefaultSpeed = ld2452Adapter.readFromHass(
      makeHass({
        [presenceId]: { state: 'on' },
        [t1xId]: { state: '50', unit: 'cm' },
        [t1yId]: { state: '100', unit: 'cm' },
        [t1sId]: { state: '-0', unit: 'cm/s' },
        [t2xId]: { state: '60', unit: 'cm' },
        [t2yId]: { state: '120', unit: 'cm' },
        [t2sId]: { state: '42' },
      }),
      splitConfig,
    );
    expect(Object.is(zeroAndDefaultSpeed.targets[0].speed, 0)).toBe(true);
    expect(zeroAndDefaultSpeed.targets[1].speed).toBe(42);

    for (const [badSpeed, unit] of [
      ['unknown', 'cm/s'],
      ['unavailable', 'cm/s'],
      ['', 'cm/s'],
      ['   ', 'cm/s'],
      ['12abc', 'cm/s'],
      ['50', 'km/h'],
      ['1e307', 'm/s'],
      ['5e-324', 'mm/s'],
    ] as const) {
      const r = ld2452Adapter.readFromHass(
        makeHass({
          [presenceId]: { state: 'on' },
          [t1xId]: { state: '50', unit: 'cm' },
          [t1yId]: { state: '100', unit: 'cm' },
          [t1sId]: { state: badSpeed, unit },
        }),
        splitConfig,
      );
      expect(r.targets).toHaveLength(1);
      expect(r.targets[0].speed).toBeUndefined();
    }
  });

  it('gives atomic frame_entity strict priority without per-axis fallback on empty, corrupt, unavailable, missing, or stale frames', () => {
    const nowIso = new Date().toISOString();
    const staleIso = new Date(Date.now() - 20_000).toISOString();

    const atomicWins = ld2452Adapter.readFromHass(
      makeHass({
        [presenceId]: { state: 'on' },
        [frameId]: { state: '{"v":1,"f":7,"ts":42,"t":[[-80,210,25],[0,140,0],[0,0,0]]}', lastUpdated: nowIso },
        [t1xId]: { state: '999', unit: 'cm' },
        [t1yId]: { state: '999', unit: 'cm' },
      }),
      frameConfig,
    );
    expect(atomicWins).toEqual({
      present: true,
      targets: [
        { index: 0, rawX: -80, rawY: 210, rawZ: 0, speed: 25 },
        { index: 1, rawX: 0, rawY: 140, rawZ: 0, speed: 0 },
      ],
    });

    for (const frameEntry of [
      undefined,
      { state: 'unavailable', lastUpdated: nowIso },
      { state: 'unknown', lastUpdated: nowIso },
      { state: '{bad-json', lastUpdated: nowIso },
      { state: '{"v":1,"f":8,"ts":50,"t":[]}', lastUpdated: nowIso },
      { state: '{"v":1,"f":8,"ts":50,"t":[[-80,210,25]]}', lastUpdated: staleIso },
      { state: '{"v":1,"f":8,"ts":50,"t":[[-80,210,25]]}' }, // missing last_updated when stale timeout set
    ]) {
      const noFallback = ld2452Adapter.readFromHass(
        makeHass({
          [presenceId]: { state: 'on' },
          [frameId]: frameEntry,
          [t1xId]: { state: '99', unit: 'cm' },
          [t1yId]: { state: '199', unit: 'cm' },
        }),
        { ...frameConfig, frame_stale_after_s: 5 },
      );
      expect(noFallback).toEqual({ present: true, targets: [] });
    }
  });

  it('renders presence unavailability, atomic 2D coordinates, frame_entity prefix calibration, and recovery on <mmwave-card>', async () => {
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const fakeCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      translate: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      setLineDash: vi.fn(),
      fillText: vi.fn(),
      roundRect: vi.fn(),
      measureText: vi.fn(() => ({ width: 12 })),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => fakeCtx as unknown as RenderingContext) as never;

    let el: CardElement | undefined;
    try {
      const prefixedCfg: MMWaveCardConfig = {
        type: 'custom:mmwave-card',
        radar_model: 'ld2452',
        presence_entity: 'binary_sensor.living_ld2452_presence',
        frame_entity: 'sensor.living_ld2452_target_frame',
        room_w: 400,
        room_d: 350,
      };
      el = await renderCard(
        prefixedCfg,
        makeHass({
          'binary_sensor.living_ld2452_presence': { state: 'unavailable' },
          'sensor.living_ld2452_target_frame': { state: '{"v":1,"f":1,"ts":1,"t":[[50,160,12]]}' },
          'number.living_ld2452_mount_x': { state: '185' },
        }),
      );

      expect(el._cal.radar_x).toBe(185);
      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('数据不可用');
      expect(el._targets).toEqual([]);
      expect(textOf(el)).toContain('检查实体绑定');

      el.hass = makeHass({
        'binary_sensor.living_ld2452_presence': { state: 'on' },
        'sensor.living_ld2452_target_frame': {
          state: '{"v":1,"f":2,"ts":20,"t":[[-65,160,18],[70,210,0]]}',
        },
        'number.living_ld2452_mount_x': { state: '185' },
      });
      await flushCard(el);

      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('2 个目标');
      expect(el._targets).toHaveLength(2);
      expect(el._targets[0]).toMatchObject({ index: 0, rawX: -65, rawY: 160, rawZ: 0, speed: 18 });
      expect(el._targets[1]).toMatchObject({ index: 1, rawX: 70, rawY: 210, rawZ: 0, speed: 0 });
    } finally {
      el?.remove();
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });
});
