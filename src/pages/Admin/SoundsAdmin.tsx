import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSoundCatalog } from '../../hooks/useCatalogs';
import { soundCatalogService, type CatalogSound } from '../../services/catalogService';
import { SoundUploadForm } from '../../components/SoundUploadForm/SoundUploadForm';
import { SOUND_CATEGORIES, type SoundCategory } from '../../lib/soundCatalog';
import { soundPreview } from '../../services/soundService';
import {
  ACCENT,
  ChipRow,
  EmptyState,
  FormActions,
  Label,
  ListSkeleton,
  Sheet,
  StatusBadge,
  type Notify,
} from './adminUi';
import { styles } from './Admin.styles';

const CATS = SOUND_CATEGORIES.filter((c) => c.key !== 'all' && c.key !== 'favorites') as {
  key: SoundCategory;
  label: string;
}[];

type Origin = 'all' | 'official' | 'community';

type EditForm = { id: string; title: string; artist: string; category: SoundCategory; storagePath: string | null };

export function SoundsAdmin({ notify }: { notify: Notify }) {
  const { tracks, loading, reload } = useSoundCatalog({ includeInactive: true });
  const [origin, setOrigin] = useState<Origin>('all');
  const [uploading, setUploading] = useState(false);
  const [edit, setEdit] = useState<EditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(soundPreview.getState());

  useEffect(() => soundPreview.subscribe(setPreview), []);
  useEffect(() => () => soundPreview.release(), []);

  const isCommunity = (t: CatalogSound) => !!t.storagePath?.startsWith('users/');
  const community = useMemo(() => tracks.filter(isCommunity).length, [tracks]);
  const visible = useMemo(
    () =>
      tracks.filter((t) =>
        origin === 'all' ? true : origin === 'community' ? isCommunity(t) : !isCommunity(t)
      ),
    [tracks, origin]
  );

  const openEdit = (s: CatalogSound) => {
    soundPreview.stop();
    setError('');
    setEdit({ id: s.id, title: s.title, artist: s.artist, category: s.category, storagePath: s.storagePath ?? null });
  };

  const saveEdit = async () => {
    if (!edit) return;
    setError('');
    if (!edit.title.trim()) return setError('Informe o título da música.');
    setSaving(true);
    try {
      await soundCatalogService.updateMeta(edit.id, { title: edit.title, artist: edit.artist, category: edit.category });
      setEdit(null);
      reload();
      notify('Música atualizada para todos');
    } catch (e: any) {
      setError(e?.message || 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  const removeEdit = async () => {
    if (!edit) return;
    setSaving(true);
    try {
      await soundCatalogService.remove({ id: edit.id, storagePath: edit.storagePath });
      setEdit(null);
      reload();
      notify('Música excluída do catálogo');
    } catch (e: any) {
      setError(e?.message || 'Não foi possível excluir.');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (s: CatalogSound, active: boolean) => {
    try {
      if (!active) soundPreview.stop();
      await soundCatalogService.setActive(s.id, active);
      reload();
      notify(active ? `${s.title} voltou para o catálogo` : `${s.title} ficou oculta`);
    } catch (e: any) {
      notify(e?.message || 'Não foi possível alterar.', 'error');
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          Biblioteca de sons usada na câmera. Qualquer usuário pode enviar músicas pelo seletor de Sons. Aqui você
          modera: oculta ou exclui o que não deve aparecer.
        </Text>

        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => {
            soundPreview.stop();
            setUploading(true);
          }}
          activeOpacity={0.85}
        >
          <MaterialIcons name="upload-file" size={20} color="#111" />
          <Text style={styles.addBtnText}>Enviar música</Text>
        </TouchableOpacity>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <ChipRow
            value={origin}
            onChange={setOrigin}
            options={[
              { key: 'all' as Origin, label: `Todas (${tracks.length})` },
              { key: 'official' as Origin, label: `Oficiais (${tracks.length - community})` },
              { key: 'community' as Origin, label: `Da comunidade (${community})` },
            ]}
          />
        </ScrollView>

        {loading && tracks.length === 0 ? (
          <ListSkeleton />
        ) : visible.length === 0 ? (
          <EmptyState
            icon="library-music"
            title="Nenhuma música aqui"
            hint={origin === 'community' ? 'Quando os usuários enviarem músicas, elas aparecem aqui.' : 'Envie a primeira música.'}
          />
        ) : (
          visible.map((s) => {
            const playing = preview.playingId === s.id;
            const loadingPlay = preview.loadingId === s.id;
            return (
              <TouchableOpacity
                key={s.id}
                style={[styles.row, !s.active && styles.rowInactive]}
                onPress={() => openEdit(s)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Editar ${s.title}`}
              >
                <TouchableOpacity
                  style={[styles.thumb, { backgroundColor: s.color }]}
                  onPress={() => soundPreview.toggle(s.id, s.url)}
                  activeOpacity={0.85}
                  accessibilityLabel={playing ? `Pausar ${s.title}` : `Ouvir ${s.title}`}
                >
                  {loadingPlay ? (
                    <ActivityIndicator color="#fff" />
                  ) : playing ? (
                    <MaterialIcons name="pause" size={28} color="#fff" />
                  ) : (
                    <Text style={styles.thumbEmoji}>{s.emoji}</Text>
                  )}
                </TouchableOpacity>
                <View style={styles.rowInfo}>
                  <Text style={[styles.rowTitle, playing && { color: ACCENT }]} numberOfLines={1}>
                    {s.title}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[s.artist, CATS.find((c) => c.key === s.category)?.label].filter(Boolean).join(' · ')}
                  </Text>
                  {isCommunity(s) ? (
                    <StatusBadge text={`Enviada por ${s.uploaderName || 'usuário'}`} tone="accent" />
                  ) : null}
                </View>
                <Switch
                  value={s.active}
                  onValueChange={(v) => toggle(s, v)}
                  trackColor={{ false: '#3e3e3e', true: '#6F0175' }}
                  thumbColor={s.active ? '#FFFFFF' : '#f4f3f4'}
                  accessibilityLabel={`${s.title} visível no catálogo`}
                />
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <Sheet visible={uploading} title="Enviar música" onClose={() => setUploading(false)}>
        <SoundUploadForm
          embedded
          requireRights={false}
          onCancel={() => setUploading(false)}
          onDone={() => {
            setUploading(false);
            reload();
            notify('Música adicionada ao catálogo de todos');
          }}
        />
      </Sheet>

      <Sheet visible={!!edit} title="Editar música" onClose={() => setEdit(null)} busy={saving}>
        {edit && (
          <>
            <Label>Título</Label>
            <TextInput
              style={styles.input}
              value={edit.title}
              onChangeText={(title) => setEdit({ ...edit, title })}
              placeholder="Nome da música"
              placeholderTextColor="rgba(255,255,255,0.4)"
              maxLength={80}
              editable={!saving}
            />
            <Label>Artista</Label>
            <TextInput
              style={styles.input}
              value={edit.artist}
              onChangeText={(artist) => setEdit({ ...edit, artist })}
              placeholder="Nome do artista"
              placeholderTextColor="rgba(255,255,255,0.4)"
              maxLength={80}
              editable={!saving}
            />
            <Label>Categoria</Label>
            <ChipRow
              value={edit.category}
              onChange={(category) => setEdit({ ...edit, category })}
              options={CATS}
              disabled={saving}
            />
            <FormActions
              saving={saving}
              onSave={saveEdit}
              saveLabel="Salvar alterações"
              error={error}
              onDelete={removeEdit}
              deleteLabel="Excluir música"
            />
          </>
        )}
      </Sheet>
    </>
  );
}
