// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { HomeAssistant } from 'custom-card-helpers';
import { ld2420Adapter } from '../src/models/ld2420';
import type { RadarTarget } from '../src/types';
import '../src/mmwave-card';

const presenceId = 'binary_sensor.ld2420_presence';
const distanceId = 'sensor.ld2420_distance';

const config = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2420',
  presence_entity: presenceId,
  distance_entity: distanceId,
  room_w: 400,
  room_d: 800,
};

function hass(
  presence: string | undefined,
  distance: string | null = '57.0',
  unit: string | undefined = 'cm',
): HomeAssistant {
  const states: Record<string, unknown> = {};
  if (presence !== undefined) {
    states[presenceId] = { entity_id: presenceId, state: presence, attributes: {} };
  }
  if (distance !== null) {
    states[distanceId] = {
      entity_id: distanceId,
      state: distance,
      attributes: unit === undefined ? {} : { unit_of_measurement: unit },
    };
  }
  return { states, language: 'zh-Hans', user: { is_admin: true } } as unknown as HomeAssistant;
}

type CardElement = HTMLElement & {
  hass: unknown;
  setConfig: (value: unknown) => void;
  updateComplete: Promise<boolean>;
  _targets: RadarTarget[];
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

async function render(
  presence: string | undefined,
  distance: string | null = '57.0',
  unit: string | undefined = 'cm',
) {
  const el = document.createElement('mmwave-card') as unknown as CardElement;
  el.setConfig(config);
  el.hass = hass(presence, distance, unit);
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

describe('LD2420 presence and unit handling through the real adapter, card and live panel', () => {
  it.each(['missing', 'unavailable', 'unknown', 'foo', ''] as const)(
    'reports presenceError for %s presence even when distance still holds a value',
    (kind) => {
      const reading = ld2420Adapter.readFromHass(
        hass(kind === 'missing' ? undefined : kind, '57.0'),
        config,
      );
      expect(reading.presenceError).toBe(kind === 'missing' || kind === 'unavailable' ? kind : 'unknown');
      expect(reading.present).toBe(false);
      expect(reading.targets).toEqual([]);
    },
  );

  it('keeps valid off as nobody and rejects empty, whitespace, suffixed, non-positive, overflowing or bad-unit distances', () => {
    const off = ld2420Adapter.readFromHass(hass('off', '57.0'), config);
    expect(off.presenceError).toBeUndefined();
    expect(off.present).toBe(false);
    expect(off.targets).toEqual([]);

    for (const [badDistance, unit] of [
      [null, 'cm'],
      ['', 'cm'],
      ['   ', 'cm'],
      ['\t\n', 'cm'],
      ['57abc', 'cm'],
      ['1.5m', 'cm'],
      ['12.3.4', 'cm'],
      ['0x10', 'cm'],
      ['unknown', 'cm'],
      ['unavailable', 'cm'],
      ['0', 'cm'],
      ['-0', 'cm'],
      ['-5', 'cm'],
      ['NaN', 'cm'],
      ['nan', 'cm'],
      ['Infinity', 'cm'],
      ['-Infinity', 'cm'],
      ['1e999', 'cm'],
      ['1.5e307', 'm'],
      ['5e-324', 'mm'],
      ['1.5', 'km'],
    ] as const) {
      const unlocated = ld2420Adapter.readFromHass(hass('on', badDistance, unit), config);
      expect(unlocated.presenceError).toBeUndefined();
      expect(unlocated.present).toBe(true);
      expect(unlocated.targets).toEqual([]);
    }
  });

  it('aligns integers, decimals, scientific notation and cm/m/mm units onto the 1D forward axis without clamping above maxRangeM', () => {
    expect(ld2420Adapter.info.is1DRanging).toBe(true);
    for (const [raw, unit, expectedCm] of [
      ['57', 'cm', 57],
      [' 57.5 ', 'cm', 57.5],
      ['69.0', undefined, 69],
      ['.5', 'cm', 0.5],
      ['1e2', 'cm', 100],
      ['1.5e-1', 'm', 15],
      ['1.5', 'm', 150],
      ['1500', 'mm', 150],
      ['950', 'cm', 950],
    ] as const) {
      const reading = ld2420Adapter.readFromHass(hass('on', raw, unit), config);
      expect(reading.presenceError).toBeUndefined();
      expect(reading.present).toBe(true);
      expect(reading.targets).toEqual([{ index: 0, rawX: 0, rawY: expectedCm, rawZ: 0 }]);
    }
  });

  it('shows unavailable instead of nobody or waiting-for-target on both header and live panel', async () => {
    for (const presence of [undefined, 'unavailable', 'unknown', 'foo']) {
      const el = await render(presence, '57.0');
      const header = el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim() ?? '';
      expect(header).toBe('数据不可用');
      expect(header).not.toContain('无人');
      expect(header).not.toContain('1 个目标');
      expect(el._targets).toEqual([]);

      const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as HTMLElement | null;
      const panelText = panel?.shadowRoot?.textContent ?? '';
      expect(panelText).toContain('数据不可用');
      expect(panelText).toContain('检查实体绑定');
      expect(panelText).not.toContain('无人');
      expect(panelText).not.toContain('等待雷达检测到目标');
      expect(panelText).not.toContain('有人');
      el.remove();
    }
  });

  it('renders cm and metre-converted 1D range arcs cleanly and keeps valid off as nobody', async () => {
    const ellipseCalls: number[][] = [];
    const arcCalls: number[][] = [];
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
      arc: vi.fn((...args: number[]) => arcCalls.push(args)),
      ellipse: vi.fn((...args: number[]) => ellipseCalls.push(args)),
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
    let cvRef: HTMLCanvasElement | null = null;
    try {
      el = await render('on', '1.5', 'm');
      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('1 个目标');
      expect(el._targets).toHaveLength(1);
      expect(el._targets[0]).toMatchObject({ index: 0, rawX: 0, rawY: 150, rawZ: 0 });
      expect(el._targets[0].room?.inBoundary).toBe(true);

      const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as
        | (HTMLElement & {
            adapter: { info: { is1DRanging?: boolean } };
            privacy: boolean;
            showStatus: boolean;
            updateComplete: Promise<boolean>;
            disconnectedCallback: () => void;
            _loop: () => void;
          })
        | null;
      expect(panel?.adapter.info.is1DRanging).toBe(true);
      expect(panel?.shadowRoot?.querySelector('.badge')?.textContent?.trim()).toBe('有人');

      cvRef = (panel?.shadowRoot?.querySelector('#live-cv') as HTMLCanvasElement | null) ?? null;
      if (panel && cvRef) {
        panel.disconnectedCallback();
        Object.defineProperty(cvRef, 'offsetWidth', { configurable: true, value: 400 });
        panel.privacy = false;
        panel.showStatus = true;
        await flushCard(el);
        ellipseCalls.length = 0;
        arcCalls.length = 0;
        panel._loop();
        panel.disconnectedCallback();
        const scale = 340 / 800;
        expect(ellipseCalls.some((args) => Math.abs(args[2] - 150 * scale) < 1)).toBe(true);
        expect(arcCalls.some((args) => args[2] === 5)).toBe(false);
        Object.defineProperty(cvRef, 'offsetWidth', { configurable: true, value: 0 });
      }

      el.hass = hass('on', '69.0', 'cm');
      await flushCard(el);
      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('1 个目标');
      expect(el._targets).toHaveLength(1);
      expect(el._targets[0]).toMatchObject({ index: 0, rawX: 0, rawY: 69, rawZ: 0 });
      expect(panel?.shadowRoot?.querySelector('.badge')?.textContent?.trim()).toBe('有人');

      el.hass = hass('off', '69.0', 'cm');
      await flushCard(el);
      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('无人');
      expect(panel?.shadowRoot?.querySelector('.badge')?.textContent?.trim()).toBe('无人');
      expect(textOf(el)).not.toContain('数据不可用');
    } finally {
      if (cvRef) Object.defineProperty(cvRef, 'offsetWidth', { configurable: true, value: 0 });
      el?.remove();
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });

  it('drops old target across on -> unavailable -> unknown -> off -> on and recovers on the same instance', async () => {
    const el = await render('on', '57.0');
    expect(textOf(el)).toContain('1 个目标');
    expect(el._targets).toHaveLength(1);

    el.hass = hass('unavailable', '57.0');
    await flushCard(el);
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('数据不可用');
    expect(textOf(el)).not.toContain('1 个目标');
    expect(textOf(el)).not.toContain('无人');

    el.hass = hass('unknown', '57.0');
    await flushCard(el);
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('数据不可用');
    expect(textOf(el)).not.toContain('无人');

    el.hass = hass('off', '57.0');
    await flushCard(el);
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('无人');
    expect(textOf(el)).not.toContain('数据不可用');

    el.hass = hass('on', '69.0');
    await flushCard(el);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('1 个目标');
    expect(el._targets).toHaveLength(1);
    expect(el._targets[0]).toMatchObject({ rawX: 0, rawY: 69, rawZ: 0 });
    expect(textOf(el)).not.toContain('数据不可用');
    el.remove();
  });

  it('keeps present with unknown or suffixed invalid distance instead of fabricating 0 cm or nobody and recovers cleanly', async () => {
    const el = await render('on', '57abc');
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('有人 · 距离未知');
    const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as HTMLElement | null;
    expect(panel?.shadowRoot?.querySelector('.badge')?.textContent?.trim()).toBe('有人 · 距离未知');
    expect(textOf(el)).not.toContain('无人');
    expect(textOf(el)).not.toContain('数据不可用');

    el.hass = hass('on', '1.5e2', 'cm');
    await flushCard(el);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('1 个目标');
    expect(el._targets).toEqual([expect.objectContaining({ rawX: 0, rawY: 150, rawZ: 0 })]);

    el.hass = hass('on', '   ');
    await flushCard(el);
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('有人 · 距离未知');

    el.hass = hass('unavailable', '150');
    await flushCard(el);
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('数据不可用');

    el.hass = hass('off', '150');
    await flushCard(el);
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('无人');

    el.hass = hass('on', '69.0');
    await flushCard(el);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('1 个目标');
    expect(el._targets[0]).toMatchObject({ rawX: 0, rawY: 69, rawZ: 0 });
    el.remove();
  });
});
