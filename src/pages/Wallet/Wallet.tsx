import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, RefreshControl, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '../../routes/NavigationContext';
import { useSafePad } from '../../hooks/useSafePad';
import { walletService, type WalletTransaction } from '../../services/walletService';
import { payoutService, type Withdrawal, type WithdrawalStatus } from '../../services/payoutService';
import {
    Button,
    Chip,
    Enter,
    InlineError,
    PAY,
    PayHeader,
    Press,
    SectionTitle,
    Surface,
    money,
    type Tone,
} from '../../components/PayUi/PayUi';
import { displayPixKey, pixKeyTypeLabel } from '../../lib/brPayments';
import { styles } from './Wallet.styles';

const TX_ICON: Record<WalletTransaction['type'], keyof typeof MaterialIcons.glyphMap> = {
    deposit: 'south-west',
    refund: 'undo',
    earned: 'trending-up',
    spend: 'shopping-bag',
    withdrawal: 'north-east',
};

const TX_FALLBACK: Record<WalletTransaction['type'], string> = {
    deposit: 'Depósito',
    refund: 'Valor devolvido',
    earned: 'Ganhos',
    spend: 'Compra',
    withdrawal: 'Saque',
};

const WD_STATUS: Record<WithdrawalStatus, { label: string; tone: Tone }> = {
    pending: { label: 'Em análise', tone: 'warn' },
    approved: { label: 'Aprovado', tone: 'accent' },
    rejected: { label: 'Recusado', tone: 'danger' },
    cancelled: { label: 'Cancelado', tone: 'neutral' },
};

function dayLabel(ts: number) {
    const d = new Date(ts);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Hoje';
    if (d.toDateString() === yesterday.toDateString()) return 'Ontem';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' });
}

const timeLabel = (ts: number) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const shortDate = (ts: number) =>
    new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');

function Skeleton() {
    const pulse = useRef(new Animated.Value(0.4)).current;
    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
                Animated.timing(pulse, { toValue: 0.4, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, [pulse]);
    return (
        <Animated.View style={{ opacity: pulse }} accessibilityLabel="Carregando">
            {[0, 1, 2, 3].map((i) => (
                <View key={i} style={styles.skeleton} />
            ))}
        </Animated.View>
    );
}

export const Wallet = () => {
    const { navigate } = useNavigation();
    const safe = useSafePad();

    const [balance, setBalance] = useState(0);
    const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
    const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState<string | null>(null);
    const alive = useRef(true);

    const load = useCallback(async () => {
        try {
            const [cents, txs, wds] = await Promise.all([
                walletService.getBalanceCents(),
                walletService.listTransactions(),
                payoutService.listMine(6).catch(() => [] as Withdrawal[]),
            ]);
            if (!alive.current) return;
            setBalance(cents);
            setTransactions(txs);
            setWithdrawals(wds);
            setError(null);
        } catch (e: any) {
            if (alive.current) setError(e?.message ?? 'Não foi possível carregar a carteira.');
        } finally {
            if (alive.current) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, []);

    useEffect(() => {
        alive.current = true;
        load();
        // extrato e saques atualizam sozinhos (ex.: admin libera ou recusa um saque)
        const offTx = walletService.subscribeChanges(load);
        const offWd = payoutService.subscribeMine(load);
        return () => {
            alive.current = false;
            offTx();
            offWd();
        };
    }, [load]);

    useEffect(() => {
        if (!confirmCancel) return;
        const t = setTimeout(() => setConfirmCancel(null), 4000);
        return () => clearTimeout(t);
    }, [confirmCancel]);

    const reservedCents = useMemo(
        () => withdrawals.filter((w) => w.status === 'pending').reduce((sum, w) => sum + w.amountCents, 0),
        [withdrawals]
    );

    const groups = useMemo(() => {
        const out: { label: string; items: WalletTransaction[] }[] = [];
        for (const t of transactions) {
            const label = dayLabel(t.createdAt);
            const last = out[out.length - 1];
            if (last && last.label === label) last.items.push(t);
            else out.push({ label, items: [t] });
        }
        return out;
    }, [transactions]);

    const cancelWithdrawal = async (id: string) => {
        if (confirmCancel !== id) {
            setConfirmCancel(id);
            return;
        }
        setCancelling(id);
        setConfirmCancel(null);
        try {
            await payoutService.cancelWithdrawal(id);
            await load();
        } catch (e: any) {
            setError(e?.message ?? 'Não foi possível cancelar o saque.');
        } finally {
            setCancelling(null);
        }
    };

    return (
        <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
            <PayHeader title="Carteira" onBack={() => navigate('MyProfile')} paddingTop={safe.paddingTop} />

            <ScrollView
                contentContainerStyle={styles.scroll}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => {
                            setRefreshing(true);
                            load();
                        }}
                        tintColor={PAY.accent}
                    />
                }
            >
                <Enter>
                    <Text style={styles.balanceLabel}>Saldo disponível</Text>
                    <Text style={styles.balanceValue} accessibilityLabel={`Saldo disponível ${money(balance)}`}>
                        {money(balance)}
                    </Text>
                    {reservedCents > 0 && (
                        <View style={styles.reservedRow}>
                            <MaterialIcons name="schedule" size={15} color={PAY.warn} />
                            <Text style={styles.reservedText}>{money(reservedCents)} reservado em saque em análise</Text>
                        </View>
                    )}

                    <View style={styles.actions}>
                        <Button label="Adicionar" icon="add" onPress={() => navigate('Deposit')} style={{ flex: 1 }} />
                        <Button label="Sacar" icon="north-east" variant="outline" onPress={() => navigate('Withdraw')} style={{ flex: 1 }} />
                    </View>
                </Enter>

                {!!error && (
                    <View style={{ marginTop: 20 }}>
                        <InlineError message={error} />
                    </View>
                )}

                {withdrawals.length > 0 && (
                    <Enter delay={80} style={styles.sectionGap}>
                        <SectionTitle>Saques</SectionTitle>
                        <View style={styles.listGap}>
                            {withdrawals.map((w) => {
                                const st = WD_STATUS[w.status];
                                return (
                                    <Surface key={w.id} style={styles.withdrawalRow}>
                                        <View style={styles.withdrawalTop}>
                                            <Text style={styles.withdrawalAmount}>{money(w.amountCents)}</Text>
                                            <Chip label={st.label} tone={st.tone} />
                                        </View>
                                        <Text style={styles.withdrawalMeta}>
                                            Pix {pixKeyTypeLabel(w.pixKeyType)} {displayPixKey(w.pixKeyType, w.pixKey)} em {shortDate(w.createdAt)}
                                        </Text>
                                        {w.status === 'rejected' && !!w.rejectReason && (
                                            <Text style={styles.withdrawalReason}>Motivo: {w.rejectReason}. O valor voltou para o seu saldo.</Text>
                                        )}
                                        {w.status === 'pending' && (
                                            <Press
                                                onPress={() => cancelWithdrawal(w.id)}
                                                disabled={cancelling === w.id}
                                                style={styles.cancelBtn}
                                                accessibilityLabel="Cancelar saque"
                                            >
                                                <Text style={[styles.cancelText, confirmCancel === w.id && styles.cancelTextConfirm]}>
                                                    {cancelling === w.id
                                                        ? 'Cancelando'
                                                        : confirmCancel === w.id
                                                          ? 'Toque de novo para cancelar'
                                                          : 'Cancelar saque'}
                                                </Text>
                                            </Press>
                                        )}
                                    </Surface>
                                );
                            })}
                        </View>
                    </Enter>
                )}

                <Enter delay={140} style={styles.sectionGap}>
                    <SectionTitle>Histórico</SectionTitle>
                    {loading ? (
                        <Skeleton />
                    ) : groups.length === 0 ? (
                        <View style={styles.empty}>
                            <View style={styles.emptyIcon}>
                                <MaterialIcons name="receipt-long" size={28} color={PAY.muted} />
                            </View>
                            <Text style={styles.emptyTitle}>Nada por aqui ainda</Text>
                            <Text style={styles.emptyText}>Depósitos, presentes e saques aparecem aqui assim que acontecerem.</Text>
                            <Button label="Adicionar dinheiro" variant="outline" onPress={() => navigate('Deposit')} style={{ alignSelf: 'stretch', marginTop: 12 }} />
                        </View>
                    ) : (
                        groups.map((g) => (
                            <View key={g.label}>
                                <Text style={styles.dayLabel}>{g.label}</Text>
                                {g.items.map((t) => {
                                    const positive = t.amountCents > 0;
                                    return (
                                        <View key={t.id} style={styles.txRow}>
                                            <View style={styles.txIcon}>
                                                <MaterialIcons name={TX_ICON[t.type] ?? 'swap-horiz'} size={20} color={PAY.text} />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={styles.txDesc} numberOfLines={1}>
                                                    {t.description || TX_FALLBACK[t.type]}
                                                </Text>
                                                <Text style={styles.txTime}>{timeLabel(t.createdAt)}</Text>
                                            </View>
                                            <Text style={[styles.txAmount, { color: positive ? PAY.accent : PAY.text }]}>
                                                {positive ? '+ ' : '- '}
                                                {money(Math.abs(t.amountCents))}
                                            </Text>
                                        </View>
                                    );
                                })}
                            </View>
                        ))
                    )}
                </Enter>
            </ScrollView>
        </LinearGradient>
    );
};
