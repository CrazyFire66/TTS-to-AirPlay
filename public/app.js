const $ = id => document.getElementById(id);
let currentConfig = null;
let outputs = [];
let voices = [];
let audioFiles = [];
let downloadFiles = [];

async function api(path, options = {}) {
  const isForm = options.body instanceof FormData;
  const response = await fetch(path, {
    headers: { ...(isForm ? {} : { 'content-type': 'application/json' }), ...(options.headers || {}) },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || response.statusText);
  return data;
}

function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').className = error ? 'error' : '';
}

function showView(name) {
  document.querySelectorAll('.view').forEach(view => view.classList.toggle('active', view.dataset.view === name));
  document.querySelectorAll('.navButton').forEach(button => button.classList.toggle('active', button.dataset.viewTarget === name));
}

function initNavigation() {
  document.querySelectorAll('.navButton').forEach(button => {
    button.addEventListener('click', () => showView(button.dataset.viewTarget));
  });
}

function fillConfig() {
  $('mqttEnabled').checked = Boolean(currentConfig.mqtt.enabled);
  $('mqttHost').value = currentConfig.mqtt.host || '';
  $('mqttPort').value = currentConfig.mqtt.port || 1883;
  $('mqttSayTopic').value = currentConfig.mqtt.topics.say || 'tts/say';
  $('mqttSettingsTopic').value = currentConfig.mqtt.topics.settings || 'tts/settings';
  $('owntoneUrl').value = currentConfig.owntone.baseUrl || '';
  $('audioDirectory').value = currentConfig.owntone.audioDirectory || '';
  $('volume').value = currentConfig.owntone.volume ?? 50;
  $('speed').value = currentConfig.tts.speed ?? 165;
  $('downloadSpeed').value = currentConfig.tts.speed ?? 165;
  $('clearQueue').checked = Boolean(currentConfig.owntone.clearQueue);
}

function currentDefaultOutputIds() {
  return [...(currentConfig?.owntone?.defaultOutputIds || []), currentConfig?.owntone?.defaultOutputId].filter(Boolean).map(String);
}

function currentDefaultOutputNames() {
  return [...(currentConfig?.owntone?.defaultOutputNames || []), currentConfig?.owntone?.defaultOutputName].filter(Boolean);
}

function fillOutputs() {
  const select = $('output');
  select.innerHTML = '';
  select.append(new Option('Default', ''));
  for (const out of outputs) {
    const auth = out.needs_auth_key || out.requires_auth ? ', PIN nötig' : '';
    const label = `${out.name} (${out.type}${out.selected ? ', aktiv' : ''}${auth})`;
    select.append(new Option(label, out.id));
  }
  const defaultIds = currentDefaultOutputIds();
  const defaultNames = currentDefaultOutputNames().map(name => name.toLowerCase());
  for (const option of select.options) {
    const out = outputs.find(item => String(item.id) === option.value);
    option.selected = defaultIds.includes(option.value) || defaultNames.includes(String(out?.name || '').toLowerCase());
  }
}

function fillDefaultOutputs() {
  const select = $('defaultOutputs');
  select.innerHTML = '';
  const defaultIds = currentDefaultOutputIds();
  const defaultNames = currentDefaultOutputNames().map(name => name.toLowerCase());
  for (const out of outputs) {
    const label = `${out.name} (${out.type}${out.selected ? ', aktiv' : ''})`;
    const option = new Option(label, out.name);
    option.selected = defaultIds.includes(String(out.id)) || defaultNames.includes(String(out.name || '').toLowerCase());
    select.append(option);
  }
}

function fillVoiceSelect(select, selectedValue) {
  select.innerHTML = '';
  const seen = new Set();
  for (const voice of voices) {
    if (!voice.voice || seen.has(voice.voice)) continue;
    seen.add(voice.voice);
    const engine = voice.engine ? `, ${voice.engine}` : '';
    select.append(new Option(`${voice.raw}${engine}`, voice.voice));
  }
  const preferred = ['de', 'de+f1', 'de+f2', 'de+f3', 'de+m1', 'de+m2', 'de+m3'];
  for (const voice of preferred) {
    if (seen.has(voice)) continue;
    select.append(new Option(`${voice} (espeak-ng)`, voice));
  }
  select.value = selectedValue || currentConfig?.tts?.voice || 'de_DE-thorsten-medium';
}

function fillVoices() {
  fillVoiceSelect($('voice'), currentConfig?.tts?.voice);
  fillVoiceSelect($('defaultVoice'), currentConfig?.tts?.voice);
  fillVoiceSelect($('downloadVoice'), currentConfig?.tts?.voice);
}

function fillAudioSelect(select, selectedValue) {
  select.innerHTML = '';
  select.append(new Option('Kein Audio', ''));
  for (const file of audioFiles) select.append(new Option(file.name, file.name));
  select.value = selectedValue || '';
}

function fillAudio() {
  fillAudioSelect($('audioOnly'), '');
  fillAudioSelect($('audioBefore'), currentConfig?.audio?.defaultBefore);
  fillAudioSelect($('audioAfter'), currentConfig?.audio?.defaultAfter);
  fillAudioSelect($('downloadAudioOnly'), '');
  fillAudioSelect($('downloadAudioBefore'), currentConfig?.audio?.defaultBefore);
  fillAudioSelect($('downloadAudioAfter'), currentConfig?.audio?.defaultAfter);
  fillAudioSelect($('defaultAudioBefore'), currentConfig?.audio?.defaultBefore);
  fillAudioSelect($('defaultAudioAfter'), currentConfig?.audio?.defaultAfter);
  renderAudioList();
  renderDownloadList();
}

function formatBytes(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function selectedOutputNames(selectId) {
  return Array.from($(selectId).selectedOptions).map(option => option.value).filter(Boolean);
}

function selectedVoice(value) {
  return voices.find(voice => voice.voice === value);
}

function selectedAnnouncementOutputNames() {
  const selectedIds = Array.from($('output').selectedOptions).map(option => option.value).filter(Boolean);
  const names = selectedIds.map(id => outputs.find(out => String(out.id) === String(id))?.name).filter(Boolean);
  return names.length ? names : currentDefaultOutputNames();
}

function renderMqttExample() {
  const outputNames = selectedOutputNames('defaultOutputs');
  const audioName = $('defaultAudioBefore').value || $('defaultAudioAfter').value || audioFiles[0]?.name || 'gong.wav';
  const example = {
    text: 'Die Waschmaschine ist fertig.',
    outputNames: outputNames.length ? outputNames : ['Wohnzimmer'],
    voice: $('defaultVoice').value || $('voice').value || 'de_DE-thorsten-medium',
    volume: Number($('volume').value || 50),
    volumes: Object.fromEntries((outputNames.length ? outputNames : ['Wohnzimmer']).map(name => [name, Number($('volume').value || 50)])),
    audioBefore: $('defaultAudioBefore').value || undefined,
    audioAfter: $('defaultAudioAfter').value || undefined,
    speed: Number($('speed').value || 165)
  };
  if (!example.audioBefore) delete example.audioBefore;
  if (!example.audioAfter) delete example.audioAfter;
  const audioOnly = {
    audio: audioName,
    outputNames: outputNames.length ? outputNames : ['Wohnzimmer'],
    volume: Number($('volume').value || 50)
  };
  $('mqttExample').textContent = [
    'Ansage mit Text:',
    JSON.stringify(example, null, 2),
    '',
    'Nur Audio:',
    JSON.stringify(audioOnly, null, 2)
  ].join('\n');
}

function renderAudioList() {
  const node = $('audioList');
  node.innerHTML = '';
  if (!audioFiles.length) {
    const div = document.createElement('div');
    div.className = 'item muted';
    div.textContent = 'Noch keine Audiodateien hochgeladen.';
    node.append(div);
    return;
  }
  for (const file of audioFiles) {
    const div = document.createElement('div');
    div.className = 'fileItem';
    const meta = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = file.name;
    const small = document.createElement('small');
    small.textContent = formatBytes(file.size);
    meta.append(strong, small);
    const button = document.createElement('button');
    button.className = 'dangerBtn';
    button.textContent = 'Löschen';
    button.addEventListener('click', () => deleteAudio(file.name));
    div.append(meta, button);
    node.append(div);
  }
}

function renderDownloadList() {
  const node = $('downloadList');
  node.innerHTML = '';
  if (!downloadFiles.length) {
    const div = document.createElement('div');
    div.className = 'item muted';
    div.textContent = 'Noch keine Download-Dateien erstellt.';
    node.append(div);
    return;
  }
  for (const file of downloadFiles) {
    const div = document.createElement('div');
    div.className = 'fileItem';
    const meta = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = file.name;
    const small = document.createElement('small');
    small.textContent = `${formatBytes(file.size)} · ${new Date(file.mtime).toLocaleString('de-DE')}`;
    meta.append(strong, small);
    const actions = document.createElement('div');
    actions.className = 'fileActions';
    const link = document.createElement('a');
    link.className = 'buttonLink';
    link.href = file.url;
    link.download = file.name;
    link.textContent = 'Herunterladen';
    const button = document.createElement('button');
    button.className = 'dangerBtn';
    button.textContent = 'Löschen';
    button.addEventListener('click', () => deleteDownload(file.name));
    actions.append(link, button);
    div.append(meta, actions);
    node.append(div);
  }
}

function renderHistory(items) {
  const node = $('history');
  node.innerHTML = '';
  if (!items.length) {
    const div = document.createElement('div');
    div.className = 'item muted';
    div.textContent = 'Kein Verlauf vorhanden.';
    node.append(div);
    return;
  }
  for (const item of items) {
    const div = document.createElement('div');
    div.className = 'item';
    const title = document.createElement('strong');
    title.textContent = item.type === 'say'
      ? `${item.outputNames?.join(', ') || 'Ansage'}`
      : item.type || 'Eintrag';
    const small = document.createElement('small');
    small.textContent = item.at || '';
    const text = document.createElement('div');
    text.textContent = item.text || item.message || item.error || item.reason || '';
    div.append(title, small, text);
    node.append(div);
  }
}

async function clearHistory() {
  if (!window.confirm('Verlauf wirklich löschen? Es wird vorher ein Backup im TTS-Ordner gespeichert.')) return;
  try {
    $('clearHistoryBtn').disabled = true;
    setStatus('Lösche Verlauf…');
    await api('/api/history', { method: 'DELETE' });
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('clearHistoryBtn').disabled = false;
  }
}

async function refresh() {
  try {
    setStatus('Lade…');
    const [configData, outputData, voiceData, historyData, audioData, downloadData, healthData] = await Promise.all([
      api('/api/config'),
      api('/api/outputs').catch(err => ({ outputs: [], error: err.message })),
      api('/api/voices'),
      api('/api/history'),
      api('/api/audio'),
      api('/api/downloads'),
      api('/api/health')
    ]);
    currentConfig = configData;
    outputs = outputData.outputs || [];
    voices = voiceData.voices || [];
    audioFiles = audioData.files || [];
    downloadFiles = downloadData.files || [];
    fillConfig();
    fillOutputs();
    fillDefaultOutputs();
    fillVoices();
    fillAudio();
    renderHistory(historyData.history || []);
    renderMqttExample();
    setStatus(healthData.status?.message || 'Bereit', healthData.status?.ok === false);
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function discoverOutputs() {
  try {
    $('discoverBtn').disabled = true;
    setStatus('Suche AirPlay Geräte…');
    const data = await api('/api/outputs/refresh', { method: 'POST', body: JSON.stringify({}) });
    outputs = data.outputs || [];
    fillOutputs();
    fillDefaultOutputs();
    setStatus(`AirPlay Geräte gesucht: ${outputs.length} Ausgänge gefunden`);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('discoverBtn').disabled = false;
  }
}

async function say() {
  await play(false);
}

async function play(audioOnly = false) {
  const selectedOutputIds = Array.from($('output').selectedOptions).map(option => option.value).filter(Boolean);
  const directAudio = audioOnly ? $('audioOnly').value : '';
  const payload = {
    text: audioOnly ? '' : $('text').value,
    outputIds: selectedOutputIds,
    voice: $('voice').value,
    volume: Number($('volume').value),
    audio: directAudio,
    audioBefore: audioOnly && directAudio ? '' : $('audioBefore').value,
    audioAfter: audioOnly && directAudio ? '' : $('audioAfter').value,
    speed: Number($('speed').value)
  };
  try {
    $('sayBtn').disabled = true;
    $('audioOnlyBtn').disabled = true;
    setStatus(audioOnly ? 'Spiele Audio…' : 'Erzeuge und spiele Ansage…');
    const result = await api('/api/say', { method: 'POST', body: JSON.stringify(payload) });
    if (!audioOnly && result.ok) $('text').value = '';
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('sayBtn').disabled = false;
    $('audioOnlyBtn').disabled = false;
  }
}

async function saveSettings() {
  const voice = selectedVoice($('defaultVoice').value);
  const payload = {
    mqtt: {
      enabled: $('mqttEnabled').checked,
      host: $('mqttHost').value.trim(),
      port: Number($('mqttPort').value),
      topics: {
        say: $('mqttSayTopic').value.trim(),
        settings: $('mqttSettingsTopic').value.trim(),
        status: currentConfig.mqtt.topics.status || 'tts/status'
      }
    },
    tts: {
      engine: voice?.engine || currentConfig.tts.engine || 'piper',
      voice: $('defaultVoice').value,
      speed: Number($('speed').value),
      piperCommand: currentConfig.tts.piperCommand,
      piperModelDir: currentConfig.tts.piperModelDir,
      piperModel: voice?.model || currentConfig.tts.piperModel,
      piperConfig: voice?.config || currentConfig.tts.piperConfig,
      piperLengthScale: currentConfig.tts.piperLengthScale,
      piperNoiseScale: currentConfig.tts.piperNoiseScale,
      piperNoiseWScale: currentConfig.tts.piperNoiseWScale,
      piperSpeaker: currentConfig.tts.piperSpeaker
    },
    owntone: {
      baseUrl: $('owntoneUrl').value.trim(),
      audioDirectory: $('audioDirectory').value.trim(),
      defaultOutputIds: [],
      defaultOutputId: '',
      defaultOutputNames: selectedOutputNames('defaultOutputs'),
      defaultOutputName: '',
      volume: Number($('volume').value),
      clearQueue: $('clearQueue').checked
    },
    audio: {
      assetsDirectory: currentConfig.audio?.assetsDirectory,
      defaultBefore: $('defaultAudioBefore').value,
      defaultAfter: $('defaultAudioAfter').value
    }
  };
  try {
    $('saveBtn').disabled = true;
    await api('/api/config', { method: 'POST', body: JSON.stringify(payload) });
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('saveBtn').disabled = false;
  }
}

async function saveCurrentAsDefault() {
  const names = selectedAnnouncementOutputNames();
  for (const option of $('defaultOutputs').options) option.selected = names.includes(option.value);
  $('defaultVoice').value = $('voice').value;
  $('defaultAudioBefore').value = $('audioBefore').value;
  $('defaultAudioAfter').value = $('audioAfter').value;
  await saveSettings();
}

async function uploadAudio() {
  const file = $('audioFile').files[0];
  if (!file) {
    setStatus('Bitte Audiodatei auswählen.', true);
    return;
  }
  const form = new FormData();
  form.append('file', file);
  form.append('name', $('audioName').value.trim() || file.name);
  try {
    $('uploadAudioBtn').disabled = true;
    setStatus('Lade Audio hoch…');
    await api('/api/audio', { method: 'POST', body: form });
    $('audioFile').value = '';
    $('audioName').value = '';
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('uploadAudioBtn').disabled = false;
  }
}

async function createDownload() {
  const directAudio = $('downloadAudioOnly').value;
  const payload = {
    name: $('downloadName').value.trim(),
    text: directAudio ? '' : $('downloadText').value,
    voice: $('downloadVoice').value,
    speed: Number($('downloadSpeed').value),
    audio: directAudio,
    audioBefore: directAudio ? '' : $('downloadAudioBefore').value,
    audioAfter: directAudio ? '' : $('downloadAudioAfter').value
  };
  try {
    $('createDownloadBtn').disabled = true;
    setStatus('Erstelle Download-Datei…');
    const data = await api('/api/downloads', { method: 'POST', body: JSON.stringify(payload) });
    downloadFiles = data.files || [];
    renderDownloadList();
    setStatus(`Download-Datei erstellt: ${data.file?.name || 'fertig'}`);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('createDownloadBtn').disabled = false;
  }
}

async function deleteDownload(name) {
  if (!window.confirm(`${name} wirklich löschen? Es wird vorher ein Backup gespeichert.`)) return;
  try {
    await api(`/api/downloads?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function deleteAudio(name) {
  if (!window.confirm(`${name} wirklich löschen? Es wird vorher ein Backup gespeichert.`)) return;
  try {
    await api(`/api/audio?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function installVoice() {
  const payload = {
    name: $('voiceName').value.trim(),
    modelUrl: $('voiceModelUrl').value.trim(),
    configUrl: $('voiceConfigUrl').value.trim(),
    setDefault: $('voiceSetDefault').checked
  };
  try {
    $('installVoiceBtn').disabled = true;
    setStatus('Lade Stimme…');
    await api('/api/voices/install', { method: 'POST', body: JSON.stringify(payload) });
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('installVoiceBtn').disabled = false;
  }
}

async function sendPin() {
  try {
    $('pinBtn').disabled = true;
    await api('/api/outputs/auth', {
      method: 'POST',
      body: JSON.stringify({ outputId: Array.from($('output').selectedOptions).map(option => option.value).filter(Boolean)[0], pin: $('airplayPin').value })
    });
    $('airplayPin').value = '';
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('pinBtn').disabled = false;
  }
}

$('sayBtn').addEventListener('click', say);
$('audioOnlyBtn').addEventListener('click', () => play(true));
$('saveBtn').addEventListener('click', saveSettings);
$('saveCurrentBtn').addEventListener('click', saveCurrentAsDefault);
$('refreshBtn').addEventListener('click', refresh);
$('discoverBtn').addEventListener('click', discoverOutputs);
$('pinBtn').addEventListener('click', sendPin);
$('installVoiceBtn').addEventListener('click', installVoice);
$('clearHistoryBtn').addEventListener('click', clearHistory);
$('uploadAudioBtn').addEventListener('click', uploadAudio);
$('createDownloadBtn').addEventListener('click', createDownload);
$('defaultOutputs').addEventListener('change', renderMqttExample);
$('defaultVoice').addEventListener('change', renderMqttExample);
$('defaultAudioBefore').addEventListener('change', renderMqttExample);
$('defaultAudioAfter').addEventListener('change', renderMqttExample);
$('audioOnly').addEventListener('change', renderMqttExample);
$('volume').addEventListener('input', renderMqttExample);
$('speed').addEventListener('input', renderMqttExample);
initNavigation();
refresh();
