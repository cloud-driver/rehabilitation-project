import { PoseLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';

let detector;

async function initialize(modelAssetPath) {
  const files = {
    wasmLoaderPath: new URL(wasmLoaderPath, self.location.href).href,
    wasmBinaryPath: new URL(wasmBinaryPath, self.location.href).href,
  };
  const options = {
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.55,
    minPosePresenceConfidence: 0.55,
    minTrackingConfidence: 0.50,
  };
  const createDetector = (delegate) => PoseLandmarker.createFromOptions(files, {
    ...options,
    baseOptions: { modelAssetPath, delegate },
    canvas: new OffscreenCanvas(1, 1),
  });
  try {
    detector = await createDetector('GPU');
  } catch (error) {
    console.warn('GPU 無法初始化，改用 CPU 推論。', error);
    detector = await createDetector('CPU');
  }
}

self.onmessage = async ({ data }) => {
  if (data.type === 'initialize') {
    try {
      await initialize(data.modelAssetPath);
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'error', stage: 'initialize', message: String(error) });
    }
    return;
  }

  const { frame, timestamp } = data;
  try {
    const result = detector.detectForVideo(frame, timestamp);
    self.postMessage({
      type: 'pose',
      image: result.landmarks[0],
      world: result.worldLandmarks[0],
      timestamp,
    });
  } catch (error) {
    self.postMessage({ type: 'error', stage: 'frame', message: String(error) });
  } finally {
    frame.close();
  }
};
