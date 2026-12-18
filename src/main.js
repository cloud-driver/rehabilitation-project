import {
  Activity, Box, Camera, ChevronDown, Clapperboard, LockKeyhole, Mouse, Pause,
  PersonStanding, Play, RotateCcw, ScanLine, ShieldCheck, Square, Timer, TriangleAlert,
  Video, Volume2, createIcons,
} from 'lucide';
import { measurePosture, PostureHistory } from './posture.js';
import { SkeletonView } from './skeleton.js';
import { measureSeatHeights, SitStandCounter } from './sit-stand-counter.js';
import './style.css';
import './training-timer.js';

createIcons({
  icons: {
    Activity, Box, Camera, ChevronDown, Clapperboard, LockKeyhole, Mouse, Pause,
    PersonStanding, Play, RotateCcw, ScanLine, ShieldCheck, Square, Timer, TriangleAlert,
    Video, Volume2,
  },
});

const element = (id) => document.getElementById(id);
const video = element('camera');
const source = element('camera-source');
const toggle = element('camera-toggle');
const errorBanner = element('camera-error');
const skeleton = new SkeletonView(element('skeleton'), element('reset-view'));
const media = navigator.mediaDevices;
const repetitions = new SitStandCounter();
const repTotal = element('rep-total');
const repReset = element('rep-reset');
const repHint = element('rep-hint');
const repPrompts = {
  seat: '請先坐穩。',
  stand: '準備起身。',
  return: '請坐回椅子。',
};
const WAITING_DETAIL = '讓一側肩膀、髖部與膝蓋保持清楚可見。';
const postureCopy = {
  idle: ['等待辨識', WAITING_DETAIL, 'idle'],
  starting: ['等待辨識', '相機啟動後會自動開始追蹤。', 'idle'],
  acquiring: ['分析中', '保持姿勢片刻。', 'pending'],
  missing: ['尚未偵測到人體', '請進入相機畫面。', 'pending'],
  occluded: ['無法判定', WAITING_DETAIL, 'pending'],
  unknown: ['無法判定', '請自然站直或坐穩，保持姿勢片刻。', 'pending'],
  standing: ['站姿', '根據軀幹與腿部關節判定。', 'live'],
  sitting: ['坐姿', '根據軀幹與腿部關節判定。', 'live'],
  paused: ['等待辨識', '相機暫無新畫面。', 'pending'],
};

let active = null;
let lastPosture;
let deviceScan = 0;

function setText(target, value) {
  if (target.textContent !== value) target.textContent = value;
}

function setPill(name, label, tone) {
  setText(element(`${name}-state`), label);
  element(`${name}-pill`).dataset.tone = tone;
}

function showPosture(key) {
  if (lastPosture === key) return;
  lastPosture = key;
  const [label, detail, tone] = postureCopy[key];
  setText(element('posture-state'), label);
  setText(element('posture-detail'), detail);
  element('posture-state').closest('.result').dataset.tone = tone;
}

function showRepetitions(posture = lastPosture) {
  setText(repTotal, String(repetitions.count));
  let hint = repPrompts[repetitions.phase];
  if (!active) {
    hint = '啟動相機後開始計數。';
  } else if (posture === 'missing' || posture === 'occluded' || posture === 'paused') {
    hint = '請讓肩膀、髖部和膝蓋入鏡。';
  }
  setText(repHint, hint);
  repReset.disabled = repetitions.count === 0;
}

async function refreshCameras() {
  if (!media?.enumerateDevices) return;
  const scan = ++deviceScan;
  try {
    const devices = await media.enumerateDevices();
    if (scan !== deviceScan) return;
    const selected = source.value;
    const choices = devices.filter(({ kind, deviceId }) => kind === 'videoinput' && deviceId && deviceId !== 'default');
    source.replaceChildren(
      new Option('預設相機', ''),
      ...choices.map(({ label, deviceId }, index) => new Option(label || `相機 ${index + 1}`, deviceId)),
    );
    source.value = choices.some(({ deviceId }) => deviceId === selected) ? selected : '';
  } catch (error) {
    console.warn('無法讀取相機清單。', error);
  }
}

function stopCamera() {
  const session = active;
  active = null;
  if (session) {
    clearTimeout(session.timeout);
    cancelAnimationFrame(session.animation);
    session.worker?.terminate();
    session.stream?.getTracks().forEach((track) => track.stop());
  }

  video.srcObject = null;
  element('camera-view').removeAttribute('data-active');
  element('camera-placeholder').hidden = false;
  element('reference-tag').hidden = false;
  element('start-icon').hidden = false;
  element('stop-icon').hidden = true;
  setText(element('camera-action'), '啟動相機');
  setText(element('camera-message'), '等待相機啟動');
  setText(element('camera-hint'), '啟動後允許瀏覽器使用相機');
  setText(element('resolution'), '');
  source.disabled = false;
  toggle.removeAttribute('data-active');
  skeleton.update(null, null, { reference: true });
  setPill('camera', '相機關閉', 'idle');
  setPill('skeleton', '等待追蹤', 'idle');
  showPosture('idle');
  repetitions.interrupt();
  showRepetitions();
}

function showError(message) {
  stopCamera();
  setText(errorBanner, message);
  errorBanner.hidden = false;
}

function cameraError(error) {
  const messages = {
    NotAllowedError: '相機權限未開啟。請允許此網站使用相機，然後重新啟動。',
    NotFoundError: '找不到選擇的相機。請確認接線或選擇另一個來源。',
    NotReadableError: '無法讀取相機。請關閉正在使用相機的其他應用程式後重試。',
    OverconstrainedError: '此相機目前無法使用。請重新連接或選擇另一個來源。',
    AbortError: '相機啟動中斷。請重新啟動相機。',
  };
  return messages[error.name] ?? '相機啟動失敗。請確認相機已連接並重新啟動。';
}

function receivePose(session, data) {
  session.inFlight = false;
  session.waitingForFrames = false;
  session.lastResult = performance.now();
  const posture = measurePosture(data.image, data.world);
  skeleton.update(data.image, data.world, { posture });
  const tracking = Boolean(data.world?.length && data.image?.length);
  setPill('skeleton', tracking ? '即時追蹤' : '搜尋人體', tracking ? 'live' : 'pending');
  const confirmedPosture = session.history.update(posture, data.timestamp);
  showPosture(confirmedPosture);
  repetitions.update(confirmedPosture === posture ? posture : 'unknown', data.timestamp,
    measureSeatHeights(data.image));
  showRepetitions(confirmedPosture);
}

function handleTrackingError(stage, message) {
  console.warn('姿勢追蹤錯誤。', message);
  showError(stage === 'initialize'
    ? '無法載入姿勢模型。請重新啟動相機，或使用最新版 Chrome 或 Edge。'
    : '姿勢追蹤已中斷。請重新啟動相機。');
}

function processVideo(session, now) {
  if (active !== session) return;
  const sinceResult = now - session.lastResult;
  if (sinceResult > 8000 && session.inFlight) {
    handleTrackingError('frame', '推論逾時');
    return;
  }
  if (sinceResult > 950 && !session.waitingForFrames) {
    session.waitingForFrames = true;
    session.history = new PostureHistory();
    skeleton.update(null, null);
    setPill('skeleton', '等待畫面', 'pending');
    showPosture('paused');
    repetitions.interrupt();
    showRepetitions();
  }

  const currentTime = video.currentTime;
  if (!session.inFlight && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      currentTime !== session.videoTime && now - session.lastFrame >= 1000 / 24) {
    const width = video.videoWidth;
    const height = video.videoHeight;
    const scale = Math.min(1, 720 / Math.max(width, height));
    const frameWidth = Math.max(1, Math.round(width * scale));
    const frameHeight = Math.max(1, Math.round(height * scale));
    if (session.capture.width !== frameWidth) session.capture.width = frameWidth;
    if (session.capture.height !== frameHeight) session.capture.height = frameHeight;

    let frame;
    try {
      session.context.drawImage(video, 0, 0, frameWidth, frameHeight);
      frame = session.capture.transferToImageBitmap();
      session.worker.postMessage({ type: 'frame', frame, timestamp: now }, [frame]);
    } catch (error) {
      frame?.close();
      handleTrackingError('frame', error);
      return;
    }
    session.inFlight = true;
    session.videoTime = currentTime;
    session.lastFrame = now;
    setText(element('resolution'), `${width} × ${height}`);
  }

  session.animation = requestAnimationFrame((timestamp) => processVideo(session, timestamp));
}

function initializeTracking(session) {
  const worker = new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' });
  session.worker = worker;
  session.capture = new OffscreenCanvas(1, 1);
  session.context = session.capture.getContext('2d');
  worker.onmessage = ({ data }) => {
    if (active !== session) return;
    if (data.type === 'ready') {
      clearTimeout(session.timeout);
      session.lastResult = performance.now();
      setPill('skeleton', '搜尋人體', 'pending');
      showPosture('acquiring');
      session.animation = requestAnimationFrame((timestamp) => processVideo(session, timestamp));
    } else if (data.type === 'pose') {
      receivePose(session, data);
    } else if (data.type === 'error') {
      handleTrackingError(data.stage, data.message);
    }
  };
  worker.onerror = (error) => {
    if (active === session) handleTrackingError('initialize', error.message);
  };
  session.timeout = setTimeout(() => {
    if (active === session) handleTrackingError('initialize', '模型初始化逾時');
  }, 35000);

  const modelAssetPath = new URL(`${import.meta.env.BASE_URL}models/pose_landmarker_lite.task`, document.baseURI).href;
  worker.postMessage({ type: 'initialize', modelAssetPath });
}

async function startCamera(deviceId) {
  stopCamera();
  errorBanner.hidden = true;
  if (!media?.getUserMedia) {
    showError('相機需要在 HTTPS 或 localhost 開啟。');
    return;
  }
  if (typeof OffscreenCanvas === 'undefined') {
    showError('此瀏覽器無法執行即時追蹤。請使用最新版 Chrome 或 Edge。');
    return;
  }

  const session = { history: new PostureHistory(), videoTime: -1, lastFrame: -Infinity, inFlight: false };
  active = session;
  source.disabled = true;
  toggle.dataset.active = '';
  element('start-icon').hidden = true;
  element('stop-icon').hidden = false;
  setText(element('camera-action'), '停止相機');
  setText(element('camera-message'), '正在啟動相機');
  setText(element('camera-hint'), '若瀏覽器詢問相機權限，請選擇允許');
  setPill('camera', '開啟中', 'pending');
  showPosture('starting');
  showRepetitions();

  try {
    const stream = await media.getUserMedia({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) },
    });
    if (active !== session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    session.stream = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (active === session) showError('相機已中斷。請重新連接或切換相機來源。');
    }, { once: true });
    video.srcObject = stream;
    await video.play();
    if (active !== session) return;
  } catch (error) {
    if (active === session) showError(cameraError(error));
    return;
  }

  source.disabled = false;
  element('camera-view').dataset.active = '';
  element('camera-placeholder').hidden = true;
  element('reference-tag').hidden = true;
  skeleton.update(null, null);
  setPill('camera', '相機開啟', 'live');
  setPill('skeleton', '載入模型', 'pending');
  refreshCameras();

  try {
    initializeTracking(session);
  } catch (error) {
    handleTrackingError('initialize', error);
  }
}

repReset.addEventListener('click', () => {
  repetitions.reset();
  showRepetitions();
});
toggle.addEventListener('click', () => {
  if (active) stopCamera();
  else startCamera(source.value);
});
source.addEventListener('change', () => {
  if (active) startCamera(source.value);
});
media?.addEventListener?.('devicechange', refreshCameras);
window.addEventListener('pagehide', stopCamera);
refreshCameras();
