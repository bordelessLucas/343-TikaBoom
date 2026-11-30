import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '../../routes/NavigationContext';
import { useSafePad } from '../../hooks/useSafePad';
import { usePetData } from '../../hooks/usePetData';
import { petService, type Pet as PetModel, type PetItem, type PetSpecies } from '../../services/petService';
import {
  PET_SPECIES,
  SPECIES,
  KIND_META,
  STAT_META,
  levelProgress,
  petMessage,
  petMood,
  projectStats,
} from '../../lib/petConfig';
import { lightTapHaptic } from '../../lib/haptics';
import { PetAvatar, type PetActivity } from '../../components/Pet/PetAvatar';
import { PetActor } from '../../components/Pet/PetActor';
import { CareSheet } from '../../components/Pet/CareSheet';
import { HeartBurst, HeartBurstHandle } from '../../components/LiveTap/HeartBurst';
import {
  PAY,
  Button,
  Enter,
  Field,
  InlineError,
  PayHeader,
  Press,
  SectionTitle,
  Surface,
  money,
} from '../../components/PayUi/PayUi';
import type { PetItemKind } from '../../types/models';

const ACTIVITY_MS = 2200;

/* --------------------------------- Barra de status --------------------------------- */

function StatBar({ stat, value }: { stat: keyof typeof STAT_META; value: number }) {
  const meta = STAT_META[stat];
  const fill = useRef(new Animated.Value(value)).current;
  useEffect(() => {
    Animated.timing(fill, { toValue: value, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [value, fill]);
  const color = value >= 60 ? PAY.accent : value >= 30 ? PAY.warn : PAY.danger;
  const label = value >= 60 ? 'bem' : value >= 30 ? 'atenção' : 'urgente';

  return (
    <View style={s.statRow} accessible accessibilityLabel={`${meta.label} ${value} por cento, ${label}`}>
      <View style={[s.statIcon, { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
        <MaterialCommunityIcons name={meta.icon as any} size={18} color={color} />
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={s.statHead}>
          <Text style={s.statLabel}>{meta.label}</Text>
          <Text style={[s.statValue, { color }]}>{value}%</Text>
        </View>
        <View style={s.track}>
          <Animated.View
            style={[
              s.fill,
              {
                backgroundColor: color,
                width: fill.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'], extrapolate: 'clamp' }),
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------ Ação ------------------------------------ */

function ActionTile({
  icon,
  label,
  badge,
  urgent,
  onPress,
}: {
  icon: string;
  label: string;
  badge?: number;
  urgent?: boolean;
  onPress: () => void;
}) {
  return (
    <Press onPress={onPress} accessibilityLabel={label} style={s.tile}>
      <View style={[s.tileIcon, urgent && { backgroundColor: 'rgba(255,200,87,0.18)' }]}>
        <MaterialCommunityIcons name={icon as any} size={26} color={urgent ? PAY.warn : PAY.accent} />
        {badge ? (
          <View style={s.tileBadge}>
            <Text style={s.tileBadgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <Text style={s.tileLabel} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

/* ------------------------------------ Adoção ------------------------------------ */

function AdoptView({
  top,
  onBack,
  onAdopted,
}: {
  top: number;
  onBack: () => void;
  onAdopted: (pet: PetModel) => void;
}) {
  const [species, setSpecies] = useState<PetSpecies>('dog');
  const [name, setName] = useState(SPECIES.dog.suggestions[0]);
  const [touched, setTouched] = useState(false);
  const [reaction, setReaction] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = SPECIES[species];

  const pick = (sp: PetSpecies) => {
    if (sp === species) {
      setReaction((r) => r + 1);
      return;
    }
    setSpecies(sp);
    setReaction((r) => r + 1);
    if (!touched) setName(SPECIES[sp].suggestions[0]);
    lightTapHaptic(0);
  };

  const adopt = async () => {
    if (busy) return;
    const clean = name.trim();
    if (!clean) {
      setError('Dê um nome para o seu pet.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const pet = await petService.adopt(species, clean);
      onAdopted(pet);
    } catch (e: any) {
      setError(e?.message || 'Não foi possível adotar agora.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={{ flex: 1 }}>
      <PayHeader title="Adote um pet" onBack={onBack} paddingTop={top} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={s.adoptScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Enter>
            <LinearGradient colors={p.stage} style={s.adoptStage}>
              <View style={s.adoptGlow} />
              <PetAvatar key={species} species={species} size={210} mood="happy" reaction={reaction} />
            </LinearGradient>
          </Enter>

          <Enter delay={80}>
            <Text style={s.adoptTitle}>{p.label}</Text>
            <Text style={s.adoptTag}>{p.tagline}</Text>
          </Enter>

          <Enter delay={140}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {PET_SPECIES.map((sp) => {
                const active = sp === species;
                return (
                  <Press
                    key={sp}
                    onPress={() => pick(sp)}
                    accessibilityRole="radio"
                    accessibilityLabel={SPECIES[sp].label}
                    accessibilityState={{ selected: active }}
                    style={[s.speciesChip, active && s.speciesChipActive]}
                  >
                    <View style={[s.dot, { backgroundColor: SPECIES[sp].fur === '#FFFFFF' ? '#2B2630' : SPECIES[sp].fur }]} />
                    <Text style={[s.speciesText, active && { color: PAY.onAccent }]}>{SPECIES[sp].label}</Text>
                  </Press>
                );
              })}
            </ScrollView>
          </Enter>

          <Enter delay={200}>
            <Field
              label="Nome do pet"
              value={name}
              onChangeText={(t) => {
                setName(t.slice(0, 16));
                setTouched(true);
              }}
              maxLength={16}
              autoCapitalize="words"
              returnKeyType="done"
              onSubmitEditing={adopt}
              helper="Até 16 letras. Você escolhe uma vez."
            />
            <InlineError message={error} />
            <Button
              label={`Adotar ${name.trim() || 'pet'}`}
              icon="pets"
              onPress={adopt}
              loading={busy}
              loadingLabel="Adotando..."
              style={{ marginTop: 14 }}
            />
          </Enter>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

/* ------------------------------------ Principal ------------------------------------ */

export const Pet = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad(8, 16);
  const { width } = useWindowDimensions();
  const data = usePetData();
  const { pet, setPet, items, inventory, setInventory, balance, setBalance } = data;

  const stageW = width - 40;
  const petSize = Math.min(180, Math.round(stageW * 0.52));

  // desgaste ao vivo (mesma conta do servidor), atualiza a cada 30s
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const stats = useMemo(() => (pet ? projectStats(pet, now) : { hunger: 0, hygiene: 0, happiness: 0 }), [pet, now]);
  const mood = petMood(stats);

  const [activity, setActivity] = useState<PetActivity>('idle');
  const [fx, setFx] = useState<{ kind: PetItemKind; icon?: string } | null>(null);
  const [joy, setJoy] = useState(false);
  const [reaction, setReaction] = useState(0);
  const [sheetKind, setSheetKind] = useState<PetItemKind | null>(null);
  const [lastKind, setLastKind] = useState<PetItemKind>('food');
  const [levelUp, setLevelUp] = useState<number | null>(null);
  const [talk, setTalk] = useState<string | null>(null);
  const hearts = useRef<HeartBurstHandle>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    []
  );

  // balão de fala: muda com o humor e de tempos em tempos
  const [seed, setSeed] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSeed((v) => v + 1), 9000);
    return () => clearInterval(id);
  }, []);
  const speech = talk ?? petMessage(mood, seed);

  const bubble = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    bubble.setValue(0);
    Animated.timing(bubble, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [speech, bubble]);

  const openSheet = (k: PetItemKind) => {
    setLastKind(k);
    setSheetKind(k);
  };

  const handleUsed = (item: PetItem, next: PetModel) => {
    const before = pet ? levelProgress(pet.xp).level : 1;
    const after = levelProgress(next.xp).level;
    setPet(next);
    setNow(Date.now());
    setSheetKind(null);
    later(() => {
      setFx({ kind: item.kind, icon: item.icon });
      setActivity(item.kind === 'food' ? 'eat' : item.kind === 'bath' ? 'bath' : 'play');
      setTalk(
        item.kind === 'food' ? 'Nham nham! Delícia!' : item.kind === 'bath' ? 'Que cheirinho bom!' : 'Haha, de novo!'
      );
      lightTapHaptic(0);
    }, 320);
    later(() => {
      setActivity('idle');
      setFx(null);
      setJoy(true);
      hearts.current?.spawn(7, { x: stageW / 2, y: 190 });
      if (after > before) setLevelUp(after);
    }, 320 + ACTIVITY_MS);
    later(() => {
      setJoy(false);
      setTalk(null);
    }, 320 + ACTIVITY_MS + 2200);
    later(() => setLevelUp(null), 320 + ACTIVITY_MS + 3600);
  };

  const pokePet = (at: { x: number; y: number }) => {
    setReaction((r) => r + 1);
    setJoy(true);
    hearts.current?.spawn(3, { x: at.x, y: 150 + at.y });
    lightTapHaptic();
    later(() => setJoy(false), 1400);
  };

  const owned = (k: PetItemKind) => items.filter((i) => i.kind === k).reduce((n, i) => n + (inventory[i.id] || 0), 0);

  /* ------------------------------ estados de tela ------------------------------ */

  if (data.loading) {
    return (
      <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={s.center}>
        <ActivityIndicator color={PAY.accent} size="large" />
      </LinearGradient>
    );
  }

  if (data.error) {
    return (
      <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={{ flex: 1 }}>
        <PayHeader title="Meu pet" onBack={() => navigate('MyProfile')} paddingTop={safe.paddingTop} />
        <View style={s.errorWrap}>
          <InlineError message={data.error} />
          <Button label="Tentar de novo" icon="refresh" onPress={() => { data.reload(); }} style={{ marginTop: 14 }} />
        </View>
      </LinearGradient>
    );
  }

  if (!pet) {
    return (
      <AdoptView
        top={safe.paddingTop}
        onBack={() => navigate('MyProfile')}
        onAdopted={(p) => {
          setPet(p);
          setSeed((v) => v + 1);
        }}
      />
    );
  }

  const palette = SPECIES[pet.species];
  const lvl = levelProgress(pet.xp);
  const urgentKind: PetItemKind | null =
    mood === 'hungry' ? 'food' : mood === 'dirty' ? 'bath' : mood === 'sad' ? 'toy' : null;

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={{ flex: 1 }}>
      <PayHeader
        title="Meu pet"
        onBack={() => navigate('MyProfile')}
        paddingTop={safe.paddingTop}
        right={
          <Press onPress={() => navigate('Wallet')} accessibilityLabel={`Saldo ${money(balance)}. Abrir carteira`} style={s.balance}>
            <MaterialIcons name="account-balance-wallet" size={15} color={PAY.accent} />
            <Text style={s.balanceText}>{money(balance)}</Text>
          </Press>
        }
      />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: safe.paddingBottom + 24, gap: 18 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Cenário */}
        <Enter>
          <LinearGradient colors={palette.stage} style={[s.stage, { width: stageW }]}>
            <View style={s.stageGlow} />

            <View style={s.stageTop}>
              <View style={{ flex: 1 }}>
                <Text style={s.petName} numberOfLines={1}>
                  {pet.name}
                </Text>
                <Text style={s.petSpecies}>{palette.label}</Text>
              </View>
              <View style={s.levelBox} accessible accessibilityLabel={`Nível ${lvl.level}, faltam ${lvl.toNext} pontos para o próximo`}>
                <Text style={s.levelText}>Nv {lvl.level}</Text>
                <View style={s.xpTrack}>
                  <View style={[s.xpFill, { width: `${Math.max(4, Math.round(lvl.progress * 100))}%` }]} />
                </View>
              </View>
            </View>

            <Animated.View
              style={[
                s.bubble,
                {
                  opacity: bubble,
                  transform: [{ translateY: bubble.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
                },
              ]}
              accessibilityLiveRegion="polite"
            >
              <Text style={s.bubbleText} numberOfLines={2}>
                {speech}
              </Text>
              <View style={s.bubbleTail} />
            </Animated.View>

            <View style={s.floor} />
            <View style={s.petLane}>
              <PetActor
                species={pet.species}
                size={petSize}
                mood={mood}
                activity={activity}
                reaction={reaction}
                joy={joy}
                fx={fx}
                stageWidth={stageW}
                onPress={pokePet}
                accessibilityLabel={`Fazer carinho em ${pet.name}`}
              />
            </View>

            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <HeartBurst ref={hearts} />
            </View>

            {levelUp ? (
              <Enter style={s.levelUp} distance={-10}>
                <MaterialCommunityIcons name="star-four-points" size={16} color={PAY.onAccent} />
                <Text style={s.levelUpText}>Subiu para o nível {levelUp}</Text>
              </Enter>
            ) : null}
          </LinearGradient>
        </Enter>

        {/* Status */}
        <Enter delay={80}>
          <Surface style={{ gap: 16 }}>
            <StatBar stat="hunger" value={stats.hunger} />
            <StatBar stat="hygiene" value={stats.hygiene} />
            <StatBar stat="happiness" value={stats.happiness} />
          </Surface>
        </Enter>

        {/* Cuidar */}
        <Enter delay={140}>
          <SectionTitle>Cuidar do {pet.name}</SectionTitle>
          <View style={s.tiles}>
            <ActionTile
              icon={KIND_META.food.icon}
              label="Alimentar"
              badge={owned('food') || undefined}
              urgent={urgentKind === 'food'}
              onPress={() => openSheet('food')}
            />
            <ActionTile
              icon={KIND_META.bath.icon}
              label="Banho"
              badge={owned('bath') || undefined}
              urgent={urgentKind === 'bath'}
              onPress={() => openSheet('bath')}
            />
            <ActionTile
              icon={KIND_META.toy.icon}
              label="Brincar"
              badge={owned('toy') || undefined}
              urgent={urgentKind === 'toy'}
              onPress={() => openSheet('toy')}
            />
            <ActionTile icon="storefront-outline" label="Loja" onPress={() => openSheet(lastKind)} />
          </View>
        </Enter>

        <Enter delay={200}>
          <Surface style={s.liveTip}>
            <MaterialCommunityIcons name="video-wireless-outline" size={22} color={PAY.accent} />
            <View style={{ flex: 1 }}>
              <Text style={s.liveTipTitle}>Leve o {pet.name} para a LIVE</Text>
              <Text style={s.liveTipText}>
                Na tela de LIVE, toque em Pet. Ele aparece para todo mundo e pula a cada curtida.
              </Text>
            </View>
          </Surface>
        </Enter>
      </ScrollView>

      <CareSheet
        visible={sheetKind !== null}
        kind={sheetKind ?? lastKind}
        onKindChange={(k) => {
          setLastKind(k);
          setSheetKind(k);
        }}
        onClose={() => setSheetKind(null)}
        pet={pet}
        stats={stats}
        items={items}
        inventory={inventory}
        balanceCents={balance}
        onInventory={setInventory}
        onBalance={setBalance}
        onUsed={handleUsed}
      />
    </LinearGradient>
  );
};

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errorWrap: { padding: 20 },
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

  stage: {
    height: 330,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PAY.border,
  },
  stageGlow: {
    position: 'absolute',
    top: -70,
    right: -50,
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: 'rgba(192,249,60,0.07)',
  },
  stageTop: { flexDirection: 'row', alignItems: 'flex-start', padding: 16, gap: 12 },
  petName: { color: PAY.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.3 },
  petSpecies: { color: PAY.muted, fontSize: 13, marginTop: 2 },
  levelBox: { alignItems: 'flex-end', gap: 6 },
  levelText: { color: PAY.accent, fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  xpTrack: { width: 76, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' },
  xpFill: { height: 5, borderRadius: 3, backgroundColor: PAY.accent },

  bubble: {
    position: 'absolute',
    top: 78,
    alignSelf: 'center',
    maxWidth: '78%',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  bubbleText: { color: '#1b1530', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  bubbleTail: {
    position: 'absolute',
    bottom: -6,
    alignSelf: 'center',
    width: 12,
    height: 12,
    backgroundColor: '#FFFFFF',
    transform: [{ rotate: '45deg' }],
    borderRadius: 2,
  },

  floor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 74,
    backgroundColor: 'rgba(0,0,0,0.24)',
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
  },
  petLane: { position: 'absolute', left: 0, bottom: 10 },

  levelUp: {
    position: 'absolute',
    top: 62,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: PAY.accent,
  },
  levelUpText: { color: PAY.onAccent, fontSize: 12, fontWeight: '900' },

  statRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  statHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  statLabel: { color: PAY.text, fontSize: 14, fontWeight: '700' },
  statValue: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },

  tiles: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: PAY.radius,
    backgroundColor: PAY.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PAY.border,
  },
  tileIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(192,249,60,0.1)',
  },
  tileBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAY.accent,
  },
  tileBadgeText: { color: PAY.onAccent, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  tileLabel: { color: PAY.text, fontSize: 12, fontWeight: '700' },

  liveTip: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  liveTipTitle: { color: PAY.text, fontSize: 14, fontWeight: '800' },
  liveTipText: { color: PAY.muted, fontSize: 12, marginTop: 3, lineHeight: 17 },

  adoptScroll: { padding: 20, gap: 16, paddingBottom: 48 },
  adoptStage: {
    height: 290,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 18,
    overflow: 'hidden',
  },
  adoptGlow: {
    position: 'absolute',
    top: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(192,249,60,0.07)',
  },
  adoptTitle: { color: PAY.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
  adoptTag: { color: PAY.muted, fontSize: 14, marginTop: 4 },
  speciesChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: PAY.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PAY.border,
  },
  speciesChipActive: { backgroundColor: PAY.accent, borderColor: PAY.accent },
  speciesText: { color: PAY.text, fontSize: 13, fontWeight: '700' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
});
