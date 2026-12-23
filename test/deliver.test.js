const test = require('node:test');
const assert = require('node:assert');
const { deliver } = require('../playback-check');

const kueche = { id: '1', name: 'Küche' };
const bad = { id: '2', name: 'Bad' };
const good = names => ({ ok: true, started: true, playing: names, failed: [] });

// Jeder Eintrag in results ist das Ergebnis eines Versuchs (Error = wirft).
function fake(results) {
  const log = [];
  return {
    log,
    attempt: async outputs => {
      log.push(outputs.map(o => o.name).join('+'));
      const next = results.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    waitUntilIdle: async () => { log.push('warten'); }
  };
}

test('bei Erfolg kein zweiter Versuch', async () => {
  const f = fake([good(['Küche'])]);
  const result = await deliver([kueche], f);
  assert.strictEqual(result.attempts, 1);
  assert.deepStrictEqual(f.log, ['Küche']);
});

test('wiederholt nur ausgefallene Lautsprecher, nachdem die Ansage zu Ende ist', async () => {
  const f = fake([{ ok: false, started: true, playing: ['Bad'], failed: ['Küche'] }, good(['Küche'])]);
  const result = await deliver([kueche, bad], f);
  assert.deepStrictEqual(f.log, ['Küche+Bad', 'warten', 'Küche']);
  assert.deepStrictEqual(result, { ok: true, started: true, playing: ['Bad', 'Küche'], failed: [], attempts: 2 });
});

test('Fehler von OwnTone führt zu zweitem Versuch', async () => {
  const f = fake([new Error('Timeout'), good(['Küche'])]);
  const result = await deliver([kueche], f);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.attempts, 2);
});

test('zweimal Fehler wird gemeldet statt geworfen', async () => {
  const f = fake([new Error('Timeout'), new Error('Timeout')]);
  const result = await deliver([kueche], f);
  assert.deepStrictEqual(result, { ok: false, started: false, playing: [], failed: ['Küche'], error: 'Timeout', attempts: 2 });
});

test('unbestätigte Wiedergabe wird nicht wiederholt', async () => {
  const f = fake([{ ok: false, unverified: true, error: 'Timeout' }]);
  const result = await deliver([kueche], f);
  assert.strictEqual(result.attempts, 1);
});
