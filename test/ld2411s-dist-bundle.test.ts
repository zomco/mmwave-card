// @vitest-environment happy-dom
// Loads the committed dist/mmwave-card.js and drives a real <mmwave-card>
// element with simulated Home Assistant states. This is an offline test:
// the HA states are mocks, not a live Home Assistant instance.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../dist/mmwave-card.js';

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

function hass(presence, distance = '57.0') {
  const states = {};
  if (presence !== undefined) {
    states[presenceId] = { entity_id: presenceId, state: presence, attributes: {} };
  }
  states[distanceId] = {
    entity_id: distanceId,
    state: distance,
    attributes: { unit_of_measurement: 'cm' },
  };
  return { states, language: 'zh-Hans', user: { is_admin: true } };
}

type CardElement = HTMLElement & {
  hass: unknown;
  setConfig: (value: unknown) => void;
  updateComplete: Promise<boolean>;
  _targets: unknown[];
};

async function flush(el: CardElement) {
  await el.updateComplete;
  const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as
    | (HTMLElement & { updateComplete?: Promise<boolean> })
    | null;
  if (panel?.updateComplete) await panel.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 30));
  await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
}

async function render(presence, distance = '57.0') {
  const el = document.createElement('mmwave-card') as unknown as CardElement;
  el.setConfig(config);
  el.hass = hass(presence, distance);
  document.body.appendChild(el);
  await flush(el);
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

function chip(el: HTMLElement): string {
  return el.shadowRoot?.querySelector('.presence-chip')?.textContent?.trim() ?? '';
}

const bundleText = readFileSync(resolve(process.cwd(), 'dist/mmwave-card.js'), 'utf-8');

describe('committed dist/mmwave-card.js drives the LD2411S card element', () => {
  it('is the bundle built from the current source, not a stale one', () => {
    const stamp = bundleText.match(/[0-9a-f]{12}/);
    expect(stamp, 'bundle must carry a 12-hex source digest').not.toBeNull();
    expect(stamp?.[0]).not.toBe('aff0448a0915');
  });

  it.each(['missing', 'unavailable', 'unknown'] as const)(
    'shows unavailable instead of valid nobody for %s presence',
    async (kind) => {
      const el = await render(kind === 'missing' ? undefined : kind);
      const header = chip(el);
      expect(header).toBe('数据不可用');
      expect(header).not.toContain('无人');
      expect(el._targets).toEqual([]);
      expect(textOf(el)).not.toContain('等待雷达检测到目标');
      el.remove();
    },
  );

  it('keeps a valid off as nobody', async () => {
    const el = await render('off');
    expect(chip(el)).toBe('无人');
    expect(textOf(el)).not.toContain('数据不可用');
    expect(el._targets).toEqual([]);
    el.remove();
  });

  it('shows a located target for a valid on distance', async () => {
    const el = await render('on', '69.0');
    expect(chip(el)).toBe('1 个目标');
    expect(el._targets).toHaveLength(1);
    expect(el._targets[0]).toMatchObject({ index: 0, rawX: 0, rawY: 69, rawZ: 0 });
    const panel = el.shadowRoot?.querySelector('mmwave-live-panel') as HTMLElement | null;
    expect(panel?.shadowRoot?.querySelector('.badge')?.textContent?.trim()).toBe('有人');
    el.remove();
  });

  it('switches on -> unavailable -> off -> on on the same instance', async () => {
    const el = await render('on', '57.0');
    expect(chip(el)).toBe('1 个目标');
    expect(el._targets).toHaveLength(1);

    el.hass = hass('unavailable', '57.0');
    await flush(el);
    expect(el._targets).toEqual([]);
    expect(chip(el)).toBe('数据不可用');
    expect(textOf(el)).not.toContain('无人');

    el.hass = hass('off', '57.0');
    await flush(el);
    expect(el._targets).toEqual([]);
    expect(chip(el)).toBe('无人');
    expect(textOf(el)).not.toContain('数据不可用');

    el.hass = hass('on', '69.0');
    await flush(el);
    expect(chip(el)).toBe('1 个目标');
    expect(el._targets).toHaveLength(1);
    expect(el._targets[0]).toMatchObject({ rawX: 0, rawY: 69, rawZ: 0 });
    el.remove();
  });
});
