import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import jsQR from 'jsqr';
import {
  QrCode,
  ScanLine,
  Copy,
  Check,
  Upload,
  Camera,
  CameraOff,
  AlertCircle,
  Send,
  BadgeCheck,
  ArrowLeft,
} from 'lucide-react';
import { Modal } from '../../components/Modal';
import { AvatarMask } from '../../components/AvatarMask';
import { useAuth } from '../auth/AuthContext';
import { lookupProfileByHandle, ProfilePreview } from '../../lib/profiles';
import { playHapticSound } from '../../utils/sound';

interface QRConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnectHandle: (handle: string, resolvedProfile?: ProfilePreview | null) => void;
  initialTab?: 'my-code' | 'scan';
}

export function extractHandleFromQrPayload(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    const param = url.searchParams.get('connect') || url.searchParams.get('handle');
    if (param) return param.replace(/^@/, '').trim();
  } catch {
    // Not a full URL
  }

  const protoMatch = trimmed.match(/^quadanon:\/\/dm\/([a-zA-Z0-9._-]+)/i);
  if (protoMatch?.[1]) return protoMatch[1];

  const cleaned = trimmed.replace(/^@/, '');
  if (/^[a-zA-Z0-9._-]{2,40}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export const QRConnectModal: React.FC<QRConnectModalProps> = ({
  isOpen,
  onClose,
  onConnectHandle,
  initialTab = 'my-code',
}) => {
  const { profile, campus } = useAuth();
  const [tab, setTab] = useState<'my-code' | 'scan'>(initialTab);
  const [copied, setCopied] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [pasteValue, setPasteValue] = useState('');

  // Scanned user preview state
  const [scannedHandle, setScannedHandle] = useState<string | null>(null);
  const [scannedProfile, setScannedProfile] = useState<ProfilePreview | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handle = profile?.handle || 'CampusStudent';
  const connectUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/dms?connect=${encodeURIComponent(handle)}&campus=${encodeURIComponent(campus.shortCode)}`
      : `quadanon://dm/${handle}`;

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setScanError(null);
      setScannedHandle(null);
      setScannedProfile(null);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [isOpen, initialTab]);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const handleDecoded = async (raw: string) => {
    const foundHandle = extractHandleFromQrPayload(raw);
    if (!foundHandle) {
      setScanError('That QR code does not look like a QuadAnon DM link.');
      return;
    }
    stopCamera();
    playHapticSound('spark', true);
    setScannedHandle(foundHandle);
    setLookingUp(true);
    const resolved = await lookupProfileByHandle(foundHandle);
    setScannedProfile(resolved);
    setLookingUp(false);
  };

  const startCamera = async () => {
    setScanError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setScanError(
        'Camera access is not available in this browser. Upload a QR screenshot instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const scanFrame = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
          rafRef.current = requestAnimationFrame(scanFrame);
          return;
        }
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data) {
            void handleDecoded(code.data);
            return;
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch {
      setScanError('Camera permission denied or unavailable. You can upload a QR image below.');
      stopCamera();
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setScanError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(data.data, data.width, data.height);
        if (code?.data) {
          void handleDecoded(code.data);
        } else {
          setScanError('No readable QR code found in that image. Try a clearer crop.');
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(connectUrl);
      playHapticSound('click');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title="QR Connect"
      description="Scan a classmate's QR code to view their profile and start a two-way Shadow DM."
      maxWidth="sm"
    >
      <div className="space-y-4">
        {/* Segmented Tabs */}
        {!scannedHandle && (
          <div
            role="tablist"
            aria-label="QR connect options"
            className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-1"
          >
            {[
              { id: 'my-code', label: 'My QR Code', icon: QrCode },
              { id: 'scan', label: 'Scan QR', icon: ScanLine },
            ].map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    playHapticSound('click');
                    if (id !== 'scan') stopCamera();
                    setTab(id as 'my-code' | 'scan');
                    setScanError(null);
                  }}
                  className={`relative flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl font-mono text-xs font-bold transition-colors ${
                    active ? 'text-white' : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="qr-tab-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[var(--accent-blue)]"
                    />
                  )}
                  <Icon size={15} className="relative z-10" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Scanned User Preview Card */}
        {scannedHandle ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center space-y-4 rounded-2xl border-2 border-[var(--accent-emerald)] bg-[var(--surface-2)] p-6 text-center"
          >
            <div className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-[var(--accent-emerald)] bg-[var(--surface)] shadow-md">
              <AvatarMask avatarStyle={scannedProfile?.avatarStyle || 'cyber_neko'} size={54} />
            </div>

            <div>
              <div className="inline-flex items-center gap-1 font-mono text-base font-extrabold text-[var(--text)]">
                @{scannedProfile?.handle || scannedHandle}
                {scannedProfile && (
                  <BadgeCheck size={16} className="text-[var(--accent-emerald)]" />
                )}
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {lookingUp
                  ? 'Looking up QuadAnon profile...'
                  : scannedProfile
                    ? 'Verified QuadAnon user found! Messages go directly to their inbox.'
                    : 'Handle decoded, but this account was not found in the Supabase database yet.'}
              </p>
            </div>

            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => {
                  setScannedHandle(null);
                  setScannedProfile(null);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 font-mono text-xs font-bold text-[var(--muted)]"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                disabled={lookingUp || !scannedProfile}
                onClick={() => {
                  if (!scannedProfile) return;
                  playHapticSound('dm');
                  onConnectHandle(scannedProfile.handle, scannedProfile);
                  onClose();
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent-emerald)] px-4 font-mono text-xs font-extrabold text-white shadow-md disabled:opacity-50"
              >
                <Send size={14} /> Message @{scannedProfile?.handle || scannedHandle}
              </button>
            </div>
          </motion.div>
        ) : tab === 'my-code' ? (
          <motion.div
            key="my-code"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-6 text-center"
          >
            <div className="rounded-2xl border-4 border-[var(--accent-blue)] bg-white p-4 shadow-md">
              <QRCodeSVG
                value={connectUrl}
                size={188}
                level="M"
                bgColor="#FFFFFF"
                fgColor="#0F172A"
                includeMargin={false}
              />
            </div>

            <div>
              <div className="font-mono text-sm font-extrabold text-[var(--text)]">@{handle}</div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Have a friend scan this to preview your profile and message you directly.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-blue)] px-4 py-2 font-mono text-xs font-bold text-white transition-transform active:scale-95"
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Connect Link Copied!' : 'Copy Direct DM Link'}
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="scan"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3"
          >
            <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-3 text-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`mx-auto w-full max-w-[260px] rounded-xl object-cover ${
                  cameraActive ? 'block' : 'hidden'
                }`}
              />
              <canvas ref={canvasRef} className="hidden" />

              {!cameraActive && (
                <div className="flex flex-col items-center justify-center space-y-2 py-8">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-emerald)] text-white">
                    <ScanLine size={24} />
                  </div>
                  <p className="font-mono text-xs font-bold text-[var(--text)]">
                    Ready to scan a friend&apos;s QR
                  </p>
                  <p className="max-w-[220px] text-[11px] text-[var(--muted)]">
                    Scanning reveals the exact user before opening your chat.
                  </p>
                </div>
              )}

              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {cameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--accent-crimson)] px-4 py-2 font-mono text-xs font-bold text-white"
                  >
                    <CameraOff size={14} /> Stop Camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--accent-emerald)] px-4 py-2 font-mono text-xs font-bold text-white"
                  >
                    <Camera size={14} /> Open Camera
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 font-mono text-xs font-bold text-[var(--text)]"
                >
                  <Upload size={14} /> Upload Image
                </button>
              </div>
            </div>

            {scanError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[var(--accent-crimson)]/40 bg-[var(--accent-crimson)]/10 p-2.5 text-xs text-[var(--accent-crimson)]"
              >
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span>{scanError}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleDecoded(pasteValue);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={pasteValue}
                onChange={(e) => setPasteValue(e.target.value)}
                placeholder="Or paste DM connect link / @handle..."
                className="min-h-[42px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-blue)]"
              />
              <button
                type="submit"
                disabled={!pasteValue.trim()}
                className="min-h-[42px] rounded-xl bg-[var(--accent-blue)] px-3 font-mono text-xs font-bold text-white disabled:opacity-45"
              >
                Find
              </button>
            </form>
          </motion.div>
        )}
      </div>
    </Modal>
  );
};
