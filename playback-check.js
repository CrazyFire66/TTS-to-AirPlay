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

module.exports = { verifyPlayback };
