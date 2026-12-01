import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { reportService, type ReportReason } from '../../services/reportService';

export type LiveCommentTarget = {
  id: string;
  user: string;
  message: string;
  userId?: string | null;
};

type Props = {
  visible: boolean;
  comment: LiveCommentTarget | null;
  onClose: () => void;
  onReply: (comment: LiveCommentTarget) => void;
  onOpenProfile: (comment: LiveCommentTarget) => void;
  onReported?: () => void;
};

const REASONS: { id: ReportReason; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'spam', label: 'Spam', icon: 'mail-unread-outline' },
  { id: 'abuse', label: 'Assédio', icon: 'warning-outline' },
  { id: 'hate', label: 'Ódio', icon: 'ban-outline' },
  { id: 'sexual', label: 'Sexual', icon: 'eye-off-outline' },
  { id: 'other', label: 'Outro', icon: 'ellipsis-horizontal' },
];

export function LiveCommentActions({
  visible,
  comment,
  onClose,
  onReply,
  onOpenProfile,
  onReported,
}: Props) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'menu' | 'report'>('menu');
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState('');

  const resetAndClose = () => {
    setStep('menu');
    setDoneMsg('');
    setBusy(false);
    onClose();
  };

  const handleReport = async (reason: ReportReason) => {
    if (!comment || busy) return;
    setBusy(true);
    try {
      await reportService.reportUser({
        targetUserId: comment.userId,
        targetLabel: comment.user,
        reason,
        context: 'live_comment',
        messagePreview: comment.message,
      });
      setDoneMsg('Denúncia enviada. Obrigado.');
      onReported?.();
      setTimeout(resetAndClose, 900);
    } catch (e: any) {
      setDoneMsg(e?.message || 'Não foi possível denunciar');
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={resetAndClose}>
      <View style={s.root}>
        <Pressable style={s.backdrop} onPress={resetAndClose} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 14) + 8 }]}>
          <View style={s.handle} />

          {comment ? (
            <View style={s.preview}>
              <Text style={s.previewUser} numberOfLines={1}>
                {comment.user}
              </Text>
              <Text style={s.previewMsg} numberOfLines={2}>
                {comment.message}
              </Text>
            </View>
          ) : null}

          {doneMsg ? (
            <View style={s.doneBox}>
              <Ionicons name="checkmark-circle" size={28} color="#C0F93C" />
              <Text style={s.doneText}>{doneMsg}</Text>
            </View>
          ) : step === 'menu' ? (
            <View style={s.actions}>
              <ActionRow
                icon="chatbubble-ellipses-outline"
                label="Responder"
                hint="Menciona no chat"
                onPress={() => {
                  if (!comment) return;
                  onReply(comment);
                  resetAndClose();
                }}
              />
              <ActionRow
                icon="person-outline"
                label="Ver perfil"
                hint={`Abrir ${comment?.user || 'usuário'}`}
                onPress={() => {
                  if (!comment) return;
                  onOpenProfile(comment);
                  resetAndClose();
                }}
              />
              <ActionRow
                icon="flag-outline"
                label="Denunciar"
                hint="Reportar este comentário"
                danger
                onPress={() => setStep('report')}
              />
              <TouchableOpacity style={s.cancel} onPress={resetAndClose} activeOpacity={0.85}>
                <Text style={s.cancelText}>Cancelar</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={s.actions}>
              <Text style={s.reportTitle}>Motivo da denúncia</Text>
              {REASONS.map((r) => (
                <ActionRow
                  key={r.id}
                  icon={r.icon}
                  label={r.label}
                  onPress={() => handleReport(r.id)}
                  disabled={busy}
                />
              ))}
              {busy ? (
                <ActivityIndicator color="#C0F93C" style={{ marginTop: 8 }} />
              ) : (
                <TouchableOpacity style={s.cancel} onPress={() => setStep('menu')} activeOpacity={0.85}>
                  <Text style={s.cancelText}>Voltar</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function ActionRow({
  icon,
  label,
  hint,
  onPress,
  danger,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[s.row, disabled && { opacity: 0.5 }]}
      onPress={onPress}
      activeOpacity={0.82}
      disabled={disabled}
    >
      <View style={[s.rowIcon, danger && s.rowIconDanger]}>
        <Ionicons name={icon} size={18} color={danger ? '#FF6B81' : '#fff'} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.rowLabel, danger && { color: '#FF6B81' }]}>{label}</Text>
        {hint ? <Text style={s.rowHint}>{hint}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.35)" />
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    backgroundColor: 'rgba(16,16,24,0.98)',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 12,
  },
  preview: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  previewUser: { color: '#C0F93C', fontWeight: '800', fontSize: 13 },
  previewMsg: { color: 'rgba(255,255,255,0.82)', fontSize: 13, marginTop: 4, lineHeight: 18 },
  actions: { gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 14,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconDanger: { backgroundColor: 'rgba(255,107,129,0.12)' },
  rowLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
  rowHint: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 2 },
  cancel: {
    marginTop: 4,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  cancelText: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', fontSize: 14 },
  reportTitle: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
    marginLeft: 4,
  },
  doneBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 28,
  },
  doneText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
