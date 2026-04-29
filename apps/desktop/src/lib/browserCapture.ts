export interface BrowserCaptureResult {
  audio: Blob;
  audioBytes: number;
  durationMs: number;
  mimeType: string | null;
  sampleRateHz: number | null;
  speechDetected: boolean;
}

export interface BrowserCaptureSession {
  stop: () => Promise<BrowserCaptureResult>;
  cancel: () => Promise<void>;
}

interface BrowserCaptureOptions {
  deviceId: string | null;
  speechThreshold?: number;
  onAudioLevel?: (level: number) => void;
  onSpeechDetected?: () => void;
}

function pickMimeType() {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? "";
}

function cleanupStream(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop());
}

export async function startBrowserCapture(
  options: BrowserCaptureOptions,
): Promise<BrowserCaptureSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Browser microphone capture is unavailable in this runtime.");
  }

  if (typeof MediaRecorder === "undefined") {
    throw new Error("MediaRecorder is unavailable in this runtime.");
  }

  const audioConstraints: MediaTrackConstraints =
    options.deviceId && options.deviceId !== "default"
      ? {
          deviceId: { exact: options.deviceId },
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      : {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        };

  const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
  const mimeType = pickMimeType();
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  const analyser = audioContext.createAnalyser();
  const samples = new Float32Array(analyser.fftSize);
  const chunks: BlobPart[] = [];
  const startedAt = performance.now();
  const sampleRateHz = audioContext.sampleRate;
  const speechThreshold = options.speechThreshold ?? 0.028;
  let rafId = 0;
  let speechDetected = false;
  let disposed = false;

  source.connect(analyser);
  analyser.fftSize = 2048;

  const watchLevels = () => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;

    for (const sample of samples) {
      sum += sample * sample;
    }

    const rms = Math.sqrt(sum / samples.length);
    const level = Math.max(0, Math.min(1, rms * 14));

    options.onAudioLevel?.(level);

    if (!speechDetected && rms >= speechThreshold) {
      speechDetected = true;
      options.onSpeechDetected?.();
    }

    rafId = window.requestAnimationFrame(watchLevels);
  };

  const dispose = async () => {
    if (disposed) {
      return;
    }

    disposed = true;
    window.cancelAnimationFrame(rafId);
    source.disconnect();
    analyser.disconnect();
    cleanupStream(stream);
    await audioContext.close().catch(() => undefined);
  };

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  });

  await audioContext.resume().catch(() => undefined);
  watchLevels();
  recorder.start(250);

  return {
    stop: async () =>
      new Promise<BrowserCaptureResult>((resolve, reject) => {
        recorder.addEventListener(
          "stop",
          async () => {
            const durationMs = Math.round(performance.now() - startedAt);
            const resolvedMimeType = recorder.mimeType || mimeType || "audio/webm";
            const audio = new Blob(chunks, { type: resolvedMimeType });

            await dispose();

            resolve({
              audio,
              audioBytes: audio.size,
              durationMs,
              mimeType: resolvedMimeType,
              sampleRateHz,
              speechDetected,
            });
          },
          { once: true },
        );

        recorder.addEventListener(
          "error",
          async () => {
            await dispose();
            reject(new Error("MediaRecorder failed."));
          },
          { once: true },
        );

        if (recorder.state === "inactive") {
          void dispose().then(() => {
            reject(new Error("Microphone capture stopped before any audio was recorded."));
          });
          return;
        }

        recorder.stop();
      }),
    cancel: async () => {
      if (recorder.state !== "inactive") {
        recorder.stop();
      }

      await dispose();
    },
  };
}
