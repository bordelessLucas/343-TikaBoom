import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StatusBar, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  formatBirthDate,
  formatCpf,
  formatPhone,
  isMinAge,
  isValidCpf,
  isValidPhone,
  onlyDigits,
  parseBirthDateBr,
} from '../../lib/brPayments';
import { profilePrivateService } from '../../services/profilePrivateService';
import { useSafePad } from '../../hooks/useSafePad';
import { KeyboardAvoid } from '../../components/KeyboardAvoid/KeyboardAvoid';

type Props = {
  onDone: () => void;
};

export const CompleteProfile = ({ onDone }: Props) => {
  const safe = useSafePad();
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    profilePrivateService.getMine().then((p) => {
      if (!p) return;
      if (p.phone) setPhone(formatPhone(p.phone));
      if (p.cpf) setCpf(formatCpf(p.cpf));
      if (p.birthDate) {
        const [y, m, d] = p.birthDate.split('-');
        if (y && m && d) setBirthDate(`${d}/${m}/${y}`);
      }
    }).catch(() => {});
  }, []);

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      if (!isValidPhone(phone)) throw new Error('Celular inválido. Use DDD + 9 dígitos.');
      const birthIso = parseBirthDateBr(birthDate);
      if (!birthIso) throw new Error('Data de nascimento inválida. Use DD/MM/AAAA.');
      if (!isMinAge(birthIso, 13)) throw new Error('É necessário ter pelo menos 13 anos.');

      const cpfDigits = onlyDigits(cpf);
      if (cpfDigits && !isValidCpf(cpf)) throw new Error('CPF inválido.');

      await profilePrivateService.upsertMine({
        phoneDigits: onlyDigits(phone),
        birthDateIso: birthIso,
        cpfDigits: cpfDigits.length === 11 ? cpfDigits : null,
      });
      onDone();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.root}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoid
        contentContainerStyle={{
          justifyContent: 'center',
          paddingHorizontal: 20,
          paddingTop: safe.paddingTop + 24,
          paddingBottom: safe.insets.bottom + 24,
        }}
      >
        <View style={styles.box}>
          <Text style={styles.title}>Complete seu perfil</Text>
          <Text style={styles.sub}>
            Precisamos do celular e da data de nascimento. O CPF pode ser informado agora ou só na hora do
            saque.
          </Text>

          <TextInput
            style={styles.input}
            placeholder="Celular (11) 91234-5678"
            placeholderTextColor="#999"
            value={phone}
            onChangeText={(t) => setPhone(formatPhone(t))}
            keyboardType="phone-pad"
            maxLength={15}
            returnKeyType="next"
          />
          <TextInput
            style={styles.input}
            placeholder="Nascimento DD/MM/AAAA"
            placeholderTextColor="#999"
            value={birthDate}
            onChangeText={(t) => setBirthDate(formatBirthDate(t))}
            keyboardType="number-pad"
            maxLength={10}
            returnKeyType="next"
          />
          <TextInput
            style={styles.input}
            placeholder="CPF (opcional) 000.000.000-00"
            placeholderTextColor="#999"
            value={cpf}
            onChangeText={(t) => setCpf(formatCpf(t))}
            keyboardType="number-pad"
            maxLength={14}
            returnKeyType="done"
            blurOnSubmit
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity style={styles.btn} onPress={save} disabled={saving}>
            <Text style={styles.btnText}>{saving ? 'Salvando…' : 'Continuar'}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoid>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  box: { width: '100%' },
  title: { color: '#fff', fontSize: 22, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  sub: { color: 'rgba(255,255,255,0.7)', fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 20 },
  input: {
    height: 50,
    backgroundColor: '#2d2d44',
    borderRadius: 12,
    paddingHorizontal: 16,
    color: '#fff',
    fontSize: 16,
    marginBottom: 12,
  },
  error: { color: '#FF6B6B', textAlign: 'center', marginBottom: 12 },
  btn: {
    height: 52,
    borderRadius: 12,
    backgroundColor: '#C0F93C',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  btnText: { color: '#111', fontWeight: '800', fontSize: 16 },
});
