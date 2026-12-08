import React, { useEffect, useState } from 'react';
import { View, Image, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { MaterialIcons } from '@expo/vector-icons';
import type { Post } from '../../types/models';

type Props = {
  post: Pick<Post, 'mediaType' | 'mediaURL' | 'thumbnailURL'>;
  /**
   * false = placeholder (economiza decoder no grid).
   * true/undefined = carrega preview (foto ou 1º frame do vídeo).
   */
  active?: boolean;
};

function looksLikeVideoUrl(url?: string) {
  if (!url) return false;
  const u = url.toLowerCase();
  return u.includes('.mp4') || u.includes('video/') || u.includes('/video_');
}

/** Preview de post no grid (foto ou 1º frame do vídeo). */
export function PostGridThumb({ post, active = true }: Props) {
  const isPhoto = post.mediaType === 'photo';
  const thumbIsImage =
    !!post.thumbnailURL &&
    !looksLikeVideoUrl(post.thumbnailURL) &&
    post.thumbnailURL !== post.mediaURL;

  if (isPhoto || thumbIsImage) {
    const uri = isPhoto ? post.mediaURL : post.thumbnailURL!;
    return (
      <View style={styles.fill}>
        <Image source={{ uri }} style={styles.fill} resizeMode="cover" />
      </View>
    );
  }

  if (!active) {
    return (
      <View style={[styles.fill, styles.placeholder]}>
        <MaterialIcons name="play-arrow" size={28} color="rgba(255,255,255,0.7)" />
      </View>
    );
  }

  return <VideoThumb uri={post.mediaURL} />;
}

function VideoThumb({ uri }: { uri: string }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.muted = true;
    try {
      p.bufferOptions = {
        preferredForwardBufferDuration: 1,
        minBufferForPlayback: 0.3,
        prioritizeTimeOverSizeThreshold: true,
      };
    } catch {
      // ignore
    }
  });

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setFailed(false);

    let sub: { remove: () => void } | null = null;
    try {
      sub = player.addListener('statusChange', ({ status, error }) => {
        if (cancelled) return;
        if (status === 'error') {
          setFailed(true);
          return;
        }
        if (status === 'readyToPlay') {
          try {
            player.currentTime = 0.12;
            player.pause();
          } catch {
            // ignore
          }
          setReady(true);
        }
      });
    } catch {
      // ignore
    }

    (async () => {
      try {
        // Dispara buffer do 1º frame
        player.play();
        await new Promise((r) => setTimeout(r, 220));
        if (!cancelled) {
          try {
            player.currentTime = 0.12;
            player.pause();
          } catch {
            // ignore
          }
          setReady(true);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      sub?.remove();
      try {
        player.pause();
      } catch {
        // ignore
      }
    };
  }, [player, uri]);

  return (
    <View style={styles.fill} collapsable={false}>
      <VideoView
        player={player}
        style={styles.fill}
        contentFit="cover"
        nativeControls={false}
        {...(Platform.OS === 'android' ? { surfaceType: 'textureView' as const } : null)}
      />
      {!ready && !failed ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#C0F93C" size="small" />
        </View>
      ) : null}
      {failed ? (
        <View style={[styles.fill, styles.placeholder]}>
          <MaterialIcons name="videocam" size={22} color="rgba(255,255,255,0.55)" />
        </View>
      ) : null}
      <View style={styles.playBadge}>
        <MaterialIcons name="play-arrow" size={14} color="#FFF" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    width: '100%',
    height: '100%',
    backgroundColor: '#1a1a1a',
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#141422',
  },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  playBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
