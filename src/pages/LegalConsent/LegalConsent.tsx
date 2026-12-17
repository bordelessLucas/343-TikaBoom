import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafePad } from '../../hooks/useSafePad';
import {
  LEGAL_STORAGE_KEY,
  LEGAL_VERSION,
  TERMS_OF_USE,
  LGPD_PRIVACY,
} from '../../legal/legalDocuments';
import { styles } from './LegalConsent.styles';

const logo = require('../../../assets/tikafundo.png');

type Tab = 'terms' | 'lgpd';

type Props = {
  /** Gate de entrada: exige aceite. Modo leitura: só consulta. */
  mode?: 'gate' | 'read';
  initialTab?: Tab;
  onAccepted?: () => void;
  onClose?: () => void;
};

export async function hasAcceptedLegal(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(LEGAL_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed?.version === LEGAL_VERSION;
  } catch {
    return false;
  }
}

export async function saveLegalAcceptance(): Promise<void> {
  await AsyncStorage.setItem(
    LEGAL_STORAGE_KEY,
    JSON.stringify({
      version: LEGAL_VERSION,
      acceptedAt: new Date().toISOString(),
    })
  );
}

export const LegalConsent = ({
  mode = 'gate',
  initialTab = 'terms',
  onAccepted,
  onClose,
}: Props) => {
  const safe = useSafePad();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [acceptTerms, setAcceptTerms] = useState(mode === 'read');
  const [acceptLgpd, setAcceptLgpd] = useState(mode === 'read');
  const [saving, setSaving] = useState(false);

  const body = useMemo(() => (tab === 'terms' ? TERMS_OF_USE : LGPD_PRIVACY), [tab]);
  const canAccept = acceptTerms && acceptLgpd && !saving;

  const handleAccept = async () => {
    if (!canAccept || mode === 'read') return;
    setSaving(true);
    try {
      await saveLegalAcceptance();
      onAccepted?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <LinearGradient
      colors={['#28002b', '#1a1a2e', '#0a0a1a']}
      style={styles.container}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <StatusBar barStyle="light-content" />
      <View
        style={[
          styles.inner,
          { paddingTop: safe.paddingTop + 8, paddingBottom: Math.max(safe.insets.bottom, 12) },
        ]}
      >
        <Image source={logo} style={styles.logo} />
        <Text style={styles.title}>
          {mode === 'gate' ? 'Antes de continuar' : 'Documentos legais'}
        </Text>
        <Text style={styles.subtitle}>
          {mode === 'gate'
            ? 'Leia e aceite os Termos de Uso e o Aviso de Privacidade (LGPD) para usar o TikaBoom.'
            : 'Consulte os Termos de Uso e o Aviso de Privacidade (LGPD).'}
        </Text>

        <View style={styles.tabs}>
          <TouchableOpacity
            style={[styles.tab, tab === 'terms' && styles.tabActive]}
            onPress={() => setTab('terms')}
            activeOpacity={0.85}
          >
            <Text style={[styles.tabText, tab === 'terms' && styles.tabTextActive]}>
              Termos de Uso
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, tab === 'lgpd' && styles.tabActive]}
            onPress={() => setTab('lgpd')}
            activeOpacity={0.85}
          >
            <Text style={[styles.tabText, tab === 'lgpd' && styles.tabTextActive]}>
              LGPD / Privacidade
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.docBox} showsVerticalScrollIndicator>
          <Text style={styles.docText} selectable>
            {body}
          </Text>
        </ScrollView>

        {mode === 'gate' ? (
          <>
            <TouchableOpacity
              style={styles.checkRow}
              onPress={() => setAcceptTerms((v) => !v)}
              activeOpacity={0.8}
            >
              <View style={[styles.checkbox, acceptTerms && styles.checkboxOn]}>
                {acceptTerms ? <MaterialIcons name="check" size={16} color="#fff" /> : null}
              </View>
              <Text style={styles.checkLabel}>Li e aceito os Termos de Uso do TikaBoom.</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.checkRow}
              onPress={() => setAcceptLgpd((v) => !v)}
              activeOpacity={0.8}
            >
              <View style={[styles.checkbox, acceptLgpd && styles.checkboxOn]}>
                {acceptLgpd ? <MaterialIcons name="check" size={16} color="#fff" /> : null}
              </View>
              <Text style={styles.checkLabel}>
                Li e aceito o Aviso de Privacidade e o tratamento de dados pessoais nos termos da
                LGPD.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.acceptBtn, !canAccept && styles.acceptBtnDisabled]}
              onPress={handleAccept}
              disabled={!canAccept}
              activeOpacity={0.85}
            >
              <Text style={styles.acceptBtnText}>
                {saving ? 'Salvando…' : 'Aceitar e continuar'}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.85}>
            <Text style={styles.closeBtnText}>Fechar</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.versionHint}>Versão dos documentos: {LEGAL_VERSION}</Text>
      </View>
    </LinearGradient>
  );
};
