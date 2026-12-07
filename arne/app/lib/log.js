'use strict';

const LEVELS = ['trace', 'debug', 'info', 'notice', 'warning', 'error', 'fatal'];

let threshold = LEVELS.indexOf('info');

function setLevel(level) {
  const idx = LEVELS.indexOf(String(level).toLowerCase());
  if (idx >= 0) threshold = idx;
}

function emit(level, args) {
  if (LEVELS.indexOf(level) < threshold) return;
  const stamp = new Date().toISOString().slice(11, 19);
  const line = `[${stamp}] ${level.toUpperCase().padEnd(7)}`;
  const sink = LEVELS.indexOf(level) >= LEVELS.indexOf('warning') ? console.error : console.log;
  sink(line, ...args);
}

module.exports = {
  setLevel,
  trace: (...a) => emit('trace', a),
  debug: (...a) => emit('debug', a),
  info: (...a) => emit('info', a),
  notice: (...a) => emit('notice', a),
  warning: (...a) => emit('warning', a),
  error: (...a) => emit('error', a),
  fatal: (...a) => emit('fatal', a),
};
