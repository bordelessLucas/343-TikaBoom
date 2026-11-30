import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { PAY, Press, InlineError, money } from '../PayUi/PayUi';
import { useAppDialog } from '../AppDialog/AppDialog';
import { useNavigation } from '../../routes/NavigationContext';
import { petService, PetError, type Pet, type PetItem } from '../../services/petService';
import { InsufficientFundsError } from '../../services/walletService';
import { KIND_META } from '../../lib/petConfig';
import { lightTapHaptic } from '../../lib/haptics';
import type { PetItemKind } from '../../types/models';

type Props = {
  visible: boolean;
  kind: PetItemKind;
  onKindChange: (k: PetItemKind) => void;
  onClose: () => void;
  pet: Pet;
  /** Valores já projetados com o desgaste atual */
  stats: { hunger: number; hygiene: number; happiness: number };
  items: PetItem[];
  inventory: Record<string, number>;
  balanceCents: number;
  onInventory: (next: Record<string, number>) => void;
  onBalance: (cents: number) => void;
  /** Item usado: a tela principal anima e atualiza o pet */
  onUsed: (item: PetItem, pet: Pet) => void;
};

const KINDS: PetItemKind[] = ['food', 'bath', 'toy'];

const EFFECT_LABEL: Record<string, string> = {
  hunger: 'Fome',
  hygiene: 'Higiene',
  happiness: 'Alegria',
};

function effects(item: PetItem) {
  return (['hunger', 'hygiene', 'happiness'] as const)
    .filter((k) => item[k] !== 0)
    .map((k) => ({ key: k, text: `${EFFECT_LABEL[k]} ${item[k] > 0 ? '+' : ''}${item[k]}`, up: item[k] > 0 }));
}

export function CareSheet({
  visible,
  kind,
  onKindChange,
  onClose,
  pet,
  stats,
  items,
  inventory,
  balanceCents,
  onInventory,
  onBalance,
  onUsed,
}: Props) {
  const { navigate } = useNavigation();
  const { dialog, showDialog } = useAppDialog();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // Entrada da folha
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) return;
    setNotice(null);
    slide.setValue(0);
    Animated.timing(slide, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [visible, slide]);

  const list = useMemo(() => items.filter((i) => i.kind === kind), [items, kind]);
  const stockByKind = useMemo(() => {
    const out: Record<string, number> = { food: 0, bath: 0, toy: 0 };
    for (const it of items) out[it.kind] += inventory[it.id] || 0;
    return out;
  }, [items, inventory]);

  const showError = (e: any) => {
    setNotice({ tone: 'error', text: e?.message || 'Não foi possível concluir.' });
  };

  const buy = async (item: PetItem) => {
    if (busy) return;
    setBusy(item.id + ':buy');
    setNotice(null);
    try {
      const qty = await petService.buy(item, 1);
      onInventory({ ...inventory, [item.id]: qty });
      onBalance(Math.max(0, balanceCents - item.priceCents));
      lightTapHaptic(0);
      setNotice({ tone: 'ok', text: `${item.name} comprado. Você tem ${qty}.` });
    } catch (e: any) {
      if (e instanceof InsufficientFundsError) {
        showDialog({
          emoji: '💸',
          title: 'Saldo insuficiente',
          message:
            e.balanceCents <= 0
              ? `Você não tem dinheiro na plataforma. ${item.name} custa ${money(e.requiredCents)}.`
              : `Seu saldo é ${money(e.balanceCents)} e ${item.name} custa ${money(e.requiredCents)}.`,
          buttons: [
            { text: 'Agora não', style: 'cancel' },
            {
              text: 'Adicionar dinheiro',
              onPress: () => {
                onClose();
                navigate('Deposit');
              },
            },
          ],
        });
      } else {
        showError(e);
      }
    } finally {
      setBusy(null);
    }
  };

  const use = async (item: PetItem) => {
    if (busy) return;
    setBusy(item.id + ':use');
    setNotice(null);
    try {
      const next = await petService.use(item);
      onInventory({ ...inventory, [item.id]: Math.max(0, (inventory[item.id] || 0) - 1) });
      onUsed(item, next);
    } catch (e: any) {
      if (e instanceof PetError && e.code === 'NO_STOCK') {
        onInventory({ ...inventory, [item.id]: 0 });
      }
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [380, 0] });

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar loja" />
        <Animated.View style={[s.sheet, { transform: [{ translateY }] }]}>
          <View style={s.handle} />
          <View style={s.headRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.title} accessibilityRole="header">
                Loja do {pet.name}
              </Text>
              <Text style={s.sub}>Compre, guarde e use quando precisar.</Text>
            </View>
            <View style={s.balance} accessibilityLabel={`Saldo ${money(balanceCents)}`}>
              <MaterialIcons name="account-balance-wallet" size={15} color={PAY.accent} />
              <Text style={s.balanceText}>{money(balanceCents)}</Text>
            </View>
            <Press onPress={onClose} accessibilityLabel="Fechar" style={s.close}>
              <MaterialIcons name="close" size={20} color={PAY.text} />
            </Press>
          </View>

          <View style={s.tabs} accessibilityRole="tablist">
            {KINDS.map((k) => {
              const active = k === kind;
              return (
                <Press
                  key={k}
                  accessibilityRole="tab"
                  accessibilityLabel={KIND_META[k].label}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setNotice(null);
                    onKindChange(k);
                  }}
                  style={[s.tab, active && s.tabActive]}
                >
                  <MaterialCommunityIcons
                    name={KIND_META[k].icon as any}
                    size={18}
                    color={active ? PAY.onAccent : PAY.text}
                  />
                  <Text style={[s.tabText, active && { color: PAY.onAccent }]}>{KIND_META[k].label}</Text>
                  {stockByKind[k] > 0 ? (
                    <View style={[s.tabBadge, active && { backgroundColor: PAY.onAccent }]}>
                      <Text style={[s.tabBadgeText, active && { color: PAY.accent }]}>{stockByKind[k]}</Text>
                    </View>
                  ) : null}
                </Press>
              );
            })}
          </View>

          {notice ? (
            notice.tone === 'error' ? (
              <InlineError message={notice.text} />
            ) : (
              <View style={s.okBox} accessibilityLiveRegion="polite">
                <MaterialIcons name="check-circle" size={18} color={PAY.accent} />
                <Text style={s.okText}>{notice.text}</Text>
              </View>
            )
          ) : null}

          <ScrollView
            style={{ maxHeight: 360 }}
            contentContainerStyle={{ gap: 10, paddingBottom: 6 }}
            showsVerticalScrollIndicator={false}
          >
            {list.length === 0 ? (
              <Text style={s.empty}>Nenhum item disponível agora.</Text>
            ) : (
              list.map((item) => {
                const owned = inventory[item.id] || 0;
                const stat = KIND_META[item.kind].stat;
                const notNeeded = stats[stat] >= 96;
                const buying = busy === item.id + ':buy';
                const using = busy === item.id + ':use';
                return (
                  <View key={item.id} style={s.row}>
                    <View style={s.iconWrap}>
                      <MaterialCommunityIcons name={item.icon as any} size={26} color={PAY.accent} />
                    </View>
                    <View style={{ flex: 1, gap: 5 }}>
                      <Text style={s.itemName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <View style={s.chips}>
                        {effects(item).map((e) => (
                          <View key={e.key} style={[s.chip, !e.up && s.chipDown]}>
                            <Text style={[s.chipText, !e.up && { color: PAY.warn }]}>{e.text}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                    <View style={s.actions}>
                      <Press
                        onPress={() => use(item)}
                        disabled={owned < 1 || notNeeded || !!busy}
                        accessibilityLabel={`Usar ${item.name}${owned ? `, você tem ${owned}` : ''}`}
                        style={[s.useBtn, (owned < 1 || notNeeded) && s.btnOff]}
                      >
                        <Text style={s.useText} numberOfLines={1}>
                          {using ? 'Usando...' : notNeeded && owned > 0 ? 'Não precisa' : `Usar${owned ? ` (${owned})` : ''}`}
                        </Text>
                      </Press>
                      <Press
                        onPress={() => buy(item)}
                        disabled={!!busy}
                        accessibilityLabel={`Comprar ${item.name} por ${money(item.priceCents)}`}
                        style={s.buyBtn}
                      >
                        <Text style={s.buyText} numberOfLines={1}>
                          {buying ? 'Comprando...' : money(item.priceCents)}
                        </Text>
                      </Press>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </Animated.View>
        {dialog}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(5,2,14,0.6)' },
  sheet: {
    backgroundColor: '#1a1530',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: PAY.border,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: PAY.text, fontSize: 18, fontWeight: '800' },
  sub: { color: PAY.muted, fontSize: 12, marginTop: 2 },
  balance: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 999,
    backgroundColor: PAY.surfaceStrong,
  },
  balanceText: { color: PAY.text, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAY.surface,
  },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    height: 42,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PAY.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PAY.border,
  },
  tabActive: { backgroundColor: PAY.accent, borderColor: PAY.accent },
  tabText: { color: PAY.text, fontSize: 13, fontWeight: '700' },
  tabBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAY.accent,
  },
  tabBadgeText: { color: PAY.onAccent, fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] },
  okBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(192,249,60,0.1)',
  },
  okText: { color: PAY.text, fontSize: 13, flex: 1 },
  empty: { color: PAY.muted, textAlign: 'center', paddingVertical: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: PAY.radius,
    backgroundColor: PAY.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PAY.border,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(192,249,60,0.1)',
  },
  itemName: { color: PAY.text, fontSize: 15, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  chip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(192,249,60,0.12)' },
  chipDown: { backgroundColor: PAY.warnBg },
  chipText: { color: PAY.accent, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  actions: { gap: 6, width: 104 },
  useBtn: {
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAY.accent,
    paddingHorizontal: 8,
  },
  btnOff: { opacity: 0.35 },
  useText: { color: PAY.onAccent, fontSize: 12, fontWeight: '800' },
  buyBtn: {
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    paddingHorizontal: 8,
  },
  buyText: { color: PAY.text, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
