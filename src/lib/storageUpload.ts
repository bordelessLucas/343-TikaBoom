import * as FileSystem from 'expo-file-system/legacy';
import { toByteArray } from 'base64-js';
import Constants from 'expo-constants';
import { supabase } from './supabase';

type UploadParams = {
  bucket: 'media' | 'avatars' | 'sounds' | 'catalog';
  path: string;
  uri: string;
  contentType: string;
  upsert?: boolean;
};

const BLOB_API = 'https://vercel.com/api/blob';

function normalizeUri(uri: string): string {
  if (
    uri &&
    !uri.startsWith('file://') &&
    !uri.startsWith('content://') &&
    !uri.startsWith('ph://') &&
    !uri.startsWith('http')
  ) {
    return `file://${uri}`;
  }
  return uri;
}

function mediaDriver(): 'blob' | 'supabase' {
  const fromEnv = (process.env.EXPO_PUBLIC_MEDIA_DRIVER || '').trim();
  const fromExtra = String(Constants.expoConfig?.extra?.mediaDriver || '').trim();
  const raw = (fromEnv || fromExtra || 'blob').toLowerCase();
  return raw === 'supabase' ? 'supabase' : 'blob';
}

async function requireSessionToken(): Promise<string> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const token = sessionData.session?.access_token;
  if (!token) {
    throw new Error('Sessão expirada. Faça login novamente para publicar.');
  }
  return token;
}

async function uploadViaVercelBlob(params: UploadParams): Promise<string> {
  const { path, contentType } = params;
  const localUri = normalizeUri(params.uri);
  const jwt = await requireSessionToken();

  const baseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  if (!baseUrl) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL não configurada.');
  }

  const tokenRes = await fetch(`${baseUrl}/functions/v1/media-upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwt}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ pathname: path, contentType }),
  });

  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson?.clientToken) {
    throw new Error(
      tokenJson?.error ||
        `Falha ao obter token Blob (${tokenRes.status}). Configure BLOB_READ_WRITE_TOKEN na function media-upload.`
    );
  }

  const clientToken = String(tokenJson.clientToken);
  const pathname = String(tokenJson.pathname || path).replace(/^\/+/, '');
  // API Blob espera pathname no path da URL (não ?pathname=) — senão retorna 400 Invalid pathname
  const encodedPath = pathname
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const uploadUrl = `${BLOB_API}/${encodedPath}`;
  const result = await FileSystem.uploadAsync(uploadUrl, localUri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      Authorization: `Bearer ${clientToken}`,
      'Content-Type': contentType,
      'x-api-version': '7',
      'x-vercel-blob-access': 'public',
    },
  });

  if (result.status < 200 || result.status >= 300) {
    console.warn('Blob upload status', result.status, result.body?.slice?.(0, 300));
    throw new Error(`Upload Blob falhou (${result.status}). ${String(result.body || '').slice(0, 120)}`);
  }

  try {
    const parsed = JSON.parse(result.body || '{}');
    if (parsed?.url) return String(parsed.url);
  } catch {
    // ignore
  }

  // Fallback: URL pública padrão do Blob (store public)
  if (result.body && result.body.includes('blob.vercel-storage.com')) {
    const match = result.body.match(/https:\/\/[^\s"]+blob\.vercel-storage\.com[^\s"]+/);
    if (match?.[0]) return match[0];
  }

  throw new Error('Upload Blob ok, mas URL não retornada.');
}

async function uploadViaSupabaseStorage(params: UploadParams): Promise<string> {
  const { bucket, path, contentType, upsert = false } = params;
  const localUri = normalizeUri(params.uri);
  const token = await requireSessionToken();

  const baseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  if (!baseUrl) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL não configurada.');
  }

  const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${path}`;

  try {
    const result = await FileSystem.uploadAsync(uploadUrl, localUri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
        'Content-Type': contentType,
        'x-upsert': upsert ? 'true' : 'false',
      },
    });

    if (result.status >= 200 && result.status < 300) {
      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      return data.publicUrl;
    }

    console.warn('uploadAsync status', result.status, result.body?.slice?.(0, 200));
  } catch (e) {
    console.warn('uploadAsync falhou, tentando base64…', e);
  }

  const base64 = await FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const bytes = toByteArray(base64);
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
    contentType,
    upsert,
  });
  if (error) throw error;

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

/** Upload estável no Expo: Blob (feed) ou Supabase Storage (fallback / avatars). */
export async function uploadLocalFile(params: UploadParams): Promise<string> {
  const localUri = normalizeUri(params.uri);

  const info = await FileSystem.getInfoAsync(localUri).catch(() => null);
  if (info && 'exists' in info && !info.exists) {
    throw new Error('Arquivo não encontrado. Capture novamente.');
  }
  if (info && 'size' in info && typeof info.size === 'number' && info.size > 100 * 1024 * 1024) {
    throw new Error('Arquivo muito grande. Tamanho máximo: 100MB');
  }

  // Só o bucket `media` (feed) usa Blob — avatars/sounds/catalog ficam no Supabase por enquanto.
  if (mediaDriver() === 'blob' && params.bucket === 'media') {
    return uploadViaVercelBlob({ ...params, path: params.path.startsWith('media/') ? params.path : `media/${params.path}` });
  }

  return uploadViaSupabaseStorage(params);
}
