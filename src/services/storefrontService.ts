import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../lib/storageUpload';

export type StorefrontProduct = {
  id: string;
  merchantId: string;
  storeName: string;
  name: string;
  description?: string;
  category: string;
  priceCents: number;
  imageUrl?: string;
  availableQuantity: number;
};

function mapProduct(row: any): StorefrontProduct {
  return {
    id: row.id,
    merchantId: row.merchant_id,
    storeName: row.store_name,
    name: row.name,
    description: row.description || undefined,
    category: row.category,
    priceCents: row.price_cents,
    imageUrl: row.image_url || undefined,
    availableQuantity: row.available_quantity || 0,
  };
}

export const storefrontService = {
  async listProducts(): Promise<StorefrontProduct[]> {
    const { data, error } = await supabase.rpc('list_storefront_products');
    if (error) throw new Error(error.message);
    return (data || []).map(mapProduct);
  },

  async listMine(): Promise<StorefrontProduct[]> {
    const { data, error } = await supabase
      .from('merchant_products')
      .select('id, merchant_id, name, description, category, price_cents, image_url, created_at')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map((row) => mapProduct({ ...row, store_name: '', available_quantity: 0 }));
  },

  async publishProduct(input: {
    sku: string;
    name: string;
    description: string;
    category: string;
    priceCents: number;
    stockQuantity: number;
    imageUri?: string | null;
  }): Promise<void> {
    const { data: userData } = await supabase.auth.getUser();
    const merchantId = userData.user?.id;
    if (!merchantId) throw new Error('Faça login como lojista para publicar.');
    const { data: merchant, error: merchantError } = await supabase
      .from('merchant_profiles')
      .select('status')
      .eq('user_id', merchantId)
      .maybeSingle();
    if (merchantError) throw new Error(merchantError.message);
    if (!merchant) throw new Error('Cadastre sua loja antes de adicionar produtos.');
    const isApproved = merchant.status === 'approved';
    const imageUrl = input.imageUri
      ? await uploadLocalFile({
          bucket: 'media',
          path: `${merchantId}/products/${Date.now()}-${input.sku.trim().replace(/[^a-zA-Z0-9_-]/g, '_')}.${input.imageUri.toLowerCase().includes('.png') ? 'png' : 'jpg'}`,
          uri: input.imageUri,
          contentType: input.imageUri.toLowerCase().includes('.png') ? 'image/png' : 'image/jpeg',
        })
      : null;
    const { data, error } = await supabase
      .from('merchant_products')
      .insert({
        merchant_id: merchantId,
        sku: input.sku.trim(),
        name: input.name.trim(),
        description: input.description.trim() || null,
        category: input.category.trim(),
        price_cents: input.priceCents,
        image_url: imageUrl,
        active: isApproved,
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    const { error: variantError } = await supabase.from('merchant_product_variants').insert({
      product_id: data.id,
      variant_name: 'Padrão',
      sku: input.sku.trim(),
      stock_quantity: input.stockQuantity,
      reserved_quantity: 0,
    });
    if (variantError) {
      await supabase.from('merchant_products').delete().eq('id', data.id);
      throw new Error(variantError.message);
    }
  },
};
