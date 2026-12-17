import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '../../routes/NavigationContext';
import { useSafePad } from '../../hooks/useSafePad';
import {
  Button,
  Chip,
  CurrencyInput,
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
} from '../../components/PayUi/PayUi';
import {
  PIX_KEY_TYPES,
  displayPixKey,
  formatCpf,
  isValidCpf,
  maskPixKey,
  normalizePixKey,
  onlyDigits,
  pixKeyTypeLabel,
  validatePixKey,
  type PixKeyType,
} from '../../lib/brPayments';
import { pickPhoto } from '../../lib/photoPicker';
import { payoutService, type PayoutAccount, type Withdrawal } from '../../services/payoutService';
import { profilePrivateService } from '../../services/profilePrivateService';
import { walletService } from '../../services/walletService';

type Step = 'kyc' | 'form' | 'review' | 'done';

export const Withdraw = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad();

  const [step, setStep] = useState<Step>('form');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [account, setAccount] = useState<PayoutAccount | null>(null);
  const [editing, setEditing] = useState(false);

  // KYC leve (só no saque)
  const [kycCpf, setKycCpf] = useState('');
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [kycError, setKycError] = useState<string | null>(null);
  const [kycBusy, setKycBusy] = useState(false);
  const [kycReady, setKycReady] = useState(false);

  // formulário da conta
  const [keyType, setKeyType] = useState<PixKeyType>('cpf');
  const [keyValue, setKeyValue] = useState('');
  const [holder, setHolder] = useState('');
  const [holderDoc, setHolderDoc] = useState('');
  const [accTouched, setAccTouched] = useState(false);
  const [savingAcc, setSavingAcc] = useState(false);
  const [accError, setAccError] = useState<string | null>(null);

  // valor
  const [cents, setCents] = useState(0);
  const [amountTouched, setAmountTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Withdrawal | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [bal, acc, priv] = await Promise.all([
        walletService.getBalanceCents(),
        payoutService.getAccount(),
        profilePrivateService.getMine(),
      ]);
      setBalance(bal);
      setAccount(acc);
      if (!acc) setEditing(true);

      const ready = profilePrivateService.isKycReadyForWithdraw(priv);
      setKycReady(ready);
      if (priv?.cpf) setKycCpf(formatCpf(priv.cpf));
      setStep(ready ? 'form' : 'kyc');
    } catch (e: any) {
      setLoadError(e?.message ?? 'Não foi possível carregar seus dados.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* --------------------------------- KYC --------------------------------- */

  const takeSelfie = async () => {
    setKycError(null);
    try {
      const uri = await pickPhoto({ aspect: [1, 1], title: 'Selfie para verificação' });
      if (uri) setSelfieUri(uri);
    } catch (e: any) {
      setKycError(e?.message ?? 'Não foi possível abrir a câmera.');
    }
  };

  const submitKyc = async () => {
    setKycError(null);
    if (!isValidCpf(kycCpf)) {
      setKycError('Informe um CPF válido.');
      return;
    }
    if (!selfieUri) {
      setKycError('Tire uma selfie para continuar o saque.');
      return;
    }
    setKycBusy(true);
    try {
      await profilePrivateService.submitKycSelfie(selfieUri, onlyDigits(kycCpf));
      setKycReady(true);
      setStep('form');
    } catch (e: any) {
      setKycError(e?.message ?? 'Não foi possível enviar a verificação.');
    } finally {
      setKycBusy(false);
    }
  };

  /* ----------------------------- Conta de recebimento ----------------------------- */

  const startEditing = () => {
    if (account) {
      setKeyType(account.pixKeyType);
      setKeyValue(maskPixKey(account.pixKeyType, account.pixKey));
      setHolder(account.holderName);
      setHolderDoc(account.holderDocument ? formatCpf(account.holderDocument) : '');
    }
    setAccTouched(false);
    setAccError(null);
    setEditing(true);
  };

  const keyError = accTouched ? validatePixKey(keyType, keyValue) : null;
  const holderError = accTouched && holder.trim().split(/\s+/).filter(Boolean).length < 2 ? 'Informe o nome completo do titular.' : null;
  const needsDoc = keyType !== 'cpf';
  const docError = accTouched && needsDoc && !isValidCpf(holderDoc) ? 'CPF do titular inválido.' : null;

  const saveAccount = async () => {
    setAccTouched(true);
    if (validatePixKey(keyType, keyValue)) return;
    if (holder.trim().split(/\s+/).filter(Boolean).length < 2) return;
    if (needsDoc && !isValidCpf(holderDoc)) return;

    setSavingAcc(true);
    setAccError(null);
    try {
      const doc = keyType === 'cpf' ? onlyDigits(keyValue) : onlyDigits(holderDoc);
      await payoutService.saveAccount({ pixKeyType: keyType, pixKey: keyValue, holderName: holder, holderDocument: doc });
      setAccount({
        pixKeyType: keyType,
        pixKey: normalizePixKey(keyType, keyValue),
        holderName: holder.trim(),
        holderDocument: doc,
      });
      setEditing(false);
    } catch (e: any) {
      setAccError(e?.message ?? 'Não foi possível salvar a conta.');
    } finally {
      setSavingAcc(false);
    }
  };

  /* --------------------------------- Valor --------------------------------- */

  const overBalance = cents > balance;
  const amountError = overBalance
    ? balance > 0
      ? `Saldo insuficiente. Você tem ${money(balance)} disponível.`
      : 'Você não tem saldo disponível para sacar.'
    : null;

  const review = () => {
    setAmountTouched(true);
    setError(null);
    if (!kycReady) {
      setStep('kyc');
      return;
    }
    if (editing || !account) {
      setError('Salve a conta Pix que vai receber o saque antes de continuar.');
      return;
    }
    if (cents <= 0) {
      setError('Informe o valor do saque.');
      return;
    }
    if (overBalance) return;
    setStep('review');
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!kycReady) {
        setStep('kyc');
        return;
      }
      const w = await payoutService.requestWithdrawal(cents);
      setCreated(w);
      setStep('done');
      walletService.getBalanceCents().then(setBalance).catch(() => {});
    } catch (e: any) {
      setError(e?.message ?? 'Não foi possível enviar o pedido.');
      walletService.getBalanceCents().then(setBalance).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => {
    if (busy || kycBusy) return;
    if (step === 'review') {
      setStep('form');
      return;
    }
    if (step === 'kyc' && kycReady) {
      setStep('form');
      return;
    }
    navigate('Wallet');
  };

  const headerTitle =
    step === 'kyc' ? 'Verificação' : step === 'review' ? 'Revisar saque' : 'Sacar';

  /* ----------------------------------- UI ----------------------------------- */

  const noBalance = !loading && balance <= 0;

  let footer: React.ReactNode = null;
  if (!loading && !loadError) {
    if (step === 'kyc') {
      footer = <Button label="Continuar para o saque" onPress={submitKyc} loading={kycBusy} loadingLabel="Enviando" />;
    } else if (step === 'form') {
      footer = noBalance ? (
        <Button label="Adicionar dinheiro" icon="add" onPress={() => navigate('Deposit')} />
      ) : (
        <Button label="Revisar saque" onPress={review} />
      );
    } else if (step === 'review') {
      footer = (
        <>
          <Button label="Confirmar pedido" onPress={confirm} loading={busy} loadingLabel="Enviando pedido" />
          <Button label="Voltar e editar" variant="ghost" onPress={() => setStep('form')} disabled={busy} />
        </>
      );
    } else {
      footer = <Button label="Ver carteira" onPress={() => navigate('Wallet')} />;
    }
  }

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={s.container}>
      <PayHeader title={headerTitle} onBack={goBack} paddingTop={safe.paddingTop} />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {loading ? (
            <View style={s.center}>
              <ActivityIndicator color={PAY.accent} />
            </View>
          ) : loadError ? (
            <View style={s.center}>
              <MaterialIcons name="cloud-off" size={36} color={PAY.muted} />
              <Text style={s.emptyTitle}>Não deu para carregar</Text>
              <Text style={s.emptyText}>{loadError}</Text>
              <Button
                label="Tentar de novo"
                variant="outline"
                onPress={() => {
                  setLoading(true);
                  load();
                }}
                style={{ alignSelf: 'stretch', marginTop: 8 }}
              />
            </View>
          ) : (
            <Enter key={step}>
              {step === 'kyc' && (
                <View>
                  <Text style={s.kycTitle}>Verificação para saque</Text>
                  <Text style={s.kycSub}>
                    Para sacar, precisamos do seu CPF e de uma selfie. Isso não é pedido no cadastro — só na hora do
                    dinheiro sair.
                  </Text>

                  <Surface>
                    <Field
                      label="Seu CPF"
                      value={kycCpf}
                      onChangeText={(t) => setKycCpf(formatCpf(t))}
                      keyboardType="number-pad"
                      placeholder="000.000.000-00"
                      maxLength={14}
                    />

                    <Text style={s.fieldLabel}>Selfie</Text>
                    {selfieUri ? (
                      <View style={s.selfieWrap}>
                        <Image source={{ uri: selfieUri }} style={s.selfie} />
                        <Press onPress={takeSelfie} style={s.selfieChange}>
                          <Text style={s.link}>Trocar foto</Text>
                        </Press>
                      </View>
                    ) : (
                      <Button label="Tirar selfie" icon="photo-camera" variant="outline" onPress={takeSelfie} />
                    )}

                    {!!kycError && (
                      <View style={{ marginTop: 12 }}>
                        <InlineError message={kycError} />
                      </View>
                    )}
                  </Surface>

                  <View style={{ marginTop: 18 }}>
                    <InlineNote icon="verified-user">
                      A selfie fica no seu perfil privado (só você e a equipe de análise). Não aparece no feed.
                    </InlineNote>
                  </View>
                </View>
              )}

              {step === 'form' && (
                <View>
                  <View style={s.balanceRow}>
                    <Text style={s.balanceLabel}>Disponível para saque</Text>
                    <Text style={s.balanceValue}>{money(balance)}</Text>
                  </View>

                  {kycReady ? (
                    <View style={s.kycBadge}>
                      <MaterialIcons name="verified-user" size={16} color={PAY.accent} />
                      <Text style={s.kycBadgeText}>Verificação enviada</Text>
                    </View>
                  ) : null}

                  <Text style={s.groupLabel}>Conta para receber</Text>
                  {!editing && account ? (
                    <Surface style={s.accountCard}>
                      <View style={s.accountIcon}>
                        <MaterialIcons name="account-balance" size={22} color={PAY.text} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.accountTitle}>Pix, {pixKeyTypeLabel(account.pixKeyType)}</Text>
                        <Text style={s.accountKey}>{displayPixKey(account.pixKeyType, account.pixKey)}</Text>
                        <Text style={s.accountHolder} numberOfLines={1}>
                          {account.holderName}
                        </Text>
                      </View>
                      <Press onPress={startEditing} hitSlop={8} accessibilityLabel="Alterar conta Pix">
                        <Text style={s.link}>Alterar</Text>
                      </Press>
                    </Surface>
                  ) : (
                    <Surface>
                      <Text style={s.fieldLabel}>Tipo de chave Pix</Text>
                      <View style={s.typeRow}>
                        {PIX_KEY_TYPES.map((t) => {
                          const active = keyType === t.id;
                          return (
                            <Press
                              key={t.id}
                              onPress={() => {
                                setKeyType(t.id);
                                setKeyValue('');
                              }}
                              style={[s.typeChip, active && s.typeChipActive]}
                              accessibilityLabel={`Chave ${t.label}`}
                              accessibilityState={{ selected: active }}
                            >
                              <Text style={[s.typeChipText, active && { color: PAY.accent }]}>{t.label}</Text>
                            </Press>
                          );
                        })}
                      </View>
                      <Field
                        label="Chave Pix"
                        value={keyValue}
                        onChangeText={(t) => setKeyValue(maskPixKey(keyType, t))}
                        error={keyError}
                        placeholder={PIX_KEY_TYPES.find((t) => t.id === keyType)?.placeholder}
                        keyboardType={keyType === 'cpf' || keyType === 'phone' ? 'number-pad' : keyType === 'email' ? 'email-address' : 'default'}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <Field
                        label="Nome completo do titular"
                        value={holder}
                        onChangeText={(t) => setHolder(t.replace(/[^A-Za-zÀ-ÿ' ]/g, ''))}
                        error={holderError}
                        autoCapitalize="words"
                        autoComplete="name"
                        placeholder="Igual ao cadastro no banco"
                      />
                      {needsDoc && (
                        <Field
                          label="CPF do titular"
                          value={holderDoc}
                          onChangeText={(t) => setHolderDoc(formatCpf(t))}
                          error={docError}
                          keyboardType="number-pad"
                          placeholder="000.000.000-00"
                          helper="O banco confere se a chave pertence a este CPF."
                        />
                      )}
                      {!!accError && <InlineError message={accError} />}
                      <View style={{ gap: 4, marginTop: accError ? 12 : 0 }}>
                        <Button label="Salvar conta" onPress={saveAccount} loading={savingAcc} loadingLabel="Salvando" />
                        {!!account && (
                          <Button label="Cancelar" variant="ghost" onPress={() => setEditing(false)} disabled={savingAcc} />
                        )}
                      </View>
                    </Surface>
                  )}

                  <Text style={s.groupLabel}>Valor do saque</Text>
                  {noBalance ? (
                    <Surface style={s.emptyBalance}>
                      <View style={s.emptyIcon}>
                        <MaterialIcons name="account-balance-wallet" size={26} color={PAY.muted} />
                      </View>
                      <Text style={s.emptyTitle}>Sem saldo para sacar</Text>
                      <Text style={s.emptyText}>
                        Adicione dinheiro à carteira para poder pedir um saque. Você só pode sacar o que tem disponível.
                      </Text>
                    </Surface>
                  ) : (
                    <Surface>
                      <CurrencyInput
                        cents={cents}
                        onChange={(c) => {
                          setCents(c);
                          setAmountTouched(true);
                          setError(null);
                        }}
                        maxCents={99_999_999}
                        invalid={overBalance}
                      />
                      <Text
                        style={[s.limits, overBalance && amountTouched && { color: PAY.danger }]}
                        accessibilityLiveRegion="polite"
                      >
                        {amountError ?? `Máximo ${money(balance)}`}
                      </Text>
                      <Press
                        onPress={() => {
                          setCents(balance);
                          setAmountTouched(true);
                          setError(null);
                        }}
                        style={s.allChip}
                        accessibilityLabel={`Sacar tudo, ${money(balance)}`}
                      >
                        <Text style={s.allChipText}>Sacar tudo</Text>
                      </Press>
                    </Surface>
                  )}

                  {!!error && (
                    <View style={{ marginTop: 14 }}>
                      <InlineError message={error} />
                    </View>
                  )}

                  <View style={{ marginTop: 20 }}>
                    <InlineNote>
                      Todo saque passa por análise da equipe TikaBoom antes de ser pago. Enquanto isso, o valor fica reservado
                      e volta para o seu saldo se o pedido for recusado ou cancelado.
                    </InlineNote>
                  </View>
                </View>
              )}

              {step === 'review' && account && (
                <View>
                  <Text style={s.reviewEyebrow}>Você vai sacar</Text>
                  <Text style={s.reviewAmount}>{money(cents)}</Text>
                  <Surface style={{ marginTop: 22, gap: 14 }}>
                    <Row label="Destino" value={`Pix, ${pixKeyTypeLabel(account.pixKeyType)}`} />
                    <Row label="Chave" value={displayPixKey(account.pixKeyType, account.pixKey)} />
                    <Row label="Titular" value={account.holderName} />
                    <View style={s.divider} />
                    <Row label="Saldo depois do saque" value={money(balance - cents)} strong />
                  </Surface>
                  <View style={{ marginTop: 18 }}>
                    <InlineNote icon="schedule">
                      O pedido segue para análise. Você acompanha o status na carteira e pode cancelar enquanto estiver em
                      análise.
                    </InlineNote>
                  </View>
                  {!!error && (
                    <View style={{ marginTop: 14 }}>
                      <InlineError message={error} />
                    </View>
                  )}
                </View>
              )}

              {step === 'done' && created && (
                <View style={s.doneWrap}>
                  <SuccessMark />
                  <Text style={s.doneTitle}>Pedido enviado</Text>
                  <Text style={s.doneAmount}>{money(created.amountCents)}</Text>
                  <View style={{ marginTop: 10 }}>
                    <Chip label="Em análise" tone="warn" />
                  </View>
                  <Text style={s.doneText}>
                    Avisaremos aqui na carteira quando o saque for liberado. O valor já está reservado no seu saldo.
                  </Text>
                </View>
              )}
            </Enter>
          )}
        </ScrollView>

        {footer && <View style={[s.footer, { paddingBottom: safe.paddingBottom }]}>{footer}</View>}
      </KeyboardAvoidingView>
    </LinearGradient>
  );
};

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

const s = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32, flexGrow: 1 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: PAY.border },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 80, gap: 10 },

  kycTitle: { color: PAY.text, fontSize: 22, fontWeight: '800', marginTop: 8 },
  kycSub: { color: PAY.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 20 },
  kycBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(192,249,60,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(192,249,60,0.35)',
  },
  kycBadgeText: { color: PAY.accent, fontSize: 12, fontWeight: '700' },
  selfieWrap: { alignItems: 'center', gap: 10 },
  selfie: { width: 160, height: 160, borderRadius: 80, backgroundColor: PAY.surfaceStrong },
  selfieChange: { paddingVertical: 6 },

  balanceRow: { marginTop: 4 },
  balanceLabel: { color: PAY.muted, fontSize: 14, fontWeight: '600' },
  balanceValue: { color: PAY.text, fontSize: 40, fontWeight: '800', marginTop: 2, fontVariant: ['tabular-nums'] },
  groupLabel: { color: PAY.muted, fontSize: 13, fontWeight: '700', marginTop: 26, marginBottom: 10 },

  accountCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  accountIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: PAY.surfaceStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountTitle: { color: PAY.muted, fontSize: 12, fontWeight: '700' },
  accountKey: { color: PAY.text, fontSize: 16, fontWeight: '800', marginTop: 2 },
  accountHolder: { color: PAY.muted, fontSize: 13, marginTop: 2 },
  link: { color: PAY.accent, fontSize: 14, fontWeight: '800' },

  fieldLabel: { color: PAY.muted, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  typeChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAY.border,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  typeChipActive: { borderColor: PAY.accent, backgroundColor: 'rgba(192,249,60,0.12)' },
  typeChipText: { color: PAY.text, fontSize: 13, fontWeight: '700' },

  limits: { color: PAY.faint, fontSize: 13, textAlign: 'center', marginTop: 6 },
  allChip: {
    alignSelf: 'center',
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAY.border,
  },
  allChipText: { color: PAY.text, fontSize: 13, fontWeight: '700' },

  emptyBalance: { alignItems: 'center', paddingVertical: 26, gap: 8 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: PAY.surfaceStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { color: PAY.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: PAY.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },

  reviewEyebrow: { color: PAY.muted, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 8 },
  reviewAmount: { color: PAY.text, fontSize: 44, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: PAY.border },

  doneWrap: { alignItems: 'center', paddingTop: 36 },
  doneTitle: { color: PAY.text, fontSize: 22, fontWeight: '800', marginTop: 22 },
  doneAmount: { color: PAY.text, fontSize: 34, fontWeight: '800', marginTop: 8, fontVariant: ['tabular-nums'] },
  doneText: { color: PAY.muted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 18, paddingHorizontal: 12 },
});
