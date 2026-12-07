// Cards for entities that can be switched: lights, switches, fans and so on.

import { callService } from './api.js';

const ICONS = {
  light: '○',
  switch: '⏻',
  fan: '✻',
  input_boolean: '◉',
  cover: '▭',
  lock: '🔒',
};

const supportsBrightness = (state) => {
  const modes = state?.attributes?.supported_color_modes || [];
  return modes.some((m) => m !== 'onoff' && m !== 'unknown');
};

const brightnessPct = (state) => {
  const raw = state?.attributes?.brightness;
  if (!Number.isFinite(raw)) return state?.state === 'on' ? 100 : 0;
  return Math.round((raw / 255) * 100);
};

export function isToggleEntity(entity) {
  return ['light', 'switch', 'fan', 'input_boolean'].includes(entity.domain);
}

export function createToggleCard(entity, onError) {
  const card = document.createElement('div');
  card.className = 'card card--interactive';
  card.dataset.entityId = entity.entity_id;

  const top = document.createElement('div');
  top.className = 'card__top';

  const icon = document.createElement('span');
  icon.className = 'card__icon';
  icon.textContent = ICONS[entity.domain] || '◇';

  const stateLabel = document.createElement('span');
  stateLabel.className = 'card__state';

  top.append(icon, stateLabel);

  const button = document.createElement('button');
  button.className = 'card__name';
  button.type = 'button';
  button.textContent = entity.name;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await callService(entity.entity_id, 'toggle');
    } catch (err) {
      onError(err.message);
    } finally {
      button.disabled = false;
    }
  });

  const slider = document.createElement('input');
  slider.className = 'slider';
  slider.type = 'range';
  slider.min = '1';
  slider.max = '100';
  slider.step = '1';
  slider.hidden = true;
  slider.setAttribute('aria-label', `Lysstyrke for ${entity.name}`);

  let sliderTimer = null;
  slider.addEventListener('input', () => {
    clearTimeout(sliderTimer);
    const value = Number(slider.value);
    sliderTimer = setTimeout(async () => {
      try {
        await callService(entity.entity_id, 'turn_on', { brightness_pct: value });
      } catch (err) {
        onError(err.message);
      }
    }, 180);
  });

  card.append(top, button, slider);

  const update = (state) => {
    const unavailable = !state || state.state === 'unavailable' || state.state === 'unknown';
    const on = state?.state === 'on';

    card.classList.toggle('card--on', on);
    card.classList.toggle('card--unavailable', unavailable);
    stateLabel.textContent = unavailable ? 'ikke tilgængelig' : on ? 'tændt' : 'slukket';
    button.setAttribute('aria-pressed', String(on));

    const showSlider = entity.domain === 'light' && supportsBrightness(state);
    slider.hidden = !showSlider;
    if (showSlider) {
      slider.disabled = unavailable || !on;
      if (document.activeElement !== slider) {
        slider.value = String(Math.max(1, brightnessPct(state)));
      }
    }
  };

  return { element: card, update };
}
