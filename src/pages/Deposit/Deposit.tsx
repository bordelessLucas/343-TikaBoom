import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '../../routes/NavigationContext';
import { useSafePad } from '../../hooks/useSafePad';
import {
  Button,
  Chip,
  CurrencyInput,
  DemoPill,
  Enter,
  Field,
  InlineError,
  InlineNote,
  PAY,
  PayHeader,
  Press,
  Surface,
  SuccessMark,
  money,
  type TextInputHandle,
} from '../../components/PayUi/PayUi';
import { CardPreview } from '../../components/PayUi/CardPreview';
import { PixQr } from '../../components/PayUi/PixQr';
import {
  CARD_BRAND_LABEL,
  cardCvvLength,
  detectCardBrand,
  formatCardNumber,
  formatExpiry,
  onlyDigits,
  validateCard,
  type CardFormErrors,
  type CardFormValues,
} from '../../lib/brPayments';
import {
  DEMO_DECLINED_LAST4,
  DEPOSIT_MAX_CENTS,
  DEPOSIT_MIN_CENTS,
  DEPOSIT_PRESETS_CENTS,
  paymentService,
  type Deposit as DepositModel,
  type DepositMethod,
  type PaymentMode,
} from '../../services/paymentService';
import { walletService } from '../../services/walletService';

type Step = 'amount' | 'card' | 'pix' | 'done';

const formatClock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const sec = String(total % 60).padStart(2, '0');
  return `${m}:${sec}`;
};

export const Deposit = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad();

  const [step, setStep] = useState<Step>('amount');
  const [cents, setCents] = useState(0);
  const [method, setMethod] = useState<DepositMethod>('pix');
  const [mode, setMode] = useState<PaymentMode>('demo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<DepositModel | null>(null);
  const [balance, setBalance] = useState<number | null>(null);

  // cartão
  const [card, setCard] = useState<CardFormValues>({ number: '', holder: '', expiry: '', cvv: '' });
  const [touched, setTouched] = useState<Partial<Record<keyof CardFormValues, boolean>>>({});
  const holderRef = useRef<TextInputHandle>(null);
  const expiryRef = useRef<TextInputHandle>(null);
  const cvvRef = useRef<TextInputHandle>(null);

  // pix
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    paymentService.getMode().then(setMode);
  }, []);

  const amountError =
    cents > 0 && cents < DEPOSIT_MIN_CENTS
      ? `O valor mínimo é ${money(DEPOSIT_MIN_CENTS)}.`
      : cents >= DEPOSIT_MAX_CENTS
        ? `O valor máximo por depósito é ${money(DEPOSIT_MAX_CENTS)}.`
        : null;
  const amountOk = cents >= DEPOSIT_MIN_CENTS && cents <= DEPOSIT_MAX_CENTS;

  const goBack = () => {
    if (busy) return;
    if (step === 'card' || step === 'pix') {
      setError(null);
      setStep('amount');
      return;
    }
    navigate('Wallet');
  };

  const finish = useCallback(async (dep: DepositModel) => {
    setDeposit(dep);
    setStep('done');
    walletService.getBalanceCents().then(setBalance).catch(() => {});
  }, []);

  /* ---------------------------------- Pix ---------------------------------- */

  const startPix = async () => {
    setBusy(true);
    setError(null);
    try {
      const dep = await paymentService.createPixCharge(cents);
      setDeposit(dep);
      setCopied(false);
      setStep('pix');
    } catch (e: any) {
      setError(e?.message ?? 'Não foi possível gerar o Pix.');
    } finally {
      setBusy(false);
    }
  };

  // contagem regressiva + confirmação em tempo real (com consulta periódica de reserva)
  useEffect(() => {
    if (step !== 'pix' || !deposit) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const unsub = paymentService.subscribeDeposit(deposit.id, (d) => {
      if (d.status === 'paid') finish(d);
    });
    const poll = setInterval(() => {
      paymentService
        .getDeposit(deposit.id)
        .then((d) => {
          if (d.status === 'paid') finish(d);
        })
        .catch(() => {});
    }, 4000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
      unsub();
    };
  }, [step, deposit?.id, finish]);

  const remainingMs = deposit?.pixExpiresAt ? deposit.pixExpiresAt - now : 0;
  const pixExpired = step === 'pix' && !!deposit?.pixExpiresAt && remainingMs <= 0;

  const copyPix = async () => {
    if (!deposit?.pixCode) return;
    await Clipboard.setStringAsync(deposit.pixCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const simulatePix = async () => {
    if (!deposit) return;
    setBusy(true);
    setError(null);
    try {
      const dep = await paymentService.simulatePixPaid(deposit.id);
      if (dep.status === 'paid') await finish(dep);
      else setError('Este código expirou. Gere um novo para continuar.');
    } catch (e: any) {
      setError(e?.message ?? 'Não foi possível confirmar o pagamento.');
    } finally {
      setBusy(false);
    }
  };

  /* -------------------------------- Cartão --------------------------------- */

  const cardErrors: CardFormErrors = useMemo(() => validateCard(card), [card]);
  const cardBrand = detectCardBrand(card.number);

  const showErr = (k: keyof CardFormValues) => (touched[k] ? cardErrors[k] : undefined);
  const touch = (k: keyof CardFormValues) => setTouched((t) => ({ ...t, [k]: true }));

  const payCard = async () => {
    setTouched({ number: true, holder: true, expiry: true, cvv: true });
    if (Object.keys(cardErrors).length) {
      setError(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const dep = await paymentService.payWithCard(cents, card);
      if (dep.status === 'paid') await finish(dep);
      else setError(dep.failureReason ?? 'O pagamento foi recusado. Confira os dados ou use outro cartão.');
    } catch (e: any) {
      setError(e?.message ?? 'Não foi possível processar o cartão.');
    } finally {
      setBusy(false);
    }
  };

  /* ---------------------------------- UI ----------------------------------- */

  const title = step === 'amount' ? 'Adicionar dinheiro' : step === 'card' ? 'Pagar com cartão' : step === 'pix' ? 'Pagar com Pix' : 'Depósito';

  let footer: React.ReactNode = null;
  if (step === 'amount') {
    footer = (
      <Button
        label={method === 'pix' ? 'Gerar Pix' : 'Continuar com cartão'}
        onPress={() => {
          setError(null);
          if (method === 'pix') startPix();
          else setStep('card');
        }}
        disabled={!amountOk}
        loading={busy}
        loadingLabel="Gerando Pix"
      />
    );
  } else if (step === 'card') {
    footer = (
      <Button
        label={`Pagar ${money(cents)}`}
        onPress={payCard}
        loading={busy}
        loadingLabel="Processando pagamento"
      />
    );
  }

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={s.container}>
      <PayHeader
        title={title}
        onBack={goBack}
        paddingTop={safe.paddingTop}
        right={mode === 'demo' && step !== 'done' ? <DemoPill /> : undefined}
      />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Enter key={step}>
            {step === 'amount' && (
              <View>
                <Text style={s.eyebrow}>Quanto você quer adicionar?</Text>
                <CurrencyInput cents={cents} onChange={setCents} maxCents={DEPOSIT_MAX_CENTS} invalid={!!amountError} />
                <Text style={[s.limits, !!amountError && { color: PAY.danger }]} accessibilityLiveRegion="polite">
                  {amountError ?? `De ${money(DEPOSIT_MIN_CENTS)} a ${money(DEPOSIT_MAX_CENTS)} por depósito`}
                </Text>

                <View style={s.presets}>
                  {DEPOSIT_PRESETS_CENTS.map((p) => {
                    const active = cents === p;
                    return (
                      <Press
                        key={p}
                        onPress={() => setCents(p)}
                        style={[s.preset, active && s.presetActive]}
                        accessibilityLabel={`Definir ${money(p)}`}
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[s.presetText, active && { color: PAY.accent }]}>{money(p).replace(/\s/g, ' ')}</Text>
                      </Press>
                    );
                  })}
                </View>

                <Text style={s.groupLabel}>Forma de pagamento</Text>
                <View style={{ gap: 10 }}>
                  <MethodOption
                    icon="qr-code-2"
                    title="Pix"
                    subtitle="QR Code ou copia e cola"
                    active={method === 'pix'}
                    onPress={() => setMethod('pix')}
                  />
                  <MethodOption
                    icon="credit-card"
                    title="Cartão"
                    subtitle="Crédito ou débito"
                    active={method === 'card'}
                    onPress={() => setMethod('card')}
                  />
                </View>

                {!!error && (
                  <View style={{ marginTop: 16 }}>
                    <InlineError message={error} />
                  </View>
                )}
              </View>
            )}

            {step === 'card' && (
              <View>
                <CardPreview number={card.number} holder={card.holder} expiry={card.expiry} />
                <Text style={s.cardTotal}>
                  Total <Text style={{ color: PAY.text, fontWeight: '800' }}>{money(cents)}</Text>
                </Text>

                <View style={{ marginTop: 18 }}>
                  <Field
                    label="Número do cartão"
                    value={formatCardNumber(card.number)}
                    onChangeText={(t) => setCard((c) => ({ ...c, number: onlyDigits(t) }))}
                    onBlur={() => touch('number')}
                    error={showErr('number')}
                    keyboardType="number-pad"
                    inputMode="numeric"
                    textContentType="creditCardNumber"
                    autoComplete="cc-number"
                    placeholder="0000 0000 0000 0000"
                    returnKeyType="next"
                    onSubmitEditing={() => holderRef.current?.focus()}
                    maxLength={19}
                    right={
                      cardBrand !== 'unknown' ? <Chip label={CARD_BRAND_LABEL[cardBrand]} tone="accent" /> : undefined
                    }
                  />
                  <Field
                    ref={holderRef}
                    label="Nome impresso no cartão"
                    value={card.holder}
                    onChangeText={(t) => setCard((c) => ({ ...c, holder: t.replace(/[^A-Za-zÀ-ÿ' ]/g, '') }))}
                    onBlur={() => touch('holder')}
                    error={showErr('holder')}
                    autoCapitalize="characters"
                    autoComplete="cc-name"
                    textContentType="name"
                    placeholder="COMO ESTÁ NO CARTÃO"
                    returnKeyType="next"
                    onSubmitEditing={() => expiryRef.current?.focus()}
                  />
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Field
                        ref={expiryRef}
                        label="Validade"
                        value={card.expiry}
                        onChangeText={(t) => setCard((c) => ({ ...c, expiry: formatExpiry(t) }))}
                        onBlur={() => touch('expiry')}
                        error={showErr('expiry')}
                        keyboardType="number-pad"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        placeholder="MM/AA"
                        maxLength={5}
                        returnKeyType="next"
                        onSubmitEditing={() => cvvRef.current?.focus()}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field
                        ref={cvvRef}
                        label="Código (CVV)"
                        value={card.cvv}
                        onChangeText={(t) => setCard((c) => ({ ...c, cvv: onlyDigits(t).slice(0, cardCvvLength(cardBrand)) }))}
                        onBlur={() => touch('cvv')}
                        error={showErr('cvv')}
                        keyboardType="number-pad"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        secureTextEntry
                        placeholder={cardBrand === 'amex' ? '0000' : '000'}
                        returnKeyType="done"
                        onSubmitEditing={payCard}
                      />
                    </View>
                  </View>
                </View>

                {!!error && <InlineError message={error} />}

                {mode === 'demo' && (
                  <Surface style={{ marginTop: 16 }}>
                    <InlineNote icon="science">
                      Modo demonstração: nenhuma cobrança real é feita. Use 4242 4242 4242 4242 para aprovar ou 4000 0000 0000{' '}
                      {DEMO_DECLINED_LAST4} para ver uma recusa. Qualquer nome, validade futura e código.
                    </InlineNote>
                  </Surface>
                )}
              </View>
            )}

            {step === 'pix' && deposit && (
              <View>
                <Text style={s.eyebrow}>Valor do Pix</Text>
                <Text style={s.pixAmount}>{money(deposit.amountCents)}</Text>

                {pixExpired ? (
                  <Surface style={{ marginTop: 20, alignItems: 'center', paddingVertical: 28, gap: 12 }}>
                    <MaterialIcons name="timer-off" size={36} color={PAY.warn} />
                    <Text style={s.expiredTitle}>Este código expirou</Text>
                    <Text style={s.expiredText}>Por segurança, cada Pix vale por 30 minutos. Gere um novo para continuar.</Text>
                    <Button label="Gerar novo Pix" onPress={startPix} loading={busy} style={{ alignSelf: 'stretch', marginTop: 4 }} />
                  </Surface>
                ) : (
                  <>
                    <View style={{ marginTop: 18 }}>
                      <PixQr value={deposit.pixCode ?? ''} />
                    </View>

                    <View style={s.waiting} accessibilityLiveRegion="polite">
                      <WaitingDots />
                      <Text style={s.waitingText}>Aguardando pagamento</Text>
                      <Text style={s.clock}>{formatClock(remainingMs)}</Text>
                    </View>

                    <Text style={s.groupLabel}>Pix copia e cola</Text>
                    <Surface style={{ paddingVertical: 12 }}>
                      <Text style={s.code} numberOfLines={3} selectable>
                        {deposit.pixCode}
                      </Text>
                    </Surface>
                    <Button
                      label={copied ? 'Código copiado' : 'Copiar código'}
                      icon={copied ? 'check' : 'content-copy'}
                      variant={copied ? 'outline' : 'primary'}
                      onPress={copyPix}
                      style={{ marginTop: 12 }}
                    />

                    <View style={{ marginTop: 18 }}>
                      <InlineNote>
                        Abra o app do seu banco, escolha pagar com Pix e escaneie o QR Code ou cole o código. O saldo entra
                        assim que o pagamento for confirmado.
                      </InlineNote>
                    </View>

                    {mode === 'demo' && paymentService.canSimulate && (
                      <View style={s.demoBox}>
                        <Text style={s.demoTitle}>Modo demonstração</Text>
                        <Text style={s.demoText}>Sem gateway ligado, simule o pagamento como se tivesse pago no banco.</Text>
                        <Button
                          label="Simular pagamento"
                          icon="bolt"
                          variant="outline"
                          onPress={simulatePix}
                          loading={busy}
                          loadingLabel="Confirmando"
                          style={{ marginTop: 12 }}
                        />
                      </View>
                    )}
                    {!!error && (
                      <View style={{ marginTop: 14 }}>
                        <InlineError message={error} />
                      </View>
                    )}
                  </>
                )}
              </View>
            )}

            {step === 'done' && deposit && (
              <View style={s.doneWrap}>
                <SuccessMark />
                <Text style={s.doneTitle}>Depósito confirmado</Text>
                <Text style={s.doneAmount}>+ {money(deposit.amountCents)}</Text>
                <Surface style={{ alignSelf: 'stretch', marginTop: 24, gap: 12 }}>
                  <Row label="Forma de pagamento" value={deposit.method === 'pix' ? 'Pix' : `Cartão final ${deposit.cardLast4 ?? ''}`} />
                  <Row label="Novo saldo" value={balance === null ? '...' : money(balance)} strong />
                </Surface>
              </View>
            )}
          </Enter>
        </ScrollView>

        {step === 'done' ? (
          <View style={[s.footer, { paddingBottom: safe.paddingBottom }]}>
            <Button label="Ver carteira" onPress={() => navigate('Wallet')} />
            <Button
              label="Fazer outro depósito"
              variant="ghost"
              onPress={() => {
                setCents(0);
                setDeposit(null);
                setCard({ number: '', holder: '', expiry: '', cvv: '' });
                setTouched({});
                setError(null);
                setStep('amount');
              }}
            />
          </View>
        ) : footer ? (
          <View style={[s.footer, { paddingBottom: safe.paddingBottom }]}>{footer}</View>
        ) : null}
      </KeyboardAvoidingView>
    </LinearGradient>
  );
};

function MethodOption({
  icon,
  title,
  subtitle,
  active,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  subtitle: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      onPress={onPress}
      style={[s.method, active && s.methodActive]}
      accessibilityRole="radio"
      accessibilityLabel={`${title}, ${subtitle}`}
      accessibilityState={{ selected: active }}
    >
      <View style={[s.methodIcon, active && { backgroundColor: PAY.accent }]}>
        <MaterialIcons name={icon} size={22} color={active ? PAY.onAccent : PAY.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.methodTitle}>{title}</Text>
        <Text style={s.methodSub}>{subtitle}</Text>
      </View>
      <View style={[s.radio, active && s.radioActive]}>{active && <View style={s.radioDot} />}</View>
    </Press>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: PAY.muted, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: PAY.text, fontSize: 14, fontWeight: strong ? '800' : '600', flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  );
}

/** Três pontinhos que pulsam em sequência: indica espera sem spinner genérico. */
function WaitingDots() {
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    const loops = dots.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 180),
          Animated.timing(v, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.3, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.delay((2 - i) * 180),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots]);
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {dots.map((v, i) => (
        <Animated.View key={i} style={[s.dot, { opacity: v }]} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, flexGrow: 1 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: PAY.border },

  eyebrow: { color: PAY.muted, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 8 },
  limits: { color: PAY.faint, fontSize: 13, textAlign: 'center', marginTop: 6 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 20, justifyContent: 'center' },
  preset: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAY.border,
    backgroundColor: PAY.surface,
  },
  presetActive: { borderColor: PAY.accent, backgroundColor: 'rgba(192,249,60,0.12)' },
  presetText: { color: PAY.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  groupLabel: { color: PAY.muted, fontSize: 13, fontWeight: '700', marginTop: 28, marginBottom: 10 },

  method: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: PAY.radius,
    borderWidth: 1.5,
    borderColor: PAY.border,
    backgroundColor: PAY.surface,
  },
  methodActive: { borderColor: PAY.accent, backgroundColor: 'rgba(192,249,60,0.07)' },
  methodIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: PAY.surfaceStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodTitle: { color: PAY.text, fontSize: 16, fontWeight: '800' },
  methodSub: { color: PAY.muted, fontSize: 13, marginTop: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: PAY.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PAY.accent },

  cardTotal: { color: PAY.muted, fontSize: 14, textAlign: 'center', marginTop: 14 },

  pixAmount: {
    color: PAY.text,
    fontSize: 40,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 18 },
  waitingText: { color: PAY.muted, fontSize: 14, fontWeight: '600' },
  clock: { color: PAY.text, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: PAY.accent },
  code: { color: PAY.muted, fontSize: 12, lineHeight: 18, fontVariant: ['tabular-nums'] },
  expiredTitle: { color: PAY.text, fontSize: 18, fontWeight: '800' },
  expiredText: { color: PAY.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  demoBox: {
    marginTop: 22,
    padding: 16,
    borderRadius: PAY.radius,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,200,87,0.45)',
  },
  demoTitle: { color: PAY.warn, fontSize: 13, fontWeight: '800' },
  demoText: { color: PAY.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },

  doneWrap: { alignItems: 'center', paddingTop: 36 },
  doneTitle: { color: PAY.text, fontSize: 22, fontWeight: '800', marginTop: 22 },
  doneAmount: { color: PAY.accent, fontSize: 34, fontWeight: '800', marginTop: 8, fontVariant: ['tabular-nums'] },
});
