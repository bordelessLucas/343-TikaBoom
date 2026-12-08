import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  FlatList,
  Modal,
  TextInput,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, type ScreenName } from '../../routes/NavigationContext';
import { useSafePad } from '../../hooks/useSafePad';
import { auth } from '../../lib/supabase';
import { usersService, type UserProfile } from '../../services/usersService';
import { SHOE_SIZES, CLOTHING_SIZES } from '../../services/giftProfileService';
import {
  realGiftService,
  STATUS_LABEL,
  type RealGiftOrder,
  type RealGiftRecipient,
} from '../../services/realGiftService';
import {
  REAL_GIFT_CATEGORIES,
  getRealGiftCategory,
  formatBRL,
  type RealGiftCategoryId,
  type RealGiftItem,
} from '../../lib/realGiftCatalog';
import { useRealGiftCatalog } from '../../hooks/useCatalogs';
import { useAppDialog } from '../../components/AppDialog/AppDialog';
import { InsufficientFundsError, formatCents } from '../../services/walletService';
import { styles } from './RealGifts.styles';

type Tab = 'gallery' | 'sent' | 'received';

function toRecipient(u: UserProfile): RealGiftRecipient {
  return {
    id: u.uid,
    name: u.displayName || u.username,
    username: u.username,
    photoURL: u.photoURL,
  };
}

function Avatar({ name, uri, size = 40 }: { name: string; uri?: string; size?: number }) {
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={styles.avatarFallbackText}>{(name || '?').slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export const RealGifts = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad();

  const [tab, setTab] = useState<Tab>('gallery');
  const [category, setCategory] = useState<RealGiftCategoryId | 'all'>('all');
  const [recipient, setRecipient] = useState<RealGiftRecipient | null>(null);

  const [selectedItem, setSelectedItem] = useState<RealGiftItem | null>(null);
  const [size, setSize] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const { dialog, showDialog } = useAppDialog();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<UserProfile[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);

  const [sent, setSent] = useState<RealGiftOrder[]>([]);
  const [received, setReceived] = useState<RealGiftOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [backTo, setBackTo] = useState<ScreenName>('Settings');
  const [preferredItemId, setPreferredItemId] = useState<string | null>(null);

  useEffect(() => {
    realGiftService.consumeEntry().then((entry) => {
      if (entry.recipient) setRecipient(entry.recipient);
      setBackTo(entry.backTo as ScreenName);
      if (entry.preferredItemId) setPreferredItemId(entry.preferredItemId);
    });
  }, []);

  const loadOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const [s, r] = await Promise.all([realGiftService.listSent(), realGiftService.listReceived()]);
      setSent(s);
      setReceived(r);
    } catch (e: any) {
      console.warn('real gifts orders:', e?.message);
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'gallery') loadOrders();
  }, [tab, loadOrders]);

  const openPicker = async () => {
    setPickerOpen(true);
    if (friends.length > 0) return;
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setLoadingFriends(true);
    try {
      setFriends(await usersService.getFollowing(uid));
    } finally {
      setLoadingFriends(false);
    }
  };

  useEffect(() => {
    const term = search.trim();
    if (!pickerOpen || term.length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const found = await usersService.searchUsersByName(term, 15);
      setResults(found.filter((u) => u.uid !== auth.currentUser?.uid));
    }, 300);
    return () => clearTimeout(t);
  }, [search, pickerOpen]);

  const pickRecipient = (u: UserProfile) => {
    setRecipient(toRecipient(u));
    setPickerOpen(false);
    setSearch('');
  };

  // Catálogo vem do servidor e atualiza sozinha quando o admin altera
  const { items: catalogItems } = useRealGiftCatalog();
  const items = useMemo(
    () => (category === 'all' ? catalogItems : catalogItems.filter((i) => i.category === category)),
    [category, catalogItems]
  );

  useEffect(() => {
    if (!preferredItemId || catalogItems.length === 0) return;
    const pref = catalogItems.find((i) => i.id === preferredItemId);
    if (pref) {
      setSelectedItem(pref);
      setPreferredItemId(null);
    }
  }, [preferredItemId, catalogItems]);

  const sizeKind = selectedItem ? getRealGiftCategory(selectedItem.category).sizeKind : 'none';
  const sizeOptions =
    sizeKind === 'shoe' ? SHOE_SIZES : sizeKind === 'clothing' ? (CLOTHING_SIZES as string[]) : [];

  const openItem = (item: RealGiftItem) => {
    setSelectedItem(item);
    setSize('');
    setMessage('');
    setFormError('');
  };

  const confirmSend = async () => {
    if (!selectedItem) return;
    setFormError('');
    if (!recipient) {
      setFormError('Escolha para quem enviar o presente.');
      return;
    }
    if (sizeOptions.length > 0 && !size) {
      setFormError('Selecione o tamanho.');
      return;
    }
    setSending(true);
    try {
      const sentItem = selectedItem;
      await realGiftService.send({ item: sentItem, recipient, size, message });
      const itemName = sentItem.name;
      const to = recipient.name;
      setSelectedItem(null);
      loadOrders();

      const fromLive = backTo === 'LiveWatch' || backTo === 'Live' || backTo === 'CreateVideo';
      if (fromLive) {
        await realGiftService.queueLiveEffect({
          id: `real_${sentItem.id}_${Date.now()}`,
          name: sentItem.name,
          imageUri: sentItem.imageUrl || undefined,
          videoUri: sentItem.videoUrl || undefined,
          emoji: sentItem.emoji,
          swatch: sentItem.swatch,
          senderName: auth.currentUser?.displayName || 'Você',
          targetName: to,
          isRealGift: true,
        });
        setTimeout(() => navigate(backTo), 280);
        return;
      }

      // espera o sheet fechar antes de abrir o dialog do app (evita modal sobre modal)
      setTimeout(
        () =>
          showDialog({
            emoji: '🎁',
            title: 'Presente criado!',
            message: `${itemName} para ${to}. O valor foi descontado do seu saldo.`,
            buttons: [
              { text: 'Ver enviados', style: 'cancel', onPress: () => setTab('sent') },
              { text: 'Continuar' },
            ],
          }),
        350
      );
    } catch (e: any) {
      if (e instanceof InsufficientFundsError) {
        setSelectedItem(null); // fecha o sheet antes de abrir o dialog do app
        setTimeout(
          () =>
            showDialog({
              emoji: '💸',
              title: 'Saldo insuficiente',
              message:
                e.balanceCents <= 0
                  ? `Você não tem dinheiro na plataforma. Este presente custa ${formatCents(e.requiredCents)}.`
                  : `Seu saldo é ${formatCents(e.balanceCents)} e o presente custa ${formatCents(e.requiredCents)}. Adicione dinheiro para continuar.`,
              buttons: [
                { text: 'Agora não', style: 'cancel' },
                { text: 'Adicionar dinheiro', onPress: () => navigate('Deposit') },
              ],
            }),
          350
        );
      } else {
        setFormError(e?.message || 'Não foi possível enviar o presente.');
      }
    } finally {
      setSending(false);
    }
  };

  const cancelOrder = (order: RealGiftOrder) => {
    showDialog({
      icon: 'remove-shopping-cart',
      title: 'Cancelar pedido',
      message: `Cancelar "${order.itemName}"?`,
      buttons: [
        { text: 'Não', style: 'cancel' },
        {
          text: 'Cancelar pedido',
          style: 'destructive',
          onPress: async () => {
            try {
              await realGiftService.cancel(order.id);
              loadOrders();
            } catch (e: any) {
              showDialog({
                icon: 'error-outline',
                title: 'Erro',
                message: e?.message || 'Não foi possível cancelar.',
              });
            }
          },
        },
      ],
    });
  };

  const renderItem = ({ item }: { item: RealGiftItem }) => (
    <TouchableOpacity style={styles.itemCard} activeOpacity={0.85} onPress={() => openItem(item)}>
      <View style={[styles.itemThumb, { backgroundColor: item.swatch }]}>
        {item.imageUrl ? (
          <Image
            source={{ uri: item.imageUrl }}
            style={styles.itemPhoto}
            resizeMode="cover"
            accessibilityLabel={`Foto de ${item.name}`}
          />
        ) : (
          <Text style={styles.itemEmoji}>{item.emoji}</Text>
        )}
      </View>
      <Text style={styles.itemName} numberOfLines={1}>
        {item.name}
      </Text>
      <Text style={styles.itemPrice}>{formatBRL(item.priceCents)}</Text>
    </TouchableOpacity>
  );

  const renderOrder = (order: RealGiftOrder, mode: 'sent' | 'received') => (
    <View key={order.id} style={styles.orderCard}>
      <View style={{ flex: 1 }}>
        <Text style={styles.orderTitle} numberOfLines={1}>
          {order.itemName}
          {order.size ? ` · ${order.size}` : ''}
        </Text>
        <Text style={styles.orderMeta}>
          {formatBRL(order.priceCents)} · {STATUS_LABEL[order.status]}
        </Text>
        {!!order.message && (
          <Text style={styles.orderMessage} numberOfLines={2}>
            “{order.message}”
          </Text>
        )}
      </View>
      {mode === 'sent' && order.status === 'pending_payment' && (
        <TouchableOpacity style={styles.cancelBtn} onPress={() => cancelOrder(order)}>
          <Text style={styles.cancelBtnText}>Cancelar</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
      <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
        <TouchableOpacity onPress={() => navigate(backTo)} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Presentes Reais</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.tabs}>
        {(
          [
            ['gallery', 'Galeria'],
            ['sent', 'Enviados'],
            ['received', 'Recebidos'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <TouchableOpacity
            key={id}
            style={[styles.tab, tab === id && styles.tabActive]}
            onPress={() => setTab(id)}
          >
            <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'gallery' ? (
        <>
          <TouchableOpacity style={styles.recipientBar} onPress={openPicker} activeOpacity={0.85}>
            {recipient ? (
              <Avatar name={recipient.name} uri={recipient.photoURL} size={32} />
            ) : (
              <MaterialIcons name="card-giftcard" size={26} color="#C0F93C" />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.recipientLabel}>Enviar para</Text>
              <Text style={styles.recipientName} numberOfLines={1}>
                {recipient
                  ? `${recipient.name} (@${recipient.username})${recipient.liveId ? ' · na live' : ''}`
                  : 'Escolher amigo'}
              </Text>
            </View>
            <MaterialIcons name="swap-horiz" size={22} color="#C0F93C" />
          </TouchableOpacity>

          <View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              <TouchableOpacity
                style={[styles.chip, category === 'all' && styles.chipActive]}
                onPress={() => setCategory('all')}
              >
                <Text style={[styles.chipText, category === 'all' && styles.chipTextActive]}>Todos</Text>
              </TouchableOpacity>
              {REAL_GIFT_CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.chip, category === c.id && styles.chipActive]}
                  onPress={() => setCategory(c.id)}
                >
                  <Text style={[styles.chipText, category === c.id && styles.chipTextActive]}>
                    {c.emoji} {c.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <FlatList
            data={items}
            keyExtractor={(i) => i.id}
            numColumns={2}
            renderItem={renderItem}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.gridContent}
            showsVerticalScrollIndicator={false}
          />
        </>
      ) : (
        <ScrollView contentContainerStyle={styles.ordersContent}>
          {loadingOrders ? (
            <ActivityIndicator color="#C0F93C" style={{ marginTop: 30 }} />
          ) : (tab === 'sent' ? sent : received).length === 0 ? (
            <Text style={styles.empty}>
              {tab === 'sent' ? 'Você ainda não enviou presentes.' : 'Nenhum presente recebido ainda.'}
            </Text>
          ) : (
            (tab === 'sent' ? sent : received).map((o) => renderOrder(o, tab as 'sent' | 'received'))
          )}
        </ScrollView>
      )}

      {/* Detalhe / envio */}
      <Modal
        visible={!!selectedItem && !pickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedItem(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setSelectedItem(null)}
          />
          {selectedItem && (
            <View style={styles.sheet}>
              {selectedItem.imageUrl ? (
                <View style={[styles.sheetHero, { backgroundColor: selectedItem.swatch }]}>
                  <Image
                    source={{ uri: selectedItem.imageUrl }}
                    style={styles.sheetHeroImg}
                    resizeMode="cover"
                    accessibilityLabel={`Foto de ${selectedItem.name}`}
                  />
                </View>
              ) : null}
              <View style={styles.sheetHead}>
                {!selectedItem.imageUrl && (
                  <View style={[styles.sheetThumb, { backgroundColor: selectedItem.swatch }]}>
                    <Text style={{ fontSize: 34 }}>{selectedItem.emoji}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetTitle}>{selectedItem.name}</Text>
                  <Text style={styles.sheetPrice}>{formatBRL(selectedItem.priceCents)}</Text>
                </View>
              </View>

              <TouchableOpacity style={styles.sheetRecipient} onPress={openPicker}>
                <MaterialIcons name="person" size={20} color="#C0F93C" />
                <Text style={styles.sheetRecipientText} numberOfLines={1}>
                  {recipient ? `Para: ${recipient.name} (@${recipient.username})` : 'Escolher para quem enviar'}
                </Text>
                <MaterialIcons name="chevron-right" size={20} color="#999" />
              </TouchableOpacity>

              {sizeOptions.length > 0 && (
                <>
                  <Text style={styles.sheetLabel}>
                    Tamanho {sizeKind === 'shoe' ? '(calçado)' : '(roupa)'}
                  </Text>
                  <View style={styles.sizeRow}>
                    {sizeOptions.map((s) => (
                      <TouchableOpacity
                        key={s}
                        style={[styles.sizeChip, size === s && styles.sizeChipActive]}
                        onPress={() => setSize(s)}
                      >
                        <Text style={[styles.sizeChipText, size === s && styles.sizeChipTextActive]}>{s}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.sheetLabel}>Mensagem (opcional)</Text>
              <TextInput
                style={styles.messageInput}
                value={message}
                onChangeText={setMessage}
                placeholder="Escreva um recado carinhoso…"
                placeholderTextColor="rgba(255,255,255,0.4)"
                maxLength={140}
                multiline
              />

              {!!formError && (
                <View style={styles.formError}>
                  <MaterialIcons name="error-outline" size={16} color="#FF6B6B" />
                  <Text style={styles.formErrorText}>{formError}</Text>
                </View>
              )}

              <TouchableOpacity
                style={[styles.sendBtn, sending && { opacity: 0.6 }]}
                onPress={confirmSend}
                disabled={sending}
              >
                {sending ? (
                  <ActivityIndicator color="#111" />
                ) : (
                  <Text style={styles.sendBtnText}>Enviar presente · {formatBRL(selectedItem.priceCents)}</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>

      {/* Escolher amigo */}
      <Modal
        visible={pickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setPickerOpen(false)}
          />
          <View style={[styles.sheet, { maxHeight: '75%' }]}>
            <View style={styles.pickerHead}>
              <Text style={styles.sheetTitle}>Enviar para…</Text>
              <TouchableOpacity onPress={() => setPickerOpen(false)}>
                <MaterialIcons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Buscar por nome ou @usuario"
              placeholderTextColor="rgba(255,255,255,0.4)"
              autoCapitalize="none"
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              {loadingFriends ? (
                <ActivityIndicator color="#C0F93C" style={{ marginVertical: 20 }} />
              ) : (
                <>
                  {search.trim().length >= 2 ? (
                    results.length === 0 ? (
                      <Text style={styles.empty}>Ninguém encontrado</Text>
                    ) : (
                      results.map((u) => (
                        <TouchableOpacity key={u.uid} style={styles.userRow} onPress={() => pickRecipient(u)}>
                          <Avatar name={u.displayName} uri={u.photoURL} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.userName}>{u.displayName}</Text>
                            <Text style={styles.userHandle}>@{u.username}</Text>
                          </View>
                        </TouchableOpacity>
                      ))
                    )
                  ) : (
                    <>
                      <Text style={styles.pickerSection}>Quem você segue</Text>
                      {friends.length === 0 ? (
                        <Text style={styles.empty}>Você ainda não segue ninguém. Use a busca.</Text>
                      ) : (
                        friends.map((u) => (
                          <TouchableOpacity key={u.uid} style={styles.userRow} onPress={() => pickRecipient(u)}>
                            <Avatar name={u.displayName} uri={u.photoURL} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.userName}>{u.displayName}</Text>
                              <Text style={styles.userHandle}>@{u.username}</Text>
                            </View>
                          </TouchableOpacity>
                        ))
                      )}
                    </>
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      {dialog}
    </LinearGradient>
  );
};
