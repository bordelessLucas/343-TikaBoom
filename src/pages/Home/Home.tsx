import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { View, Text, FlatList, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { VideoItem } from '../../components/VideoItem/VideoItem';
import { TopBar, type TopBarTab } from '../../components/TopBar/TopBar';
import { useNavigation } from '../../routes/NavigationContext';
import { postsService } from '../../services/postsService';
import { stopAllSounds } from '../../services/soundService';
import { auth } from '../../lib/supabase';
import { styles } from './Home.styles';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { INJECT_POST_KEY } from '../../lib/openPost';

interface FeedItem {
    id: string;
    videoUri: string;
    mediaType: 'photo' | 'video';
    username: string;
    description: string;
    likes: number;
    comments: any[];
    saves: number;
    shares: number;
    postId: string;
    authorId: string;
    userProfileImage?: string;
    soundUrl?: string;
    soundTitle?: string;
    soundArtist?: string;
    soundCredit?: string;
    liked: boolean;
    saved: boolean;
}

export const Home = () => {
    const { currentScreen, navigate } = useNavigation();
    const [currentIndex, setCurrentIndex] = useState(0);
    const [activeTab, setActiveTab] = useState<TopBarTab>('forYou');
    const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [pausedPostId, setPausedPostId] = useState<string | null>(null);
    const [likeBurst, setLikeBurst] = useState({ postId: '', n: 0, x: 0, y: 0 });
    const flatListRef = useRef<FlatList>(null);
    const tapRef = useRef<{ x: number; y: number; t: number } | null>(null);
    const scrollingRef = useRef(false);
    const skipTapRef = useRef(false);
    const currentIndexRef = useRef(0);
    const feedItemsRef = useRef<FeedItem[]>([]);
    const contentYRef = useRef(0);
    const startYOffsetRef = useRef(0);
    const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastTapRef = useRef<{ t: number; id: string } | null>(null);
    feedItemsRef.current = feedItems;

    // TopBar + bottom nav são overlay — o snap usa a altura total do container
    const win = useWindowDimensions();
    const [area, setArea] = useState<{ w: number; h: number } | null>(null);
    const pageW = area?.w ?? win.width;
    const pageH = area?.h ?? win.height;

    useEffect(() => {
        setPausedPostId(null);
    }, [currentIndex]);

    useEffect(() => {
        return () => {
            stopAllSounds();
            if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
        };
    }, []);

    useEffect(() => {
        if (currentScreen === 'Home') {
            loadFeed();
        } else {
            stopAllSounds();
        }
    }, [currentScreen]);

    useEffect(() => {
        if (feedItems.length > 0 && !loading) {
            checkForSpecificPost();
        }
    }, [feedItems, loading]);

    const mapRemoteToFeedItem = (post: {
        id: string;
        mediaURL: string;
        mediaType?: string;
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
        likedBy?: string[];
        savedBy?: string[];
    }): FeedItem => {
        const uid = auth.currentUser?.uid;
        return {
            id: post.id,
            postId: post.id,
            authorId: post.authorId,
            soundUrl: post.soundUrl,
            soundTitle: post.soundTitle,
            soundArtist: post.soundArtist,
            soundCredit: post.soundCredit,
            videoUri: post.mediaURL,
            mediaType: post.mediaType === 'photo' ? 'photo' : 'video',
            username: post.authorUsername,
            description: post.description || post.title || '',
            likes: post.likes || 0,
            comments: [],
            saves: post.saves || 0,
            shares: post.shares || 0,
            userProfileImage: post.authorPhotoURL,
            liked: !!(uid && (post.likedBy || []).includes(uid)),
            saved: !!(uid && (post.savedBy || []).includes(uid)),
        };
    };

    const checkForSpecificPost = async () => {
        try {
            const viewingPostId = await AsyncStorage.getItem('viewingPostId');
            const openComments = await AsyncStorage.getItem('openComments');
            const injectRaw = await AsyncStorage.getItem(INJECT_POST_KEY);

            if (!viewingPostId) return;

            await AsyncStorage.removeItem('viewingPostId');
            await AsyncStorage.removeItem('openComments');
            await AsyncStorage.removeItem(INJECT_POST_KEY);

            let items = feedItems;
            let postIndex = items.findIndex((item) => item.postId === viewingPostId);

            if (postIndex === -1) {
                let mapped: FeedItem | null = null;
                if (injectRaw) {
                    try {
                        mapped = mapRemoteToFeedItem(JSON.parse(injectRaw));
                    } catch {
                        mapped = null;
                    }
                }
                if (!mapped) {
                    const remote = await postsService.getPost(viewingPostId);
                    if (remote?.mediaURL) mapped = mapRemoteToFeedItem(remote);
                }
                if (mapped) {
                    items = [mapped, ...feedItems.filter((p) => p.postId !== mapped!.postId)];
                    setFeedItems(items);
                    postIndex = 0;
                }
            }

            if (postIndex !== -1 && flatListRef.current) {
                const target = postIndex;
                setTimeout(() => {
                    try {
                        flatListRef.current?.scrollToIndex({
                            index: target,
                            animated: true,
                        });
                        currentIndexRef.current = target;
                        setCurrentIndex(target);
                        if (openComments === 'true') {
                            AsyncStorage.setItem('shouldOpenComments', 'true');
                        }
                    } catch (error) {
                        console.error('Erro ao fazer scroll para o post:', error);
                    }
                }, 280);
            }
        } catch (error) {
            console.error('Erro ao verificar post específico:', error);
        }
    };

    const loadFeed = async () => {
        try {
            setLoading(true);
            const remotePosts = await postsService.getFeedPosts(30);
            const uid = auth.currentUser?.uid;

            const next: FeedItem[] = remotePosts
                .filter((post) => Boolean(post.mediaURL))
                .map((post) => ({
                    id: post.id,
                    postId: post.id,
                    authorId: post.authorId,
                    soundUrl: post.soundUrl,
                    soundTitle: post.soundTitle,
                    soundArtist: post.soundArtist,
                    soundCredit: post.soundCredit,
                    videoUri: post.mediaURL,
                    mediaType: post.mediaType === 'photo' ? 'photo' : 'video',
                    username: post.authorUsername,
                    description: post.description || post.title,
                    likes: post.likes || 0,
                    comments: [],
                    saves: post.saves || 0,
                    shares: post.shares || 0,
                    userProfileImage: post.authorPhotoURL,
                    liked: !!(uid && (post.likedBy || []).includes(uid)),
                    saved: !!(uid && (post.savedBy || []).includes(uid)),
                }));

            setFeedItems(next);
            setCurrentIndex(0);
            currentIndexRef.current = 0;
        } catch (error) {
            console.error('Erro ao carregar feed:', error);
            setFeedItems([]);
        } finally {
            setLoading(false);
        }
    };

    const handleTabChange = (tab: TopBarTab) => {
        setActiveTab(tab);
    };

    const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
        if (viewableItems.length > 0) {
            const index = viewableItems[0].index;
            if (typeof index === 'number' && index !== currentIndexRef.current) {
                currentIndexRef.current = index;
                setCurrentIndex(index);
            }
        }
    }).current;

    const viewabilityConfig = useRef({
        itemVisiblePercentThreshold: 80,
        minimumViewTime: 120,
    }).current;

    const markUserInteract = useCallback(() => {
        skipTapRef.current = true;
        if (pauseTimerRef.current) {
            clearTimeout(pauseTimerRef.current);
            pauseTimerRef.current = null;
        }
    }, []);

    const openAuthorProfile = useCallback(
        (authorId: string) => {
            const uid = auth.currentUser?.uid;
            if (uid && authorId === uid) {
                navigate('MyProfile');
                return;
            }
            navigate('Profile', { userId: authorId });
        },
        [navigate]
    );

    const handleFeedTouchStart = (e: GestureResponderEvent) => {
        scrollingRef.current = false;
        startYOffsetRef.current = contentYRef.current;
        tapRef.current = {
            x: e.nativeEvent.pageX,
            y: e.nativeEvent.pageY,
            t: Date.now(),
        };
    };

    const handleFeedTouchEnd = (e: GestureResponderEvent) => {
        const start = tapRef.current;
        tapRef.current = null;
        if (skipTapRef.current) {
            skipTapRef.current = false;
            return;
        }
        if (!start) return;

        const item = feedItemsRef.current[currentIndexRef.current];
        const rawDx = e.nativeEvent.pageX - start.x;
        const rawDy = e.nativeEvent.pageY - start.y;
        const scrolledVertically = Math.abs(contentYRef.current - startYOffsetRef.current) > 28;

        // Arrastar da direita para a esquerda abre o perfil (estilo TikTok)
        if (
            item?.authorId &&
            !scrolledVertically &&
            rawDx < -72 &&
            Math.abs(rawDx) > Math.abs(rawDy) * 1.1
        ) {
            if (pauseTimerRef.current) {
                clearTimeout(pauseTimerRef.current);
                pauseTimerRef.current = null;
            }
            openAuthorProfile(item.authorId);
            return;
        }

        if (scrollingRef.current || scrolledVertically) return;

        const dx = Math.abs(rawDx);
        const dy = Math.abs(rawDy);
        if (dx > 14 || dy > 14) return;

        const { pageY, pageX } = e.nativeEvent;
        if (pageY < 110) return;
        if (pageY > pageH - 88) return;
        if (pageX > pageW - 78) return;
        if (!item) return;

        const now = Date.now();
        const prev = lastTapRef.current;
        if (prev && prev.id === item.id && now - prev.t < 320) {
            lastTapRef.current = null;
            if (pauseTimerRef.current) {
                clearTimeout(pauseTimerRef.current);
                pauseTimerRef.current = null;
            }
            setLikeBurst((s) => ({
                postId: item.postId,
                n: s.postId === item.postId ? s.n + 1 : 1,
                x: pageX,
                y: pageY,
            }));
            return;
        }

        lastTapRef.current = { t: now, id: item.id };
        if (item.mediaType === 'photo') return;

        if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = setTimeout(() => {
            pauseTimerRef.current = null;
            setPausedPostId((p) => (p === item.id ? null : item.id));
        }, 280);
    };

    const getItemLayout = useCallback(
        (_: ArrayLike<FeedItem> | null | undefined, index: number) => ({
            length: pageH,
            offset: pageH * index,
            index,
        }),
        [pageH]
    );

    const renderItem = useCallback(
        ({ item, index }: { item: FeedItem; index: number }) => {
            const near = Math.abs(index - currentIndex) <= 1;
            return (
                <VideoItem
                    videoUri={item.videoUri}
                    mediaType={item.mediaType}
                    username={item.username}
                    description={item.description}
                    isActive={index === currentIndex}
                    isNearActive={near}
                    isPaused={pausedPostId === item.id}
                    likes={item.likes}
                    comments={item.comments}
                    saves={item.saves}
                    shares={item.shares}
                    postId={item.postId}
                    authorId={item.authorId}
                    likeSignal={likeBurst.postId === item.postId ? likeBurst.n : 0}
                    likeAtX={likeBurst.x}
                    likeAtY={likeBurst.y}
                    soundUrl={item.soundUrl}
                    soundTitle={item.soundTitle}
                    soundArtist={item.soundArtist}
                    soundCredit={item.soundCredit}
                    userProfileImage={item.userProfileImage}
                    initialLiked={item.liked}
                    initialSaved={item.saved}
                    pageWidth={pageW}
                    pageHeight={pageH}
                    onUserInteract={markUserInteract}
                />
            );
        },
        [currentIndex, pausedPostId, pageW, pageH, markUserInteract, likeBurst]
    );

    const extraData = useMemo(
        () => `${currentIndex}|${pausedPostId ?? ''}|${pageW}x${pageH}|${likeBurst.postId}:${likeBurst.n}`,
        [currentIndex, pausedPostId, pageW, pageH, likeBurst]
    );

    return (
        <View
            style={styles.container}
            onLayout={(e) => {
                const { width: w, height: h } = e.nativeEvent.layout;
                setArea((prev) =>
                    prev && Math.abs(prev.w - w) < 1 && Math.abs(prev.h - h) < 1 ? prev : { w, h }
                );
            }}
        >
            <TopBar activeTab={activeTab} onTabChange={handleTabChange} />
            <FlatList
                ref={flatListRef}
                data={feedItems}
                extraData={extraData}
                renderItem={renderItem}
                keyExtractor={(item) => item.id}
                refreshing={loading}
                onRefresh={loadFeed}
                pagingEnabled
                showsVerticalScrollIndicator={false}
                snapToInterval={pageH}
                snapToAlignment="start"
                decelerationRate="fast"
                disableIntervalMomentum
                windowSize={3}
                initialNumToRender={1}
                maxToRenderPerBatch={1}
                updateCellsBatchingPeriod={50}
                removeClippedSubviews
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
                onScroll={(e) => {
                    contentYRef.current = e.nativeEvent.contentOffset.y;
                }}
                scrollEventThrottle={16}
                onScrollBeginDrag={() => {
                    if (Math.abs(contentYRef.current - startYOffsetRef.current) > 10) {
                        scrollingRef.current = true;
                    }
                    if (pauseTimerRef.current) {
                        clearTimeout(pauseTimerRef.current);
                        pauseTimerRef.current = null;
                    }
                }}
                onMomentumScrollEnd={() => {
                    scrollingRef.current = false;
                }}
                onTouchStart={handleFeedTouchStart}
                onTouchEnd={handleFeedTouchEnd}
                onTouchCancel={() => {
                    tapRef.current = null;
                }}
                getItemLayout={getItemLayout}
                ListEmptyComponent={
                    loading ? undefined : (
                        <View style={[styles.empty, { height: pageH }]}>
                            <Text style={styles.emptyTitle}>Ainda não tem vídeos por aqui</Text>
                            <Text style={styles.emptyText}>
                                Puxe para baixo para atualizar ou publique o primeiro.
                            </Text>
                        </View>
                    )
                }
            />
        </View>
    );
};
