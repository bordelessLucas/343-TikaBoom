import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '../../routes/NavigationContext';
import { authService } from '../../services/authService';
import { merchantService, type MerchantAccount } from '../../services/merchantService';
import { storefrontService } from '../../services/storefrontService';
import { KeyboardAvoid } from '../../components/KeyboardAvoid/KeyboardAvoid';
import { pickPhoto } from '../../lib/photoPicker';

export const MerchantPortal = () => {
  const { navigate } = useNavigation();
  const [merchant, setMerchant] = useState<MerchantAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [product, setProduct] = useState({ sku: '', name: '', description: '', category: '', price: '', stock: '' });
  const [productImage, setProductImage] = useState<string | null>(null);

  useEffect(() => {
    merchantService.getMine().then(setMerchant).finally(() => setLoading(false));
  }, []);

  const logout = async () => {
    await authService.logout();
    navigate('MerchantLogin');
  };

  const publish = async () => {
    const priceCents = Math.round(Number(product.price.replace(',', '.')) * 100);
    const stockQuantity = Number(product.stock);
    if (!product.sku.trim() || !product.name.trim() || !product.category.trim() || priceCents < 1 || !Number.isInteger(stockQuantity) || stockQuantity < 0) {
      Alert.alert('Produto incompleto', 'Informe SKU, nome, categoria, preço válido e quantidade inteira em estoque.');
      return;
    }
    setSaving(true);
    try {
      await storefrontService.publishProduct({ ...product, priceCents, stockQuantity, imageUri: productImage });
      setProduct({ sku: '', name: '', description: '', category: '', price: '', stock: '' });
      setProductImage(null);
      Alert.alert(
        merchant?.status === 'approved' ? 'Produto publicado' : 'Produto salvo',
        merchant?.status === 'approved'
          ? 'O produto já está na aba Loja para clientes.'
          : 'O produto ficará como rascunho e será publicado quando sua loja for aprovada.',
      );
    } catch (e: any) {
      Alert.alert('Não foi possível publicar', e?.message || 'Tente novamente.');
    } finally { setSaving(false); }
  };

  const field = (key: keyof typeof product, placeholder: string, keyboardType: 'default' | 'decimal-pad' | 'number-pad' = 'default') => (
    <TextInput
      value={product[key]}
      onChangeText={(value) => setProduct((prev) => ({ ...prev, [key]: value }))}
      placeholder={placeholder}
      placeholderTextColor="#999"
      keyboardType={keyboardType}
      style={{ color: '#fff', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12, padding: 14, marginBottom: 10 }}
    />
  );

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={{ flex: 1, paddingTop: 64 }}>
      <KeyboardAvoid contentContainerStyle={{ padding: 24, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <View>
          <Text style={{ color: '#aaa', fontSize: 13 }}>PAINEL DO LOJISTA</Text>
          <Text style={{ color: '#fff', fontSize: 25, fontWeight: '800', marginTop: 4 }}>
            {merchant?.storeName || 'Minha loja'}
          </Text>
        </View>
        <TouchableOpacity onPress={logout} accessibilityLabel="Sair da conta de lojista">
          <MaterialIcons name="logout" size={24} color="#fff" />
        </TouchableOpacity>
      </View>
      {loading ? <ActivityIndicator color="#C0F93C" /> : (
        <>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.07)', padding: 18, borderRadius: 16, marginBottom: 16 }}>
            <Text style={{ color: '#aaa', fontSize: 13 }}>Situação do cadastro</Text>
            <Text style={{ color: '#C0F93C', fontSize: 18, fontWeight: '700', marginTop: 6 }}>
              {merchant?.status === 'approved' ? 'Aprovado' : merchant?.status === 'suspended' ? 'Suspenso' : 'Aguardando aprovação'}
            </Text>
          </View>
          <Text style={{ color: '#ddd', fontSize: 15, lineHeight: 23, marginBottom: 20 }}>
            Publique produtos com preço e estoque. Os itens disponíveis aparecem na aba Loja dos usuários.
          </Text>
          {merchant ? (
            <View style={{ backgroundColor: 'rgba(255,255,255,0.06)', padding: 16, borderRadius: 16 }}>
              <Text style={{ color: '#fff', fontSize: 19, fontWeight: '800', marginBottom: 8 }}>
                {merchant.status === 'approved' ? 'Cadastrar produto' : 'Preparar catálogo'}
              </Text>
              {merchant.status !== 'approved' ? (
                <Text style={{ color: '#aaa', marginBottom: 14 }}>Os produtos ficam salvos como rascunho e entram na Loja após a aprovação da loja.</Text>
              ) : null}
              <TouchableOpacity
                onPress={async () => {
                  try {
                    const uri = await pickPhoto({ aspect: [1, 1], title: 'Foto do produto' });
                    if (uri) setProductImage(uri);
                  } catch (e: any) {
                    Alert.alert('Não foi possível escolher a foto', e?.message || 'Verifique a permissão de fotos.');
                  }
                }}
                style={{ minHeight: 120, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', marginBottom: 12, overflow: 'hidden' }}
              >
                {productImage ? (
                  <Image source={{ uri: productImage }} style={{ width: '100%', height: 180 }} resizeMode="cover" />
                ) : (
                  <>
                    <MaterialIcons name="add-a-photo" size={30} color="#C0F93C" />
                    <Text style={{ color: '#ddd', marginTop: 8 }}>Adicionar foto do produto</Text>
                  </>
                )}
              </TouchableOpacity>
              {field('sku', 'SKU do produto')}
              {field('name', 'Nome do produto')}
              {field('description', 'Descrição (opcional)')}
              {field('category', 'Categoria')}
              {field('price', 'Preço em reais (ex.: 79,90)', 'decimal-pad')}
              {field('stock', 'Quantidade em estoque', 'number-pad')}
              <TouchableOpacity onPress={publish} disabled={saving} style={{ backgroundColor: '#C0F93C', padding: 15, borderRadius: 12, alignItems: 'center', marginTop: 4 }}>
                <Text style={{ color: '#111', fontWeight: '800' }}>{saving ? 'Salvando…' : merchant.status === 'approved' ? 'Publicar na Loja' : 'Salvar produto como rascunho'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </>
      )}
      </KeyboardAvoid>
    </LinearGradient>
  );
};
