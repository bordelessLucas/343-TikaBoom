# Vercel Blob (mídia do feed)

## Já criado

| Item | Valor |
|------|--------|
| Store | `tikaboom-feed` (`store_yG59LEcrGBcoWo0R`) |
| Região | `gru1` (São Paulo) |
| Acesso | public |
| Projeto Vercel | `tikaboom-media` (`prj_rkkvFkYjt86FDzVf3jWhEecOKxzI`) |

Store extra (sem projeto): `tikaboom-media` (`store_epFaaaZ12d6tjYSB`) — pode ignorar/apagar no dashboard.

## Copiar o token

1. Abra o projeto: https://vercel.com/borderlesspc5-gmailcoms-projects/tikaboom-media/settings/environment-variables  
   (ou Storage → `tikaboom-feed` → `.env.local`)
2. Copie `BLOB_READ_WRITE_TOKEN` (começa com `vercel_blob_rw_`)

## Supabase (Edge Function) — já feito no projeto free

No projeto `qdmbhclaqorvoogzwqze`:

- Secret `BLOB_READ_WRITE_TOKEN` configurado
- Function `media-upload` deployada (`verify_jwt=false`; o handler valida o JWT do usuário)

Se precisar redeploy:

```bash
npx supabase functions deploy media-upload --no-verify-jwt --yes
```

## App

No `.env` (já sugerido):

```
EXPO_PUBLIC_MEDIA_DRIVER=blob
```

Reinicie o Metro. Novos posts do feed sobem para `*.blob.vercel-storage.com`, fora da cota de cached egress do Supabase.
