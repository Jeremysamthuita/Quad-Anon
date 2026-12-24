import { useCallback, useEffect, useRef, useState } from 'react';

interface ShakeOptions {
  enabled?: boolean;
  threshold?: number; // acceleration delta in m/s^2
  cooldownMs?: number;
  onShake: () => void;
}

interface DeviceMotionEventWithPermission extends DeviceMotionEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export function useShakeGesture({
  enabled = true,
  threshold = 19,
  cooldownMs = 1400,
  onShake,
}: ShakeOptions) {
  const [supported, setSupported] = useState(false);
  const [permissionState, setPermissionState] = useState<'granted' | 'denied' | 'prompt'>(
    'granted'
  );
  const lastTriggerRef = useRef(0);
  const lastAccelRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const onShakeRef = useRef(onShake);

  useEffect(() => {
    onShakeRef.current = onShake;
  }, [onShake]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isSupported = 'DeviceMotionEvent' in window;
    setSupported(isSupported);

    if (isSupported) {
      const dm = window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
      if (typeof dm.requestPermission === 'function') {
        setPermissionState('prompt');
      }
    }
  }, []);

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined') return false;
    const dm = window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
    if (typeof dm.requestPermission === 'function') {
      try {
        const result = await dm.requestPermission();
        setPermissionState(result);
        return result === 'granted';
      } catch {
        setPermissionState('denied');
        return false;
      }
    }
    setPermissionState('granted');
    return true;
  }, []);

  useEffect(() => {
    if (!enabled || !supported || permissionState !== 'granted') return;

    const handleMotion = (event: DeviceMotionEvent) => {
      const accel = event.accelerationIncludingGravity || event.acceleration;
      if (!accel) return;

      const x = accel.x ?? 0;
      const y = accel.y ?? 0;
      const z = accel.z ?? 0;

      const prev = lastAccelRef.current;
      lastAccelRef.current = { x, y, z };
      if (!prev) return;

      const delta = Math.abs(x - prev.x) + Math.abs(y - prev.y) + Math.abs(z - prev.z);
      const now = Date.now();

      if (delta > threshold && now - lastTriggerRef.current > cooldownMs) {
        lastTriggerRef.current = now;
        onShakeRef.current();
      }
    };

    window.addEventListener('devicemotion', handleMotion, { passive: true });
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [enabled, supported, permissionState, threshold, cooldownMs]);

  return { supported, permissionState, requestPermission };
}
