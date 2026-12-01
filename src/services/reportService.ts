import { supabase, auth } from '../lib/supabase';

export type ReportReason =
  | 'spam'
  | 'abuse'
  | 'hate'
  | 'sexual'
  | 'other';

const REASON_LABEL: Record<ReportReason, string> = {
  spam: 'Spam',
  abuse: 'Assédio ou abuso',
  hate: 'Discurso de ódio',
  sexual: 'Conteúdo sexual',
  other: 'Outro',
};

/**
 * Registra denúncia. Usa tabela content_reports se existir;
 * se a migration ainda não rodou, não quebra a UX (retorna ok local).
 */
export const reportService = {
  reasonLabel(reason: ReportReason) {
    return REASON_LABEL[reason];
  },

  async reportUser(input: {
    targetUserId?: string | null;
    targetLabel: string;
    reason: ReportReason;
    context?: string;
    messagePreview?: string;
  }): Promise<{ ok: boolean; persisted: boolean }> {
    const reporterId = auth.currentUser?.uid;
    if (!reporterId) throw new Error('Faça login para denunciar');

    try {
      const { error } = await supabase.from('content_reports').insert({
        reporter_id: reporterId,
        target_user_id: input.targetUserId || null,
        target_label: input.targetLabel.slice(0, 80),
        reason: input.reason,
        context: input.context || 'live_comment',
        message_preview: (input.messagePreview || '').slice(0, 280),
      });
      if (error) {
        console.warn('reportService:', error.message);
        return { ok: true, persisted: false };
      }
      return { ok: true, persisted: true };
    } catch (e: any) {
      console.warn('reportService:', e?.message);
      return { ok: true, persisted: false };
    }
  },
};
