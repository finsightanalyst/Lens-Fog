import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Camera,
  CameraOff,
  Columns2,
  Download,
  Flashlight,
  FlashlightOff,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  ScanEye,
  SunMedium,
  Upload,
  Video,
} from 'lucide-react';
import { FogParams, OwnerSignature, SourceKind, ViewMode } from '../types/fogLense';
import { WebGLFogProcessor } from '../engine/webglProcessor';

type OrientationLockCapable = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
};

type CapacitorWindow = Window & {
  Capacitor?: {
    Plugins?: {
      ScreenOrientation?: {
        lock?: (options: { orientation: 'landscape' }) => Promise<void>;
        unlock?: () => Promise<void>;
      };
    };
  };
};

function lockLandscapeOrientation(): void {
  if (typeof window === 'undefined') return;
  try {
    const capPlugin = (window as CapacitorWindow).Capacitor?.Plugins?.ScreenOrientation;
    if (capPlugin && typeof capPlugin.lock === 'function') {
      capPlugin.lock({ orientation: 'landscape' }).catch(() => {});
    }
  } catch {
    // Ignore native plugin errors
  }
  try {
    const orientation = window.screen?.orientation as OrientationLockCapable | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      orientation.lock('landscape').catch(() => {});
    }
  } catch {
    // Ignore unsupported browser errors
  }
}

function unlockOrientation(): void {
  if (typeof window === 'undefined') return;
  try {
    const capPlugin = (window as CapacitorWindow).Capacitor?.Plugins?.ScreenOrientation;
    if (capPlugin && typeof capPlugin.unlock === 'function') {
      capPlugin.unlock().catch(() => {});
    }
  } catch {
    // Ignore native plugin errors
  }
  try {
    const orientation = window.screen?.orientation as OrientationLockCapable | undefined;
    if (orientation && typeof orientation.unlock === 'function') {
      orientation.unlock();
    }
  } catch {
    // Ignore unsupported browser errors
  }
}

export interface ViewportStageHandle {
  enterFullscreen: (lockLandscape?: boolean) => void;
  exitFullscreen: () => void;
}

interface ViewportStageProps {
  sourceKind: SourceKind;
  demoImageSrc: string;
  uploadedUrl: string | null;
  params: FogParams;
  presetLabel: string;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  comparePos: number;
  onComparePosChange: (pos: number) => void;
  lensPos: { x: number; y: number };
  onLensPosChange: (pos: { x: number; y: number }) => void;
  lensRadius: number;
  onLensRadiusChange: (r: number) => void;
  cameraStream: MediaStream | null;
  cameraFacing: 'environment' | 'user';
  cameraError: string | null;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onFlipCamera: () => void;
  onTriggerUpload: () => void;
  signature: OwnerSignature;
  onSnapshotSaved: (msg: string) => void;
}

export const ViewportStage = forwardRef<ViewportStageHandle, ViewportStageProps>(({
  sourceKind,
  demoImageSrc,
  uploadedUrl,
  params,
  presetLabel,
  viewMode,
  onViewModeChange,
  comparePos,
  onComparePosChange,
  lensPos,
  onLensPosChange,
  lensRadius,
  onLensRadiusChange,
  cameraStream,
  cameraFacing,
  cameraError,
  onStartCamera,
  onStopCamera,
  onFlipCamera,
  onTriggerUpload,
  signature,
  onSnapshotSaved,
}, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const processorRef = useRef<WebGLFogProcessor | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isOverlayFullscreen, setIsOverlayFullscreen] = useState(false);
  const isFullscreen = isNativeFullscreen || isOverlayFullscreen;
  const wasNativeFullscreenRef = useRef(false);
  const lastCanvasSizeRef = useRef('');
  const [isVideoPaused, setIsVideoPaused] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [canvasRect, setCanvasRect] = useState({ width: 0, height: 0, left: 0, top: 0 });
  const [isPortraitViewport, setIsPortraitViewport] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(orientation: portrait)').matches
      : false
  );
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsTimerRef = useRef<number | null>(null);
  const isLiveMediaRef = useRef(false);
  isLiveMediaRef.current = sourceKind === 'camera' || sourceKind === 'video';
  const isFullscreenRef = useRef(false);
  isFullscreenRef.current = isFullscreen;
  const cameraErrorRef = useRef<string | null>(null);
  cameraErrorRef.current = cameraError;
  const webglErrorRef = useRef<string | null>(null);
  webglErrorRef.current = webglError;

  const clearControlsTimer = useCallback(() => {
    if (controlsTimerRef.current !== null) {
      window.clearTimeout(controlsTimerRef.current);
      controlsTimerRef.current = null;
    }
  }, []);

  const scheduleControlsHide = useCallback(() => {
    clearControlsTimer();
    if ((!isLiveMediaRef.current && !isFullscreenRef.current) || cameraErrorRef.current || webglErrorRef.current) {
      return;
    }
    controlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3200);
  }, [clearControlsTimer]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleControlsHide();
  }, [scheduleControlsHide]);

  // Refs for latest values inside RAF loop
  const paramsRef = useRef(params);
  const viewModeRef = useRef(viewMode);
  const comparePosRef = useRef(comparePos);
  const lensPosRef = useRef(lensPos);
  const lensRadiusRef = useRef(lensRadius);
  const sourceKindRef = useRef(sourceKind);
  const facingRef = useRef(cameraFacing);

  paramsRef.current = params;
  viewModeRef.current = viewMode;
  comparePosRef.current = comparePos;
  lensPosRef.current = lensPos;
  lensRadiusRef.current = lensRadius;
  sourceKindRef.current = sourceKind;
  facingRef.current = cameraFacing;

  // Initialize WebGL processor
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const processor = new WebGLFogProcessor(canvas);
      processorRef.current = processor;
      setWebglError(null);
      return () => {
        processor.dispose();
        processorRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize WebGL.');
    }
  }, []);

  // Compute exact rendered image rect inside object-contain canvas box
  const getContentRect = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const cr = canvas.getBoundingClientRect();
    if (cr.width <= 0 || cr.height <= 0) return null;
    const canvasAspect = canvas.width > 0 && canvas.height > 0 ? canvas.width / canvas.height : 0;
    const boxAspect = cr.width / cr.height;
    let width = cr.width;
    let height = cr.height;
    let left = cr.left;
    let top = cr.top;
    if (canvasAspect > 0 && Math.abs(canvasAspect - boxAspect) > 0.002) {
      if (canvasAspect > boxAspect) {
        height = cr.width / canvasAspect;
        top = cr.top + (cr.height - height) / 2;
      } else {
        width = cr.height * canvasAspect;
        left = cr.left + (cr.width - width) / 2;
      }
    }
    return { width, height, left, top };
  }, []);

  // Measure rendered canvas box so DOM optical lens ring aligns sub-pixel with WebGL shader
  const measureCanvas = useCallback(() => {
    const stage = stageRef.current;
    const content = getContentRect();
    if (!stage || !content) return;
    const sr = stage.getBoundingClientRect();
    setCanvasRect({
      width: content.width,
      height: content.height,
      left: content.left - sr.left,
      top: content.top - sr.top,
    });
  }, [getContentRect]);

  useEffect(() => {
    measureCanvas();
    const raf = requestAnimationFrame(measureCanvas);
    const observer = new ResizeObserver(measureCanvas);
    if (stageRef.current) observer.observe(stageRef.current);
    const onOrientationChange = () => {
      requestAnimationFrame(measureCanvas);
      window.setTimeout(measureCanvas, 160);
    };
    window.addEventListener('resize', measureCanvas);
    window.addEventListener('orientationchange', onOrientationChange);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('resize', measureCanvas);
      window.removeEventListener('orientationchange', onOrientationChange);
    };
  }, [measureCanvas, imageReady, sourceKind, isFullscreen]);

  // Load image source (demo or uploaded image)
  useEffect(() => {
    if (sourceKind !== 'demo' && sourceKind !== 'image') return;
    const url = sourceKind === 'demo' ? demoImageSrc : uploadedUrl;
    if (!url) return;

    setImageReady(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      imageRef.current = img;
      setImageReady(true);
      requestAnimationFrame(measureCanvas);
    };
    img.onerror = () => {
      setImageReady(false);
    };
    img.src = url;
  }, [sourceKind, demoImageSrc, uploadedUrl, measureCanvas]);

  // Bind live camera stream or uploaded video URL
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (sourceKind === 'camera' && cameraStream) {
      video.src = '';
      video.srcObject = cameraStream;
      video.muted = true;
      video.playsInline = true;
      video.loop = false;
      video.play().catch(() => {});
      setIsVideoPaused(false);

      const track = cameraStream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === 'function') {
        try {
          const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        } catch {
          setTorchSupported(false);
        }
      } else {
        setTorchSupported(false);
      }
      setTorchOn(false);
      return;
    }

    if (sourceKind === 'video' && uploadedUrl) {
      video.srcObject = null;
      video.src = uploadedUrl;
      video.muted = true;
      video.playsInline = true;
      video.loop = true;
      video.play().catch(() => {});
      setIsVideoPaused(false);
      setTorchSupported(false);
      setTorchOn(false);
      return;
    }

    video.srcObject = null;
    video.removeAttribute('src');
    setTorchSupported(false);
    setTorchOn(false);
  }, [sourceKind, cameraStream, uploadedUrl]);

  // Real-time render loop
  const drawFrame = useCallback(() => {
    const processor = processorRef.current;
    if (!processor) return;

    const kind = sourceKindRef.current;
    const opts = {
      viewMode: viewModeRef.current,
      comparePos: comparePosRef.current,
      lensPos: lensPosRef.current,
      lensRadius: lensRadiusRef.current,
      mirrorX: kind === 'camera' && facingRef.current === 'user',
    };

    if (kind === 'camera' || kind === 'video') {
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        processor.render(video, video.videoWidth, video.videoHeight, paramsRef.current, opts);
      }
    } else if (imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0) {
      processor.render(
        imageRef.current,
        imageRef.current.naturalWidth,
        imageRef.current.naturalHeight,
        paramsRef.current,
        opts
      );
    }

    const canvas = canvasRef.current;
    if (canvas) {
      const sizeKey = `${canvas.width}x${canvas.height}`;
      if (sizeKey !== lastCanvasSizeRef.current) {
        lastCanvasSizeRef.current = sizeKey;
        requestAnimationFrame(measureCanvas);
      }
    }
  }, [measureCanvas]);

  useEffect(() => {
    let rafId = 0;
    let active = true;

    const loop = () => {
      if (!active) return;
      drawFrame();
      if (sourceKind === 'camera' || sourceKind === 'video') {
        rafId = requestAnimationFrame(loop);
      }
    };

    if (sourceKind === 'camera' || sourceKind === 'video') {
      rafId = requestAnimationFrame(loop);
    } else if (imageReady) {
      drawFrame();
    }

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    sourceKind,
    imageReady,
    params,
    viewMode,
    comparePos,
    lensPos,
    lensRadius,
    cameraFacing,
    drawFrame,
  ]);

  // Hybrid fullscreen: native Fullscreen API + seamless viewport-filling fallback
  const enterFullscreen = useCallback((lockLandscape = false) => {
    const shouldLock = lockLandscape || sourceKindRef.current === 'camera';
    setIsOverlayFullscreen(true);
    if (shouldLock) {
      lockLandscapeOrientation();
    }
    const el = containerRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    }) | null;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        if (typeof el.requestFullscreen === 'function') {
          const maybePromise = el.requestFullscreen();
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise
              .then(() => {
                if (shouldLock) lockLandscapeOrientation();
              })
              .catch(() => {
                // Keep seamless in-app overlay fullscreen when browser/frame blocks native API
              });
          }
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          el.webkitRequestFullscreen();
          if (shouldLock) lockLandscapeOrientation();
        }
      }
    } catch {
      // Keep seamless in-app overlay fullscreen
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsOverlayFullscreen(false);
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      } else if (typeof doc.webkitExitFullscreen === 'function' && document.fullscreenElement) {
        doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore exit errors
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      enterFullscreen,
      exitFullscreen,
    }),
    [enterFullscreen, exitFullscreen]
  );

  // Listen to native fullscreen changes (exiting via Esc/browser rolls back cleanly without stopping camera)
  useEffect(() => {
    const onFsChange = () => {
      const nativeNow = Boolean(document.fullscreenElement);
      setIsNativeFullscreen(nativeNow);
      if (nativeNow && sourceKindRef.current === 'camera') {
        lockLandscapeOrientation();
      }
      if (wasNativeFullscreenRef.current && !nativeNow) {
        setIsOverlayFullscreen(false);
      }
      wasNativeFullscreenRef.current = nativeNow;
      requestAnimationFrame(measureCanvas);
      window.setTimeout(measureCanvas, 120);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [measureCanvas]);

  // Keep live camera mode locked strictly to landscape; unlock when leaving camera mode
  useEffect(() => {
    if (sourceKind === 'camera') {
      lockLandscapeOrientation();
    } else {
      unlockOrientation();
    }
    return () => {
      if (sourceKind === 'camera') {
        unlockOrientation();
      }
    };
  }, [sourceKind]);

  // Track device portrait vs landscape so browsers without orientation lock show a subtle rotate hint
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(orientation: portrait)');
    const updateOrientation = () => {
      setIsPortraitViewport(mq.matches);
    };
    updateOrientation();
    mq.addEventListener('change', updateOrientation);
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      mq.removeEventListener('change', updateOrientation);
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  // Allow Escape key to roll back overlay fullscreen without stopping the camera
  useEffect(() => {
    if (!isOverlayFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOverlayFullscreen, exitFullscreen]);

  // Sync YouTube-style auto-hide lifecycle whenever mode/fullscreen/error changes
  useEffect(() => {
    if (cameraError || webglError || (!isFullscreen && sourceKind !== 'camera' && sourceKind !== 'video')) {
      clearControlsTimer();
      setControlsVisible(true);
      return;
    }
    revealControls();
    return clearControlsTimer;
  }, [isFullscreen, sourceKind, cameraError, webglError, clearControlsTimer, revealControls]);

  // Release wake lock / recording / controls timer on unmount
  useEffect(() => {
    return () => {
      clearControlsTimer();
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [clearControlsTimer]);

  // Pointer coordinate mapping to normalized canvas UV (0..1 top-left origin)
  const getNormalizedPoint = useCallback(
    (clientX: number, clientY: number) => {
      const rect = getContentRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width)),
        y: Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height)),
      };
    },
    [getContentRect]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode === 'full') {
      if (isFullscreen || isLiveMediaRef.current) {
        if (controlsVisible) {
          clearControlsTimer();
          setControlsVisible(false);
        } else {
          revealControls();
        }
      }
      return;
    }
    revealControls();
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    if (viewMode === 'split') {
      onComparePosChange(Math.max(0.04, Math.min(0.96, pt.x)));
    } else if (viewMode === 'lens') {
      onLensPosChange(pt);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && !isDragging) {
      revealControls();
    }
    if (!isDragging || viewMode === 'full') return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    if (viewMode === 'split') {
      onComparePosChange(Math.max(0.04, Math.min(0.96, pt.x)));
    } else if (viewMode === 'lens') {
      onLensPosChange(pt);
    }
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    if (isFullscreen || isLiveMediaRef.current) {
      scheduleControlsHide();
    }
  };

  // Scroll wheel smoothly resizes the draggable inspection lens
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (viewMode !== 'lens') return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.02 : -0.02;
    onLensRadiusChange(Math.max(0.12, Math.min(0.42, Number((lensRadius + delta).toFixed(2)))));
  };

  const handleToggleFullscreen = () => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  };

  const handleToggleTorch = async () => {
    const track = cameraStream?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleToggleWakeLock = async () => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
    };
    if (!nav.wakeLock) {
      onSnapshotSaved('Keep-awake is not supported in this browser.');
      return;
    }
    try {
      if (wakeLockActive && wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        setWakeLockActive(false);
      } else {
        const sentinel = await nav.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        sentinel.addEventListener('release', () => setWakeLockActive(false));
        setWakeLockActive(true);
        onSnapshotSaved('Screen will stay awake while viewing.');
      }
    } catch {
      onSnapshotSaved('Unable to lock screen awake.');
    }
  };

  const handleCaptureSnapshot = () => {
    const processor = processorRef.current;
    if (!processor) return;
    try {
      const dataUrl = processor.captureSnapshotDataUrl(
        signature,
        presetLabel,
        viewMode,
        comparePos,
        lensPos,
        lensRadius
      );
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.download = `fog-lense-${stamp}.png`;
      link.href = dataUrl;
      link.click();
      onSnapshotSaved('Snapshot saved as PNG.');
    } catch {
      onSnapshotSaved('Snapshot export failed.');
    }
  };

  const handleToggleRecording = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (typeof MediaRecorder === 'undefined' || !('captureStream' in canvas)) {
      onSnapshotSaved('Video recording is not supported in this browser.');
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        link.download = `fog-lense-clip-${stamp}.webm`;
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        onSnapshotSaved('Video clip saved.');
      };
      recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
    } catch {
      onSnapshotSaved('Could not start video recording.');
    }
  };

  const handleToggleVideoPlay = () => {
    const video = videoRef.current;
    if (!video || sourceKind !== 'video') return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsVideoPaused(false);
    } else {
      video.pause();
      setIsVideoPaused(true);
    }
  };

  const isLiveMedia = sourceKind === 'camera' || sourceKind === 'video';

  // Exact pixel geometry of draggable lens overlay ring matching WebGL shader circle
  const lensDiameterPx =
    canvasRect.width > 0 && canvasRect.height > 0
      ? lensRadius * 2 * Math.min(canvasRect.width, canvasRect.height)
      : 0;
  const lensLeftPx = canvasRect.left + lensPos.x * canvasRect.width;
  const lensTopPx = canvasRect.top + lensPos.y * canvasRect.height;

  const overlayChromeVisible =
    controlsVisible || Boolean(cameraError) || Boolean(webglError) || (!isFullscreen && !isLiveMedia);

  return (
    <div
      ref={containerRef}
      className={
        isFullscreen
          ? 'dark fixed inset-0 z-50 w-screen h-[100dvh] flex flex-col bg-[#06080B] overflow-hidden select-none'
          : 'relative w-full lg:flex-1 lg:flex lg:flex-col overflow-hidden rounded-2xl bg-slate-900 dark:bg-[#0C0F14] border border-slate-200 dark:border-white/8 shadow-sm dark:shadow-none select-none'
      }
    >
      {/* Hidden source video for live camera / uploaded clip */}
      <video ref={videoRef} className="hidden" muted playsInline />

      {/* Optical viewfinder stage */}
      <div
        ref={stageRef}
        className={`relative w-full ${
          isFullscreen
            ? 'h-full w-full'
            : sourceKind === 'camera'
              ? 'aspect-[16/9] lg:flex-1'
              : 'aspect-[16/10] sm:aspect-[16/9] lg:flex-1'
        } bg-[#06080B] flex items-center justify-center overflow-hidden ${
          viewMode === 'split'
            ? 'cursor-ew-resize touch-none'
            : viewMode === 'lens'
              ? isDragging
                ? 'cursor-grabbing touch-none'
                : 'cursor-grab touch-none'
              : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full object-contain block"
          aria-label="Fog Lense real-time processed viewport"
        />

        {/* Subtle non-blocking error states */}
        {webglError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090B0E]/95 p-6 text-center">
            <p className="text-base font-semibold text-white">WebGL Unavailable</p>
            <p className="mt-2 max-w-md text-sm text-slate-400">
              {webglError} Open Fog Lense in a modern GPU-accelerated desktop or mobile browser.
            </p>
          </div>
        )}

        {sourceKind === 'camera' && cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090B0E]/92 p-6 text-center">
            <CameraOff className="h-9 w-9 text-amber-500 mb-3" />
            <p className="text-base font-semibold text-white">Camera Access Blocked</p>
            <p className="mt-2 max-w-sm text-sm text-slate-300 leading-relaxed">{cameraError}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onStartCamera}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 text-[#090B0E] text-sm font-semibold hover:bg-amber-400 transition-colors cursor-pointer"
              >
                Retry Camera
              </button>
              <button
                type="button"
                onClick={onTriggerUpload}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 text-white text-sm font-medium hover:bg-white/15 transition-colors cursor-pointer"
              >
                Upload Photo or Video
              </button>
            </div>
          </div>
        )}

        {/* Draggable circular optical inspection lens ring */}
        {viewMode === 'lens' && !webglError && lensDiameterPx > 0 && (
          <>
            <div
              role="slider"
              aria-label="Draggable optical inspection lens"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(lensPos.x * 100)}
              tabIndex={0}
              onKeyDown={(e) => {
                const step = 0.04;
                if (e.key === 'ArrowLeft')
                  onLensPosChange({ ...lensPos, x: Math.max(0.05, lensPos.x - step) });
                if (e.key === 'ArrowRight')
                  onLensPosChange({ ...lensPos, x: Math.min(0.95, lensPos.x + step) });
                if (e.key === 'ArrowUp')
                  onLensPosChange({ ...lensPos, y: Math.max(0.05, lensPos.y - step) });
                if (e.key === 'ArrowDown')
                  onLensPosChange({ ...lensPos, y: Math.min(0.95, lensPos.y + step) });
              }}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-400 shadow-[0_0_0_1px_rgba(0,0,0,0.55),0_12px_36px_rgba(0,0,0,0.45)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
              style={{
                width: `${lensDiameterPx}px`,
                height: `${lensDiameterPx}px`,
                left: `${lensLeftPx}px`,
                top: `${lensTopPx}px`,
              }}
            >
              {/* Subtle optical hairline reticle ticks at cardinal points */}
              <span className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-px h-3 bg-amber-300/90" />
              <span className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-px h-3 bg-amber-300/90" />
              <span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 h-px w-3 bg-amber-300/90" />
              <span className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 h-px w-3 bg-amber-300/90" />

              {/* Quiet floating lens label anchored neatly below rim */}
              <span className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-md bg-black/75 backdrop-blur-sm text-[11px] font-medium text-amber-300 whitespace-nowrap shadow">
                {presetLabel} · Drag lens
              </span>
            </div>

            <div
              className={`pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-md bg-gradient-to-b from-black/70 to-black/45 backdrop-blur-sm transition-opacity duration-300 ${
                overlayChromeVisible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <span className="text-xs font-medium tracking-wide text-white/95">
                Original outside
              </span>
            </div>
          </>
        )}

        {/* Split-screen compare divider & scrim labels */}
        {viewMode === 'split' && !webglError && (
          <>
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-400/90 shadow-[0_0_8px_rgba(245,158,11,0.55)]"
              style={{ left: `${comparePos * 100}%` }}
            >
              <div
                role="slider"
                aria-label="Comparison split position"
                aria-valuemin={4}
                aria-valuemax={96}
                aria-valuenow={Math.round(comparePos * 100)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft')
                    onComparePosChange(Math.max(0.04, comparePos - 0.04));
                  if (e.key === 'ArrowRight')
                    onComparePosChange(Math.min(0.96, comparePos + 0.04));
                }}
                className="pointer-events-auto absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-[#090B0E]/85 border border-amber-400 text-amber-400 flex items-center justify-center backdrop-blur-md shadow-lg cursor-ew-resize focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Columns2 className="h-4 w-4" />
              </div>
            </div>

            <div
              className={`pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-md bg-gradient-to-b from-black/70 to-black/45 backdrop-blur-sm transition-opacity duration-300 ${
                overlayChromeVisible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <span className="text-xs font-medium tracking-wide text-white/95">Original</span>
            </div>
            <div
              className={`pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-md bg-gradient-to-b from-black/70 to-black/45 backdrop-blur-sm transition-opacity duration-300 ${
                overlayChromeVisible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <span className="text-xs font-medium tracking-wide text-amber-300">
                {presetLabel}
              </span>
            </div>
          </>
        )}

        {/* Active recording indicator (always visible while recording, clear of bottom controls) */}
        {isRecording && (
          <div
            className={`pointer-events-none absolute right-3 z-20 flex items-center gap-2 rounded-md bg-black/75 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-sm ${
              viewMode === 'split' ? 'top-12' : 'top-3'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
            Recording
          </div>
        )}

        {/* Landscape hint for mobile browsers that ignore programmatic orientation lock */}
        {sourceKind === 'camera' && !cameraError && isPortraitViewport && (
          <div
            className={`pointer-events-none absolute right-3 z-20 flex items-center gap-1.5 rounded-lg bg-black/75 border border-amber-400/40 px-2.5 py-1.5 text-xs font-medium text-amber-300 backdrop-blur-sm shadow-lg transition-all duration-300 ${
              isFullscreen && overlayChromeVisible ? 'bottom-[74px]' : 'bottom-3'
            }`}
          >
            <RotateCw className="h-3.5 w-3.5 shrink-0" />
            <span>Rotate to landscape</span>
          </div>
        )}

        {/* YouTube-style bottom-left fullscreen button in non-fullscreen mode (auto-hides on live media) */}
        {!isFullscreen && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              handleToggleFullscreen();
            }}
            className={`absolute bottom-3 left-3 z-20 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-black/60 hover:bg-black/80 text-white border border-white/15 backdrop-blur-sm shadow-lg transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 cursor-pointer ${
              overlayChromeVisible
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-1 pointer-events-none'
            }`}
            title="Enter fullscreen"
            aria-label="Enter fullscreen"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Neat single-row Viewport Controls: YouTube-style auto-hiding overlay in fullscreen, clean strip below in normal mode */}
      <div
        onPointerDown={() => {
          if (isFullscreen || isLiveMedia) revealControls();
        }}
        onPointerMove={() => {
          if (isFullscreen || isLiveMedia) revealControls();
        }}
        className={
          isFullscreen
            ? `absolute inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-t from-black/88 via-black/52 to-transparent pt-10 pb-safe pl-safe pr-safe px-3 overflow-x-auto no-scrollbar transition-all duration-300 ${
                overlayChromeVisible
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-2 pointer-events-none'
              }`
            : 'flex items-center justify-between gap-2 px-2.5 sm:px-3 py-2 border-t bg-white dark:bg-[#10141A] border-slate-200 dark:border-white/8 overflow-x-auto no-scrollbar'
        }
      >
        <div className="flex items-center gap-1.5 shrink-0">
          {isFullscreen && (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-black/55 hover:bg-black/75 text-white border border-white/15 backdrop-blur-sm transition-colors shrink-0 cursor-pointer"
              title="Exit fullscreen"
              aria-label="Exit fullscreen"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
          )}
          {sourceKind === 'camera' ? (
            <>
              <button
                type="button"
                onClick={onStopCamera}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 dark:bg-white/12 dark:text-white dark:hover:bg-white/20 px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CameraOff className="h-4 w-4" />
                Stop Camera
              </button>
              <button
                type="button"
                onClick={onFlipCamera}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Switch camera"
                aria-label="Switch camera"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
              {torchSupported && (
                <button
                  type="button"
                  onClick={handleToggleTorch}
                  className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    torchOn
                      ? 'bg-amber-500 text-[#090B0E]'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                  }`}
                  title="Toggle flashlight"
                  aria-label="Toggle flashlight"
                >
                  {torchOn ? (
                    <Flashlight className="h-4 w-4" />
                  ) : (
                    <FlashlightOff className="h-4 w-4" />
                  )}
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onStartCamera}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 text-xs font-semibold text-[#090B0E] hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              Live Camera
            </button>
          )}

          <button
            type="button"
            onClick={onTriggerUpload}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            Upload
          </button>

          {sourceKind === 'video' && (
            <button
              type="button"
              onClick={handleToggleVideoPlay}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={isVideoPaused ? 'Play video' : 'Pause video'}
            >
              {isVideoPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
          )}

          {/* Segmented View Mode switcher: Lens | Split | Full */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200/80 dark:border-white/8 shrink-0">
            <button
              type="button"
              onClick={() => onViewModeChange('lens')}
              className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'lens'
                  ? 'bg-amber-500 text-[#090B0E] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
              title="Draggable optical lens mode"
            >
              <ScanEye className="h-3.5 w-3.5" />
              Lens
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('split')}
              className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'split'
                  ? 'bg-amber-500 text-[#090B0E] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
              title="Split-screen before/after mode"
            >
              <Columns2 className="h-3.5 w-3.5" />
              Split
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('full')}
              className={`min-h-[32px] inline-flex items-center px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'full'
                  ? 'bg-amber-500 text-[#090B0E] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
              title="Full enhanced view"
            >
              Full
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isLiveMedia && (
            <button
              type="button"
              onClick={handleToggleRecording}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isRecording
                  ? 'bg-red-500 text-white hover:bg-red-400'
                  : 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/18'
              }`}
              title={isRecording ? 'Stop recording' : 'Record enhanced clip'}
            >
              <Video className="h-4 w-4" />
              <span className="hidden sm:inline">{isRecording ? 'Stop' : 'Record'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleWakeLock}
            className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl transition-colors shrink-0 cursor-pointer ${
              wakeLockActive
                ? 'bg-amber-500/25 text-amber-700 dark:text-amber-300'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/18'
            }`}
            title="Keep screen awake"
            aria-label="Keep screen awake"
          >
            <SunMedium className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleCaptureSnapshot}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/18 px-2.5 sm:px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Save enhanced snapshot as PNG"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Save PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
});

ViewportStage.displayName = 'ViewportStage';
