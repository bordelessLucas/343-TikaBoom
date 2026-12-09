import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type NotificationRow = {
  id: string;
  user_id: string;
  actor_id: string;
  actor_username: string;
  type: string;
  post_title?: string | null;
  comment_text?: string | null;
  message_text?: string | null;
};

function content(notification: NotificationRow) {
  const actor = `@${notification.actor_username}`;
  switch (notification.type) {
    case 'follow': return { title: 'Novo seguidor', body: `${actor} começou a seguir você.` };
    case 'post': return { title: 'Novo vídeo', body: `${actor} publicou um novo vídeo.` };
    case 'message': return { title: `Mensagem de ${actor}`, body: notification.message_text || 'Você recebeu uma nova mensagem.' };
    case 'like': return { title: 'Nova curtida', body: `${actor} curtiu seu vídeo.` };
    case 'comment': return { title: 'Novo comentário', body: `${actor}: ${notification.comment_text || 'comentou no seu vídeo.'}` };
    case 'share': return { title: 'Novo compartilhamento', body: `${actor} compartilhou seu vídeo.` };
    default: return { title: 'TikaBoom', body: 'Você recebeu uma nova notificação.' };
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization') || '';
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_ANON_KEY') || '',
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Não autenticado' }, 401);

    const { notificationId } = await req.json();
    if (!notificationId) return json({ error: 'notificationId obrigatório' }, 400);

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    );
    const { data: notification, error } = await admin
      .from('notifications')
      .select('id, user_id, actor_id, actor_username, type, post_title, comment_text, message_text')
      .eq('id', notificationId)
      .eq('actor_id', user.id)
      .maybeSingle();
    if (error || !notification) return json({ error: 'Notificação não encontrada' }, 404);

    const { data: tokenRows, error: tokenError } = await admin
      .from('push_tokens')
      .select('token')
      .eq('user_id', notification.user_id);
    if (tokenError) return json({ error: tokenError.message }, 500);
    const tokens = (tokenRows || []).map((row) => row.token).filter(Boolean);
    if (!tokens.length) return json({ error: 'Nenhum aparelho registrado para receber este push.' }, 409);

    const message = content(notification as NotificationRow);
    const expoResponse = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
      body: JSON.stringify(tokens.map((to) => ({ to, sound: 'default', ...message, data: { notificationId } }))),
    });
    if (!expoResponse.ok) return json({ error: await expoResponse.text() }, 502);
    const result = await expoResponse.json();
    const tickets = Array.isArray(result.data) ? result.data : [result.data];
    const failed = tickets.filter((ticket) => ticket?.status !== 'ok');
    if (failed.length || result.errors?.length) {
      return json({ error: failed[0]?.message || result.errors?.[0]?.message || 'Expo recusou o push.' }, 502);
    }
    return json({ accepted: tickets.length });
  } catch (error) {
    return json({ error: String((error as Error)?.message || error) }, 500);
  }
});
