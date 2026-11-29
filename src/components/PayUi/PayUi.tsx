import React, { forwardRef, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { digitsToCents } from '../../lib/brPayments';

/** Tokens compartilhados das telas de dinheiro (carteira, depósito, saque, admin). */
export const PAY = {
  accent: '#C0F93C',
  onAccent: '#10110a',
  surface: 'rgba(255,255,255,0.05)',
  surfaceStrong: 'rgba(255,255,255,0.09)',
  border: 'rgba(255,255,255,0.1)',
  text: '#FFFFFF',
  muted: 'rgba(255,255,255,0.62)',
  faint: 'rgba(255,255,255,0.4)',
  danger: '#FF8A8A',
  dangerBg: 'rgba(255,107,107,0.12)',
  warn: '#FFC857',
  warnBg: 'rgba(255,200,87,0.14)',
  radius: 16,
};

export const money = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/* --------------------------------- Movimento --------------------------------- */

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
  }, []);
  return reduce;
}

/** Entrada suave do conteúdo (troca de etapa). Use `key` para disparar de novo. */
export function Enter({
  children,
  delay = 0,
  distance = 16,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    Animated.timing(v, {
      toValue: 1,
      duration: 340,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [v, delay, reduce]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Pressionável com retorno tátil (leve encolhida). */
export function Press({
  children,
  style,
  onPress,
  disabled,
  accessibilityLabel,
  accessibilityState,
  accessibilityRole = 'button',
  hitSlop,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: any;
  accessibilityRole?: 'button' | 'radio' | 'tab';
  hitSlop?: number;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (value: number) =>
    Animated.spring(scale, { toValue: value, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => to(0.97)}
      onPressOut={() => to(1)}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ---------------------------------- Estrutura -------------------------------- */

export function PayHeader({
  title,
  onBack,
  paddingTop,
  right,
}: {
  title: string;
  onBack: () => void;
  paddingTop: number;
  right?: React.ReactNode;
}) {
  return (
    <View style={[s.header, { paddingTop }]}>
      <TouchableOpacity
        onPress={onBack}
        hitSlop={10}
        style={s.backBtn}
        accessibilityRole="button"
        accessibilityLabel="Voltar"
      >
        <MaterialIcons name="arrow-back" size={24} color={PAY.text} />
      </TouchableOpacity>
      <Text style={s.headerTitle} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      <View style={s.headerRight}>{right}</View>
    </View>
  );
}

export function DemoPill() {
  return (
    <View style={s.demoPill} accessibilityLabel="Modo demonstração">
      <Text style={s.demoPillText}>Modo demo</Text>
    </View>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.sectionTitle} accessibilityRole="header">
        {children}
      </Text>
      {action}
    </View>
  );
}

export function Surface({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.surface, style]}>{children}</View>;
}

export function InlineError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View style={s.errorBox} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <MaterialIcons name="error-outline" size={18} color={PAY.danger} />
      <Text style={s.errorText}>{message}</Text>
    </View>
  );
}

export function InlineNote({
  icon = 'info-outline',
  children,
}: {
  icon?: keyof typeof MaterialIcons.glyphMap;
  children: React.ReactNode;
}) {
  return (
    <View style={s.note}>
      <MaterialIcons name={icon} size={18} color={PAY.muted} style={{ marginTop: 1 }} />
      <Text style={s.noteText}>{children}</Text>
    </View>
  );
}

/* ---------------------------------- Botões ----------------------------------- */

export function Button({
  label,
  onPress,
  loading,
  loadingLabel,
  disabled,
  variant = 'primary',
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  variant?: 'primary' | 'outline' | 'ghost' | 'danger';
  icon?: keyof typeof MaterialIcons.glyphMap;
  style?: StyleProp<ViewStyle>;
}) {
  const isPrimary = variant === 'primary';
  const color = isPrimary ? PAY.onAccent : variant === 'danger' ? PAY.danger : PAY.text;
  const off = disabled || loading;
  return (
    <Press
      onPress={onPress}
      disabled={off}
      accessibilityLabel={label}
      style={[
        s.btn,
        isPrimary && s.btnPrimary,
        variant === 'outline' && s.btnOutline,
        variant === 'danger' && s.btnDanger,
        variant === 'ghost' && s.btnGhost,
        disabled && !loading && { opacity: 0.4 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : icon ? (
        <MaterialIcons name={icon} size={20} color={color} />
      ) : null}
      <Text style={[s.btnText, { color }]} numberOfLines={1}>
        {loading ? loadingLabel ?? label : label}
      </Text>
    </Press>
  );
}

/* ---------------------------------- Campos ----------------------------------- */

type FieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  helper?: string;
  right?: React.ReactNode;
};

export type TextInputHandle = React.ComponentRef<typeof TextInput>;

export const Field = forwardRef<TextInputHandle, FieldProps>(function Field(
  { label, error, helper, right, style, ...rest },
  ref
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={[s.inputWrap, focused && s.inputFocused, !!error && s.inputError]}>
        <TextInput
          ref={ref}
          placeholderTextColor={PAY.faint}
          selectionColor={PAY.accent}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[s.input, style]}
          accessibilityLabel={label}
        />
        {right}
      </View>
      {error ? (
        <Text style={s.fieldError} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : helper ? (
        <Text style={s.fieldHelper}>{helper}</Text>
      ) : null}
    </View>
  );
});

/** Campo de valor em reais: o usuário digita só números e a máscara cuida do resto. */
export function CurrencyInput({
  cents,
  onChange,
  maxCents,
  invalid,
  editable = true,
  autoFocus,
}: {
  cents: number;
  onChange: (cents: number) => void;
  maxCents?: number;
  invalid?: boolean;
  editable?: boolean;
  autoFocus?: boolean;
}) {
  const text = (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const size = text.length > 9 ? 36 : text.length > 7 ? 44 : 52;
  return (
    <View style={s.amountWrap}>
      <Text style={[s.amountCurrency, invalid && { color: PAY.danger }]}>R$</Text>
      <TextInput
        value={text}
        onChangeText={(t) => onChange(digitsToCents(t, maxCents))}
        keyboardType="number-pad"
        inputMode="numeric"
        editable={editable}
        autoFocus={autoFocus}
        selectionColor={PAY.accent}
        maxLength={14}
        accessibilityLabel="Valor em reais"
        style={[
          s.amountInput,
          { fontSize: size },
          !cents && { color: PAY.faint },
          invalid && { color: PAY.danger },
        ]}
      />
    </View>
  );
}

/* ------------------------------ Estados e selos ------------------------------ */

export type Tone = 'neutral' | 'accent' | 'warn' | 'danger';

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const map: Record<Tone, { bg: string; fg: string }> = {
    neutral: { bg: 'rgba(255,255,255,0.1)', fg: PAY.muted },
    accent: { bg: 'rgba(192,249,60,0.14)', fg: PAY.accent },
    warn: { bg: PAY.warnBg, fg: PAY.warn },
    danger: { bg: PAY.dangerBg, fg: PAY.danger },
  };
  return (
    <View style={[s.chip, { backgroundColor: map[tone].bg }]}>
      <Text style={[s.chipText, { color: map[tone].fg }]}>{label}</Text>
    </View>
  );
}

/** Marca de sucesso com um "pop" curto. */
export function SuccessMark({ icon = 'check' }: { icon?: keyof typeof MaterialIcons.glyphMap }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 9 }).start();
  }, [v, reduce]);
  return (
    <Animated.View style={[s.successMark, { transform: [{ scale: v }], opacity: v }]}>
      <MaterialIcons name={icon} size={44} color={PAY.onAccent} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginLeft: -6 },
  headerTitle: { flex: 1, color: PAY.text, fontSize: 19, fontWeight: '800', marginLeft: 4 },
  headerRight: { minWidth: 40, alignItems: 'flex-end' },
  demoPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,200,87,0.4)',
    backgroundColor: PAY.warnBg,
  },
  demoPillText: { color: PAY.warn, fontSize: 11, fontWeight: '800' },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 8,
  },
  sectionTitle: { color: PAY.text, fontSize: 17, fontWeight: '800' },

  surface: {
    backgroundColor: PAY.surface,
    borderRadius: PAY.radius,
    borderWidth: 1,
    borderColor: PAY.border,
    padding: 16,
  },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: PAY.dangerBg,
  },
  errorText: { flex: 1, color: PAY.danger, fontSize: 13, lineHeight: 18 },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  noteText: { flex: 1, color: PAY.muted, fontSize: 13, lineHeight: 19 },

  btn: {
    minHeight: 54,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  btnPrimary: { backgroundColor: PAY.accent },
  btnOutline: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' },
  btnGhost: { backgroundColor: 'transparent' },
  btnDanger: { borderWidth: 1, borderColor: 'rgba(255,107,107,0.45)' },
  btnText: { fontSize: 16, fontWeight: '800' },

  field: { marginBottom: 16 },
  fieldLabel: { color: PAY.muted, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  inputFocused: { borderColor: PAY.accent, backgroundColor: 'rgba(255,255,255,0.08)' },
  inputError: { borderColor: 'rgba(255,107,107,0.8)' },
  input: { flex: 1, color: PAY.text, fontSize: 16, paddingVertical: 12 },
  fieldError: { color: PAY.danger, fontSize: 12, marginTop: 6 },
  fieldHelper: { color: PAY.faint, fontSize: 12, marginTop: 6 },

  amountWrap: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  amountCurrency: { color: PAY.muted, fontSize: 22, fontWeight: '700' },
  amountInput: {
    color: PAY.text,
    fontWeight: '800',
    minWidth: 120,
    textAlign: 'left',
    fontVariant: ['tabular-nums'],
    padding: 0,
  },

  chip: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  chipText: { fontSize: 11, fontWeight: '800' },

  successMark: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: PAY.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
