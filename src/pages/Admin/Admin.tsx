import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useNavigation } from '../../routes/NavigationContext';
import { useSafePad } from '../../hooks/useSafePad';
import { useAppDialog } from '../../components/AppDialog/AppDialog';
import { useRealGiftCatalog, useSoundCatalog } from '../../hooks/useCatalogs';
import { adminService } from '../../services/adminService';
import {
  realGiftCatalogService,
  soundCatalogService,
  type CatalogRealGift,
  type CatalogSound,
} from '../../services/catalogService';
import { soundPreview } from '../../services/soundService';
import {
  REAL_GIFT_CATEGORIES,
  formatBRL,
  getRealGiftCategory,
  type RealGiftCategoryId,
} from '../../lib/realGiftCatalog';
import { SOUND_CATEGORIES, type SoundCategory } from '../../lib/soundCatalog';
import { LIME, styles } from './Admin.styles';

type Tab = 'gifts' | 'sounds';

const SWATCHES = ['#2B2D42', '#3A0CA3', '#1B4332', '#1D3557', '#E5383B', '#0077B6', '#6A4C93', '#7B2CBF', '#FF6B35', '#2A9D8F', '#264653', '#8D99AE'];
const SOUND_CATS = SOUND_CATEGORIES.filter((c) => c.key !== 'all' && c.key !== 'favorites') as {
  key: SoundCategory;
  label: string;
}[];

/** "129,90" -> 12990 (centavos). NaN se inválido. */
function parsePriceToCents(text: string): number {
  const n = parseFloat(text.replace(/\s/g, '').replace('R$', '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

type GiftForm = {
  id?: string;
  name: string;
  category: RealGiftCategoryId;
  price: string;
  emoji: string;
  swatch: string;
};

type SoundForm = {
  id?: string;
  title: string;
  artist: string;
  category: SoundCategory;
  file?: { uri: string; name: string; mime: string };
};

const emptyGift: GiftForm = { name: '', category: 'camisa', price: '', emoji: '🎁', swatch: SWATCHES[0] };
const emptySound: SoundForm = { title: '', artist: '', category: 'pop' };

export const Admin = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad();
  const { dialog, showDialog } = useAppDialog();

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('gifts');

  useEffect(() => {
    adminService.isAdmin(true).then(setAllowed);
  }, []);

  const gifts = useRealGiftCatalog({ includeInactive: true, enabled: allowed === true });
  const sounds = useSoundCatalog({ includeInactive: true, enabled: allowed === true });

  /* ---- presentes ---- */
  const [giftForm, setGiftForm] = useState<GiftForm | null>(null);
  const [soundForm, setSoundForm] = useState<SoundForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [preview, setPreview] = useState(soundPreview.getState());
  useEffect(() => soundPreview.subscribe(setPreview), []);
  useEffect(() => () => soundPreview.release(), []);

  const openGiftForm = (g?: CatalogRealGift) => {
    setFormError('');
    setGiftForm(
      g
        ? { id: g.id, name: g.name, category: g.category, price: centsToInput(g.priceCents), emoji: g.emoji, swatch: g.swatch }
        : emptyGift
    );
  };

  const saveGift = async () => {
    if (!giftForm) return;
    setFormError('');
    const cents = parsePriceToCents(giftForm.price);
    if (!giftForm.name.trim()) return setFormError('Informe o nome do presente.');
    if (!Number.isFinite(cents) || cents <= 0) return setFormError('Informe um preço válido (ex.: 129,90).');
    setSaving(true);
    try {
      await realGiftCatalogService.save({
        id: giftForm.id,
        name: giftForm.name,
        category: giftForm.category,
        priceCents: cents,
        emoji: giftForm.emoji,
        swatch: giftForm.swatch,
      });
      setGiftForm(null);
      gifts.reload();
    } catch (e: any) {
      setFormError(e?.message || 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  const toggleGift = async (g: CatalogRealGift, active: boolean) => {
    try {
      await realGiftCatalogService.setActive(g.id, active);
      gifts.reload();
    } catch (e: any) {
      showDialog({ title: 'Erro', message: e?.message || 'Não foi possível alterar.', icon: 'error-outline' });
    }
  };

  const deleteGift = (g: CatalogRealGift) => {
    showDialog({
      title: 'Excluir presente?',
      message: `"${g.name}" sai da galeria de todos os usuários. Pedidos já feitos não são afetados.`,
      icon: 'delete-outline',
      buttons: [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await realGiftCatalogService.remove(g.id);
              gifts.reload();
            } catch (e: any) {
              setTimeout(
                () => showDialog({ title: 'Erro', message: e?.message || 'Não foi possível excluir.', icon: 'error-outline' }),
                350
              );
            }
          },
        },
      ],
    });
  };

  /* ---- sons ---- */
  const openSoundForm = (s?: CatalogSound) => {
    setFormError('');
    setSoundForm(s ? { id: s.id, title: s.title, artist: s.artist, category: s.category } : emptySound);
  };

  const pickAudio = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      const base = a.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
      setSoundForm((f) =>
        f
          ? {
              ...f,
              file: { uri: a.uri, name: a.name, mime: a.mimeType || 'audio/mpeg' },
              title: f.title || base,
            }
          : f
      );
      setFormError('');
    } catch (e: any) {
      setFormError(e?.message || 'Não foi possível abrir o arquivo.');
    }
  };

  const saveSound = async () => {
    if (!soundForm) return;
    setFormError('');
    if (!soundForm.title.trim()) return setFormError('Informe o título da música.');
    if (!soundForm.id && !soundForm.file) return setFormError('Escolha o arquivo de áudio (mp3, m4a, wav...).');
    setSaving(true);
    try {
      const meta = { title: soundForm.title, artist: soundForm.artist, category: soundForm.category };
      if (soundForm.id) {
        await soundCatalogService.updateMeta(soundForm.id, meta);
      } else if (soundForm.file) {
        await soundCatalogService.upload({
          uri: soundForm.file.uri,
          fileName: soundForm.file.name,
          contentType: soundForm.file.mime,
          meta,
        });
      }
      setSoundForm(null);
      sounds.reload();
    } catch (e: any) {
      setFormError(e?.message || 'Não foi possível salvar a música.');
    } finally {
      setSaving(false);
    }
  };

  const toggleSound = async (s: CatalogSound, active: boolean) => {
    try {
      if (!active) soundPreview.stop();
      await soundCatalogService.setActive(s.id, active);
      sounds.reload();
    } catch (e: any) {
      showDialog({ title: 'Erro', message: e?.message || 'Não foi possível alterar.', icon: 'error-outline' });
    }
  };

  const deleteSound = (s: CatalogSound) => {
    showDialog({
      title: 'Excluir música?',
      message: `"${s.title}" sai da biblioteca de todos os usuários. Vídeos que já usam essa música podem ficar sem som.`,
      icon: 'delete-outline',
      buttons: [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              soundPreview.stop();
              await soundCatalogService.remove(s);
              sounds.reload();
            } catch (e: any) {
              setTimeout(
                () => showDialog({ title: 'Erro', message: e?.message || 'Não foi possível excluir.', icon: 'error-outline' }),
                350
              );
            }
          },
        },
      ],
    });
  };

  const header = (
    <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
      <TouchableOpacity onPress={() => navigate('Settings')} style={styles.backButton}>
        <MaterialIcons name="arrow-back" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Painel do Admin</Text>
      <View style={{ width: 24 }} />
    </View>
  );

  if (allowed === null) {
    return (
      <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator color={LIME} />
        </View>
      </LinearGradient>
    );
  }

  if (!allowed) {
    return (
      <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
        {header}
        <View style={styles.center}>
          <MaterialIcons name="lock" size={44} color="rgba(255,255,255,0.5)" />
          <Text style={styles.deniedTitle}>Acesso restrito</Text>
          <Text style={styles.deniedText}>Esta área é exclusiva para administradores do TikaBoom.</Text>
        </View>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
      {header}

      <View style={styles.tabs}>
        {(
          [
            ['gifts', 'Presentes reais'],
            ['sounds', 'Sons'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <TouchableOpacity key={k} style={[styles.tab, tab === k && styles.tabActive]} onPress={() => setTab(k)}>
            <Text style={[styles.tabText, tab === k && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'gifts' ? (
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          <Text style={[styles.hint, { marginHorizontal: 0 }]}>
            Mudanças aparecem na hora para todos os usuários. Itens desativados ficam escondidos da galeria.
          </Text>
          <TouchableOpacity style={[styles.addBtn, { marginHorizontal: 0 }]} onPress={() => openGiftForm()}>
            <MaterialIcons name="add" size={20} color="#111" />
            <Text style={styles.addBtnText}>Novo presente</Text>
          </TouchableOpacity>

          {gifts.items.length === 0 && (
            <View style={styles.empty}>
              <MaterialIcons name="redeem" size={40} color="rgba(255,255,255,0.35)" />
              <Text style={styles.emptyText}>Nenhum presente cadastrado</Text>
            </View>
          )}

          {gifts.items.map((g) => (
            <View key={g.id} style={[styles.row, !g.active && styles.rowInactive]}>
              <View style={[styles.cover, { backgroundColor: g.swatch }]}>
                <Text style={styles.coverEmoji}>{g.emoji}</Text>
              </View>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={styles.rowMeta}>
                  {getRealGiftCategory(g.category).label} · {formatBRL(g.priceCents)}
                </Text>
              </View>
              <Switch
                value={g.active}
                onValueChange={(v) => toggleGift(g, v)}
                trackColor={{ false: '#3e3e3e', true: '#6F0175' }}
                thumbColor={g.active ? '#FFFFFF' : '#f4f3f4'}
              />
              <TouchableOpacity style={styles.iconBtn} onPress={() => openGiftForm(g)}>
                <MaterialIcons name="edit" size={22} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.iconBtn} onPress={() => deleteGift(g)}>
                <MaterialIcons name="delete-outline" size={22} color="#FF6B6B" />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          <Text style={[styles.hint, { marginHorizontal: 0 }]}>
            Envie arquivos de áudio (até 30 MB). A música entra na biblioteca de todos os usuários na hora. Use
            apenas músicas que você tem direito de distribuir.
          </Text>
          <TouchableOpacity style={[styles.addBtn, { marginHorizontal: 0 }]} onPress={() => openSoundForm()}>
            <MaterialIcons name="upload-file" size={20} color="#111" />
            <Text style={styles.addBtnText}>Enviar música</Text>
          </TouchableOpacity>

          {sounds.tracks.length === 0 && (
            <View style={styles.empty}>
              <MaterialIcons name="library-music" size={40} color="rgba(255,255,255,0.35)" />
              <Text style={styles.emptyText}>Nenhuma música cadastrada</Text>
            </View>
          )}

          {sounds.tracks.map((s) => {
            const playing = preview.playingId === s.id;
            const loading = preview.loadingId === s.id;
            return (
              <View key={s.id} style={[styles.row, !s.active && styles.rowInactive]}>
                <TouchableOpacity
                  style={[styles.cover, { backgroundColor: s.color }]}
                  onPress={() => soundPreview.toggle(s.id, s.url)}
                  activeOpacity={0.85}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : playing ? (
                    <MaterialIcons name="pause" size={26} color="#fff" />
                  ) : (
                    <Text style={styles.coverEmoji}>{s.emoji}</Text>
                  )}
                </TouchableOpacity>
                <View style={styles.rowInfo}>
                  <Text style={[styles.rowTitle, playing && { color: LIME }]} numberOfLines={1}>
                    {s.title}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[s.artist, SOUND_CATS.find((c) => c.key === s.category)?.label].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Switch
                  value={s.active}
                  onValueChange={(v) => toggleSound(s, v)}
                  trackColor={{ false: '#3e3e3e', true: '#6F0175' }}
                  thumbColor={s.active ? '#FFFFFF' : '#f4f3f4'}
                />
                <TouchableOpacity style={styles.iconBtn} onPress={() => openSoundForm(s)}>
                  <MaterialIcons name="edit" size={22} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity style={styles.iconBtn} onPress={() => deleteSound(s)}>
                  <MaterialIcons name="delete-outline" size={22} color="#FF6B6B" />
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Formulário: presente real */}
      <Modal visible={!!giftForm} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setGiftForm(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => !saving && setGiftForm(null)} />
          {giftForm && (
            <View style={styles.sheet}>
              <View style={styles.handle} />
              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>{giftForm.id ? 'Editar presente' : 'Novo presente'}</Text>
                <TouchableOpacity onPress={() => !saving && setGiftForm(null)} hitSlop={10}>
                  <MaterialIcons name="close" size={26} color="#fff" />
                </TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
                <Text style={styles.label}>Nome</Text>
                <TextInput
                  style={styles.input}
                  value={giftForm.name}
                  onChangeText={(name) => setGiftForm({ ...giftForm, name })}
                  placeholder="Ex.: Camisa Premium"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                />

                <Text style={styles.label}>Categoria</Text>
                <View style={styles.chipsRow}>
                  {REAL_GIFT_CATEGORIES.map((c) => (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.chip, giftForm.category === c.id && styles.chipActive]}
                      onPress={() => setGiftForm({ ...giftForm, category: c.id })}
                    >
                      <Text style={[styles.chipText, giftForm.category === c.id && styles.chipTextActive]}>
                        {c.emoji} {c.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Preço (R$)</Text>
                <TextInput
                  style={styles.input}
                  value={giftForm.price}
                  onChangeText={(price) => setGiftForm({ ...giftForm, price })}
                  placeholder="129,90"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  keyboardType="decimal-pad"
                />

                <Text style={styles.label}>Emoji</Text>
                <TextInput
                  style={styles.input}
                  value={giftForm.emoji}
                  onChangeText={(emoji) => setGiftForm({ ...giftForm, emoji: emoji.slice(0, 4) })}
                  placeholder="🎁"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                />

                <Text style={styles.label}>Cor do card</Text>
                <View style={styles.swatchRow}>
                  {SWATCHES.map((c) => (
                    <TouchableOpacity
                      key={c}
                      style={[styles.swatch, { backgroundColor: c }, giftForm.swatch === c && styles.swatchActive]}
                      onPress={() => setGiftForm({ ...giftForm, swatch: c })}
                    />
                  ))}
                </View>

                {!!formError && <Text style={styles.errorText}>{formError}</Text>}

                <TouchableOpacity
                  style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
                  onPress={saveGift}
                  disabled={saving}
                >
                  {saving ? <ActivityIndicator color="#111" /> : <Text style={styles.saveBtnText}>Salvar</Text>}
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>

      {/* Formulário: som */}
      <Modal visible={!!soundForm} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setSoundForm(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => !saving && setSoundForm(null)} />
          {soundForm && (
            <View style={styles.sheet}>
              <View style={styles.handle} />
              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>{soundForm.id ? 'Editar música' : 'Enviar música'}</Text>
                <TouchableOpacity onPress={() => !saving && setSoundForm(null)} hitSlop={10}>
                  <MaterialIcons name="close" size={26} color="#fff" />
                </TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
                {!soundForm.id && (
                  <>
                    <Text style={styles.label}>Arquivo de áudio</Text>
                    <TouchableOpacity style={styles.filePick} onPress={pickAudio} activeOpacity={0.85}>
                      <MaterialIcons name="audiotrack" size={24} color={LIME} />
                      <Text style={styles.filePickText} numberOfLines={1}>
                        {soundForm.file ? soundForm.file.name : 'Toque para escolher (mp3, m4a, wav)'}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}

                <Text style={styles.label}>Título</Text>
                <TextInput
                  style={styles.input}
                  value={soundForm.title}
                  onChangeText={(title) => setSoundForm({ ...soundForm, title })}
                  placeholder="Nome da música"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                />

                <Text style={styles.label}>Artista</Text>
                <TextInput
                  style={styles.input}
                  value={soundForm.artist}
                  onChangeText={(artist) => setSoundForm({ ...soundForm, artist })}
                  placeholder="Nome do artista"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                />

                <Text style={styles.label}>Categoria</Text>
                <View style={styles.chipsRow}>
                  {SOUND_CATS.map((c) => (
                    <TouchableOpacity
                      key={c.key}
                      style={[styles.chip, soundForm.category === c.key && styles.chipActive]}
                      onPress={() => setSoundForm({ ...soundForm, category: c.key })}
                    >
                      <Text style={[styles.chipText, soundForm.category === c.key && styles.chipTextActive]}>
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {!!formError && <Text style={styles.errorText}>{formError}</Text>}

                <TouchableOpacity
                  style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
                  onPress={saveSound}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#111" />
                  ) : (
                    <Text style={styles.saveBtnText}>{soundForm.id ? 'Salvar' : 'Enviar'}</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>

      {dialog}
    </LinearGradient>
  );
};
