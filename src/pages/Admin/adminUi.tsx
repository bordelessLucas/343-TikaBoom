import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { pickPhoto } from '../../lib/photoPicker';

export const ACCENT = '#C0F93C';
export const DANGER = '#FF6B6B';

export type Notify = (message: string, kind?: 'ok' | 'error') => void;

/* ------------------------------------------------------------------ */
/* Seleção de mídia                                                    */
/* ------------------------------------------------------------------ */

async function ensureLibraryPermission() {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Permita o acesso às fotos e vídeos nos Ajustes do celular para continuar.');
  }
}

/** Tirar foto ou escolher da galeria. Devolve a uri (já recortada) ou null se cancelou. */
export function pickImageAsset(aspect: [number, number]): Promise<string | null> {
  return pickPhoto({ aspect, title: 'Foto do presente' });
}

export const MAX_FX_VIDEO_BYTES = 30 * 1024 * 1024;

export async function pickVideoAsset(): Promise<{ uri: string; sizeBytes?: number; seconds?: number } | null> {
  await ensureLibraryPermission();
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsEditing: false,
    quality: 1,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  if (a.fileSize && a.fileSize > MAX_FX_VIDEO_BYTES) {
    throw new Error('Vídeo muito pesado. Use um arquivo de até 30 MB (de 5 a 8 segundos é o ideal).');
  }
  return { uri: a.uri, sizeBytes: a.fileSize, seconds: a.duration ? a.duration / 1000 : undefined };
}

/* ------------------------------------------------------------------ */
/* Sheet (formulário em modal)                                         */
/* ------------------------------------------------------------------ */

export function Sheet({
  visible,
  title,
  onClose,
  busy,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: React.ReactNode;
}) {
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView style={ui.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableOpacity style={ui.backdrop} activeOpacity={1} onPress={close} accessibilityLabel="Fechar" />
        <View style={ui.sheet}>
          <View style={ui.handle} />
          <View style={ui.sheetHeader}>
            <Text style={ui.sheetTitle} accessibilityRole="header">
              {title}
            </Text>
            <TouchableOpacity onPress={close} hitSlop={12} accessibilityLabel="Fechar formulário" disabled={busy}>
              <MaterialIcons name="close" size={26} color="#fff" />
            </TouchableOpacity>
          </View>
          <ScrollView
            contentContainerStyle={ui.form}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={ui.label}>{children}</Text>;
}

export function Hint({ children }: { children: React.ReactNode }) {
  return <Text style={ui.hint}>{children}</Text>;
}

export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (k: T) => void;
  disabled?: boolean;
}) {
  return (
    <View style={ui.chipsRow}>
      {options.map((o) => {
        const active = o.key === value;
        return (
          <TouchableOpacity
            key={o.key}
            style={[ui.chip, active && ui.chipActive]}
            onPress={() => onChange(o.key)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[ui.chipText, active && ui.chipTextActive]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Botão principal / de exclusão do rodapé dos formulários */
export function FormActions({
  saving,
  onSave,
  saveLabel = 'Salvar',
  error,
  onDelete,
  deleteLabel = 'Excluir',
}: {
  saving: boolean;
  onSave: () => void;
  saveLabel?: string;
  error?: string;
  onDelete?: () => void;
  deleteLabel?: string;
}) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);

  return (
    <View>
      {!!error && (
        <View style={ui.errorBox} accessibilityLiveRegion="polite">
          <MaterialIcons name="error-outline" size={18} color="#FF9C9C" />
          <Text style={ui.errorText}>{error}</Text>
        </View>
      )}
      <TouchableOpacity
        style={[ui.saveBtn, saving && ui.saveBtnDisabled]}
        onPress={onSave}
        disabled={saving}
        activeOpacity={0.85}
      >
        {saving ? (
          <>
            <ActivityIndicator color="#111" />
            <Text style={ui.saveBtnText}>Salvando</Text>
          </>
        ) : (
          <Text style={ui.saveBtnText}>{saveLabel}</Text>
        )}
      </TouchableOpacity>
      {onDelete && (
        <TouchableOpacity
          style={[ui.deleteBtn, confirming && ui.deleteBtnConfirm]}
          onPress={() => (confirming ? onDelete() : setConfirming(true))}
          disabled={saving}
          activeOpacity={0.85}
        >
          <MaterialIcons name="delete-outline" size={20} color={confirming ? '#fff' : DANGER} />
          <Text style={[ui.deleteText, confirming && { color: '#fff' }]}>
            {confirming ? 'Toque de novo para confirmar' : deleteLabel}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Mídia                                                               */
/* ------------------------------------------------------------------ */

/** Área de foto: mostra a imagem atual/nova e permite escolher outra da galeria. */
export function PhotoPicker({
  uri,
  onPress,
  onClear,
  height = 180,
  title,
  hint,
  backgroundColor,
  disabled,
  contain,
}: {
  uri?: string | null;
  onPress: () => void;
  onClear?: () => void;
  height?: number;
  title: string;
  hint?: string;
  backgroundColor?: string;
  disabled?: boolean;
  contain?: boolean;
}) {
  return (
    <View>
      <TouchableOpacity
        style={[ui.photoBox, { height, backgroundColor: backgroundColor || 'rgba(255,255,255,0.06)' }]}
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={uri ? `Tirar ou trocar: ${title}` : `Tirar ou escolher: ${title}`}
      >
        {uri ? (
          <>
            <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode={contain ? 'contain' : 'cover'} />
            <View style={ui.photoChange}>
              <MaterialIcons name="photo-camera" size={16} color="#111" />
              <Text style={ui.photoChangeText}>Tirar ou trocar</Text>
            </View>
          </>
        ) : (
          <View style={ui.photoEmpty}>
            <View style={ui.photoEmptyIcon}>
              <MaterialIcons name="add-photo-alternate" size={28} color={ACCENT} />
            </View>
            <Text style={ui.photoEmptyTitle}>{title}</Text>
            {!!hint && <Text style={ui.photoEmptyHint}>{hint}</Text>}
          </View>
        )}
      </TouchableOpacity>
      {!!uri && !!onClear && (
        <TouchableOpacity style={ui.photoRemove} onPress={onClear} disabled={disabled} hitSlop={8}>
          <MaterialIcons name="hide-image" size={16} color="rgba(255,255,255,0.7)" />
          <Text style={ui.photoRemoveText}>Remover foto</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function LoopingPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  useEffect(
    () => () => {
      try {
        player.pause();
      } catch {
        // player já liberado
      }
    },
    [player]
  );
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />;
}

/** Área do vídeo de efeito com prévia em loop (sem som) */
export function VideoPicker({
  uri,
  onPress,
  disabled,
  caption,
}: {
  uri?: string | null;
  onPress: () => void;
  disabled?: boolean;
  caption?: string;
}) {
  return (
    <TouchableOpacity
      style={[ui.photoBox, { height: 220, backgroundColor: '#0c0c14' }]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={uri ? 'Trocar vídeo do efeito' : 'Escolher vídeo do efeito'}
    >
      {uri ? (
        <>
          <LoopingPreview key={uri} uri={uri} />
          <View style={ui.photoChange}>
            <MaterialIcons name="video-library" size={16} color="#111" />
            <Text style={ui.photoChangeText}>Trocar vídeo</Text>
          </View>
          {!!caption && (
            <View style={ui.videoCaption}>
              <Text style={ui.videoCaptionText}>{caption}</Text>
            </View>
          )}
        </>
      ) : (
        <View style={ui.photoEmpty}>
          <View style={ui.photoEmptyIcon}>
            <MaterialIcons name="movie-creation" size={28} color={ACCENT} />
          </View>
          <Text style={ui.photoEmptyTitle}>Escolher vídeo do efeito</Text>
          <Text style={ui.photoEmptyHint}>MP4 de 5 a 8 segundos, até 30 MB</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

/* ------------------------------------------------------------------ */
/* Peças de lista                                                      */
/* ------------------------------------------------------------------ */

export function EmptyState({ icon, title, hint }: { icon: keyof typeof MaterialIcons.glyphMap; title: string; hint?: string }) {
  return (
    <View style={ui.empty}>
      <View style={ui.emptyIcon}>
        <MaterialIcons name={icon} size={30} color="rgba(255,255,255,0.55)" />
      </View>
      <Text style={ui.emptyTitle}>{title}</Text>
      {!!hint && <Text style={ui.emptyHint}>{hint}</Text>}
    </View>
  );
}

export function ListSkeleton() {
  const pulse = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.9, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View>
      {[0, 1, 2, 3].map((i) => (
        <Animated.View key={i} style={[ui.skeletonRow, { opacity: pulse }]}>
          <View style={ui.skeletonThumb} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={[ui.skeletonLine, { width: '60%' }]} />
            <View style={[ui.skeletonLine, { width: '35%', height: 10 }]} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

export function StatusBadge({ text, tone = 'muted' }: { text: string; tone?: 'muted' | 'accent' }) {
  return (
    <View style={[ui.badge, tone === 'accent' && ui.badgeAccent]}>
      <Text style={[ui.badgeText, tone === 'accent' && { color: ACCENT }]}>{text}</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.62)' },
  sheet: {
    backgroundColor: '#17172b',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    marginBottom: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  sheetTitle: { color: '#fff', fontSize: 19, fontWeight: '800' },
  form: { paddingHorizontal: 20, paddingBottom: 40 },
  label: { color: 'rgba(255,255,255,0.78)', fontSize: 12, fontWeight: '700', marginTop: 18, marginBottom: 8 },
  hint: { color: 'rgba(255,255,255,0.55)', fontSize: 12, lineHeight: 17, marginTop: 6 },

  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  chipActive: { backgroundColor: 'rgba(192,249,60,0.2)', borderColor: ACCENT },
  chipText: { color: 'rgba(255,255,255,0.78)', fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: ACCENT },

  saveBtn: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 24,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ACCENT,
  },
  saveBtnDisabled: { opacity: 0.55 },
  saveBtnText: { color: '#111', fontWeight: '800', fontSize: 15 },
  deleteBtn: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,107,107,0.4)',
  },
  deleteBtnConfirm: { backgroundColor: '#E5383B', borderColor: '#E5383B' },
  deleteText: { color: DANGER, fontWeight: '700', fontSize: 14 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 18,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,107,107,0.12)',
  },
  errorText: { flex: 1, color: '#FF9C9C', fontSize: 13, lineHeight: 18 },

  photoBox: {
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(192,249,60,0.45)',
  },
  photoEmpty: { alignItems: 'center', paddingHorizontal: 20 },
  photoEmptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(192,249,60,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  photoEmptyTitle: { color: '#fff', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  photoEmptyHint: { color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 4, textAlign: 'center' },
  photoChange: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: ACCENT,
  },
  photoChangeText: { color: '#111', fontWeight: '800', fontSize: 12 },
  photoRemove: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 10 },
  photoRemoveText: { color: 'rgba(255,255,255,0.7)', fontSize: 13, fontWeight: '600' },
  videoCaption: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  videoCaptionText: { color: '#fff', fontSize: 11, fontWeight: '600' },

  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  emptyHint: { color: 'rgba(255,255,255,0.55)', fontSize: 13, marginTop: 6, textAlign: 'center', lineHeight: 19 },

  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  skeletonThumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)' },
  skeletonLine: { height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.1)' },

  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  badgeAccent: { backgroundColor: 'rgba(192,249,60,0.14)' },
  badgeText: { color: 'rgba(255,255,255,0.75)', fontSize: 11, fontWeight: '700' },
});
