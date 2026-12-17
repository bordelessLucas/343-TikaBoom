import React, { useState } from 'react';
import { Image, Text, TextInput, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '../../routes/NavigationContext';
import { KeyboardAvoid } from '../../components/KeyboardAvoid/KeyboardAvoid';
import { authService } from '../../services/authService';
import { merchantService } from '../../services/merchantService';
import { useToast } from '../../components/ActionToast/ActionToast';
import { styles } from '../Login/Login.styles';

const logo = require('../../../assets/tikafundo.png');

export const MerchantLogin = () => {
  const { navigate } = useNavigation();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Informe o email e a senha da conta de lojista.');
      return;
    }
    setLoading(true);
    try {
      await authService.login(email.trim(), password);
      const merchant = await merchantService.getMine();
      if (!merchant) {
        await authService.logout();
        throw new Error('Esta conta ainda não possui cadastro de lojista.');
      }
      if (merchant.status === 'suspended') {
        await authService.logout();
        throw new Error('O acesso desta loja está suspenso. Entre em contato com o suporte.');
      }
      toast.show(
        merchant.status === 'approved'
          ? `Bem-vindo à loja ${merchant.storeName}!`
          : 'Cadastro recebido. A loja aguarda aprovação.',
        'info'
      );
      navigate('MerchantPortal');
    } catch (e: any) {
      setError(e?.message || 'Não foi possível entrar na conta de lojista.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
      <KeyboardAvoid contentContainerStyle={{ justifyContent: 'center', paddingVertical: 24 }}>
        <Image source={logo} style={styles.logo} />
        <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800', textAlign: 'center', marginBottom: 8 }}>
          Acesso do lojista
        </Text>
        <Text style={{ color: '#aaa', textAlign: 'center', marginBottom: 28 }}>
          Entre com a conta vinculada à sua loja.
        </Text>
        <TextInput
          style={styles.input}
          placeholder="Email da loja"
          placeholderTextColor="#999"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextInput
          style={styles.input}
          placeholder="Senha"
          placeholderTextColor="#999"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        {!!error && <Text style={styles.errorText}>{error}</Text>}
        <TouchableOpacity style={styles.loginButton} onPress={handleLogin} disabled={loading}>
          <Text style={styles.loginButtonText}>{loading ? 'Entrando…' : 'Entrar como lojista'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.registerLink} onPress={() => navigate('Login')}>
          <Text style={styles.registerLinkText}>Voltar ao login de usuário</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.registerLink} onPress={() => navigate('MerchantRegister')}>
          <Text style={styles.registerLinkText}>Ainda não tem conta de lojista? Cadastre sua loja</Text>
        </TouchableOpacity>
      </KeyboardAvoid>
    </LinearGradient>
  );
};
