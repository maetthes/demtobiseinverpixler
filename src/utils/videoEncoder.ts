import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { getEasedProgress, type EasingType } from './easing';

export interface TextOverlaySettings {
  text: string;
  fontSize: number;
  color: string;
  bgColor: string;
  bgOpacity: number; // 0-100
  opacity: number; // 0-100
  fadeTime: number; // percentage (0-100) where it starts fading out, or -1 to stay forever
}

export interface RenderSettings {
  imageFile?: File;
  image: HTMLImageElement;
  duration: number; // in seconds
  fps: number;
  width: number;
  height: number;
  startPixelSize: number;
  endPixelSize: number;
  easing: EasingType;
  textOverlay?: TextOverlaySettings;
  showProgressBar: boolean;
}

export type ProgressCallback = (progress: number, phase: 'encoding' | 'finalizing' | 'success', details?: string) => void;

/**
 * Checks if a H.264 video encoding profile is supported by the browser's WebCodecs API.
 * Returns the supported config or null if not supported.
 */
async function selectSupportedCodec(width: number, height: number, bitrate: number, fps: number): Promise<{ config: VideoEncoderConfig, isAvc: boolean }> {
  // Common profiles supported by browsers
  const codecs = [
    { codec: 'avc1.4d002a', isAvc: true }, // H.264 Main Profile, Level 4.2
    { codec: 'avc1.42e01f', isAvc: true }, // H.264 Baseline Profile, Level 3.1
    { codec: 'avc1.4d001f', isAvc: true }, // H.264 Main Profile, Level 3.1
    { codec: 'avc1.640028', isAvc: true }, // H.264 High Profile, Level 4.0
    { codec: 'vp09.00.10.08', isAvc: false } // VP9 Profile 0, Level 1.0, 8-bit (Fallback for Firefox)
  ];

  for (const { codec, isAvc } of codecs) {
    try {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration: "prefer-software"
      };
      
      if (isAvc) {
        config.avc = { format: 'avc' };
      }
      
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported && support.config) {
        return { config: support.config, isAvc };
      }
    } catch (e) {
      // Ignore and try next codec
    }
  }

  throw new Error("VideoEncoder config is not supported in this browser.");
}

const MICROSECONDS_PER_SECOND = 1_000_000;

function timestampForFrame(frameIndex: number, fps: number): number {
  return Math.round((frameIndex * MICROSECONDS_PER_SECOND) / fps);
}

function durationForFrame(frameIndex: number, fps: number): number {
  return timestampForFrame(frameIndex + 1, fps) - timestampForFrame(frameIndex, fps);
}

/**
 * Renders the canvas frame with pixelation, text overlays, and progress bar
 */
export function renderFrameToContext(
  ctx: CanvasRenderingContext2D,
  settings: RenderSettings,
  frameIndex: number,
  totalFrames: number,
  canvasWidth: number,
  canvasHeight: number
) {
  const { image, startPixelSize, endPixelSize, easing, textOverlay, showProgressBar } = settings;

  // 1. Calculate eased block size
  // t is linear progress from 0 to 1
  const t = totalFrames > 1 ? frameIndex / (totalFrames - 1) : 1;
  const eased = getEasedProgress(t, easing);
  
  // Calculate block size
  const blockSize = Math.max(1, Math.round(startPixelSize * (1 - eased) + endPixelSize * eased));

  // 2. Render pixelated image
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (blockSize > 1) {
    // To pixelate, we scale down the image onto a temporary small size, then upscale it back
    // using nearest-neighbor scaling (imageSmoothingEnabled = false)
    const smallW = Math.max(1, Math.round(canvasWidth / blockSize));
    const smallH = Math.max(1, Math.round(canvasHeight / blockSize));

    // Draw small
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = smallW;
    tempCanvas.height = smallH;
    const tempCtx = tempCanvas.getContext('2d');
    
    if (tempCtx) {
      tempCtx.drawImage(image, 0, 0, smallW, smallH);
      // Scale back up to fill the target size
      ctx.drawImage(tempCanvas, 0, 0, smallW, smallH, 0, 0, canvasWidth, canvasHeight);
    } else {
      // Fallback
      ctx.drawImage(image, 0, 0, canvasWidth, canvasHeight);
    }
  } else {
    // Draw in full resolution
    ctx.drawImage(image, 0, 0, canvasWidth, canvasHeight);
  }
  ctx.restore();

  // 3. Render Quiz Text Overlay
  if (textOverlay && textOverlay.text.trim()) {
    const progressPercent = (frameIndex / totalFrames) * 100;
    let alpha = textOverlay.opacity / 100;

    // Fade out logic
    if (textOverlay.fadeTime !== -1 && progressPercent >= textOverlay.fadeTime) {
      const fadeRange = 100 - textOverlay.fadeTime;
      if (fadeRange > 0) {
        const fadeProgress = (progressPercent - textOverlay.fadeTime) / fadeRange;
        alpha = Math.max(0, (1 - fadeProgress) * (textOverlay.opacity / 100));
      } else {
        alpha = 0;
      }
    }

    if (alpha > 0) {
      ctx.save();
      ctx.globalAlpha = alpha;

      // Draw background stripe/overlay
      if (textOverlay.bgOpacity > 0) {
        ctx.fillStyle = textOverlay.bgColor;
        // Background stripe has its own relative opacity combined with global fade alpha
        ctx.globalAlpha = alpha * (textOverlay.bgOpacity / 100);
        const padding = textOverlay.fontSize * 0.8;
        const stripeHeight = textOverlay.fontSize + padding * 2;
        ctx.fillRect(0, (canvasHeight - stripeHeight) / 2, canvasWidth, stripeHeight);
        
        ctx.globalAlpha = alpha; // Restore main fade alpha
      }

      // Draw text
      ctx.fillStyle = textOverlay.color;
      ctx.font = `bold ${textOverlay.fontSize}px Outfit, Inter, system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      // Shadow for readability
      ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 2;

      ctx.fillText(textOverlay.text, canvasWidth / 2, canvasHeight / 2);
      ctx.restore();
    }
  }

  // 4. Render Quiz Progress Bar (Timeline Indicator at the bottom)
  if (showProgressBar) {
    ctx.save();
    const barHeight = Math.max(4, Math.round(canvasHeight * 0.015)); // 1.5% of height
    const progressRatio = totalFrames > 1 ? frameIndex / (totalFrames - 1) : 1;

    // Background track (dark translucent)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.fillRect(0, canvasHeight - barHeight, canvasWidth, barHeight);

    // Neon Gradient fill (Cyan -> Indigo -> Pink)
    const gradient = ctx.createLinearGradient(0, 0, canvasWidth, 0);
    gradient.addColorStop(0, '#06b6d4'); // Neon Cyan
    gradient.addColorStop(0.5, '#6366f1'); // Indigo
    gradient.addColorStop(1, '#ec4899'); // Neon Pink

    ctx.fillStyle = gradient;
    ctx.fillRect(0, canvasHeight - barHeight, canvasWidth * progressRatio, barHeight);
    ctx.restore();
  }
}

async function generateDepixelVideoWebCodecs(
  settings: RenderSettings,
  onProgress: ProgressCallback
): Promise<{ blob: Blob, extension: string }> {
  const { duration, fps, width, height } = settings;
  const totalFrames = Math.max(1, duration * fps);

  // Setup WebCodecs requirements
  if (!window.VideoEncoder) {
    throw new Error('WebCodecs is not supported in this browser.');
  }

  onProgress(0, 'encoding', 'Initializing encoder...');

  // 1. Setup Canvas for drawing frames
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Failed to create canvas 2D context');
  }

  // 2. Probes and select supported codec profile
  const bitrate = Math.min(10_000_000, Math.max(1_500_000, Math.round(width * height * 3))); // Responsive bitrate
  const { config, isAvc } = await selectSupportedCodec(width, height, bitrate, fps);

  // 3. Configure MP4 Muxer
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: isAvc ? 'avc' : 'vp9',
      width,
      height
    },
    fastStart: 'in-memory'
  });

  let encoderError: Error | null = null;
  let hasDecoderConfig = false;
  let encodingFailed = false;
  let outputFrameIndex = 0;

  // 4. Create and configure VideoEncoder
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      if (metadata?.decoderConfig) {
        hasDecoderConfig = true;
        
        // Firefox WebCodecs workaround: Ensure colorSpace is present for VP9
        if (!isAvc && !metadata.decoderConfig.colorSpace) {
          (metadata.decoderConfig as any).colorSpace = {
            primaries: 'bt709',
            transfer: 'bt709',
            matrix: 'bt709',
            fullRange: false
          };
        }
      }

      if (!hasDecoderConfig) {
        encodingFailed = true;
        encoder.close();
        throw new Error("Browser MP4 failed: missing metadata.decoderConfig. Falling back to server-side MP4.");
      }

      const timestamp = Number.isFinite(chunk.timestamp)
        ? chunk.timestamp
        : timestampForFrame(outputFrameIndex, fps);

      const duration = typeof chunk.duration === "number" && Number.isFinite(chunk.duration) && chunk.duration >= 0
        ? chunk.duration
        : durationForFrame(outputFrameIndex, fps);

      if (!Number.isFinite(duration) || duration < 0) {
        throw new Error(`Invalid video chunk duration: ${duration}`);
      }

      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);

      muxer.addVideoChunkRaw(
        data,
        chunk.type,
        timestamp,
        duration,
        metadata as any
      );

      outputFrameIndex++;
    },
    error: (e) => {
      encodingFailed = true;
      console.error('VideoEncoder error:', e);
      encoderError = e instanceof Error ? e : new Error(String(e));
    }
  });

  encoder.configure(config);

  // 5. Generate and Encode Frames
  const keyFrameInterval = fps * 2; // Keyframe every 2 seconds

  for (let i = 0; i < totalFrames; i++) {
    // Check for encoder errors raised asynchronously
    if (encoderError || encodingFailed) {
      throw encoderError || new Error("Encoding failed mid-process.");
    }

    // Render frame to canvas
    renderFrameToContext(ctx, settings, i, totalFrames, width, height);

    // Create VideoFrame from Canvas
    const videoFrame = new VideoFrame(canvas, { 
      timestamp: timestampForFrame(i, fps),
      duration: durationForFrame(i, fps)
    });
    
    // Keyframe flag
    const isKeyFrame = i % keyFrameInterval === 0;

    // Encode frame
    encoder.encode(videoFrame, { keyFrame: isKeyFrame });
    videoFrame.close(); // Crucial to release hardware resources

    // Update progress
    const percent = Math.round((i / totalFrames) * 95); // leave 5% for finalizing
    onProgress(percent, 'encoding', `Encoding frame ${i + 1} of ${totalFrames}...`);

    // Yield control to main thread to prevent UI freezing and allow progress rendering
    await new Promise(resolve => requestAnimationFrame(resolve));
  }

  // 6. Flush and finalize
  onProgress(95, 'finalizing', 'Flushing encoder buffer...');
  await encoder.flush();
  
  if (encodingFailed || !hasDecoderConfig) {
    throw new Error("MP4 export aborted: missing decoderConfig from WebCodecs.");
  }

  onProgress(98, 'finalizing', 'Packaging MP4 container...');
  muxer.finalize();

  const { buffer } = muxer.target;
  const videoBlob = new Blob([buffer], { type: 'video/mp4' });

  onProgress(100, 'success', 'Video successfully generated!');
  return { blob: videoBlob, extension: 'mp4' };
}

async function createMp4OnServer(imageFile: File, options: RenderSettings, onProgress: ProgressCallback): Promise<Blob> {
  onProgress(10, 'encoding', 'Server fallback: Uploading image to server...');
  
  const formData = new FormData();
  formData.append("image", imageFile);
  formData.append("duration", String(options.duration));
  formData.append("fps", String(options.fps));
  formData.append("startPixelSize", String(options.startPixelSize));
  formData.append("endPixelSize", String(options.endPixelSize));
  formData.append("easing", options.easing);
  
  if (options.textOverlay) {
    formData.append("textOverlay", JSON.stringify(options.textOverlay));
  }

  const response = await fetch("/api/reveal-video/mp4", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Server failed to generate MP4. Status: ${response.status}. Body: ${body}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("video/mp4")) {
    const body = await response.text();
    throw new Error(`Server did not return MP4. Content-Type: ${contentType}. Body: ${body}`);
  }

  onProgress(90, 'finalizing', 'Server fallback: Receiving MP4 video...');
  const blob = await response.blob();

  onProgress(100, 'success', 'Video successfully generated on server!');
  return blob;
}

/**
 * Creates and exports a depixelation video based on the provided settings.
 * Returns a Blob containing the final MP4.
 */
export async function generateDepixelVideo(
  settings: RenderSettings,
  onProgress: ProgressCallback
): Promise<{ blob: Blob }> {
  try {
    const result = await generateDepixelVideoWebCodecs(settings, onProgress);
    if (result.blob.type === "video/mp4") {
      return result;
    }
    throw new Error("Browser MP4 export did not return video/mp4.");
  } catch (err: any) {
    console.warn("Browser MP4 failed, falling back to server-side MP4:", err);
    onProgress(0, 'encoding', 'WebCodecs failed, switching to server fallback mode...');
    
    if (!settings.imageFile) {
      throw new Error("Cannot fallback to server: missing original image file.");
    }
    
    const serverBlob = await createMp4OnServer(settings.imageFile, settings, onProgress);
    return { blob: serverBlob };
  }
}
