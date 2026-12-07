// Cards for read-only entities: sensors, binary sensors, climate readings.

const BINARY_LABELS = {
  motion: ['Bevægelse', 'Roligt'],
  door: ['Åben', 'Lukket'],
  window: ['Åbent', 'Lukket'],
  moisture: ['Fugt', 'Tørt'],
  smoke: ['Røg!', 'Normal'],
  occupancy: ['Nogen hjemme', 'Tomt'],
};

const formatNumber = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  const decimals = Math.abs(num) >= 100 || Number.isInteger(num) ? 0 : 1;
  return num.toLocaleString('da-DK', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

export function isSensorEntity(entity) {
  return ['sensor', 'binary_sensor', 'climate', 'cover'].includes(entity.domain);
}

export function createSensorCard(entity) {
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.entityId = entity.entity_id;

  const top = document.createElement('div');
  top.className = 'card__top';

  const name = document.createElement('span');
  name.className = 'card__name';
  name.textContent = entity.name;
  top.append(name);

  const value = document.createElement('div');
  value.className = 'card__value';

  const footnote = document.createElement('div');
  footnote.className = 'card__footnote';

  card.append(top, value, footnote);

  const update = (state) => {
    const unavailable = !state || state.state === 'unavailable' || state.state === 'unknown';
    card.classList.toggle('card--unavailable', unavailable);

    if (unavailable) {
      value.textContent = '–';
      footnote.textContent = 'ikke tilgængelig';
      return;
    }

    if (entity.domain === 'binary_sensor') {
      const labels = BINARY_LABELS[state.attributes?.device_class] || ['Aktiv', 'Inaktiv'];
      value.textContent = state.state === 'on' ? labels[0] : labels[1];
      card.classList.toggle('card--on', state.state === 'on');
      footnote.textContent = state.attributes?.device_class || 'status';
      return;
    }

    if (entity.domain === 'climate') {
      const current = state.attributes?.current_temperature;
      value.textContent = Number.isFinite(current) ? `${formatNumber(current)}°` : state.state;
      footnote.textContent = state.attributes?.hvac_action || state.state;
      return;
    }

    if (entity.domain === 'cover') {
      const pos = state.attributes?.current_position;
      value.textContent = Number.isFinite(pos) ? `${pos}%` : state.state;
      footnote.textContent = 'position';
      return;
    }

    const unit = state.attributes?.unit_of_measurement || entity.unit;
    value.textContent = formatNumber(state.state);
    if (unit) {
      const span = document.createElement('span');
      span.className = 'card__unit';
      span.textContent = unit;
      value.append(span);
    }
    footnote.textContent = state.attributes?.device_class || 'måling';
  };

  return { element: card, update };
}
