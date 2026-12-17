import React, { useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '../../routes/NavigationContext';
import { supabase } from '../../lib/supabase';
import { authService } from '../../services/authService';
import { refreshAuthUser } from '../../lib/supabase';
import { KeyboardAvoid } from '../../components/KeyboardAvoid/KeyboardAvoid';

type Fields = {
  storeName: string; legalName: string; cnpj: string; phone: string; email: string; password: string; birthDate: string;
  cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string;
};

const initial: Fields = {
  storeName: '', legalName: '', cnpj: '', phone: '', email: '', password: '', birthDate: '', cep: '',
  street: '', number: '', complement: '', neighborhood: '', city: '', state: '',
};

export const MerchantRegister = () => {
  const { navigate } = useNavigation();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof Fields, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const input = (key: keyof Fields, placeholder: string, keyboardType: 'default' | 'email-address' | 'phone-pad' | 'number-pad' = 'default', secureTextEntry = false) => (
    <TextInput
      value={form[key]}
      onChangeText={(value) => set(key, value)}
      placeholder={placeholder}
      placeholderTextColor="#999"
      keyboardType={keyboardType}
      autoCapitalize={keyboardType === 'email-address' ? 'none' : 'words'}
      secureTextEntry={secureTextEntry}
      style={{ color: '#fff', backgroundColor: '#2d2d44', borderRadius: 12, paddingHorizontal: 15, height: 50, marginBottom: 12 }}
    />
  );

  const submit = async () => {
    setError('');
    if (Object.entries(form).some(([key, value]) => key !== 'complement' && !value.trim())) {
      setError('Preencha os campos obrigatórios da loja e da conta.');
      return;
    }
    if (form.password.length < 6) {
      setError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    setBusy(true);
    try {
      const username = form.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || `loja${Date.now()}`;
      await authService.register(form.email.trim(), form.password, username, form.legalName.trim(), {
        phoneDigits: form.phone.replace(/\D/g, ''),
        birthDateIso: form.birthDate,
      });
      await refreshAuthUser();
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        setError('Conta criada. Confirme o email e entre pelo acesso de lojista para concluir o cadastro da loja.');
        return;
      }
      const userId = sessionData.session.user.id;
      const { error: storeError } = await supabase.from('merchant_profiles').insert({
        user_id: userId,
        store_name: form.storeName.trim(), legal_name: form.legalName.trim(),
        cnpj: form.cnpj.replace(/\D/g, ''), phone: form.phone.replace(/\D/g, ''), email: form.email.trim().toLowerCase(),
        cep: form.cep.replace(/\D/g, ''), street: form.street.trim(), number: form.number.trim(),
        complement: form.complement.trim() || null, neighborhood: form.neighborhood.trim(),
        city: form.city.trim(), state: form.state.trim().toUpperCase(), status: 'pending',
      });
      if (storeError) throw new Error(storeError.message);
      Alert.alert('Cadastro enviado', 'Sua conta de lojista foi criada. A loja ficará disponível após aprovação.', [
        { text: 'OK', onPress: () => navigate('MerchantPortal') },
      ]);
    } catch (e: any) {
      setError(e?.message || 'Não foi possível criar a conta de lojista.');
    } finally { setBusy(false); }
  };

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={{ flex: 1 }}>
      <KeyboardAvoid contentContainerStyle={{ padding: 22, paddingTop: 56, paddingBottom: 40 }}>
        <Text style={{ color: '#fff', fontSize: 27, fontWeight: '800', marginBottom: 8 }}>Criar conta de lojista</Text>
        <Text style={{ color: '#aaa', marginBottom: 22 }}>Seus dados fiscais e de contato ficam internos, não aparecem na etiqueta do cliente.</Text>
        <Text style={{ color: '#C0F93C', fontWeight: '800', marginBottom: 12 }}>ACESSO</Text>
        {input('email', 'Email de acesso', 'email-address')}
        {input('password', 'Senha (mínimo 6 caracteres)', 'default', true)}
        {input('birthDate', 'Data de nascimento (AAAA-MM-DD)')}
        <Text style={{ color: '#C0F93C', fontWeight: '800', marginVertical: 12 }}>DADOS DA LOJA</Text>
        {input('storeName', 'Nome público da loja')}
        {input('legalName', 'Razão social / nome completo')}
        {input('cnpj', 'CNPJ', 'number-pad')}
        {input('phone', 'Telefone de contato', 'phone-pad')}
        <Text style={{ color: '#C0F93C', fontWeight: '800', marginVertical: 12 }}>ENDEREÇO INTERNO DE EXPEDIÇÃO</Text>
        {input('cep', 'CEP', 'number-pad')}
        {input('street', 'Rua / avenida')}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>{input('number', 'Número')}</View>
          <View style={{ flex: 1 }}>{input('complement', 'Complemento (opcional)')}</View>
        </View>
        {input('neighborhood', 'Bairro')}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 2 }}>{input('city', 'Cidade')}</View>
          <View style={{ flex: 1 }}>{input('state', 'UF')}</View>
        </View>
        {!!error && <Text style={{ color: '#ff8a8a', marginBottom: 12 }}>{error}</Text>}
        <TouchableOpacity disabled={busy} onPress={submit} style={{ backgroundColor: '#C0F93C', padding: 16, borderRadius: 12, alignItems: 'center' }}>
          <Text style={{ color: '#111', fontWeight: '800' }}>{busy ? 'Criando conta…' : 'Criar conta e enviar para aprovação'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigate('MerchantLogin')} style={{ padding: 16, alignItems: 'center' }}>
          <Text style={{ color: '#fff' }}>Já tem conta? Entrar</Text>
        </TouchableOpacity>
      </KeyboardAvoid>
    </LinearGradient>
  );
};
