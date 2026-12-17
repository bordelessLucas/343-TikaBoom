# media-upload

Gera **client token** do Vercel Blob para o app subir vídeo/foto do feed **sem** passar pelo Storage CDN do Supabase.

## Setup

1. Vercel Dashboard → Storage → Create Blob store (**public**)
2. Copie `BLOB_READ_WRITE_TOKEN`
3. No Supabase: Edge Functions → Secrets:

```
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...
```

4. Deploy:

```bash
supabase functions deploy media-upload
```

5. No app `.env`:

```
EXPO_PUBLIC_MEDIA_DRIVER=blob
```

(Reinicie o Metro depois de alterar o `.env`.)
