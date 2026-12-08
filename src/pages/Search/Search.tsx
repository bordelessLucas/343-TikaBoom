import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Image,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { useNavigation } from '../../routes/NavigationContext';
import { postsService, Post } from '../../services/postsService';
import { usersService, UserProfile } from '../../services/usersService';
import { auth } from '../../lib/supabase';
import { openPostInFeed } from '../../lib/openPost';
import {
  getRecentSearches,
  pushRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
} from '../../lib/recentSearches';
import { PostGridThumb } from '../../components/PostGridThumb/PostGridThumb';
import { styles } from './Search.styles';
import { useSafePad } from '../../hooks/useSafePad';

type SearchTab = 'videos' | 'users';

function formatViews(n: number) {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.0', '')}K`;
  return `${(n / 1_000_000).toFixed(1).replace('.0', '')}M`;
}

export const Search = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('videos');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [trendingHashtags, setTrendingHashtags] = useState<{ hashtag: string; count: number }[]>(
    []
  );
  const [suggestedUsers, setSuggestedUsers] = useState<UserProfile[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [visibleIds, setVisibleIds] = useState<Record<string, true>>({});
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: Array<{ item: Post }> }) => {
    const next: Record<string, true> = {};
    viewableItems.forEach((v) => {
      if (v?.item?.id) next[v.item.id] = true;
    });
    setVisibleIds(next);
  }).current;
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 15,
    minimumViewTime: 60,
  }).current;

  useEffect(() => {
    (async () => {
      setRecent(await getRecentSearches());
      try {
        const hashtags = await postsService.getTrendingHashtags(10);
        setTrendingHashtags(hashtags);
        const user = auth.currentUser;
        if (user) {
          setSuggestedUsers(await usersService.getSuggestedUsers(user.uid, 6));
        }
      } catch (e) {
        console.warn('Search idle load:', e);
      }
    })();
  }, []);

  const runSearch = useCallback(async (raw: string) => {
    const q = raw.trim();
    if (q.length < 2) {
      setUsers([]);
      setPosts([]);
      setLoading(false);
      return;
    }

    const id = ++requestId.current;
    setLoading(true);
    try {
      const [foundUsers, foundPosts] = await Promise.all([
        usersService.searchUsersByName(q, 20),
        postsService.searchPosts(q, 48),
      ]);
      if (id !== requestId.current) return;
      setUsers(foundUsers);
      setPosts(foundPosts);
      if (foundPosts.length && !foundUsers.length) setActiveTab('videos');
      else if (foundUsers.length && !foundPosts.length) setActiveTab('users');
    } catch (e) {
      console.warn('Search error:', e);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!searchQuery.trim()) {
      setUsers([]);
      setPosts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(() => {
      runSearch(searchQuery);
    }, 320);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchQuery, runSearch]);

  const commitSearch = async (term: string) => {
    const t = term.trim();
    if (t.length < 2) return;
    setSearchQuery(t);
    setRecent(await pushRecentSearch(t));
    runSearch(t);
  };

  const openVideo = async (post: Post) => {
    await pushRecentSearch(searchQuery.trim() || post.authorUsername);
    await openPostInFeed(post.id, false, {
      id: post.id,
      mediaURL: post.mediaURL,
      mediaType: post.mediaType === 'photo' ? 'photo' : 'video',
      authorId: post.authorId,
      authorUsername: post.authorUsername,
      authorPhotoURL: post.authorPhotoURL,
      description: post.description,
      title: post.title,
      likes: post.likes,
      saves: post.saves,
      shares: post.shares,
      soundUrl: post.soundUrl,
      soundTitle: post.soundTitle,
      soundArtist: post.soundArtist,
      soundCredit: post.soundCredit,
    });
    navigate('Home');
  };

  const hasQuery = searchQuery.trim().length > 0;

  const renderUser = ({ item }: { item: UserProfile }) => (
    <TouchableOpacity
      style={styles.userItem}
      onPress={() => navigate('Profile', { userId: item.uid })}
      activeOpacity={0.85}
    >
      {item.photoURL ? (
        <Image source={{ uri: item.photoURL }} style={styles.userAvatar} />
      ) : (
        <View style={styles.userAvatarPlaceholder}>
          <MaterialIcons name="person" size={24} color="#FFFFFF" />
        </View>
      )}
      <View style={styles.userInfo}>
        <Text style={styles.userName}>{item.displayName || item.username}</Text>
        <Text style={styles.userUsername}>@{item.username}</Text>
        {!!item.bio && (
          <Text style={styles.userBio} numberOfLines={1}>
            {item.bio}
          </Text>
        )}
      </View>
      <Text style={styles.userStat}>{item.followers} seguidores</Text>
    </TouchableOpacity>
  );

  const renderVideoCell = ({ item, index }: { item: Post; index: number }) => {
    // Primeira tela + células visíveis: carrega 1º frame. Fora da tela: placeholder.
    const active = index < 9 || !!visibleIds[item.id];
    return (
      <TouchableOpacity style={styles.gridCell} onPress={() => openVideo(item)} activeOpacity={0.9}>
        <PostGridThumb post={item} active={active} />
        <View style={styles.gridOverlay}>
          <MaterialIcons name="play-arrow" size={12} color="#FFF" />
          <Text style={styles.gridViews}>{formatViews(item.views || 0)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
          <TouchableOpacity onPress={() => navigate('Home')} style={styles.backButton}>
            <MaterialIcons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.searchInputContainer}>
            <Ionicons name="search" size={18} color="rgba(255,255,255,0.5)" />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar vídeos, usuários, hashtags"
              placeholderTextColor="rgba(255,255,255,0.45)"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={() => commitSearch(searchQuery)}
              returnKeyType="search"
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.45)" />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {hasQuery ? (
          <View style={styles.tabsContainer}>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'videos' && styles.tabActive]}
              onPress={() => setActiveTab('videos')}
            >
              <Text style={[styles.tabText, activeTab === 'videos' && styles.tabTextActive]}>
                Vídeos
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'users' && styles.tabActive]}
              onPress={() => setActiveTab('users')}
            >
              <Text style={[styles.tabText, activeTab === 'users' && styles.tabTextActive]}>
                Usuários
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator color="#C0F93C" />
            <Text style={styles.loadingText}>Buscando…</Text>
          </View>
        ) : hasQuery ? (
          activeTab === 'videos' ? (
            posts.length > 0 ? (
              <FlatList
                data={posts}
                keyExtractor={(item) => item.id}
                numColumns={3}
                columnWrapperStyle={{ gap: 2 }}
                contentContainerStyle={{ paddingBottom: 40 }}
                ListHeaderComponent={
                  <Text style={styles.relatedHint}>
                    Conteúdo relacionado a “{searchQuery.trim()}”
                  </Text>
                }
                renderItem={renderVideoCell}
                initialNumToRender={9}
                maxToRenderPerBatch={6}
                windowSize={5}
                removeClippedSubviews
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
                extraData={visibleIds}
              />
            ) : (
              <View style={styles.emptyContainer}>
                <MaterialIcons name="videocam-off" size={48} color="rgba(255,255,255,0.3)" />
                <Text style={styles.emptyText}>Nenhum vídeo relacionado</Text>
              </View>
            )
          ) : users.length > 0 ? (
            <FlatList
              data={users}
              keyExtractor={(item) => item.uid}
              renderItem={renderUser}
              contentContainerStyle={{ paddingBottom: 40 }}
              ListHeaderComponent={
                <Text style={styles.relatedHint}>Contas relacionadas</Text>
              }
            />
          ) : (
            <View style={styles.emptyContainer}>
              <MaterialIcons name="person-search" size={48} color="rgba(255,255,255,0.3)" />
              <Text style={styles.emptyText}>Nenhum usuário encontrado</Text>
            </View>
          )
        ) : (
          <ScrollView
            style={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {recent.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Recentes</Text>
                  <TouchableOpacity
                    onPress={async () => {
                      await clearRecentSearches();
                      setRecent([]);
                    }}
                  >
                    <Text style={styles.sectionAction}>Limpar</Text>
                  </TouchableOpacity>
                </View>
                {recent.map((term) => (
                  <TouchableOpacity
                    key={term}
                    style={styles.recentRow}
                    onPress={() => commitSearch(term)}
                  >
                    <Ionicons name="time-outline" size={20} color="rgba(255,255,255,0.5)" />
                    <Text style={styles.recentText} numberOfLines={1}>
                      {term}
                    </Text>
                    <TouchableOpacity
                      onPress={async () => setRecent(await removeRecentSearch(term))}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="close" size={18} color="rgba(255,255,255,0.4)" />
                    </TouchableOpacity>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {trendingHashtags.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Em alta</Text>
                <View style={styles.chipRow}>
                  {trendingHashtags.map((h) => {
                    const label = h.hashtag.startsWith('#') ? h.hashtag : `#${h.hashtag}`;
                    return (
                      <TouchableOpacity
                        key={h.hashtag}
                        style={styles.chip}
                        onPress={() => commitSearch(label)}
                      >
                        <Ionicons name="trending-up" size={14} color="#C0F93C" />
                        <Text style={styles.chipText} numberOfLines={1}>
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {suggestedUsers.length > 0 ? (
              <View style={[styles.section, { paddingHorizontal: 0 }]}>
                <Text style={[styles.sectionTitle, { paddingHorizontal: 16 }]}>
                  Contas pra você
                </Text>
                {suggestedUsers.map((u) => (
                  <View key={u.uid}>{renderUser({ item: u })}</View>
                ))}
              </View>
            ) : null}

            <View style={{ height: 40 }} />
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </LinearGradient>
  );
};
