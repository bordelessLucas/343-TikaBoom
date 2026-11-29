import React from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

/** QR do Pix: sempre escuro sobre branco com respiro (leitura fácil pelo app do banco). */
export function PixQr({ value, size = 200 }: { value: string; size?: number }) {
  return (
    <View style={s.tile} accessible accessibilityLabel="QR Code do Pix">
      <QRCode value={value} size={size} color="#0a0a1a" backgroundColor="#FFFFFF" ecl="M" quietZone={0} />
    </View>
  );
}

const s = StyleSheet.create({
  tile: {
    alignSelf: 'center',
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
});
