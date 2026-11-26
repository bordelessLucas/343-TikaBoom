import React, { useCallback, useRef, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

export type AppDialogButton = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type AppDialogOptions = {
  title: string;
  message?: string;
  /** emoji ou ícone Material no topo */
  icon?: keyof typeof MaterialIcons.glyphMap;
  emoji?: string;
  buttons?: AppDialogButton[];
};

/** Dialog do próprio app (no lugar do Alert nativo do celular). */
export function AppDialog({
  visible,
  options,
  onClose,
}: {
  visible: boolean;
  options: AppDialogOptions | null;
  onClose: () => void;
}) {
  const buttons: AppDialogButton[] =
    options?.buttons && options.buttons.length > 0 ? options.buttons : [{ text: 'OK' }];

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {options?.emoji ? (
            <Text style={styles.emoji}>{options.emoji}</Text>
          ) : options?.icon ? (
            <View style={styles.iconWrap}>
              <MaterialIcons name={options.icon} size={30} color="#C0F93C" />
            </View>
          ) : null}

          <Text style={styles.title}>{options?.title}</Text>
          {!!options?.message && <Text style={styles.message}>{options.message}</Text>}

          <View style={[styles.buttons, buttons.length > 2 && { flexDirection: 'column' }]}>
            {buttons.map((b, i) => {
              const primary = b.style !== 'cancel' && b.style !== 'destructive' && i === buttons.length - 1;
              return (
                <TouchableOpacity
                  key={`${b.text}_${i}`}
                  style={[
                    styles.btn,
                    primary && styles.btnPrimary,
                    b.style === 'destructive' && styles.btnDestructive,
                  ]}
                  activeOpacity={0.85}
                  onPress={() => {
                    onClose();
                    b.onPress?.();
                  }}
                >
                  <Text
                    style={[
                      styles.btnText,
                      primary && styles.btnTextPrimary,
                      b.style === 'destructive' && styles.btnTextDestructive,
                    ]}
                  >
                    {b.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Hook: `const { dialog, showDialog } = useAppDialog()` e renderize `{dialog}` no fim da tela. */
export function useAppDialog() {
  const [visible, setVisible] = useState(false);
  const [options, setOptions] = useState<AppDialogOptions | null>(null);
  const closeRef = useRef(() => setVisible(false));

  const showDialog = useCallback((opts: AppDialogOptions) => {
    setOptions(opts);
    setVisible(true);
  }, []);

  const dialog = <AppDialog visible={visible} options={options} onClose={closeRef.current} />;

  return { dialog, showDialog };
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#1a1a2e',
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(192,249,60,0.25)',
  },
  emoji: { fontSize: 44, marginBottom: 8 },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(192,249,60,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: { color: '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  message: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 20, alignSelf: 'stretch' },
  btn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  btnPrimary: { backgroundColor: '#C0F93C' },
  btnDestructive: { backgroundColor: 'rgba(255,107,107,0.18)' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  btnTextPrimary: { color: '#111', fontWeight: '800' },
  btnTextDestructive: { color: '#FF6B6B' },
});
