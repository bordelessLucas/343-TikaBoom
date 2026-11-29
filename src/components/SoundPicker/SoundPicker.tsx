import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSoundCatalog } from '../../hooks/useCatalogs';
import {
  SOUND_CATEGORIES,
  formatSoundDuration,
  type SoundCategory,
  type SoundTrack,
} from '../../lib/soundCatalog';
import { loadFavoriteSounds, saveFavoriteSounds, soundPreview } from '../../services/soundService';
import { soundCatalogService, type CatalogSound } from '../../services/catalogService';
import { SoundUploadForm } from '../SoundUploadForm/SoundUploadForm';
import { auth } from '../../lib/supabase';

const ACCENT = '#C0F93C';

type TabKey = 'all' | 'favorites' | SoundCategory;

interface Props {
  visible: boolean;
  selectedId?: string | null;
  onClose: () => void;
  onSelect: (track: SoundTrack) => void;
  onClear?: () => void;
}

export function SoundPicker({ visible, selectedId, onClose, onSelect, onClear }: Props) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<TabKey>('all');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [preview, setPreview] = useState(soundPreview.getState());
  // Biblioteca vem do servidor e atualiza sozinha quando o admin adiciona/remove músicas
  const { tracks: catalog, reload } = useSoundCatalog({ enabled: visible });
  // 'upload' troca o conteúdo do próprio sheet (evita Modal dentro de Modal no iOS)
  const [mode, setMode] = useState<'list' | 'upload'>('list');
  const [notice, setNotice] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const myUid = auth.currentUser?.uid;

  useEffect(() => soundPreview.subscribe(setPreview), []);

  useEffect(() => {
    if (visible) {
      loadFavoriteSounds().then(setFavorites);
    } else {
      soundPreview.stop();
      setMode('list');
      setConfirmDeleteId(null);
      setNotice('');
    }
  }, [visible]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 3200);
    return () => clearTimeout(t);
  }, [notice]);

  const handleUploaded = () => {
    setMode('list');
    setTab('all');
    setQuery('');
    setNotice('Música adicionada ao catálogo de todos');
    reload();
  };

  const handleDelete = async (track: CatalogSound) => {
    setConfirmDeleteId(null);
    soundPreview.stop();
    try {
      await soundCatalogService.remove(track);
      if (selectedId === track.id) onClear?.();
      setNotice('Música excluída');
      reload();
    } catch (e: any) {
      setNotice(e?.message || 'Não foi possível excluir.');
    }
  };

  // libera o player ao desmontar
  useEffect(() => () => soundPreview.release(), []);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      void saveFavoriteSounds(next);
      return next;
    });
  }, []);

  const data = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((s) => {
      if (tab === 'favorites' && !favorites.includes(s.id)) return false;
      if (tab !== 'all' && tab !== 'favorites' && s.category !== tab) return false;
      if (!q) return true;
      return s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q);
    });
  }, [catalog, query, tab, favorites]);

  const handleUse = (track: SoundTrack) => {
    soundPreview.stop();
    onSelect(track);
  };

  const handleClose = () => {
    soundPreview.stop();
    onClose();
  };

  const renderItem = ({ item }: { item: CatalogSound }) => {
    const isMine = !!myUid && item.createdBy === myUid;
    const isConfirming = confirmDeleteId === item.id;
    const isPlaying = preview.playingId === item.id;
    const isLoading = preview.loadingId === item.id;
    const isSelected = selectedId === item.id;
    const isFav = favorites.includes(item.id);
    return (
      <View style={[styles.row, isSelected && styles.rowSelected]}>
        <TouchableOpacity
          style={[styles.cover, { backgroundColor: item.color }]}
          activeOpacity={0.85}
          onPress={() => soundPreview.toggle(item.id, item.url)}
        >
          {isLoading ? (
            <ActivityIndicator color="#fff" />
          ) : isPlaying ? (
            <MaterialIcons name="pause" size={28} color="#fff" />
          ) : (
            <>
              <Text style={styles.coverEmoji}>{item.emoji}</Text>
              <View style={styles.playBadge}>
                <MaterialIcons name="play-arrow" size={16} color="#fff" />
              </View>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.info}
          activeOpacity={0.8}
          onPress={() => soundPreview.toggle(item.id, item.url)}
        >
          <Text style={[styles.title, isPlaying && { color: ACCENT }]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[
              item.artist,
              item.duration > 0 ? formatSoundDuration(item.duration) : '',
              isMine ? 'Enviada por você' : item.storagePath?.startsWith('users/') && item.uploaderName ? `Enviada por ${item.uploaderName}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </TouchableOpacity>

        {isConfirming ? (
          <>
            <TouchableOpacity style={styles.cancelMini} onPress={() => setConfirmDeleteId(null)}>
              <Text style={styles.cancelMiniText}>Não</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(item)} activeOpacity={0.85}>
              <Text style={styles.useText}>Excluir</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            {isMine && (
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => setConfirmDeleteId(item.id)}
                hitSlop={8}
                accessibilityLabel={`Excluir ${item.title}`}
              >
                <MaterialIcons name="delete-outline" size={22} color="rgba(255,255,255,0.7)" />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => toggleFavorite(item.id)}
              hitSlop={8}
              accessibilityLabel={isFav ? 'Remover dos favoritos' : 'Favoritar'}
            >
              <MaterialIcons
                name={isFav ? 'bookmark' : 'bookmark-border'}
                size={24}
                color={isFav ? ACCENT : 'rgba(255,255,255,0.7)'}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.useBtn, isSelected && styles.useBtnSelected]}
              activeOpacity={0.85}
              onPress={() => handleUse(item)}
            >
              <Text style={styles.useText}>{isSelected ? 'Em uso' : 'Usar'}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={handleClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          {mode === 'upload' ? (
            <>
              <View style={styles.header}>
                <TouchableOpacity
                  style={styles.headerBack}
                  onPress={() => setMode('list')}
                  hitSlop={10}
                  accessibilityLabel="Voltar para a lista de sons"
                >
                  <MaterialIcons name="arrow-back" size={24} color="#fff" />
                  <Text style={styles.headerTitle}>Enviar música</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleClose} hitSlop={10} accessibilityLabel="Fechar">
                  <MaterialIcons name="close" size={26} color="#fff" />
                </TouchableOpacity>
              </View>
              <SoundUploadForm onDone={handleUploaded} onCancel={() => setMode('list')} />
            </>
          ) : (
            <>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Sons</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity
                style={styles.addPill}
                onPress={() => {
                  soundPreview.stop();
                  setMode('upload');
                }}
                activeOpacity={0.85}
                accessibilityLabel="Adicionar música ao catálogo"
              >
                <MaterialIcons name="add" size={18} color="#111" />
                <Text style={styles.addPillText}>Adicionar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleClose} hitSlop={10} accessibilityLabel="Fechar">
                <MaterialIcons name="close" size={26} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.searchBox}>
            <MaterialIcons name="search" size={20} color="rgba(255,255,255,0.6)" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar músicas"
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={styles.searchInput}
              returnKeyType="search"
            />
            {!!query && (
              <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                <MaterialIcons name="cancel" size={18} color="rgba(255,255,255,0.5)" />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.tabsWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabs}
              keyboardShouldPersistTaps="handled"
            >
              {SOUND_CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c.key}
                  style={[styles.chip, tab === c.key && styles.chipActive]}
                  onPress={() => setTab(c.key)}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.chipText, tab === c.key && styles.chipTextActive]} numberOfLines={1}>
                    {c.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {selectedId && onClear ? (
            <TouchableOpacity style={styles.clearRow} onPress={onClear} activeOpacity={0.85}>
              <MaterialIcons name="music-off" size={18} color="#ff6b6b" />
              <Text style={styles.clearText}>Remover som selecionado</Text>
            </TouchableOpacity>
          ) : null}

          <FlatList
            data={data}
            keyExtractor={(s) => s.id}
            renderItem={renderItem}
            style={styles.listView}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.empty}>
                <MaterialIcons name="library-music" size={40} color="rgba(255,255,255,0.35)" />
                <Text style={styles.emptyText}>
                  {tab === 'favorites' ? 'Nenhum som favoritado ainda' : 'Nenhum som encontrado'}
                </Text>
                {tab !== 'favorites' && (
                  <TouchableOpacity style={styles.emptyCta} onPress={() => setMode('upload')} activeOpacity={0.85}>
                    <Text style={styles.emptyCtaText}>Adicionar uma música</Text>
                  </TouchableOpacity>
                )}
              </View>
            }
          />
            </>
          )}
          {!!notice && (
            <View style={styles.notice} pointerEvents="none" accessibilityLiveRegion="polite">
              <MaterialIcons name="check-circle" size={18} color={ACCENT} />
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    height: '78%',
    backgroundColor: '#121212',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingBottom: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    marginTop: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  headerBack: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  addPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: ACCENT,
  },
  addPillText: { color: '#111', fontSize: 13, fontWeight: '800' },
  cancelMini: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)' },
  cancelMiniText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  deleteBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: '#E5383B' },
  emptyCta: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: 'rgba(192,249,60,0.16)',
  },
  emptyCtaText: { color: ACCENT, fontSize: 13, fontWeight: '800' },
  notice: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#242424',
    borderWidth: 1,
    borderColor: 'rgba(192,249,60,0.35)',
  },
  noticeText: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '600' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 0 },
  tabsWrap: { height: 52, flexShrink: 0, marginTop: 12, justifyContent: 'center' },
  tabs: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  chipActive: { backgroundColor: ACCENT },
  chipText: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#0b0b0b' },
  clearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 16,
    marginTop: 10,
  },
  clearText: { color: '#ff6b6b', fontSize: 13, fontWeight: '700' },
  listView: { flex: 1 },
  list: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 14,
    gap: 10,
  },
  rowSelected: { backgroundColor: 'rgba(192,249,60,0.08)' },
  cover: {
    width: 54,
    height: 54,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverEmoji: { fontSize: 24 },
  playBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1 },
  title: { color: '#fff', fontSize: 15, fontWeight: '700' },
  meta: { color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 3 },
  iconBtn: { padding: 4 },
  useBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: '#FF2D75',
  },
  useBtnSelected: { backgroundColor: '#3a3a3a' },
  useText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  empty: { alignItems: 'center', paddingTop: 50, gap: 10 },
  emptyText: { color: 'rgba(255,255,255,0.55)', fontSize: 14 },
});

export default SoundPicker;
