import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { SOUND_CATEGORIES, type SoundCategory } from '../../lib/soundCatalog';
import { soundCatalogService } from '../../services/catalogService';

const ACCENT = '#C0F93C';
const CATEGORIES = SOUND_CATEGORIES.filter((c) => c.key !== 'all' && c.key !== 'favorites') as {
  key: SoundCategory;
  label: string;
}[];

type PickedFile = { uri: string; name: string; mime: string; size?: number };

type Props = {
  /** Chamado depois que a música foi enviada e entrou no catálogo */
  onDone: () => void;
  onCancel: () => void;
  /** Mostra a confirmação de direitos (usuário comum). Admin pode dispensar. */
  requireRights?: boolean;
  /** Dentro de outro ScrollView/Sheet: sem rolagem nem margens próprias */
  embedded?: boolean;
};

function formatSize(bytes?: number) {
  if (!bytes) return '';
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/**
 * Envio de música para o catálogo. Usado no seletor de Sons (qualquer usuário)
 * e no painel do admin.
 */
export function SoundUploadForm({ onDone, onCancel, requireRights = true, embedded = false }: Props) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [category, setCategory] = useState<SoundCategory>('pop');
  const [rights, setRights] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pickAudio = async () => {
    setError('');
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      setFile({ uri: a.uri, name: a.name, mime: a.mimeType || 'audio/mpeg', size: a.size });
      if (!title.trim()) setTitle(a.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim());
    } catch (e: any) {
      setError(e?.message || 'Não foi possível abrir o arquivo.');
    }
  };

  const canSubmit = !!file && !!title.trim() && (!requireRights || rights) && !saving;

  const submit = async () => {
    if (!file) return setError('Escolha o arquivo de áudio (mp3, m4a ou wav).');
    if (!title.trim()) return setError('Informe o título da música.');
    if (requireRights && !rights) return setError('Confirme que você tem direito de usar esta música.');
    setError('');
    setSaving(true);
    try {
      await soundCatalogService.upload({
        uri: file.uri,
        fileName: file.name,
        contentType: file.mime,
        sizeBytes: file.size,
        meta: { title, artist, category },
      });
      onDone();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível enviar a música.');
    } finally {
      setSaving(false);
    }
  };

  const Wrapper: React.ElementType = embedded ? View : ScrollView;
  const wrapperProps = embedded
    ? {}
    : {
        contentContainerStyle: styles.wrap,
        keyboardShouldPersistTaps: 'handled' as const,
        showsVerticalScrollIndicator: false,
      };

  return (
    <Wrapper {...wrapperProps}>
      <TouchableOpacity
        style={[styles.drop, !!file && styles.dropFilled]}
        onPress={pickAudio}
        activeOpacity={0.85}
        disabled={saving}
        accessibilityRole="button"
        accessibilityLabel={file ? 'Trocar arquivo de áudio' : 'Escolher arquivo de áudio'}
      >
        <View style={[styles.dropIcon, !!file && { backgroundColor: ACCENT }]}>
          <MaterialIcons name={file ? 'audiotrack' : 'upload-file'} size={24} color={file ? '#111' : ACCENT} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.dropTitle} numberOfLines={1}>
            {file ? file.name : 'Escolher arquivo de áudio'}
          </Text>
          <Text style={styles.dropSub}>
            {file ? `${formatSize(file.size)}${file.size ? ' · ' : ''}toque para trocar` : 'mp3, m4a ou wav, até 15 MB'}
          </Text>
        </View>
      </TouchableOpacity>

      <Text style={styles.label}>Título</Text>
      <TextInput
        style={styles.input}
        value={title}
        onChangeText={setTitle}
        placeholder="Nome da música"
        placeholderTextColor="rgba(255,255,255,0.4)"
        editable={!saving}
        maxLength={80}
      />

      <Text style={styles.label}>Artista (opcional)</Text>
      <TextInput
        style={styles.input}
        value={artist}
        onChangeText={setArtist}
        placeholder="Nome do artista"
        placeholderTextColor="rgba(255,255,255,0.4)"
        editable={!saving}
        maxLength={80}
      />

      <Text style={styles.label}>Categoria</Text>
      <View style={styles.chips}>
        {CATEGORIES.map((c) => {
          const active = category === c.key;
          return (
            <TouchableOpacity
              key={c.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setCategory(c.key)}
              disabled={saving}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {requireRights && (
        <TouchableOpacity
          style={styles.rights}
          onPress={() => setRights((v) => !v)}
          activeOpacity={0.8}
          disabled={saving}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: rights }}
        >
          <MaterialIcons
            name={rights ? 'check-box' : 'check-box-outline-blank'}
            size={24}
            color={rights ? ACCENT : 'rgba(255,255,255,0.6)'}
          />
          <Text style={styles.rightsText}>
            Tenho o direito de usar esta música. Ela ficará disponível para todos os usuários do TikaBoom e pode
            ser removida pela moderação.
          </Text>
        </TouchableOpacity>
      )}

      {!!error && (
        <View style={styles.errorBox} accessibilityLiveRegion="polite">
          <MaterialIcons name="error-outline" size={18} color="#FF8A8A" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <View style={styles.actions}>
        <TouchableOpacity style={styles.cancelBtn} onPress={onCancel} disabled={saving}>
          <Text style={styles.cancelText}>Voltar</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.submitBtn, !canSubmit && styles.submitDisabled]}
          onPress={submit}
          disabled={!canSubmit}
          activeOpacity={0.85}
        >
          {saving ? (
            <>
              <ActivityIndicator color="#111" />
              <Text style={styles.submitText}>Enviando</Text>
            </>
          ) : (
            <Text style={styles.submitText}>Enviar música</Text>
          )}
        </TouchableOpacity>
      </View>
    </Wrapper>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 18, paddingBottom: 36 },
  drop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(192,249,60,0.5)',
    backgroundColor: 'rgba(192,249,60,0.06)',
  },
  dropFilled: { borderStyle: 'solid', backgroundColor: 'rgba(192,249,60,0.1)' },
  dropIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(192,249,60,0.14)',
  },
  dropTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  dropSub: { color: 'rgba(255,255,255,0.65)', fontSize: 12, marginTop: 3 },

  label: { color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: '700', marginTop: 16, marginBottom: 6 },
  input: {
    color: '#fff',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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

  rights: { flexDirection: 'row', gap: 10, marginTop: 18, alignItems: 'flex-start' },
  rightsText: { flex: 1, color: 'rgba(255,255,255,0.72)', fontSize: 12.5, lineHeight: 18 },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,107,107,0.12)',
  },
  errorText: { flex: 1, color: '#FF9C9C', fontSize: 13, lineHeight: 18 },

  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  cancelBtn: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  submitBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: '#111', fontWeight: '800', fontSize: 15 },
});
