// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { HomeAssistant } from 'custom-card-helpers';
import { ld2410cAdapter } from '../src/models/ld2410c';
import type { RadarTarget } from '../src/types';
import '../src/mmwave-card';

const presenceId = 'binary_sensor.ld2410c_presence';
const distanceId = 'sensor.ld2410c_detection_distance';

const config = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2410c',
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

async function render(presence: string | undefined, distance: string | null = '57.0') {
  const el = document.createElement('mmwave-card') as unknown as CardElement;
  el.setConfig(config);
  el.hass = hass(presence, distance);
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

describe('LD2410C presence through the real adapter, card and live panel', () => {
  it.each(['missing', 'unavailable', 'unknown', 'foo', ''] as const)(
    'reports presenceError for %s presence even when distance still holds a value',
    (kind) => {
      const reading = ld2410cAdapter.readFromHass(
        hass(kind === 'missing' ? undefined : kind, '57.0'),
        config,
      );
      expect(reading.presenceError).toBe(kind === 'missing' || kind === 'unavailable' ? kind : 'unknown');
      expect(reading.present).toBe(false);
      expect(reading.targets).toEqual([]);
    },
  );

  it('keeps valid off as nobody and treats on with non-numeric/zero distance as unlocated', () => {
    const off = ld2410cAdapter.readFromHass(hass('off', '57.0'), config);
    expect(off.presenceError).toBeUndefined();
    expect(off.present).toBe(false);
    expect(off.targets).toEqual([]);

    for (const badDistance of [null, 'unknown', 'unavailable', '0', '-5', '1e999', 'nan'] as const) {
      const unlocated = ld2410cAdapter.readFromHass(hass('on', badDistance), config);
      expect(unlocated.presenceError).toBeUndefined();
      expect(unlocated.present).toBe(true);
      expect(unlocated.targets).toEqual([]);
    }
  });

  it('maps valid on distances in cm along the 1D forward axis rather than 2D azimuth', () => {
    expect(ld2410cAdapter.info.is1DRanging).toBe(true);
    for (const [raw, expectedCm] of [
      ['57.0', 57],
      ['69.0', 69],
    ] as const) {
      const reading = ld2410cAdapter.readFromHass(hass('on', raw), config);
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

  it('renders 57 cm / 69 cm as 1D range arcs and keeps valid off as nobody', async () => {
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
      el = await render('on', '57.0');
      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('1 个目标');
      expect(el._targets).toHaveLength(1);
      expect(el._targets[0]).toMatchObject({ index: 0, rawX: 0, rawY: 57, rawZ: 0 });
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

      // Exercise the real live-panel canvas loop in calibration live mode (privacy=false)
      // to confirm 1D arc drawing (ellipse arc across +/-60 deg FOV) is invoked for 57 cm
      // rather than 2D target dot drawing.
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
        const scale = 340 / 600;
        expect(ellipseCalls.some((args) => Math.abs(args[2] - 57 * scale) < 1)).toBe(true);
        expect(arcCalls.some((args) => args[2] === 5)).toBe(false);
        Object.defineProperty(cvRef, 'offsetWidth', { configurable: true, value: 0 });
      }

      el.hass = hass('on', '69.0');
      await flushCard(el);
      expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('1 个目标');
      expect(el._targets).toHaveLength(1);
      expect(el._targets[0]).toMatchObject({ index: 0, rawX: 0, rawY: 69, rawZ: 0 });
      expect(panel?.shadowRoot?.querySelector('.badge')?.textContent?.trim()).toBe('有人');

      el.hass = hass('off', '69.0');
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

  it('keeps present with unknown distance instead of fabricating 0 cm or nobody', async () => {
    const el = await render('on', 'unknown');
    expect(el._targets).toEqual([]);
    expect(el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim()).toBe('有人 · 距离未知');
    const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as HTMLElement | null;
    expect(panel?.shadowRoot?.querySelector('.badge')?.textContent?.trim()).toBe('有人 · 距离未知');
    expect(textOf(el)).not.toContain('无人');
    expect(textOf(el)).not.toContain('数据不可用');
    el.remove();
  });
});
