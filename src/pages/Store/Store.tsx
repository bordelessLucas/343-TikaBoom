import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, RefreshControl, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { storefrontService, type StorefrontProduct } from '../../services/storefrontService';

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const Store = () => {
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setProducts(await storefrontService.listProducts()); }
    catch (e: any) { setError(e?.message || 'Não foi possível carregar a loja.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={{ flex: 1, paddingTop: 56 }}>
      <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800', paddingHorizontal: 20 }}>Loja</Text>
      <Text style={{ color: '#aaa', marginHorizontal: 20, marginTop: 4, marginBottom: 16 }}>Produtos publicados por lojas conectadas</Text>
      {loading && products.length === 0 ? <ActivityIndicator color="#C0F93C" style={{ marginTop: 40 }} /> : null}
      {error ? <Text style={{ color: '#ff8a8a', padding: 20 }}>{error}</Text> : null}
      {!loading && !error && products.length === 0 ? (
        <View style={{ padding: 24 }}><Text style={{ color: '#ddd', fontSize: 16 }}>Ainda não há produtos disponíveis.</Text></View>
      ) : null}
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        numColumns={2}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#C0F93C" />}
        renderItem={({ item }) => (
          <View style={{ flex: 1, margin: 6, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 16, overflow: 'hidden' }}>
            {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={{ width: '100%', aspectRatio: 1 }} /> : (
              <View style={{ width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' }}>
                <Text style={{ fontSize: 44 }}>🛍️</Text>
              </View>
            )}
            <View style={{ padding: 12 }}>
              <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }} numberOfLines={2}>{item.name}</Text>
              <Text style={{ color: '#C0F93C', fontSize: 16, fontWeight: '800', marginTop: 6 }}>{brl(item.priceCents)}</Text>
              <Text style={{ color: '#aaa', fontSize: 12, marginTop: 5 }} numberOfLines={1}>{item.storeName}</Text>
              <Text style={{ color: '#aaa', fontSize: 11, marginTop: 3 }}>{item.availableQuantity} disponíveis</Text>
            </View>
          </View>
        )}
      />
    </LinearGradient>
  );
};
