import { ActionSheetIOS, Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

export type PhotoSource = 'camera' | 'library';

type PickPhotoOptions = {
  /** proporção do recorte (padrão quadrado) */
  aspect?: [number, number];
  title?: string;
};

/**
 * Pergunta de onde vem a foto. Usa o menu nativo (funciona por cima de qualquer
 * modal aberto, ao contrário de um Modal do React Native).
 */
function askSource(title: string): Promise<PhotoSource | null> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          options: ['Tirar foto', 'Escolher da galeria', 'Cancelar'],
          cancelButtonIndex: 2,
        },
        (i) => resolve(i === 0 ? 'camera' : i === 1 ? 'library' : null)
      );
      return;
    }
    Alert.alert(
      title,
      undefined,
      [
        { text: 'Tirar foto', onPress: () => resolve('camera') },
        { text: 'Escolher da galeria', onPress: () => resolve('library') },
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) }
    );
  });
}

/**
 * Seletor de foto padrão do app: o usuário escolhe entre tirar uma foto agora
 * ou pegar uma da galeria. Devolve a uri local ou null se cancelou.
 * Lança Error com mensagem amigável se faltar permissão.
 */
export async function pickPhoto({ aspect = [1, 1], title = 'Foto' }: PickPhotoOptions = {}): Promise<string | null> {
  const source = await askSource(title);
  if (!source) return null;

  const common = {
    mediaTypes: ['images'] as ImagePicker.MediaType[],
    allowsEditing: true,
    aspect,
    quality: 0.85,
  };

  if (source === 'camera') {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Permita o acesso à câmera nos Ajustes do celular para tirar a foto.');
    }
    const res = await ImagePicker.launchCameraAsync(common);
    return res.canceled || !res.assets?.[0] ? null : res.assets[0].uri;
  }

  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Permita o acesso às fotos nos Ajustes do celular para continuar.');
  }
  const res = await ImagePicker.launchImageLibraryAsync(common);
  return res.canceled || !res.assets?.[0] ? null : res.assets[0].uri;
}
