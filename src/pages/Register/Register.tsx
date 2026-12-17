import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '../../routes/NavigationContext';
import { authService } from '../../services/authService';
import { KeyboardAvoid } from '../../components/KeyboardAvoid/KeyboardAvoid';
import { useToast } from '../../components/ActionToast/ActionToast';
import {
  formatBirthDate,
  formatCpf,
  formatEmailInput,
  formatPhone,
  isMinAge,
  isValidCpf,
  isValidPhone,
  onlyDigits,
  parseBirthDateBr,
} from '../../lib/brPayments';
import { checkEmailDomain } from '../../lib/emailDomain';
import { styles } from './Register.styles';

const logo = require('../../../assets/tikafundo.png');

export const Register = () => {
  const [formData, setFormData] = useState({
    name: '',
    nickname: '',
    email: '',
    phone: '',
    cpf: '',
    birthDate: '',
    password: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const { navigate } = useNavigation();
  const toast = useToast();

  const setField = (key: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const emailCheck = useMemo(() => checkEmailDomain(formData.email), [formData.email]);

  const onEmailChange = (text: string) => {
    const next = formatEmailInput(text);
    setField('email', next);
    const check = checkEmailDomain(next);
    if (check.blocked) setEmailHint(check.message || null);
    else if (check.warning) setEmailHint(check.message || null);
    else setEmailHint(null);
  };

  const handleRegister = async () => {
    setError('');
    setLoading(true);

    try {
      if (!formData.name.trim()) throw new Error('Informe seu nome completo.');
      if (!formData.nickname.trim()) throw new Error('Informe um username.');
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(formData.nickname.trim())) {
        throw new Error('Username: 3–20 caracteres (letras, números ou _).');
      }

      const check = checkEmailDomain(formData.email);
      if (check.blocked) throw new Error(check.message || 'E-mail inválido.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(check.email)) {
        throw new Error('E-mail inválido. Confira o formato.');
      }

      if (!isValidPhone(formData.phone)) {
        throw new Error('Celular inválido. Use DDD + 9 dígitos. Ex.: (11) 91234-5678');
      }

      // CPF opcional no cadastro social — obrigatório no saque (KYC)
      const cpfDigits = onlyDigits(formData.cpf);
      if (cpfDigits && !isValidCpf(formData.cpf)) {
        throw new Error('CPF inválido. Confira os números ou deixe em branco por enquanto.');
      }

      const birthIso = parseBirthDateBr(formData.birthDate);
      if (!birthIso) throw new Error('Data de nascimento inválida. Use DD/MM/AAAA.');
      if (!isMinAge(birthIso, 13)) {
        throw new Error('É necessário ter pelo menos 13 anos para se cadastrar.');
      }

      if (!formData.password.trim()) throw new Error('Informe uma senha.');
      if (formData.password.length < 6) {
        throw new Error('A senha deve ter pelo menos 6 caracteres.');
      }
      if (formData.password !== formData.confirmPassword) {
        throw new Error('As senhas são diferentes.');
      }

      await authService.register(
        check.email,
        formData.password,
        formData.nickname.trim(),
        formData.name.trim(),
        {
          phoneDigits: onlyDigits(formData.phone),
          cpfDigits: cpfDigits.length === 11 ? cpfDigits : undefined,
          birthDateIso: birthIso,
        }
      );

      toast.show('Conta criada! Faça login para continuar.', 'ok');
      navigate('Login');
    } catch (err: any) {
      const errorMessage = err?.message || 'Erro ao criar conta. Tente novamente.';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient
      colors={['#28002b', '#1a1a2e', '#0a0a1a']}
      style={styles.container}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <KeyboardAvoid contentContainerStyle={{ justifyContent: 'center', paddingVertical: 24 }}>
        <Image source={logo} style={styles.logo} />

        <TextInput
          style={styles.input}
          placeholder="Nome completo"
          placeholderTextColor="#999"
          value={formData.name}
          onChangeText={(text) => setField('name', text)}
          autoCapitalize="words"
        />

        <TextInput
          style={styles.input}
          placeholder="Username"
          placeholderTextColor="#999"
          value={formData.nickname}
          onChangeText={(text) => setField('nickname', text.replace(/\s/g, ''))}
          autoCapitalize="none"
          autoCorrect={false}
        />

        <TextInput
          style={styles.input}
          placeholder="E-mail"
          placeholderTextColor="#999"
          value={formData.email}
          onChangeText={onEmailChange}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {emailHint ? (
          <Text style={emailCheck.blocked ? styles.errorText : styles.warnText}>{emailHint}</Text>
        ) : null}

        <TextInput
          style={styles.input}
          placeholder="Celular (11) 91234-5678"
          placeholderTextColor="#999"
          value={formData.phone}
          onChangeText={(text) => setField('phone', formatPhone(text))}
          keyboardType="phone-pad"
          maxLength={15}
        />

        <TextInput
          style={styles.input}
          placeholder="CPF (opcional agora) 000.000.000-00"
          placeholderTextColor="#999"
          value={formData.cpf}
          onChangeText={(text) => setField('cpf', formatCpf(text))}
          keyboardType="number-pad"
          maxLength={14}
        />

        <TextInput
          style={styles.input}
          placeholder="Nascimento DD/MM/AAAA"
          placeholderTextColor="#999"
          value={formData.birthDate}
          onChangeText={(text) => setField('birthDate', formatBirthDate(text))}
          keyboardType="number-pad"
          maxLength={10}
        />

        <TextInput
          style={styles.input}
          placeholder="Senha (mín. 6)"
          placeholderTextColor="#999"
          value={formData.password}
          onChangeText={(text) => setField('password', text)}
          secureTextEntry
          autoCapitalize="none"
        />

        <TextInput
          style={styles.input}
          placeholder="Confirmar senha"
          placeholderTextColor="#999"
          value={formData.confirmPassword}
          onChangeText={(text) => setField('confirmPassword', text)}
          secureTextEntry
          autoCapitalize="none"
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Text style={styles.legalHint}>
          Ao cadastrar, você aceita os Termos e a LGPD. CPF + selfie de verificação são pedidos só na
          hora do saque (KYC). Telefone e nascimento entram no perfil privado.
        </Text>

        <TouchableOpacity
          style={styles.registerButton}
          onPress={handleRegister}
          disabled={loading}
        >
          <Text style={styles.registerButtonText}>
            {loading ? 'Cadastrando...' : 'Cadastrar'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.loginLink} onPress={() => navigate('Login')}>
          <Text style={styles.loginLinkText}>Já tem uma conta? Fazer login</Text>
        </TouchableOpacity>
      </KeyboardAvoid>
    </LinearGradient>
  );
};
