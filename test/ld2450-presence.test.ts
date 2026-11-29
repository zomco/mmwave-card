// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { HomeAssistant } from 'custom-card-helpers';
import { ld2450Adapter } from '../src/models/ld2450';
import '../src/mmwave-card';

const presenceId = 'binary_sensor.ld2450_presence';
const frameId = 'sensor.ld2450_target_frame';
const frame = JSON.stringify({ v: 1, f: 7, ts: 1, t: [[55, 171, 3]] });

const config = {
  type: 'custom:mmwave-card',
  radar_model: 'ld2450',
  presence_entity: presenceId,
  frame_entity: frameId,
  room_w: 400,
  room_d: 600,
};

function hass(presence: string | undefined, frameState: string = frame): HomeAssistant {
  const states: Record<string, unknown> = {
    [frameId]: { entity_id: frameId, state: frameState, attributes: { unit_of_measurement: 'cm' } },
  };
  if (presence !== undefined) {
    states[presenceId] = { entity_id: presenceId, state: presence, attributes: {} };
  }
  return { states, language: 'zh-Hans', user: { is_admin: true } } as unknown as HomeAssistant;
}

async function render(presence: string | undefined, frameState?: string) {
  const el = document.createElement('mmwave-card') as unknown as HTMLElement & {
    hass: unknown;
    setConfig: (value: unknown) => void;
  };
  el.setConfig(config);
  el.hass = hass(presence, frameState);
  document.body.appendChild(el);
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    await new Promise((resolve) => setTimeout(resolve, 30));
    if ((el.shadowRoot?.textContent ?? '').length > 0) break;
  }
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

describe('LD2450 presence through the real adapter and card', () => {
  it.each(['missing', 'unavailable', 'unknown', 'foo'] as const)(
    'reports %s instead of a normal empty room',
    (kind) => {
      const reading = ld2450Adapter.readFromHass(
        hass(kind === 'missing' ? undefined : kind),
        config,
      );
      expect(reading.presenceError).toBe(kind === 'foo' ? 'unknown' : kind);
      expect(reading.present).toBe(false);
      expect(reading.targets).toEqual([]);
    },
  );

  it('keeps a valid off as nobody and does not treat an empty frame as a link failure', () => {
    const off = ld2450Adapter.readFromHass(hass('off', ''), config);
    expect(off.presenceError).toBeUndefined();
    expect(off.present).toBe(false);
    expect(off.targets).toEqual([]);

    const empty = ld2450Adapter.readFromHass(hass('on', ''), config);
    expect(empty.presenceError).toBeUndefined();
    expect(empty.present).toBe(true);
    expect(empty.targets).toEqual([]);
  });

  it('keeps centimetre coordinates from a valid atomic frame', () => {
    const reading = ld2450Adapter.readFromHass(hass('on'), config);
    expect(reading.presenceError).toBeUndefined();
    expect(reading.present).toBe(true);
    expect(reading.targets).toEqual([
      expect.objectContaining({ index: 0, rawX: 55, rawY: 171, speed: 3 }),
    ]);
  });

  it('shows unknown on the card header and live panel, never a normal empty room', async () => {
    for (const presence of [undefined, 'unavailable', 'unknown', 'foo']) {
      const el = await render(presence);
      const text = textOf(el);
      expect(text).toContain('数据不可用');
      expect(text).not.toContain('无人');
      const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as HTMLElement | null;
      const panelText = panel?.shadowRoot?.textContent ?? '';
      expect(panelText).toContain('数据不可用');
      expect(panelText).toContain('检查实体绑定');
      expect(panelText).not.toContain('等待雷达检测到目标');
      expect(panelText).not.toContain('有人');
      el.remove();
    }
  });

  it('drops the old target when presence becomes unavailable and shows it again after recovery', async () => {
    const el = await render('on');
    expect(textOf(el)).toContain('1 个目标');
    const shown = el.shadowRoot?.querySelector('mmwave-live-panel') as HTMLElement | null;
    expect(shown?.shadowRoot?.textContent ?? '').toContain('有人');

    el.hass = hass('unavailable');
    await new Promise((resolve) => setTimeout(resolve, 60));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    expect(textOf(el)).toContain('数据不可用');
    expect(textOf(el)).not.toContain('1 个目标');
    expect(textOf(el)).not.toContain('无人');

    el.hass = hass('unknown');
    await new Promise((resolve) => setTimeout(resolve, 60));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    expect(textOf(el)).not.toContain('1 个目标');

    el.hass = hass('off');
    await new Promise((resolve) => setTimeout(resolve, 60));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    expect(textOf(el)).toContain('无人');
    expect(textOf(el)).not.toContain('数据不可用');

    el.hass = hass('on');
    await new Promise((resolve) => setTimeout(resolve, 60));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    expect(textOf(el)).toContain('1 个目标');
    expect(textOf(el)).not.toContain('数据不可用');
    el.remove();
  });
});
