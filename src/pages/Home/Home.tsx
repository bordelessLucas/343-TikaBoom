import React, { useState, useRef, useEffect } from 'react';
import { View, Text, FlatList, useWindowDimensions } from 'react-native';
import { VideoItem } from '../../components/VideoItem/VideoItem';
import { TopBar } from '../../components/TopBar/TopBar';
import { useNavigation } from '../../routes/NavigationContext';
import { postsService, Post } from '../../services/postsService';
import { stopAllSounds } from '../../services/soundService';
import { styles } from './Home.styles';
import AsyncStorage from '@react-native-async-storage/async-storage';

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
    creatorProfileImage?: string;
    soundUrl?: string;
    soundTitle?: string;
    soundArtist?: string;
}

export const Home = () => {
    const { navigate, currentScreen } = useNavigation();
    const [currentIndex, setCurrentIndex] = useState(0);
    const [activeTab, setActiveTab] = useState<'forYou' | 'lives'>('forYou');
    const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
    const [loading, setLoading] = useState(true);
    const flatListRef = useRef<FlatList>(null);

    // Cada vídeo ocupa exatamente a área visível do feed (medida no layout), em qualquer aparelho
    const win = useWindowDimensions();
    const [area, setArea] = useState<{ w: number; h: number } | null>(null);
    const pageW = area?.w ?? win.width;
    const pageH = area?.h ?? win.height;

    // Ao sair do feed, nenhuma música pode continuar tocando
    useEffect(() => {
        return () => {
            stopAllSounds();
        };
    }, []);

    useEffect(() => {
        if (currentScreen === 'Home') {
            loadFeed();
        }
    }, [currentScreen]);

    useEffect(() => {
        // Verificar post específico após o feed carregar
        if (feedItems.length > 0 && !loading) {
            checkForSpecificPost();
        }
    }, [feedItems, loading]);

    const checkForSpecificPost = async () => {
        try {
            const viewingPostId = await AsyncStorage.getItem('viewingPostId');
            const openComments = await AsyncStorage.getItem('openComments');
            
            if (viewingPostId) {
                // Limpar o AsyncStorage
                await AsyncStorage.removeItem('viewingPostId');
                await AsyncStorage.removeItem('openComments');
                
                // Encontrar o índice do post
                const postIndex = feedItems.findIndex(item => item.postId === viewingPostId);
                if (postIndex !== -1 && flatListRef.current) {
                    // Aguardar um pouco para garantir que o FlatList está renderizado
                    setTimeout(() => {
                        try {
                            // Scroll para o post
                            flatListRef.current?.scrollToIndex({ 
                                index: postIndex, 
                                animated: true 
                            });
                            setCurrentIndex(postIndex);
                            
                            // Se deve abrir comentários, salvar flag para o VideoItem
                            if (openComments === 'true') {
                                AsyncStorage.setItem('shouldOpenComments', 'true');
                            }
                        } catch (error) {
                            console.error('Erro ao fazer scroll para o post:', error);
                        }
                    }, 500);
                } else {
                    console.warn('Post não encontrado no feed:', viewingPostId);
                }
            }
        } catch (error) {
            console.error('Erro ao verificar post específico:', error);
        }
    };

    const loadFeed = async () => {
        try {
            setLoading(true);
            const remotePosts = await postsService.getFeedPosts(50);

            const feedItems: FeedItem[] = remotePosts
                .filter(post => Boolean(post.mediaURL))
                .map(post => ({
                    id: post.id,
                    postId: post.id,
                    authorId: post.authorId,
                    soundUrl: post.soundUrl,
                    soundTitle: post.soundTitle,
                    soundArtist: post.soundArtist,
                    videoUri: post.mediaURL,
                    mediaType: post.mediaType === 'photo' ? 'photo' : 'video',
                    username: post.authorUsername,
                    description: post.description || post.title,
                    likes: post.likes || 0,
                    comments: [],
                    saves: post.saves || 0,
                    shares: post.shares || 0,
                    userProfileImage: post.authorPhotoURL,
                    creatorProfileImage: post.authorPhotoURL,
                }));

            setFeedItems(feedItems);
            
            if (feedItems.length === 0) {
                console.log('Nenhum post encontrado no feed');
            } else {
                console.log(`${feedItems.length} posts carregados do Supabase`);
            }
        } catch (error) {
            console.error('❌ Erro ao carregar feed:', error);
            setFeedItems([]); // Array vazio em caso de erro
        } finally {
            setLoading(false);
        }
    };

    const handleTabChange = (tab: 'forYou' | 'lives') => {
        setActiveTab(tab);
    };

    const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
        if (viewableItems.length > 0) {
            const index = viewableItems[0].index;
            if (index !== null) {
                setCurrentIndex(index);
            }
        }
    }).current;

    const viewabilityConfig = useRef({
        itemVisiblePercentThreshold: 50,
    }).current;

    const renderItem = ({ item, index }: { item: FeedItem; index: number }) => {
        return (
            <VideoItem
                videoUri={item.videoUri}
                mediaType={item.mediaType}
                username={item.username}
                description={item.description}
                isActive={index === currentIndex}
                likes={item.likes}
                comments={item.comments}
                saves={item.saves}
                shares={item.shares}
                postId={item.postId}
                authorId={item.authorId}
                soundUrl={item.soundUrl}
                soundTitle={item.soundTitle}
                soundArtist={item.soundArtist}
                userProfileImage={item.userProfileImage}
                creatorProfileImage={item.creatorProfileImage}
                pageWidth={pageW}
                pageHeight={pageH}
            />
        );
    };

    return (
        <View
            style={styles.container}
            onLayout={(e) => {
                const { width: w, height: h } = e.nativeEvent.layout;
                setArea((prev) => (prev && Math.abs(prev.w - w) < 1 && Math.abs(prev.h - h) < 1 ? prev : { w, h }));
            }}
        >
            <TopBar activeTab={activeTab} onTabChange={handleTabChange} />
            <FlatList
                ref={flatListRef}
                data={feedItems}
                extraData={`${pageW}x${pageH}`}
                renderItem={renderItem}
                keyExtractor={(item) => item.id}
                refreshing={loading}
                onRefresh={loadFeed}
                pagingEnabled
                showsVerticalScrollIndicator={false}
                snapToInterval={pageH}
                snapToAlignment="start"
                decelerationRate="fast"
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
                getItemLayout={(data, index) => ({
                    length: pageH,
                    offset: pageH * index,
                    index,
                })}
                ListEmptyComponent={
                    loading ? undefined : (
                        <View style={[styles.empty, { height: pageH }]}>
                            <Text style={styles.emptyTitle}>Ainda não tem vídeos por aqui</Text>
                            <Text style={styles.emptyText}>Puxe para baixo para atualizar ou publique o primeiro.</Text>
                        </View>
                    )
                }
            />
        </View>
    );
};
