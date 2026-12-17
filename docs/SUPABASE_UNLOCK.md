# Supabase sem pagar (projeto free novo)

O projeto antigo (`cadesrvtxizfxxhhfjxj`) travou com **HTTP 402** (`exceed_cached_egress_quota`).
Fair Use é por organização — limpar storage **não** desbloqueava.

## O que já está feito

| Item | Valor |
|------|--------|
| Org free | `TikaBoom Free` |
| Projeto | `TikaBoom` → `qdmbhclaqorvoogzwqze` (sa-east-1) |
| URL | `https://qdmbhclaqorvoogzwqze.supabase.co` |
| Migrations | todas aplicadas (`db push --remote`) |
| App `.env` | URL + anon + `EXPO_PUBLIC_MEDIA_DRIVER=blob` |
| Auth/REST | OK (sem 402) |

Dados do projeto antigo **não** foram migrados (projeto locked foi apagado para liberar o slot free).

## Mídia (Vercel Blob) — já feito

- Secret `BLOB_READ_WRITE_TOKEN` na Edge Function
- `media-upload` ACTIVE no projeto novo
- App: `EXPO_PUBLIC_MEDIA_DRIVER=blob`

Reinicie o Metro e use o app com o `.env` apontando para `qdmbhclaqorvoogzwqze`.

Detalhes: `docs/BLOB_SETUP.md`.

## Conferir API

```bash
curl -i "$EXPO_PUBLIC_SUPABASE_URL/rest/v1/profiles?select=id&limit=1" \
  -H "apikey: $EXPO_PUBLIC_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $EXPO_PUBLIC_SUPABASE_ANON_KEY"
```

Esperado: **200** (não 402).
