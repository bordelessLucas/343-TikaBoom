/**
 * Emite client token do Vercel Blob para upload de mídia do feed.
 * Secrets: BLOB_READ_WRITE_TOKEN
 *
 * Body JSON:
 *   { "pathname": "media/uid/video_123.mp4", "contentType": "video/mp4" }
 *
 * Resposta:
 *   { "clientToken": "...", "pathname": "..." }
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { generateClientTokenFromReadWriteToken } from 'npm:@vercel/blob@0.27.3/client';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ALLOWED_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_BYTES = 100 * 1024 * 1024;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const blobToken = Deno.env.get('BLOB_READ_WRITE_TOKEN') || '';
    if (!blobToken) {
      return json(
        {
          error:
            'BLOB_READ_WRITE_TOKEN não configurado. Crie um Blob store na Vercel e adicione o secret na function media-upload.',
        },
        500
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const supabase = createClient(supabaseUrl, supabaseAnon, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();
    if (userErr || !user) {
      return json({ error: 'Não autenticado' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const rawPath = String(body.pathname || '').replace(/^\/+/, '');
    const contentType = String(body.contentType || 'application/octet-stream');

    if (!rawPath.startsWith(`media/${user.id}/`)) {
      return json({ error: 'pathname deve começar com media/<seu-uid>/' }, 403);
    }
    if (rawPath.includes('..') || rawPath.length > 200) {
      return json({ error: 'pathname inválido' }, 400);
    }
    if (!ALLOWED_TYPES.has(contentType)) {
      return json({ error: `contentType não permitido: ${contentType}` }, 400);
    }

    const clientToken = await generateClientTokenFromReadWriteToken({
      token: blobToken,
      pathname: rawPath,
      allowedContentTypes: [contentType],
      maximumSizeInBytes: MAX_BYTES,
      addRandomSuffix: false,
    });

    return json({ clientToken, pathname: rawPath });
  } catch (e: any) {
    console.error('media-upload error', e);
    return json({ error: e?.message || 'Falha ao gerar token de upload' }, 500);
  }
});
