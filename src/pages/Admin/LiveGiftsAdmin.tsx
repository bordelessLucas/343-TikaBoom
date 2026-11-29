import React, { useState } from 'react';
import { Image, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useLiveGiftCatalog } from '../../hooks/useCatalogs';
import { liveGiftCatalogService, type CatalogLiveGift } from '../../services/catalogService';
import { COIN_VALUE_CENTS, coinsToCents, formatCents } from '../../services/walletService';
import {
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

/** "12,50" -> 1250 centavos. NaN se inválido. */
function parsePriceToCents(text: string): number {
  const n = parseFloat(text.replace(/\s/g, '').replace('R$', '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
const coinsToInput = (coins: number) => (coinsToCents(coins) / 100).toFixed(2).replace('.', ',');
const centsToCoins = (cents: number) => Math.max(1, Math.round(cents / COIN_VALUE_CENTS));

type Form = {
  id?: string;
  name: string;
  price: string;
  imageUrl: string | null;
  imagePath: string | null;
  videoUrl: string | null;
  videoPath: string | null;
  newImageUri: string | null;
  newVideoUri: string | null;
  videoInfo: string;
};

const emptyForm: Form = {
  name: '',
  price: '',
  imageUrl: null,
  imagePath: null,
  videoUrl: null,
  videoPath: null,
  newImageUri: null,
  newVideoUri: null,
  videoInfo: '',
};

/** Presentes de live com vídeo: o usuário envia na live e o efeito toca na tela. */
export function LiveGiftsAdmin({ notify }: { notify: Notify }) {
  const { gifts, loading, reload } = useLiveGiftCatalog({ includeInactive: true });
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const open = (g?: CatalogLiveGift) => {
    setError('');
    setForm(
      g
        ? {
            id: g.id,
            name: g.name,
            price: coinsToInput(g.price),
            imageUrl: g.imageUrl,
            imagePath: g.imagePath ?? null,
            videoUrl: g.videoUrl,
            videoPath: g.videoPath ?? null,
            newImageUri: null,
            newVideoUri: null,
            videoInfo: '',
          }
        : emptyForm
    );
  };

  const shownImage = form ? form.newImageUri ?? form.imageUrl : null;
  const shownVideo = form ? form.newVideoUri ?? form.videoUrl : null;
  const priceCents = form ? parsePriceToCents(form.price) : NaN;

  const chooseImage = async () => {
    setError('');
    try {
      const uri = await pickImageAsset([1, 1]);
      if (uri) setForm((f) => (f ? { ...f, newImageUri: uri } : f));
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
      setForm((f) => (f ? { ...f, newVideoUri: v.uri, videoInfo: info } : f));
    } catch (e: any) {
      setError(e?.message || 'Não foi possível abrir o vídeo.');
    }
  };

  const save = async () => {
    if (!form) return;
    setError('');
    if (!form.name.trim()) return setError('Informe o nome do presente.');
    if (!Number.isFinite(priceCents) || priceCents <= 0) return setError('Informe um preço válido (ex.: 25,00).');
    if (!shownImage) return setError('Escolha a imagem do presente (aparece na lista da live).');
    if (!shownVideo) return setError('Escolha o vídeo do efeito (toca na tela quando o presente é enviado).');
    setSaving(true);
    try {
      await liveGiftCatalogService.save({
        id: form.id,
        name: form.name,
        price: centsToCoins(priceCents),
        newImageUri: form.newImageUri || undefined,
        newVideoUri: form.newVideoUri || undefined,
        current: {
          imagePath: form.imagePath,
          videoPath: form.videoPath,
          imageUrl: form.imageUrl ?? '',
          videoUrl: form.videoUrl ?? '',
        },
      });
      setForm(null);
      reload();
      notify(form.id ? 'Presente atualizado nas lives' : 'Presente criado e já disponível nas lives');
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
      await liveGiftCatalogService.remove({ id: form.id, imagePath: form.imagePath, videoPath: form.videoPath });
      setForm(null);
      reload();
      notify('Presente excluído');
    } catch (e: any) {
      setError(e?.message || 'Não foi possível excluir.');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (g: CatalogLiveGift, active: boolean) => {
    try {
      await liveGiftCatalogService.setActive(g.id, active);
      reload();
      notify(active ? `${g.name} voltou para as lives` : `${g.name} ficou oculto`);
    } catch (e: any) {
      notify(e?.message || 'Não foi possível alterar.', 'error');
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          Presentes com vídeo que os fãs enviam durante a live. Os que você criar aparecem junto com os que já
          existem no app, para todos os usuários.
        </Text>

        <TouchableOpacity style={styles.addBtn} onPress={() => open()} activeOpacity={0.85}>
          <MaterialIcons name="add" size={20} color="#111" />
          <Text style={styles.addBtnText}>Novo presente com vídeo</Text>
        </TouchableOpacity>

        {loading && gifts.length === 0 ? (
          <ListSkeleton />
        ) : gifts.length === 0 ? (
          <EmptyState
            icon="movie-creation"
            title="Nenhum presente novo ainda"
            hint="Crie um com imagem, preço e o vídeo que toca na tela quando alguém envia."
          />
        ) : (
          gifts.map((g) => (
            <TouchableOpacity
              key={g.id}
              style={[styles.row, !g.active && styles.rowInactive]}
              onPress={() => open(g)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Editar ${g.name}`}
            >
              <View style={[styles.thumb, { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
                <Image source={{ uri: g.imageUrl }} style={styles.thumbImg} resizeMode="contain" />
              </View>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={styles.rowMeta}>Efeito em vídeo</Text>
                <Text style={styles.rowPrice}>{formatCents(coinsToCents(g.price))}</Text>
              </View>
              <View style={styles.rowSide}>
                <Switch
                  value={g.active}
                  onValueChange={(v) => toggle(g, v)}
                  trackColor={{ false: '#3e3e3e', true: '#6F0175' }}
                  thumbColor={g.active ? '#FFFFFF' : '#f4f3f4'}
                  accessibilityLabel={`${g.name} disponível nas lives`}
                />
                {!g.active && <StatusBadge text="Oculto" />}
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Sheet
        visible={!!form}
        title={form?.id ? 'Editar presente com vídeo' : 'Novo presente com vídeo'}
        onClose={() => setForm(null)}
        busy={saving}
      >
        {form && (
          <>
            <Label>Vídeo do efeito</Label>
            <VideoPicker uri={shownVideo} onPress={chooseVideo} disabled={saving} caption={form.videoInfo || undefined} />
            <Hint>Toca no centro da tela, sobre a live, quando alguém envia o presente.</Hint>

            <Label>Imagem do presente</Label>
            <PhotoPicker
              uri={shownImage}
              onPress={chooseImage}
              height={150}
              title="Tirar ou escolher imagem"
              hint="Quadrada, com fundo transparente (PNG) fica melhor."
              backgroundColor="rgba(255,255,255,0.06)"
              disabled={saving}
              contain
            />

            <Label>Nome</Label>
            <TextInput
              style={styles.input}
              value={form.name}
              onChangeText={(name) => setForm({ ...form, name })}
              placeholder="Ex.: Dragão de Fogo"
              placeholderTextColor="rgba(255,255,255,0.4)"
              maxLength={40}
              editable={!saving}
            />

            <Label>Preço (R$)</Label>
            <TextInput
              style={styles.input}
              value={form.price}
              onChangeText={(price) => setForm({ ...form, price })}
              placeholder="25,00"
              placeholderTextColor="rgba(255,255,255,0.4)"
              keyboardType="decimal-pad"
              editable={!saving}
            />
            <Hint>É descontado do saldo de quem envia.</Hint>

            <Label>Como aparece na live</Label>
            <View style={styles.previewWrap}>
              <View style={styles.liveCard}>
                {shownImage ? (
                  <Image source={{ uri: shownImage }} style={styles.liveCardImg} resizeMode="contain" />
                ) : (
                  <View style={[styles.liveCardImg, { alignItems: 'center', justifyContent: 'center' }]}>
                    <MaterialIcons name="card-giftcard" size={36} color="rgba(255,255,255,0.4)" />
                  </View>
                )}
                <Text style={styles.previewName} numberOfLines={1}>
                  {form.name.trim() || 'Nome'}
                </Text>
                <Text style={[styles.previewPrice, { color: 'rgba(255,255,255,0.65)', fontWeight: '600' }]}>
                  {Number.isFinite(priceCents) ? formatCents(coinsToCents(centsToCoins(priceCents))) : 'R$ 0,00'}
                </Text>
              </View>
            </View>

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
