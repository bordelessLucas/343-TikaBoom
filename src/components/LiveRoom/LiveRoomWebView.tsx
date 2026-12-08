import React, { useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Text,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { WebView } from 'react-native-webview';

type Props = {
  roomUrl: string;
  style?: object;
};

/** Esconde chrome do Daily Prebuilt — só vídeo; botões ficam no app TikaBoom */
const HIDE_DAILY_CHROME_JS = `
(function() {
  var CSS = \`
    /* Barra de controles Daily (Mute / Turn off / Leave) */
    .daily-controls,
    .daily-control-bar,
    [class*="daily-controls"],
    [class*="ControlsBar"],
    [class*="controls-bar"],
    [class*="Tray"],
    [class*="tray-"],
    [data-testid="tray"],
    [data-testid="control-bar"],
    footer,
    /* Banners / waiting */
    [class*="Waiting"],
    [class*="waiting-for"],
    [class*="Banner"],
    /* Top bar / leave do Daily */
    [class*="Header"],
    [class*="header-module"],
    button[aria-label*="Leave"],
    button[aria-label*="leave"],
    button[title*="Leave"],
    /* Name / mic labels do Prebuilt no rodapé */
    [class*="Nameplate"],
    [class*="nameplate"],
    [class*="LocalInfo"],
    [class*="ParticipantBar"],
    [class*="participants-bar"] {
      display: none !important;
      visibility: hidden !important;
      opacity: 0 !important;
      pointer-events: none !important;
      height: 0 !important;
      max-height: 0 !important;
      overflow: hidden !important;
    }
    /* Vídeo full-bleed */
    html, body, #root, #app, [class*="App"], [class*="CallMachine"] {
      background: #000 !important;
      margin: 0 !important;
      padding: 0 !important;
      width: 100% !important;
      height: 100% !important;
      overflow: hidden !important;
    }
    video {
      object-fit: cover !important;
    }
  \`;

  function inject() {
    var el = document.getElementById('tikaboom-hide-daily');
    if (!el) {
      el = document.createElement('style');
      el.id = 'tikaboom-hide-daily';
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = CSS;
  }

  inject();
  var obs = new MutationObserver(inject);
  obs.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(inject, 800);
  true;
})();
`;

/**
 * LIVE via Daily Prebuilt — só o vídeo.
 * Controles Mute/Turn off do Daily são escondidos; usamos os botões do app.
 */
export const LiveRoomWebView = React.memo(function LiveRoomWebView({ roomUrl, style }: Props) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const uri = useMemo(() => {
    if (!roomUrl) return '';
    try {
      const url = new URL(roomUrl);
      if (!url.searchParams.get('userName')) {
        url.searchParams.set('userName', 'TikaBoom');
      }
      // Menos chrome nativo do Prebuilt
      url.searchParams.set('showLeaveButton', 'false');
      return url.toString();
    } catch {
      return roomUrl;
    }
  }, [roomUrl]);

  if (!uri) {
    return (
      <View style={[styles.fallback, style]}>
        <Text style={styles.fallbackText}>Sala de LIVE indisponível</Text>
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={[styles.fallback, style]}>
        <Text style={styles.fallbackText}>{loadError}</Text>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={() => {
            setLoadError(null);
            setLoaded(false);
            setReloadKey((k) => k + 1);
          }}
        >
          <Text style={styles.retryText}>Tentar de novo</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, style]} collapsable={false}>
      <WebView
        key={`live-wv-${reloadKey}`}
        source={{ uri }}
        style={styles.webview}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
        allowsFullscreenVideo
        allowsProtectedMedia
        setSupportMultipleWindows={false}
        mixedContentMode="always"
        thirdPartyCookiesEnabled
        sharedCookiesEnabled
        injectedJavaScriptBeforeContentLoaded={HIDE_DAILY_CHROME_JS}
        injectedJavaScript={HIDE_DAILY_CHROME_JS}
        {...(Platform.OS === 'android'
          ? { androidLayerType: 'hardware' as const, nestedScrollEnabled: true }
          : {})}
        onLoadEnd={() => setLoaded(true)}
        renderLoading={() => (
          <View style={styles.loading}>
            <ActivityIndicator color="#C0F93C" size="large" />
            <Text style={styles.loadingText}>Conectando à LIVE…</Text>
          </View>
        )}
        onError={(e) => {
          console.warn('LiveRoomWebView error', e.nativeEvent);
          setLoadError('Falha ao abrir a sala. Verifique a conexão.');
        }}
        onHttpError={(e) => {
          if (e.nativeEvent.statusCode >= 400) {
            console.warn('LiveRoomWebView HTTP', e.nativeEvent.statusCode);
            setLoadError(`Sala indisponível (${e.nativeEvent.statusCode})`);
          }
        }}
      />
      {!loaded ? (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color="#C0F93C" size="large" />
          <Text style={styles.loadingText}>Abrindo LIVE…</Text>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  webview: { flex: 1, backgroundColor: '#111' },
  loading: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.85)',
    gap: 8,
  },
  loadingText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  fallback: {
    flex: 1,
    backgroundColor: '#111',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  fallbackText: { color: 'rgba(255,255,255,0.7)', textAlign: 'center' },
  retryBtn: {
    backgroundColor: '#C0F93C',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: '#111', fontWeight: '800' },
});
