// OwnTone nimmt einen Auftrag auch dann an, wenn sich ein Lautsprecher nicht
// aktivieren lässt. Es wählt das Gerät dann nur ab. Deshalb nach dem Start
// prüfen, ob die Wiedergabe läuft und welche Ausgänge noch ausgewählt sind.
async function verifyPlayback(requested, {
  getPlayer,
  getOutputs,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = Date.now,
  timeoutMs = 10000,
  intervalMs = 200
}) {
  const deadline = now() + timeoutMs;
  let started = false;
  while (true) {
    started = (await getPlayer()).state === 'play';
    if (started || now() >= deadline) break;
    await sleep(intervalMs);
  }

  const selected = new Set((await getOutputs()).filter(out => out.selected).map(out => String(out.id)));
  const isPlaying = out => started && selected.has(String(out.id));
  const playing = requested.filter(isPlaying).map(out => out.name);
  const failed = requested.filter(out => !isPlaying(out)).map(out => out.name);
  return { ok: failed.length === 0, started, playing, failed };
}

// Wartet, bis nichts mehr abgespielt wird, damit ein zweiter Versuch die
// Ansage auf den übrigen Lautsprechern nicht abschneidet.
async function waitUntilIdle({
  getPlayer,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = Date.now,
  timeoutMs = 120000,
  intervalMs = 500
}) {
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    const player = await getPlayer().catch(() => null);
    if (player && player.state !== 'play') return;
    await sleep(intervalMs);
  }
}

// Spielt ab und versucht es für ausgefallene Lautsprecher genau einmal erneut.
// attempt(outputs) wirft, wenn gar nicht gestartet werden konnte.
async function deliver(outputs, { attempt, waitUntilIdle }) {
  const run = async targets => {
    try {
      return await attempt(targets);
    } catch (err) {
      return { ok: false, started: false, playing: [], failed: targets.map(out => out.name), error: err.message };
    }
  };

  const first = await run(outputs);
  // Unbestätigt heißt: vielleicht läuft die Ansage. Dann nicht doppelt abspielen.
  if (first.ok || first.unverified) return { ...first, attempts: 1 };

  await waitUntilIdle();
  const second = await run(outputs.filter(out => first.failed.includes(out.name)));
  return {
    ...second,
    started: Boolean(first.started || second.started),
    playing: [...first.playing, ...(second.playing || [])],
    failed: second.failed || first.failed,
    attempts: 2
  };
}

module.exports = { verifyPlayback, waitUntilIdle, deliver };
