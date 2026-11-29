import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CARD_BRAND_LABEL,
  cardNumberLength,
  detectCardBrand,
  formatCardNumber,
  onlyDigits,
  type CardBrand,
} from '../../lib/brPayments';

const GRADIENTS: Record<CardBrand, [string, string]> = {
  visa: ['#1d2a63', '#3b4fb5'],
  mastercard: ['#3b1f1a', '#a8451c'],
  amex: ['#0f4f5c', '#1f98ad'],
  elo: ['#141414', '#3a3a3a'],
  hipercard: ['#6e1414', '#bf3030'],
  unknown: ['#24203d', '#4a3a78'],
};

/** Cartão que se preenche conforme o usuário digita. */
export function CardPreview({
  number,
  holder,
  expiry,
}: {
  number: string;
  holder: string;
  expiry: string;
}) {
  const brand = detectCardBrand(number);
  const digits = onlyDigits(number);
  const total = cardNumberLength(brand);

  // preenche com pontos o que ainda não foi digitado, mantendo os grupos do número
  const filled = formatCardNumber(digits);
  const placeholderDigits = digits.padEnd(total, '•');
  const template = formatCardNumber(placeholderDigits.replace(/•/g, '0'))
    .split('')
    .map((ch, i) => {
      if (ch === ' ') return ' ';
      return i < filled.length ? filled[i] : '•';
    })
    .join('');

  return (
    <LinearGradient
      colors={GRADIENTS[brand]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.card}
      accessible
      accessibilityLabel={`Cartão ${CARD_BRAND_LABEL[brand]}`}
    >
      <View style={s.top}>
        <View style={s.chip} />
        <Text style={s.brand}>{brand === 'unknown' ? '' : CARD_BRAND_LABEL[brand]}</Text>
      </View>
      <Text style={s.number} numberOfLines={1} adjustsFontSizeToFit>
        {template}
      </Text>
      <View style={s.bottom}>
        <View style={{ flex: 1 }}>
          <Text style={s.caption}>Titular</Text>
          <Text style={s.value} numberOfLines={1}>
            {holder.trim() ? holder.toUpperCase() : 'NOME NO CARTÃO'}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.caption}>Validade</Text>
          <Text style={s.value}>{expiry || 'MM/AA'}</Text>
        </View>
      </View>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  card: {
    borderRadius: 18,
    padding: 20,
    aspectRatio: 1.62,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chip: {
    width: 40,
    height: 30,
    borderRadius: 7,
    backgroundColor: 'rgba(255,224,150,0.85)',
  },
  brand: { color: 'rgba(255,255,255,0.9)', fontSize: 15, fontWeight: '800' },
  number: {
    color: '#fff',
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: 1.5,
    fontVariant: ['tabular-nums'],
  },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', gap: 16 },
  caption: { color: 'rgba(255,255,255,0.6)', fontSize: 10, fontWeight: '700', marginBottom: 3 },
  value: { color: '#fff', fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
});
