import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@tikaboom_recent_searches';
const MAX = 12;

export async function getRecentSearches(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function pushRecentSearch(term: string): Promise<string[]> {
  const t = term.trim();
  if (t.length < 2) return getRecentSearches();
  const prev = await getRecentSearches();
  const next = [t, ...prev.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, MAX);
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export async function removeRecentSearch(term: string): Promise<string[]> {
  const prev = await getRecentSearches();
  const next = prev.filter((x) => x !== term);
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export async function clearRecentSearches(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
