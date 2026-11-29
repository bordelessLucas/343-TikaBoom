import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { MaterialIcons } from '@expo/vector-icons';
import { ACCENT, ChipRow, EmptyState, ListSkeleton, type Notify } from './adminUi';
import { Button, Chip, InlineNote, PAY, Surface, money, type Tone } from '../../components/PayUi/PayUi';
import { formatCpf, maskPixKey, pixKeyTypeLabel } from '../../lib/brPayments';
import { payoutService, type AdminWithdrawal, type WithdrawalStatus } from '../../services/payoutService';

type Filter = 'pending' | 'approved' | 'rejected' | 'all';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'pending', label: 'Pendentes' },
  { key: 'approved', label: 'Liberados' },
  { key: 'rejected', label: 'Recusados' },
  { key: 'all', label: 'Todos' },
];

const STATUS: Record<WithdrawalStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Pendente', tone: 'warn' },
  approved: { label: 'Liberado', tone: 'accent' },
  rejected: { label: 'Recusado', tone: 'danger' },
  cancelled: { label: 'Cancelado', tone: 'neutral' },
};

const when = (ts: number) =>
  new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function WithdrawalsAdmin({ notify }: { notify: Notify }) {
  const [filter, setFilter] = useState<Filter>('pending');
  const [items, setItems] = useState<AdminWithdrawal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [approveId, setApproveId] = useState<string | null>(null); // aguardando segundo toque
  const [rejectId, setRejectId] = useState<string | null>(null); // formulário de motivo aberto
  const [reason, setReason] = useState('');
  const [workingId, setWorkingId] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const rows = await payoutService.adminList(filter === 'all' ? null : (filter as WithdrawalStatus));
      if (!alive.current) return;
      setItems(rows);
      setLoadError(null);
    } catch (e: any) {
      if (alive.current) setLoadError(e?.message ?? 'Não foi possível carregar os saques.');
    } finally {
      if (alive.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [filter]);

  useEffect(() => {
    alive.current = true;
    setLoading(true);
    load();
    const off = payoutService.subscribeMine(load);
    return () => {
      alive.current = false;
      off();
    };
  }, [load]);

  useEffect(() => {
    if (!approveId) return;
    const t = setTimeout(() => setApproveId(null), 4000);
    return () => clearTimeout(t);
  }, [approveId]);

  const approve = async (w: AdminWithdrawal) => {
    if (approveId !== w.id) {
      setApproveId(w.id);
      setRejectId(null);
      return;
    }
    setWorkingId(w.id);
    setApproveId(null);
    try {
      await payoutService.adminReview(w.id, true);
      notify(`Saque de ${money(w.amountCents)} liberado.`);
      await load();
    } catch (e: any) {
      notify(e?.message ?? 'Não foi possível liberar o saque.', 'error');
      load();
    } finally {
      setWorkingId(null);
    }
  };

  const reject = async (w: AdminWithdrawal) => {
    setWorkingId(w.id);
    try {
      await payoutService.adminReview(w.id, false, reason);
      notify('Saque recusado e valor devolvido ao usuário.');
      setRejectId(null);
      setReason('');
      await load();
    } catch (e: any) {
      notify(e?.message ?? 'Não foi possível recusar o saque.', 'error');
      load();
    } finally {
      setWorkingId(null);
    }
  };

  const copyKey = async (w: AdminWithdrawal) => {
    await Clipboard.setStringAsync(w.pixKey);
    notify('Chave Pix copiada.');
  };

  return (
    <ScrollView
      contentContainerStyle={s.scroll}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={ACCENT}
        />
      }
    >
      <ChipRow options={FILTERS} value={filter} onChange={(k) => setFilter(k)} />

      <View style={{ marginTop: 14, marginBottom: 14 }}>
        <InlineNote icon="info-outline">
          Faça o Pix para a chave do usuário no seu banco e depois toque em Liberar. Ao recusar, o valor volta para o saldo
          dele na hora.
        </InlineNote>
      </View>

      {loading ? (
        <ListSkeleton />
      ) : loadError ? (
        <EmptyState icon="cloud-off" title="Não deu para carregar" hint={loadError} />
      ) : items.length === 0 ? (
        <EmptyState
          icon="payments"
          title={filter === 'pending' ? 'Nenhum saque pendente' : 'Nada por aqui'}
          hint={filter === 'pending' ? 'Quando um usuário pedir saque, ele aparece aqui para você decidir.' : undefined}
        />
      ) : (
        <View style={{ gap: 12 }}>
          {items.map((w) => {
            const st = STATUS[w.status];
            const pending = w.status === 'pending';
            const working = workingId === w.id;
            return (
              <Surface key={w.id} style={{ gap: 12 }}>
                <View style={s.top}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.user} numberOfLines={1}>
                      {w.userName}
                    </Text>
                    {!!w.username && <Text style={s.handle}>@{w.username}</Text>}
                  </View>
                  <Chip label={st.label} tone={st.tone} />
                </View>

                <View style={s.amountRow}>
                  <Text style={s.amount}>{money(w.amountCents)}</Text>
                  <Text style={s.when}>{when(w.createdAt)}</Text>
                </View>

                <View style={s.pixBox}>
                  <Detail label="Chave Pix" value={`${pixKeyTypeLabel(w.pixKeyType)}: ${formatKey(w)}`} selectable />
                  <Detail label="Titular" value={w.holderName} />
                  {!!w.holderDocument && <Detail label="CPF do titular" value={formatCpf(w.holderDocument)} />}
                  <Press2 onPress={() => copyKey(w)} />
                </View>

                {w.status === 'rejected' && !!w.rejectReason && (
                  <Text style={s.reason}>Motivo: {w.rejectReason}</Text>
                )}

                {pending && rejectId !== w.id && (
                  <View style={s.actions}>
                    <Button
                      label={approveId === w.id ? 'Confirmar liberação' : 'Liberar'}
                      icon="check"
                      onPress={() => approve(w)}
                      loading={working}
                      loadingLabel="Liberando"
                      disabled={workingId !== null && !working}
                      style={{ flex: 1.3 }}
                    />
                    <Button
                      label="Recusar"
                      variant="danger"
                      onPress={() => {
                        setRejectId(w.id);
                        setApproveId(null);
                        setReason('');
                      }}
                      disabled={workingId !== null}
                      style={{ flex: 1 }}
                    />
                  </View>
                )}

                {pending && rejectId === w.id && (
                  <View style={{ gap: 10 }}>
                    <Text style={s.reasonLabel}>Motivo da recusa (o usuário vai ver)</Text>
                    <TextInput
                      value={reason}
                      onChangeText={setReason}
                      placeholder="Ex.: chave Pix não confere com o titular"
                      placeholderTextColor={PAY.faint}
                      selectionColor={PAY.accent}
                      style={s.reasonInput}
                      maxLength={140}
                      multiline
                      accessibilityLabel="Motivo da recusa"
                    />
                    <View style={s.actions}>
                      <Button
                        label="Confirmar recusa"
                        variant="danger"
                        onPress={() => reject(w)}
                        loading={working}
                        loadingLabel="Recusando"
                        style={{ flex: 1.3 }}
                      />
                      <Button label="Voltar" variant="ghost" onPress={() => setRejectId(null)} disabled={working} style={{ flex: 1 }} />
                    </View>
                  </View>
                )}
              </Surface>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

// o admin vê a chave inteira (precisa dela para pagar)
const formatKey = (w: AdminWithdrawal) => maskPixKey(w.pixKeyType, w.pixKey) || w.pixKey;

function Detail({ label, value, selectable }: { label: string; value: string; selectable?: boolean }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={s.detailValue} selectable={selectable}>
        {value}
      </Text>
    </View>
  );
}

function Press2({ onPress }: { onPress: () => void }) {
  return (
    <Text onPress={onPress} style={s.copy} accessibilityRole="button" accessibilityLabel="Copiar chave Pix">
      <MaterialIcons name="content-copy" size={14} color={ACCENT} /> Copiar chave
    </Text>
  );
}

const s = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 48 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  user: { color: PAY.text, fontSize: 16, fontWeight: '800' },
  handle: { color: PAY.muted, fontSize: 13, marginTop: 1 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  amount: { color: PAY.text, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  when: { color: PAY.faint, fontSize: 12 },
  pixBox: {
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  detailLabel: { color: PAY.faint, fontSize: 11, fontWeight: '700' },
  detailValue: { color: PAY.text, fontSize: 14, fontWeight: '600' },
  copy: { color: ACCENT, fontSize: 13, fontWeight: '800', marginTop: 2 },
  reason: { color: PAY.danger, fontSize: 13, lineHeight: 18 },
  reasonLabel: { color: PAY.muted, fontSize: 13, fontWeight: '700' },
  reasonInput: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: PAY.text,
    fontSize: 15,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  actions: { flexDirection: 'row', gap: 10 },
});
