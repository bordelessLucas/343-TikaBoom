import AsyncStorage from '@react-native-async-storage/async-storage';

export const INJECT_POST_KEY = '@tikaboom_inject_post';

/** Abre o feed na Home já posicionado no post. */
export async function openPostInFeed(
  postId: string,
  openComments = false,
  /** Se o post não estiver no feed recente, a Home injeta este snapshot. */
  inject?: {
    id: string;
    mediaURL: string;
    mediaType: 'photo' | 'video';
    authorId: string;
    authorUsername: string;
    authorPhotoURL?: string;
    description?: string;
    title?: string;
    likes?: number;
    saves?: number;
    shares?: number;
    soundUrl?: string;
    soundTitle?: string;
    soundArtist?: string;
    soundCredit?: string;
  }
) {
  await AsyncStorage.setItem('viewingPostId', postId);
  if (inject) {
    await AsyncStorage.setItem(INJECT_POST_KEY, JSON.stringify(inject));
  } else {
    await AsyncStorage.removeItem(INJECT_POST_KEY);
  }
  if (openComments) {
    await AsyncStorage.setItem('openComments', 'true');
  } else {
    await AsyncStorage.removeItem('openComments');
  }
}
