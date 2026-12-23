const test = require('node:test');
const assert = require('node:assert');
const { verifyPlayback } = require('../playback-check');

const kueche = { id: '1', name: 'Küche' };
const schlaf = { id: '2', name: 'Schlafzimmer' };

// Liefert nacheinander die angegebenen Player-Zustände, der letzte bleibt stehen.
function fakeOwnTone(states, selectedIds) {
  let time = 0;
  return {
    getPlayer: async () => ({ state: states.length > 1 ? states.shift() : states[0] }),
    getOutputs: async () => [kueche, schlaf].map(o => ({ ...o, selected: selectedIds.includes(o.id) })),
    sleep: async ms => { time += ms; },
    now: () => time
  };
}

test('Start auf allen Lautsprechern ist ok', async () => {
  const result = await verifyPlayback([kueche, schlaf], fakeOwnTone(['pause', 'pause', 'play'], ['1', '2']));
  assert.deepStrictEqual(result, { ok: true, started: true, playing: ['Küche', 'Schlafzimmer'], failed: [] });
});

test('abgewählter Lautsprecher gilt als fehlgeschlagen', async () => {
  const result = await verifyPlayback([kueche, schlaf], fakeOwnTone(['play'], ['2']));
  assert.deepStrictEqual(result, { ok: false, started: true, playing: ['Schlafzimmer'], failed: ['Küche'] });
});

test('ohne Wiedergabestart ist kein Lautsprecher bestätigt', async () => {
  const result = await verifyPlayback([kueche], fakeOwnTone(['stop'], ['1']));
  assert.deepStrictEqual(result, { ok: false, started: false, playing: [], failed: ['Küche'] });
});
