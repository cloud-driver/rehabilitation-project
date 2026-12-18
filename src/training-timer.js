const toggle = document.getElementById('training-toggle');
const reset = document.getElementById('training-reset');
const clock = document.getElementById('training-time');
const state = document.getElementById('training-state');
const action = document.getElementById('timer-action');
const playIcon = document.getElementById('timer-play');
const pauseIcon = document.getElementById('timer-pause');
const error = document.getElementById('training-error');
const beatUrl = `${import.meta.env.BASE_URL}training/metronome.wav`;

let context;
let bufferRequest;
let playing;
let pending;
let startedAt = 0;
let elapsed = 0;
let updateInterval;

function updateClock() {
  const seconds = playing ? Math.max(0, context.currentTime - startedAt) : elapsed;
  const value = String(Math.floor(seconds));
  if (clock.textContent !== value) clock.textContent = value;
}

function renderControls() {
  const running = Boolean(playing);
  toggle.disabled = Boolean(pending);
  reset.disabled = !pending && !running && elapsed === 0;
  action.textContent = pending ? '準備節拍中' : running ? '暫停計時' : elapsed > 0 ? '繼續計時' : '開始計時';
  state.textContent = pending ? '載入節拍聲' : running ? '計時中' : elapsed > 0 ? '已暫停' : '尚未開始';
  playIcon.hidden = running;
  pauseIcon.hidden = !running;
  state.dataset.running = String(running);
  updateClock();
}

function pause() {
  pending = null;
  if (playing) {
    elapsed = Math.max(0, context.currentTime - startedAt);
    playing.stop();
    playing.disconnect();
    playing = null;
    clearInterval(updateInterval);
  }
  renderControls();
}

function openAudio() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) throw new Error('Web Audio is unavailable.');
  const audio = new AudioContext();
  audio.addEventListener('statechange', () => {
    if (playing && audio.state !== 'running') pause();
  });
  return audio;
}

function loadBeat() {
  bufferRequest ??= fetch(beatUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`Metronome download failed (${response.status}).`);
      return response.arrayBuffer();
    })
    .then((bytes) => context.decodeAudioData(bytes))
    .catch((failure) => {
      bufferRequest = undefined;
      throw failure;
    });
  return bufferRequest;
}

async function start() {
  const request = {};
  pending = request;
  error.hidden = true;
  renderControls();

  try {
    context ??= openAudio();
    const [, buffer] = await Promise.all([context.resume(), loadBeat()]);
    if (pending !== request) return;

    // AudioContext keeps the two-beat loop and the elapsed seconds on the same clock.
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(context.destination);
    const startTime = context.currentTime + 0.035;
    source.start(startTime, elapsed % buffer.duration);
    playing = source;
    startedAt = startTime - elapsed;
    updateInterval = setInterval(updateClock, 100);
  } catch (failure) {
    if (pending === request) {
      console.warn('無法播放訓練節拍。', failure);
      error.textContent = '無法播放節拍聲，請再按一次開始。';
      error.hidden = false;
    }
  } finally {
    if (pending === request) {
      pending = null;
      renderControls();
    }
  }
}

toggle.addEventListener('click', () => {
  if (playing) pause();
  else if (!pending) start();
});

reset.addEventListener('click', () => {
  pause();
  elapsed = 0;
  error.hidden = true;
  renderControls();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && (playing || pending)) pause();
});
window.addEventListener('pagehide', pause);
