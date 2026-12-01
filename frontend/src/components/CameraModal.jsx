import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  X,
} from "lucide-react";

export default function CameraModal({ isOpen, onClose, onUsePhoto }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const [facingMode, setFacingMode] = useState("environment");
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [capturedUrl, setCapturedUrl] = useState(null);
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [error, setError] = useState("");
  const [loadingCamera, setLoadingCamera] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode) => {
      stopStream();
      setError("");
      setLoadingCamera(true);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera access is not supported in this browser or context.");
        setLoadingCamera(false);
        return;
      }

      try {
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const videoDevices = devices.filter((d) => d.kind === "videoinput");
        setHasMultipleCameras(videoDevices.length > 1);

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        setError(
          err?.name === "NotAllowedError"
            ? "Camera permission was denied. Please allow camera access in your browser settings."
            : err?.name === "NotFoundError"
            ? "No camera device was detected on this machine."
            : `Unable to access camera: ${err?.message || "Unknown error"}`
        );
      } finally {
        setLoadingCamera(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      if (capturedUrl) {
        URL.revokeObjectURL(capturedUrl);
      }
      setCapturedUrl(null);
      setCapturedBlob(null);
      setError("");
      return;
    }

    startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [isOpen, facingMode, startCamera, stopStream]);

  if (!isOpen) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const preview = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedUrl(preview);
        stopStream();
      },
      "image/jpeg",
      0.92
    );
  };

  const handleRetake = () => {
    if (capturedUrl) {
      URL.revokeObjectURL(capturedUrl);
    }
    setCapturedUrl(null);
    setCapturedBlob(null);
    startCamera(facingMode);
  };

  const handleConfirm = () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], `camera-note-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    stopStream();
    onUsePhoto(file);
    onClose();
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Camera Capture"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-blue-400" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Capture Study Notes or Diagram
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Handwritten SEPM, CN, or UNIX notes, textbook pages, or terminal errors
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera modal"
            className="rounded-full p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Viewport */}
        <div className="relative aspect-video w-full bg-black">
          {error ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center text-sm text-rose-300">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => startCamera(facingMode)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-medium text-white transition hover:bg-white/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Camera
              </button>
            </div>
          ) : capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Captured snapshot"
              className="h-full w-full object-contain"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full object-contain"
              />
              {loadingCamera && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-gray-300">
                  Starting camera...
                </div>
              )}
            </>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-4">
          {!capturedUrl ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) => (prev === "environment" ? "user" : "environment"))
                }
                disabled={!hasMultipleCameras || Boolean(error)}
                title={
                  hasMultipleCameras
                    ? "Switch front/rear camera"
                    : "Only one camera detected"
                }
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
              >
                <SwitchCamera className="h-4 w-4" />
                Switch Camera
              </button>

              <button
                type="button"
                onClick={handleCapture}
                disabled={Boolean(error) || loadingCamera}
                className="inline-flex items-center gap-2 rounded-full bg-blue-500 px-5 py-2 text-xs font-semibold text-white shadow transition hover:bg-blue-600 disabled:opacity-40"
              >
                <Camera className="h-4 w-4" />
                Capture Photo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-hover)]"
              >
                <RotateCcw className="h-4 w-4" />
                Retake
              </button>

              <button
                type="button"
                onClick={handleConfirm}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2 text-xs font-semibold text-white shadow transition hover:bg-emerald-600"
              >
                <Check className="h-4 w-4" />
                Use Photo
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
