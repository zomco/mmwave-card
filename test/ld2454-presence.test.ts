// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HomeAssistant } from 'custom-card-helpers';
import { describe, expect, it, vi } from 'vitest';
import '../src/mmwave-card';
import { ld2454Adapter } from '../src/models/ld2454';
import type { MMWaveCardConfig, RadarTarget } from '../src/types';

type StateEntry = { state: string; unit?: string; lastUpdated?: string };

type CardElement = HTMLElement & {
  hass: HomeAssistant;
  setConfig: (config: MMWaveCardConfig) => void;
  updateComplete: Promise<boolean>;
  _config: MMWaveCardConfig;
  _targets: RadarTarget[];
  _cal: { radar_x: number; radar_y: number; radar_z: number; polygon: Array<{ x: number; y: number }> };
};

const HERE = dirname(fileURLToPath(import.meta.url));
const LD2454_EXAMPLE_PATH = resolve(HERE, '../tests/ld2454.yaml');

const PRESENCE_ID = 'binary_sensor.ld2454_presence';
const FRAME_ID = 'sensor.ld2454_target_frame';
const T1_X_ID = 'sensor.ld2454_target_1_x';
const T1_Y_ID = 'sensor.ld2454_target_1_y';
const T1_S_ID = 'sensor.ld2454_target_1_speed';
const T2_X_ID = 'sensor.ld2454_target_2_x';
const T2_Y_ID = 'sensor.ld2454_target_2_y';
const T2_S_ID = 'sensor.ld2454_target_2_speed';
const T3_X_ID = 'sensor.ld2454_target_3_x';
const T3_Y_ID = 'sensor.ld2454_target_3_y';
const T3_S_ID = 'sensor.ld2454_target_3_speed';

const SPLIT_CONFIG: MMWaveCardConfig = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2454',
  presence_entity: PRESENCE_ID,
  target_1_x_entity: T1_X_ID,
  target_1_y_entity: T1_Y_ID,
  target_1_speed_entity: T1_S_ID,
  target_2_x_entity: T2_X_ID,
  target_2_y_entity: T2_Y_ID,
  target_2_speed_entity: T2_S_ID,
  target_3_x_entity: T3_X_ID,
  target_3_y_entity: T3_Y_ID,
  target_3_speed_entity: T3_S_ID,
  room_w: 400,
  room_d: 350,
};

const FRAME_ONLY_CONFIG: MMWaveCardConfig = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2454',
  presence_entity: PRESENCE_ID,
  frame_entity: FRAME_ID,
  room_w: 400,
  room_d: 350,
};

const FRAME_AND_SPLIT_CONFIG: MMWaveCardConfig = {
  ...SPLIT_CONFIG,
  frame_entity: FRAME_ID,
};

function makeHass(entries: Record<string, StateEntry | undefined>, lang = 'zh-Hans'): HomeAssistant {
  const states: Record<string, unknown> = {};
  for (const [id, entry] of Object.entries(entries)) {
    if (!entry) continue;
    states[id] = {
      entity_id: id,
      state: entry.state,
      ...(entry.lastUpdated !== undefined ? { last_updated: entry.lastUpdated } : {}),
      attributes: entry.unit !== undefined ? { unit_of_measurement: entry.unit } : {},
    };
  }
  return { language: lang, states } as unknown as HomeAssistant;
}

async function renderCard(config: MMWaveCardConfig, hass: HomeAssistant): Promise<CardElement> {
  const el = document.createElement('mmwave-card') as CardElement;
  el.setConfig(config);
  el.hass = hass;
  document.body.appendChild(el);
  await flushCard(el);
  return el;
}

async function flushCard(el: CardElement): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await el.updateComplete;
    await Promise.resolve();
  }
}

function collectShadowText(root: ParentNode | null | undefined): string {
  if (!root) return '';
  let out = '';
  for (const node of root.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += ` ${node.textContent || ''}`;
    } else if (node instanceof Element) {
      out += collectShadowText(node.shadowRoot);
      out += collectShadowText(node);
    }
  }
  return out;
}

function textOf(el: CardElement): string {
  return collectShadowText(el.shadowRoot).replace(/\s+/g, ' ').trim();
}

describe('ld2454 manual specs, presence error semantics, and strict 2D targets', () => {
  it('publishes verified LD2454 manual specs, default height, entity schema, and matching example YAML', () => {
    expect(ld2454Adapter.info).toEqual({
      id: 'ld2454',
      displayName: 'Hi-Link LD2454 (24 GHz)',
      fovDegrees: 120,
      verticalFovDegrees: 60,
      maxRangeM: 8,
      minRangeM: 0,
      updateRateHz: 10,
      maxTargets: 3,
      hasZAxis: false,
      hasBreathing: false,
      hasHeartRate: false,
      hasSleep: false,
    });
    expect(ld2454Adapter.info.is1DRanging).toBeFalsy();
    expect(ld2454Adapter.getDefaultCalibration().radar_z).toBe(150);

    const keys = ld2454Adapter.getEntitySchema().map((f) => f.key);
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

    expect(ld2454Adapter.validateConfig({ type: 'custom:mmwave-card', room_w: 400, room_d: 350 })).toEqual([
      'Missing required entity: presence_entity',
      'Missing frame_entity or target_1 X/Y entities',
    ]);
    expect(ld2454Adapter.validateConfig(FRAME_ONLY_CONFIG)).toEqual([]);
    expect(ld2454Adapter.validateConfig(SPLIT_CONFIG)).toEqual([]);

    const yamlText = readFileSync(LD2454_EXAMPLE_PATH, 'utf8');
    expect(yamlText).toContain('radar_model: ld2454');
    expect(yamlText).toContain(`presence_entity: ${PRESENCE_ID}`);
    expect(yamlText).toContain(`frame_entity: ${FRAME_ID}`);
    expect(yamlText).toContain(`target_1_x_entity: ${T1_X_ID}`);
    expect(yamlText).toContain(`target_1_y_entity: ${T1_Y_ID}`);
    expect(yamlText).toContain('polygon_entity: text.ld2454_zone_polygon');
  });

  it.each(['missing', 'unavailable', 'unknown', 'foo', ''] as const)(
    'reports explicit presenceError for %s presence even when split or atomic coordinates exist',
    (kind) => {
      const stateSpec = kind === 'missing' ? undefined : { state: kind };
      const expectedError = kind === 'missing' || kind === 'unavailable' ? kind : 'unknown';

      const splitReading = ld2454Adapter.readFromHass(
        makeHass({
          [PRESENCE_ID]: stateSpec,
          [T1_X_ID]: { state: '45', unit: 'cm' },
          [T1_Y_ID]: { state: '180', unit: 'cm' },
        }),
        SPLIT_CONFIG,
      );
      expect(splitReading).toEqual({ present: false, targets: [], presenceError: expectedError });

      const frameReading = ld2454Adapter.readFromHass(
        makeHass({
          [PRESENCE_ID]: stateSpec,
          [FRAME_ID]: { state: '{"v":1,"f":12,"ts":1000,"t":[[45,180,15]]}' },
        }),
        FRAME_ONLY_CONFIG,
      );
      expect(frameReading).toEqual({ present: false, targets: [], presenceError: expectedError });
    },
  );

  it('parses strict 2D coordinates across cm/m/mm/omitted-mm default, preserves negatives and single-axis 0, and drops only (0,0)', () => {
    expect(
      ld2454Adapter.readFromHass(
        makeHass({
          [PRESENCE_ID]: { state: 'off' },
          [T1_X_ID]: { state: '45', unit: 'cm' },
          [T1_Y_ID]: { state: '180', unit: 'cm' },
        }),
        SPLIT_CONFIG,
      ),
    ).toEqual({ present: false, targets: [] });

    const multi = ld2454Adapter.readFromHass(
      makeHass({
        [PRESENCE_ID]: { state: 'on' },
        [T1_X_ID]: { state: '-120', unit: 'cm' },
        [T1_Y_ID]: { state: '0', unit: 'cm' },
        [T2_X_ID]: { state: '0', unit: 'cm' },
        [T2_Y_ID]: { state: '1.5', unit: 'm' },
        [T3_X_ID]: { state: ' 1500 ' }, // omitted unit -> mm default (/ 10)
        [T3_Y_ID]: { state: '2000', unit: 'mm' },
      }),
      SPLIT_CONFIG,
    );
    expect(multi.presenceError).toBeUndefined();
    expect(multi.present).toBe(true);
    expect(multi.targets).toEqual([
      { index: 0, rawX: -120, rawY: 0, rawZ: 0 },
      { index: 1, rawX: 0, rawY: 150, rawZ: 0 },
      { index: 2, rawX: 150, rawY: 200, rawZ: 0 },
    ]);

    const negZero = ld2454Adapter.readFromHass(
      makeHass({
        [PRESENCE_ID]: { state: 'on' },
        [T1_X_ID]: { state: '-0', unit: 'cm' },
        [T1_Y_ID]: { state: '150', unit: 'cm' },
        [T2_X_ID]: { state: '-0', unit: 'cm' },
        [T2_Y_ID]: { state: '0', unit: 'cm' },
      }),
      SPLIT_CONFIG,
    );
    expect(negZero.targets).toHaveLength(1);
    expect(Object.is(negZero.targets[0].rawX, 0)).toBe(true);
    expect(negZero.targets[0].rawY).toBe(150);

    for (const [badVal, unit] of [
      ['', 'cm'],
      ['   ', 'cm'],
      ['57abc', 'cm'],
      ['0x10', 'cm'],
      ['unknown', 'cm'],
      ['unavailable', 'cm'],
      ['NaN', 'cm'],
      ['1e999', 'cm'],
      ['1.5e307', 'm'],
      ['5e-324', 'mm'],
      ['120', 'ft'],
    ] as const) {
      const invalid = ld2454Adapter.readFromHass(
        makeHass({
          [PRESENCE_ID]: { state: 'on' },
          [T1_X_ID]: { state: badVal, unit },
          [T1_Y_ID]: { state: '120', unit: 'cm' },
        }),
        SPLIT_CONFIG,
      );
      expect(invalid).toEqual({ present: true, targets: [] });
    }
  });

  it('parses per-axis speed in cm/s, mm/s, and m/s cleanly and drops malformed speeds', () => {
    const valid = ld2454Adapter.readFromHass(
      makeHass({
        [PRESENCE_ID]: { state: 'on' },
        [T1_X_ID]: { state: '50', unit: 'cm' },
        [T1_Y_ID]: { state: '100', unit: 'cm' },
        [T1_S_ID]: { state: '-35', unit: 'cm/s' },
        [T2_X_ID]: { state: '-40', unit: 'cm' },
        [T2_Y_ID]: { state: '180', unit: 'cm' },
        [T2_S_ID]: { state: '350', unit: 'mm/s' },
        [T3_X_ID]: { state: '20', unit: 'cm' },
        [T3_Y_ID]: { state: '220', unit: 'cm' },
        [T3_S_ID]: { state: '1.2', unit: 'm/s' },
      }),
      SPLIT_CONFIG,
    );
    expect(valid.targets.map((t) => t.speed)).toEqual([35, 35, 120]);

    const bad = ld2454Adapter.readFromHass(
      makeHass({
        [PRESENCE_ID]: { state: 'on' },
        [T1_X_ID]: { state: '50', unit: 'cm' },
        [T1_Y_ID]: { state: '100', unit: 'cm' },
        [T1_S_ID]: { state: '50', unit: 'km/h' },
      }),
      SPLIT_CONFIG,
    );
    expect(bad.targets).toHaveLength(1);
    expect(bad.targets[0].speed).toBeUndefined();
  });

  it('gives atomic frame_entity strict priority without split fallback on empty, corrupt, missing, or stale frames', () => {
    const nowIso = new Date().toISOString();
    const staleIso = new Date(Date.now() - 20_000).toISOString();

    const atomicWins = ld2454Adapter.readFromHass(
      makeHass({
        [PRESENCE_ID]: { state: 'on' },
        [FRAME_ID]: { state: '{"v":1,"f":7,"ts":42,"t":[[-80,210,25],[0,140,0],[0,0,0]]}', lastUpdated: nowIso },
        [T1_X_ID]: { state: '999', unit: 'cm' },
        [T1_Y_ID]: { state: '999', unit: 'cm' },
      }),
      FRAME_AND_SPLIT_CONFIG,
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
      { state: '{"v":1,"f":8,"ts":50,"t":[[-80,210,25]]}' },
    ]) {
      const noFallback = ld2454Adapter.readFromHass(
        makeHass({
          [PRESENCE_ID]: { state: 'on' },
          [FRAME_ID]: frameEntry,
          [T1_X_ID]: { state: '99', unit: 'cm' },
          [T1_Y_ID]: { state: '199', unit: 'cm' },
        }),
        { ...FRAME_AND_SPLIT_CONFIG, frame_stale_after_s: 5 },
      );
      expect(noFallback).toEqual({ present: true, targets: [] });
    }
  });

  it('isolates R60 defaults, resolves LD2454 prefix calibration, and renders unavailable vs multi-target updates on <mmwave-card>', async () => {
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
      const cfg: MMWaveCardConfig = {
        type: 'custom:mmwave-card',
        radar_model: 'ld2454',
        presence_entity: 'binary_sensor.hall_ld2454_presence',
        frame_entity: 'sensor.hall_ld2454_target_frame',
        room_w: 400,
        room_d: 350,
      };
      el = await renderCard(
        cfg,
        makeHass({
          'binary_sensor.hall_ld2454_presence': { state: 'unavailable' },
          'sensor.hall_ld2454_target_frame': { state: '{"v":1,"f":1,"ts":1,"t":[[50,160,12]]}' },
          'number.hall_ld2454_mount_x': { state: '190' },
          'number.hall_ld2454_mount_y': { state: '0' },
          'number.hall_ld2454_mount_z': { state: '150' },
          'text.hall_ld2454_zone_polygon': { state: '0,0;400,0;400,350;0,350' },
        }),
      );

      expect(el._config.x_entity).toBeUndefined();
      expect(el._config.breath_entity).toBeUndefined();
      expect(el._cal.radar_x).toBe(190);
      expect(el._cal.radar_z).toBe(150);
      expect(el._cal.polygon).toHaveLength(4);
      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('数据不可用');
      expect(el._targets).toEqual([]);
      expect(textOf(el)).toContain('检查实体绑定');

      el.hass = makeHass({
        'binary_sensor.hall_ld2454_presence': { state: 'on' },
        'sensor.hall_ld2454_target_frame': {
          state: '{"v":1,"f":2,"ts":20,"t":[[-45,180,15],[80,220,0],[90,390,0]]}',
        },
        'number.hall_ld2454_mount_x': { state: '190' },
        'number.hall_ld2454_mount_y': { state: '0' },
        'number.hall_ld2454_mount_z': { state: '150' },
        'text.hall_ld2454_zone_polygon': { state: '0,0;400,0;400,350;0,350' },
      });
      await flushCard(el);

      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('2 个目标');
      expect(el._targets).toHaveLength(3);
      expect(el._targets[0]).toMatchObject({ index: 0, rawX: -45, rawY: 180, rawZ: 0, speed: 15 });
      expect(el._targets[1]).toMatchObject({ index: 1, rawX: 80, rawY: 220, rawZ: 0, speed: 0 });
      expect(el._targets[0].room?.inBoundary).toBe(true);
      expect(el._targets[1].room?.inBoundary).toBe(true);
      expect(el._targets[2].room?.inBoundary).toBe(false);
    } finally {
      el?.remove();
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });
});
