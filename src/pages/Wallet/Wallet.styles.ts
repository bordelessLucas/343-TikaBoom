import { StyleSheet } from 'react-native';
import { PAY } from '../../components/PayUi/PayUi';

export const styles = StyleSheet.create({
    container: { flex: 1 },
    scroll: { paddingHorizontal: 20, paddingBottom: 40 },

    balanceLabel: { color: PAY.muted, fontSize: 14, fontWeight: '600' },
    balanceValue: {
        color: PAY.text,
        fontSize: 46,
        fontWeight: '800',
        marginTop: 2,
        fontVariant: ['tabular-nums'],
    },
    reservedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
    reservedText: { color: PAY.warn, fontSize: 13, fontWeight: '600' },

    actions: { flexDirection: 'row', gap: 12, marginTop: 22 },

    sectionGap: { marginTop: 32 },

    withdrawalRow: { gap: 10 },
    withdrawalTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    withdrawalAmount: { color: PAY.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
    withdrawalMeta: { color: PAY.muted, fontSize: 13 },
    withdrawalReason: { color: PAY.danger, fontSize: 13, lineHeight: 18 },
    cancelBtn: { alignSelf: 'flex-start', paddingVertical: 6 },
    cancelText: { color: PAY.muted, fontSize: 13, fontWeight: '700' },
    cancelTextConfirm: { color: PAY.danger },
    listGap: { gap: 10 },

    dayLabel: { color: PAY.faint, fontSize: 12, fontWeight: '800', marginTop: 18, marginBottom: 6 },
    txRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: PAY.border,
    },
    txIcon: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: PAY.surfaceStrong,
        alignItems: 'center',
        justifyContent: 'center',
    },
    txDesc: { color: PAY.text, fontSize: 15, fontWeight: '600' },
    txTime: { color: PAY.faint, fontSize: 12, marginTop: 2 },
    txAmount: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },

    empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 8 },
    emptyIcon: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: PAY.surfaceStrong,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 4,
    },
    emptyTitle: { color: PAY.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
    emptyText: { color: PAY.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },

    skeleton: { height: 56, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.07)', marginBottom: 10 },
});
