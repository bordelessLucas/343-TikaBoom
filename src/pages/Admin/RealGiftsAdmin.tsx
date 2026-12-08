import React, { useMemo, useState } from 'react';
import { Image, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRealGiftCatalog } from '../../hooks/useCatalogs';
import { realGiftCatalogService, type CatalogRealGift } from '../../services/catalogService';
import {
  REAL_GIFT_CATEGORIES,
  formatBRL,
  getRealGiftCategory,
  type RealGiftCategoryId,
} from '../../lib/realGiftCatalog';
import {
  ChipRow,
  EmptyState,
  FormActions,
  Hint,
  Label,
  ListSkeleton,
  PhotoPicker,
  Sheet,
  StatusBadge,
  VideoPicker,
  pickImageAsset,
  pickVideoAsset,
  type Notify,
} from './adminUi';
import { styles } from './Admin.styles';

const SWATCHES = ['#2B2D42', '#3A0CA3', '#1B4332', '#1D3557', '#E5383B', '#0077B6', '#6A4C93', '#7B2CBF', '#FF6B35', '#2A9D8F', '#264653', '#8D99AE'];

/** "129,90" -> 12990 (centavos). NaN se inválido. */
function parsePriceToCents(text: string): number {
  const n = parseFloat(text.replace(/\s/g, '').replace('R$', '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

type Form = {
  id?: string;
  name: string;
  category: RealGiftCategoryId;
  price: string;
  emoji: string;
  swatch: string;
  /** foto já salva no servidor */
  imageUrl: string | null;
  imagePath: string | null;
  /** nova foto escolhida agora (local) */
  newImageUri: string | null;
  removeImage: boolean;
  videoUrl: string | null;
  videoPath: string | null;
  newVideoUri: string | null;
  removeVideo: boolean;
  videoInfo: string;
};

const emptyForm: Form = {
  name: '',
  category: 'camisa',
  price: '',
  emoji: '🎁',
  swatch: SWATCHES[0],
  imageUrl: null,
  imagePath: null,
  newImageUri: null,
  removeImage: false,
  videoUrl: null,
  videoPath: null,
  newVideoUri: null,
  removeVideo: false,
  videoInfo: '',
};

export function RealGiftsAdmin({ notify }: { notify: Notify }) {
  const { items, loading, reload } = useRealGiftCatalog({ includeInactive: true });
  const [filter, setFilter] = useState<RealGiftCategoryId | 'all'>('all');
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter((i) => i.category === filter)),
    [items, filter]
  );

  const open = (g?: CatalogRealGift) => {
    setError('');
    setForm(
      g
        ? {
            id: g.id,
            name: g.name,
            category: g.category,
            price: centsToInput(g.priceCents),
            emoji: g.emoji,
            swatch: g.swatch,
            imageUrl: g.imageUrl ?? null,
            imagePath: g.imagePath ?? null,
            newImageUri: null,
            removeImage: false,
            videoUrl: g.videoUrl ?? null,
            videoPath: g.videoPath ?? null,
            newVideoUri: null,
            removeVideo: false,
            videoInfo: '',
          }
        : emptyForm
    );
  };

  const shownPhoto = form ? form.newImageUri ?? (form.removeImage ? null : form.imageUrl) : null;
  const shownVideo = form ? form.newVideoUri ?? (form.removeVideo ? null : form.videoUrl) : null;

  const choosePhoto = async () => {
    setError('');
    try {
      const uri = await pickImageAsset([1, 1]);
      if (uri) setForm((f) => (f ? { ...f, newImageUri: uri, removeImage: false } : f));
    } catch (e: any) {
      setError(e?.message || 'Não foi possível abrir a galeria.');
    }
  };

  const chooseVideo = async () => {
    setError('');
    try {
      const v = await pickVideoAsset();
      if (!v) return;
      const info = [
        v.seconds ? `${v.seconds.toFixed(1).replace('.', ',')} s` : '',
        v.sizeBytes ? `${(v.sizeBytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      setForm((f) =>
        f ? { ...f, newVideoUri: v.uri, removeVideo: false, videoInfo: info } : f
      );
    } catch (e: any) {
      setError(e?.message || 'Não foi possível abrir o vídeo.');
    }
  };

  const save = async () => {
    if (!form) return;
    setError('');
    const cents = parsePriceToCents(form.price);
    if (!form.name.trim()) return setError('Informe o nome do presente.');
    if (!Number.isFinite(cents) || cents <= 0) return setError('Informe um preço válido (ex.: 129,90).');
    setSaving(true);
    try {
      await realGiftCatalogService.save({
        id: form.id,
        name: form.name,
        category: form.category,
        priceCents: cents,
        emoji: form.emoji,
        swatch: form.swatch,
        newImageUri: form.newImageUri || undefined,
        removeImage: form.removeImage && !form.newImageUri,
        currentImagePath: form.imagePath,
        newVideoUri: form.newVideoUri || undefined,
        removeVideo: form.removeVideo && !form.newVideoUri,
        currentVideoPath: form.videoPath,
      });
      setForm(null);
      reload();
      notify(form.id ? 'Presente atualizado para todos' : 'Presente criado e já visível para todos');
    } catch (e: any) {
      setError(e?.message || 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!form?.id) return;
    setSaving(true);
    try {
      await realGiftCatalogService.remove({
        id: form.id,
        imagePath: form.imagePath,
        videoPath: form.videoPath,
      });
      setForm(null);
      reload();
      notify('Presente excluído');
    } catch (e: any) {
      setError(e?.message || 'Não foi possível excluir.');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (g: CatalogRealGift, active: boolean) => {
    try {
      await realGiftCatalogService.setActive(g.id, active);
      reload();
      notify(active ? `${g.name} voltou para a galeria` : `${g.name} ficou oculto`);
    } catch (e: any) {
      notify(e?.message || 'Não foi possível alterar.', 'error');
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          Esses são os presentes físicos que os usuários enviam uns aos outros. Foto, preço e nome mudam na hora
          para todo mundo.
        </Text>

        <TouchableOpacity style={styles.addBtn} onPress={() => open()} activeOpacity={0.85}>
          <MaterialIcons name="add" size={20} color="#111" />
          <Text style={styles.addBtnText}>Novo presente</Text>
        </TouchableOpacity>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <ChipRow
            value={filter}
            onChange={setFilter}
            options={[
              { key: 'all' as const, label: `Todos (${items.length})` },
              ...REAL_GIFT_CATEGORIES.map((c) => ({ key: c.id, label: `${c.emoji} ${c.label}` })),
            ]}
          />
        </ScrollView>

        {loading && items.length === 0 ? (
          <ListSkeleton />
        ) : visible.length === 0 ? (
          <EmptyState
            icon="redeem"
            title="Nenhum presente aqui"
            hint="Toque em Novo presente para cadastrar o primeiro com foto e preço."
          />
        ) : (
          visible.map((g) => (
            <TouchableOpacity
              key={g.id}
              style={[styles.row, !g.active && styles.rowInactive]}
              onPress={() => open(g)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Editar ${g.name}`}
            >
              <View style={[styles.thumb, { backgroundColor: g.swatch }]}>
                {g.imageUrl ? (
                  <Image source={{ uri: g.imageUrl }} style={styles.thumbImg} resizeMode="cover" />
                ) : (
                  <Text style={styles.thumbEmoji}>{g.emoji}</Text>
                )}
              </View>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={styles.rowMeta}>{getRealGiftCategory(g.category).label}</Text>
                <Text style={styles.rowPrice}>{formatBRL(g.priceCents)}</Text>
              </View>
              <View style={styles.rowSide}>
                <Switch
                  value={g.active}
                  onValueChange={(v) => toggle(g, v)}
                  trackColor={{ false: '#3e3e3e', true: '#6F0175' }}
                  thumbColor={g.active ? '#FFFFFF' : '#f4f3f4'}
                  accessibilityLabel={`${g.name} visível na galeria`}
                />
                <View style={{ gap: 4, alignItems: 'flex-end' }}>
                  {!g.imageUrl && <StatusBadge text="Sem foto" />}
                  {!g.videoUrl && <StatusBadge text="Efeito ícone" />}
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Sheet visible={!!form} title={form?.id ? 'Editar presente' : 'Novo presente'} onClose={() => setForm(null)} busy={saving}>
        {form && (
          <>
            <Label>Foto do produto</Label>
            <PhotoPicker
              uri={shownPhoto}
              onPress={choosePhoto}
              onClear={() => setForm({ ...form, newImageUri: null, removeImage: true })}
              height={200}
              title="Tirar ou escolher foto"
              hint="Quadrada, com o produto bem visível. É o que o usuário vê ao escolher o presente."
              backgroundColor={form.swatch}
              disabled={saving}
            />

            <Label>Vídeo do efeito (live)</Label>
            <VideoPicker
              uri={shownVideo}
              onPress={chooseVideo}
              disabled={saving}
              caption={form.videoInfo || undefined}
            />
            {shownVideo ? (
              <TouchableOpacity
                onPress={() =>
                  setForm({
                    ...form,
                    newVideoUri: null,
                    removeVideo: true,
                    videoInfo: '',
                  })
                }
                disabled={saving}
                style={{ alignSelf: 'flex-start', marginTop: 6, marginBottom: 4 }}
              >
                <Text style={{ color: '#ff8a80', fontWeight: '700', fontSize: 13 }}>Remover vídeo</Text>
              </TouchableOpacity>
            ) : (
              <Hint>
                Opcional. Sem vídeo, na live o app anima o emoji/ícone do presente físico — bem claro e
                tranquilo.
              </Hint>
            )}

            <Label>Nome</Label>
            <TextInput
              style={styles.input}
              value={form.name}
              onChangeText={(name) => setForm({ ...form, name })}
              placeholder="Ex.: Camisa Premium"
              placeholderTextColor="rgba(255,255,255,0.4)"
              maxLength={60}
              editable={!saving}
            />

            <Label>Categoria</Label>
            <ChipRow
              value={form.category}
              onChange={(category) => setForm({ ...form, category })}
              disabled={saving}
              options={REAL_GIFT_CATEGORIES.map((c) => ({ key: c.id, label: `${c.emoji} ${c.label}` }))}
            />

            <View style={styles.twoCols}>
              <View style={{ flex: 1.3 }}>
                <Label>Preço (R$)</Label>
                <TextInput
                  style={styles.input}
                  value={form.price}
                  onChangeText={(price) => setForm({ ...form, price })}
                  placeholder="129,90"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  keyboardType="decimal-pad"
                  editable={!saving}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Label>Emoji (sem foto)</Label>
                <TextInput
                  style={styles.input}
                  value={form.emoji}
                  onChangeText={(emoji) => setForm({ ...form, emoji: emoji.slice(0, 4) })}
                  placeholder="🎁"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  editable={!saving}
                />
              </View>
            </View>

            <Label>Cor de fundo do card</Label>
            <View style={styles.swatchRow}>
              {SWATCHES.map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.swatch, { backgroundColor: c }, form.swatch === c && styles.swatchActive]}
                  onPress={() => setForm({ ...form, swatch: c })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: form.swatch === c }}
                  accessibilityLabel={`Cor ${c}`}
                />
              ))}
            </View>

            <Label>Como o usuário vai ver</Label>
            <View style={styles.previewWrap}>
              <View style={styles.previewCard}>
                <View style={[styles.previewThumb, { backgroundColor: form.swatch }]}>
                  {shownPhoto ? (
                    <Image source={{ uri: shownPhoto }} style={styles.thumbImg} resizeMode="cover" />
                  ) : (
                    <Text style={{ fontSize: 46 }}>{form.emoji || '🎁'}</Text>
                  )}
                </View>
                <Text style={styles.previewName} numberOfLines={1}>
                  {form.name.trim() || 'Nome do presente'}
                </Text>
                <Text style={styles.previewPrice}>
                  {Number.isFinite(parsePriceToCents(form.price)) ? formatBRL(parsePriceToCents(form.price)) : 'R$ 0,00'}
                </Text>
              </View>
            </View>
            <Hint>Ao salvar, o catálogo de todos os usuários atualiza sozinho.</Hint>

            <FormActions
              saving={saving}
              onSave={save}
              saveLabel={form.id ? 'Salvar alterações' : 'Criar presente'}
              error={error}
              onDelete={form.id ? remove : undefined}
              deleteLabel="Excluir presente"
            />
          </>
        )}
      </Sheet>
    </>
  );
}

