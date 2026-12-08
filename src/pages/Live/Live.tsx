import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    FlatList,
    useWindowDimensions,
    Text,
    TouchableOpacity,
    Image,
    ActivityIndicator,
    StyleSheet,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TopBar, type TopBarTab } from '../../components/TopBar/TopBar';
import { BattleItem } from '../../components/BattleItem/BattleItem';
import { useNavigation } from '../../routes/NavigationContext';
import { livesService, LiveSession } from '../../services/livesService';
import { listDailyRooms, isDailyConfigured } from '../../services/dailyService';
import { styles } from './Live.styles';

const LIVE_ID_KEY = '@tikaboom_watching_live_id';
const LIVE_ROOM_URL_KEY = '@tikaboom_watching_live_url';
const LIVE_ROOM_NAME_KEY = '@tikaboom_watching_live_room';
const LIVE_PROVIDER_KEY = '@tikaboom_watching_live_provider';

interface ChatMessage {
    id: string;
    user: string;
    message: string;
    timestamp: string;
}

interface Battle {
    id: string;
    videoA: string;
    videoB: string;
    streamerA: { name: string; handle: string; color: string };
    streamerB: { name: string; handle: string; color: string };
    scoreA: number;
    scoreB: number;
    timer: number;
    chatMessages: ChatMessage[];
}

const mockBattles: Battle[] = [
    {
        id: '1',
        videoA: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4',
        videoB: 'https://test-videos.co.uk/vids/jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4',
        streamerA: { name: 'Maiara', handle: '@mai_live', color: '#ff2d6f' },
        streamerB: { name: 'Mateus', handle: '@mateus', color: '#37a0ff' },
        scoreA: 1240,
        scoreB: 980,
        timer: 180,
        chatMessages: [
            { id: '1', user: 'Lia', message: 'Vamos time A! 🔥', timestamp: 'agora' },
            { id: '2', user: 'Caio', message: 'Mateus reagindo muito! 😎', timestamp: 'agora' },
        ],
    },
];

export const Live = () => {
    const { currentScreen, navigate } = useNavigation();
    const insets = useSafeAreaInsets();
    const { height } = useWindowDimensions();
    const topBarOffset = Math.max(insets.top, 8) + 72;
    const bottomNavPad = Math.max(insets.bottom, 8) + 72;
    const [activeTab, setActiveTab] = useState<TopBarTab>('lives');
    const [liveMode, setLiveMode] = useState<'lives' | 'battle'>('lives');
    const [battles, setBattles] = useState<Battle[]>(mockBattles);
    const [activeLives, setActiveLives] = useState<LiveSession[]>([]);
    const [loadingLives, setLoadingLives] = useState(true);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isChatDragging, setIsChatDragging] = useState(false);
    const flatListRef = useRef<FlatList>(null);

    useEffect(() => {
        if (currentScreen === 'Live') {
            setActiveTab('lives');
        }
    }, [currentScreen]);

    const loadLives = async () => {
        setLoadingLives(true);
        let fromFs: LiveSession[] = [];
        try {
            fromFs = await livesService.listActiveLives();
        } catch (e) {
            console.warn('Lives no banco indisponíveis, tentando Daily…', e);
        }

        let fromDaily: LiveSession[] = [];
        if (isDailyConfigured()) {
            try {
                const rooms = await listDailyRooms();
                fromDaily = rooms.map((r) => ({
                    id: `daily_${r.name}`,
                    hostId: 'daily',
                    hostUsername: 'live',
                    hostDisplayName: r.name.replace(/^tb_/, 'LIVE '),
                    title: `LIVE · ${r.name.slice(-6)}`,
                    status: 'live' as const,
                    roomName: r.name,
                    roomUrl: r.url,
                    viewerCount: 0,
                    likeCount: 0,
                    maxGuests: 4,
                    startedAt: Date.now(),
                    provider: 'daily' as const,
                }));
            } catch (e) {
                console.warn('Daily list rooms error:', e);
            }
        }

        const map = new Map<string, LiveSession>();
        for (const l of fromDaily) map.set(l.roomName, l);
        for (const l of fromFs) map.set(l.roomName || l.id, l);
        setActiveLives(Array.from(map.values()));
        setLoadingLives(false);
    };

    useEffect(() => {
        loadLives();
        const unsub = livesService.subscribeActiveLives(() => {
            // Sempre mescla de novo (DB + Daily) pra cartão abrir com roomUrl
            loadLives();
        });
        const poll = setInterval(loadLives, 15000);
        return () => {
            unsub();
            clearInterval(poll);
        };
    }, []);

    // Voltou pro feed Lives → atualiza cartões na hora
    useEffect(() => {
        if (currentScreen === 'Live') {
            loadLives();
        }
    }, [currentScreen]);

    const openLive = async (live: LiveSession) => {
        let roomUrl = live.roomUrl || '';
        const provider =
            live.provider ||
            (roomUrl.includes('daily.co') ? 'daily' : isDailyConfigured() ? 'daily' : 'livekit');

        // Cartão sem URL (só roomName) → resolve no Daily pra Assistir funcionar
        if (!roomUrl && live.roomName && (provider === 'daily' || isDailyConfigured())) {
            try {
                const { getDailyRoom } = await import('../../services/dailyService');
                const room = await getDailyRoom(live.roomName);
                roomUrl = room.url;
            } catch (e) {
                console.warn('Não foi possível resolver URL da sala Daily:', e);
            }
        }

        await AsyncStorage.setItem(LIVE_ID_KEY, live.id);
        if (roomUrl) {
            await AsyncStorage.setItem(LIVE_ROOM_URL_KEY, roomUrl);
        } else {
            await AsyncStorage.removeItem(LIVE_ROOM_URL_KEY);
        }
        if (live.roomName) {
            await AsyncStorage.setItem(LIVE_ROOM_NAME_KEY, live.roomName);
        } else {
            await AsyncStorage.removeItem(LIVE_ROOM_NAME_KEY);
        }
        await AsyncStorage.setItem(LIVE_PROVIDER_KEY, provider);
        navigate('LiveWatch');
    };

    const goStartLive = async () => {
        await AsyncStorage.setItem('@tikaboom_open_create_live', '1');
        navigate('CreateVideo');
    };

    const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
        if (viewableItems.length > 0) {
            const index = viewableItems[0].index;
            if (index !== null) setCurrentIndex(index);
        }
    }).current;

    const viewabilityConfig = useRef({
        itemVisiblePercentThreshold: 50,
    }).current;

    const handleSendMessage = (battleId: string, message: string) => {
        setBattles((prev) =>
            prev.map((battle) => {
                if (battle.id !== battleId) return battle;
                return {
                    ...battle,
                    chatMessages: [
                        ...battle.chatMessages,
                        {
                            id: Date.now().toString(),
                            user: 'Você',
                            message,
                            timestamp: 'agora',
                        },
                    ],
                };
            })
        );
    };

    const handleBattleTap = (battleId: string, side: 'A' | 'B', points: number) => {
        setBattles((prev) =>
            prev.map((battle) =>
                battle.id !== battleId
                    ? battle
                    : side === 'A'
                      ? { ...battle, scoreA: battle.scoreA + points }
                      : { ...battle, scoreB: battle.scoreB + points }
            )
        );
    };

    const battlePageHeight = Math.max(height - topBarOffset - bottomNavPad, 500);
    const livePageHeight = Math.max(height - topBarOffset - bottomNavPad, 520);

    const renderBattle = ({ item, index }: { item: Battle; index: number }) => (
        <View style={{ width: '100%', height: battlePageHeight }}>
            <BattleItem
                videoA={item.videoA}
                videoB={item.videoB}
                streamerA={item.streamerA}
                streamerB={item.streamerB}
                scoreA={item.scoreA}
                scoreB={item.scoreB}
                timer={item.timer}
                isActive={index === currentIndex}
                chatMessages={item.chatMessages}
                onSendMessage={(message) => handleSendMessage(item.id, message)}
                onTapPoints={(side, points) => handleBattleTap(item.id, side, points)}
                onChatDragStart={() => setIsChatDragging(true)}
                onChatDragEnd={() => setIsChatDragging(false)}
            />
        </View>
    );

    const renderLiveCard = ({ item }: { item: LiveSession }) => (
        <TouchableOpacity
            style={[liveFeedStyles.page, { height: livePageHeight }]}
            onPress={() => openLive(item)}
            activeOpacity={0.95}
        >
            <LinearGradient
                colors={['#12121f', '#1a1a2e', '#0f1419']}
                style={StyleSheet.absoluteFill}
            />
            <View style={liveFeedStyles.centerStage}>
                {item.hostPhotoURL ? (
                    <Image source={{ uri: item.hostPhotoURL }} style={liveFeedStyles.heroAvatar} />
                ) : (
                    <View style={[liveFeedStyles.heroAvatar, liveFeedStyles.heroFallback]}>
                        <Text style={liveFeedStyles.heroLetter}>
                            {(item.hostDisplayName || item.hostUsername || 'L')[0].toUpperCase()}
                        </Text>
                    </View>
                )}
                <View style={liveFeedStyles.liveBadge}>
                    <View style={liveFeedStyles.liveDot} />
                    <Text style={liveFeedStyles.liveBadgeText}>AO VIVO</Text>
                </View>
                <Text style={liveFeedStyles.hostName} numberOfLines={1}>
                    {item.hostDisplayName || item.hostUsername}
                </Text>
                <Text style={liveFeedStyles.hostHandle} numberOfLines={1}>
                    @{item.hostUsername}
                </Text>
                <Text style={liveFeedStyles.title} numberOfLines={2}>
                    {item.title}
                </Text>
                <Text style={liveFeedStyles.meta}>
                    {item.viewerCount} assistindo
                    {item.likeCount ? ` · ${item.likeCount} curtidas` : ''}
                </Text>
                <TouchableOpacity
                    style={liveFeedStyles.watchBtn}
                    onPress={() => openLive(item)}
                    activeOpacity={0.85}
                >
                    <Ionicons name="play" size={18} color="#111" />
                    <Text style={liveFeedStyles.watchBtnText}>Assistir</Text>
                </TouchableOpacity>
            </View>
        </TouchableOpacity>
    );

    const renderEmptyLives = () => (
        <View style={liveFeedStyles.emptyWrap}>
            {loadingLives ? (
                <ActivityIndicator size="large" color="#C0F93C" />
            ) : (
                <>
                    <Ionicons name="radio-outline" size={48} color="rgba(255,255,255,0.45)" />
                    <Text style={liveFeedStyles.emptyTitle}>Nenhuma live no ar</Text>
                    <Text style={liveFeedStyles.emptyText}>
                        Quando alguém iniciar uma live, ela aparece aqui com os dados reais.
                    </Text>
                    <TouchableOpacity
                        style={liveFeedStyles.watchBtn}
                        onPress={goStartLive}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="videocam" size={18} color="#111" />
                        <Text style={liveFeedStyles.watchBtnText}>Iniciar live</Text>
                    </TouchableOpacity>
                </>
            )}
        </View>
    );

    return (
        <LinearGradient
            colors={['#0a0a1a', '#1a1a2e', '#16213e', '#0f1419']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.container}
        >
            <TopBar
                activeTab={activeTab}
                onTabChange={setActiveTab}
                liveMode={liveMode}
                onLiveModeChange={setLiveMode}
            />

            {liveMode === 'lives' ? (
                <View style={{ flex: 1, paddingTop: topBarOffset, paddingBottom: bottomNavPad }}>
                    {activeLives.length === 0 ? (
                        renderEmptyLives()
                    ) : (
                        <FlatList
                            data={activeLives}
                            renderItem={renderLiveCard}
                            keyExtractor={(item) => item.id}
                            pagingEnabled
                            showsVerticalScrollIndicator={false}
                            snapToInterval={livePageHeight}
                            snapToAlignment="start"
                            decelerationRate="fast"
                            onViewableItemsChanged={onViewableItemsChanged}
                            viewabilityConfig={viewabilityConfig}
                            getItemLayout={(_, index) => ({
                                length: livePageHeight,
                                offset: livePageHeight * index,
                                index,
                            })}
                            refreshing={loadingLives}
                            onRefresh={loadLives}
                        />
                    )}
                </View>
            ) : (
                <View style={{ flex: 1, paddingTop: topBarOffset, paddingBottom: bottomNavPad }}>
                    <FlatList
                        ref={flatListRef}
                        data={battles}
                        renderItem={renderBattle}
                        keyExtractor={(item) => item.id}
                        pagingEnabled
                        showsVerticalScrollIndicator={false}
                        snapToInterval={battlePageHeight}
                        snapToAlignment="start"
                        decelerationRate="fast"
                        scrollEnabled={!isChatDragging}
                        onViewableItemsChanged={onViewableItemsChanged}
                        viewabilityConfig={viewabilityConfig}
                        getItemLayout={(_, index) => ({
                            length: battlePageHeight,
                            offset: battlePageHeight * index,
                            index,
                        })}
                    />
                </View>
            )}
        </LinearGradient>
    );
};

const liveFeedStyles = StyleSheet.create({
    page: {
        width: '100%',
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
    centerStage: {
        alignItems: 'center',
        paddingHorizontal: 28,
        gap: 8,
    },
    heroAvatar: {
        width: 112,
        height: 112,
        borderRadius: 56,
        borderWidth: 3,
        borderColor: '#C0F93C',
        marginBottom: 8,
    },
    heroFallback: {
        backgroundColor: '#C0F93C',
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroLetter: {
        color: '#111',
        fontSize: 42,
        fontWeight: '800',
    },
    liveBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#FF2D55',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 6,
        marginBottom: 4,
    },
    liveDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#fff',
    },
    liveBadgeText: {
        color: '#fff',
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 0.6,
    },
    hostName: {
        color: '#fff',
        fontSize: 22,
        fontWeight: '800',
    },
    hostHandle: {
        color: 'rgba(255,255,255,0.55)',
        fontSize: 14,
        marginBottom: 4,
    },
    title: {
        color: 'rgba(255,255,255,0.88)',
        fontSize: 16,
        textAlign: 'center',
        lineHeight: 22,
        marginBottom: 4,
    },
    meta: {
        color: 'rgba(255,255,255,0.45)',
        fontSize: 13,
        marginBottom: 16,
    },
    watchBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#C0F93C',
        paddingHorizontal: 22,
        paddingVertical: 12,
        borderRadius: 24,
    },
    watchBtnText: {
        color: '#111',
        fontSize: 15,
        fontWeight: '800',
    },
    emptyWrap: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        gap: 12,
    },
    emptyTitle: {
        color: '#fff',
        fontSize: 20,
        fontWeight: '800',
        marginTop: 8,
    },
    emptyText: {
        color: 'rgba(255,255,255,0.55)',
        fontSize: 14,
        textAlign: 'center',
        lineHeight: 20,
        marginBottom: 12,
    },
});
