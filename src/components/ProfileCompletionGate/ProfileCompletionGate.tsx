import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { auth, supabase } from '../../lib/supabase';
import { useNavigation } from '../../routes/NavigationContext';
import { CompleteProfile } from '../../pages/CompleteProfile/CompleteProfile';
import { profilePrivateService } from '../../services/profilePrivateService';

/**
 * Após login, bloqueia o app se faltar telefone/nascimento no perfil privado.
 * Telas de auth (Login/Register) passam direto.
 */
export function ProfileCompletionGate({ children }: { children: ReactNode }) {
  const { currentScreen } = useNavigation();
  const [checking, setChecking] = useState(false);
  const [needsComplete, setNeedsComplete] = useState(false);
  const [authTick, setAuthTick] = useState(0);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      setAuthTick((n) => n + 1);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    const authScreen = currentScreen === 'Login' || currentScreen === 'Register';
    if (!uid || authScreen) {
      setNeedsComplete(false);
      setChecking(false);
      return;
    }
    setChecking(true);
    try {
      const priv = await profilePrivateService.getMine();
      setNeedsComplete(profilePrivateService.needsProfileCompletion(priv));
    } catch {
      setNeedsComplete(false);
    } finally {
      setChecking(false);
    }
  }, [currentScreen, authTick]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (checking) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color="#C0F93C" size="large" />
      </View>
    );
  }

  if (needsComplete) {
    return <CompleteProfile onDone={() => setNeedsComplete(false)} />;
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    backgroundColor: '#0a0a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
