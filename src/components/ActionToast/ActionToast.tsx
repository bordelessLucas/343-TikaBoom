/**
 * Toast global de ações (sucesso / erro / info).
 * Montar `ActionToastProvider` em App.tsx e usar `useToast().show(...)`.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type ToastKind = 'ok' | 'error' | 'info';

export type ToastOptions = {
  message: string;
  kind?: ToastKind;
  /** ms; padrão 3200 */
  duration?: number;
};

type ToastApi = {
  show: (message: string, kind?: ToastKind) => void;
  showToast: (opts: ToastOptions) => void;
  hide: () => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const KIND_ICON: Record<ToastKind, keyof typeof MaterialIcons.glyphMap> = {
  ok: 'check-circle',
  error: 'error-outline',
  info: 'info-outline',
};

const KIND_COLOR: Record<ToastKind, string> = {
  ok: '#C0F93C',
  error: '#FF8A8A',
  info: '#8AB4FF',
};

const DEFAULT_MS = 3200;

export function ActionToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [payload, setPayload] = useState<{
    message: string;
    kind: ToastKind;
  } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const hide = useCallback(() => {
    clearTimer();
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 12, duration: 180, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) setPayload(null);
    });
  }, [opacity, translateY]);

  const showToast = useCallback(
    (opts: ToastOptions) => {
      const message = (opts.message || '').trim();
      if (!message) return;
      const kind = opts.kind || 'ok';
      const duration = opts.duration ?? DEFAULT_MS;

      clearTimer();
      setPayload({ message, kind });
      opacity.setValue(0);
      translateY.setValue(12);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start();

      timerRef.current = setTimeout(() => hide(), duration);
    },
    [hide, opacity, translateY]
  );

  const show = useCallback(
    (message: string, kind: ToastKind = 'ok') => {
      showToast({ message, kind });
    },
    [showToast]
  );

  useEffect(() => () => clearTimer(), []);

  const api = useMemo<ToastApi>(() => ({ show, showToast, hide }), [show, showToast, hide]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {payload ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.toast,
            payload.kind === 'error' && styles.toastError,
            payload.kind === 'info' && styles.toastInfo,
            {
              bottom: Math.max(insets.bottom, 12) + 16,
              opacity,
              transform: [{ translateY }],
            },
          ]}
        >
          <MaterialIcons
            name={KIND_ICON[payload.kind]}
            size={22}
            color={KIND_COLOR[payload.kind]}
          />
          <Text style={styles.toastText} numberOfLines={3}>
            {payload.message}
          </Text>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

/** Hook do toast global. Fora do provider: no-op seguro (dev warn). */
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (ctx) return ctx;

  if (__DEV__) {
    console.warn('useToast() fora do ActionToastProvider');
  }
  return {
    show: () => {},
    showToast: () => {},
    hide: () => {},
  };
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    elevation: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: '#242438',
    borderWidth: 1,
    borderColor: 'rgba(192,249,60,0.4)',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  toastError: { borderColor: 'rgba(255,107,107,0.55)' },
  toastInfo: { borderColor: 'rgba(138,180,255,0.45)' },
  toastText: {
    flex: 1,
    color: '#fff',
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
});
