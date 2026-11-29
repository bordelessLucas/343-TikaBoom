import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '../../routes/NavigationContext';
import { useSafePad } from '../../hooks/useSafePad';
import { adminService } from '../../services/adminService';
import { RealGiftsAdmin } from './RealGiftsAdmin';
import { LiveGiftsAdmin } from './LiveGiftsAdmin';
import { SoundsAdmin } from './SoundsAdmin';
import { WithdrawalsAdmin } from './WithdrawalsAdmin';
import type { Notify } from './adminUi';
import { LIME, styles } from './Admin.styles';

type Tab = 'real' | 'live' | 'sounds' | 'withdrawals';

const TABS: { key: Tab; label: string; icon: keyof typeof MaterialIcons.glyphMap }[] = [
  { key: 'real', label: 'Presentes', icon: 'redeem' },
  { key: 'live', label: 'Efeitos', icon: 'movie-creation' },
  { key: 'sounds', label: 'Sons', icon: 'library-music' },
  { key: 'withdrawals', label: 'Saques', icon: 'payments' },
];

export const Admin = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad();

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('real');
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'error' } | null>(null);

  // Transição entre abas: o conteúdo desliza no sentido da navegação (o cabeçalho e as abas ficam parados)
  const slide = useRef(new Animated.Value(1)).current;
  const dir = useRef(1);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    adminService.isAdmin(true).then(setAllowed);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const changeTab = (next: Tab) => {
    if (next === tab) return;
    dir.current = TABS.findIndex((t) => t.key === next) > TABS.findIndex((t) => t.key === tab) ? 1 : -1;
    slide.setValue(0);
    setTab(next);
    Animated.timing(slide, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const notify = useCallback<Notify>((message, kind = 'ok') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, kind });
    toastTimer.current = setTimeout(() => setToast(null), 3400);
  }, []);

  const header = (
    <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
      <TouchableOpacity
        onPress={() => navigate('Settings')}
        style={styles.backButton}
        accessibilityRole="button"
        accessibilityLabel="Voltar para Configurações"
      >
        <MaterialIcons name="arrow-back" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.headerTitle} accessibilityRole="header">
        Painel do Admin
      </Text>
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

      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => changeTab(t.key)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <MaterialIcons name={t.icon} size={20} color={active ? LIME : 'rgba(255,255,255,0.6)'} />
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Animated.View
        style={[
          styles.body,
          {
            opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
            transform: [
              { translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [28 * dir.current, 0] }) },
            ],
          },
        ]}
      >
        {tab === 'real' && <RealGiftsAdmin notify={notify} />}
        {tab === 'live' && <LiveGiftsAdmin notify={notify} />}
        {tab === 'sounds' && <SoundsAdmin notify={notify} />}
        {tab === 'withdrawals' && <WithdrawalsAdmin notify={notify} />}
      </Animated.View>

      {toast && (
        <View
          style={[styles.toast, toast.kind === 'error' && styles.toastError]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <MaterialIcons
            name={toast.kind === 'error' ? 'error-outline' : 'check-circle'}
            size={22}
            color={toast.kind === 'error' ? '#FF8A8A' : LIME}
          />
          <Text style={styles.toastText}>{toast.message}</Text>
        </View>
      )}
    </LinearGradient>
  );
};
