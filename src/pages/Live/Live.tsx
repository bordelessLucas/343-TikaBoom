import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    FlatList,
    useWindowDimensions,
    Text,
    TouchableOpacity,
    Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TopBar } from '../../components/TopBar/TopBar';
import { BattleItem } from '../../components/BattleItem/BattleItem';
import { LiveDemoItem } from '../../components/LiveDemoItem/LiveDemoItem';
import { useNavigation } from '../../routes/NavigationContext';
import { livesService, LiveSession } from '../../services/livesService';
import { listDailyRooms, isDailyConfigured } from '../../services/dailyService';
import type { LivePetSnapshot } from '../../types/models';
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

interface SoloDemoLive {
    id: string;
    videoUri: string;
    host: { name: string; handle: string; color: string; userId?: string };
    title: string;
    viewerCount: number;
    likeCount: number;
    chatMessages: ChatMessage[];
    pet: LivePetSnapshot | null;
}

/** Live demo solo — mesma lógica de feed das batalhas, com 1 pessoa */
const mockSoloLives: SoloDemoLive[] = [
    {
        id: 'solo-1',
        videoUri:
            'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4',
        host: { name: 'Marina', handle: '@marina_live', color: '#C0F93C' },
        title: 'Live demo · estrutura de 1 pessoa',
        viewerCount: 328,
        likeCount: 1840,
        chatMessages: [
            { id: '1', user: 'Leo', message: 'Cheguei! 🔥', timestamp: 'agora' },
            { id: '2', user: 'Bia', message: 'Manda um presente com vídeo!', timestamp: 'agora' },
            { id: '3', user: 'Rafa', message: 'O pet tá fofo demais', timestamp: 'agora' },
            { id: '4', user: 'Sistema', message: 'Toque num comentário para responder, ver perfil ou denunciar', timestamp: 'agora' },
        ],
        pet: {
            species: 'cat',
            name: 'Luna',
            xp: 120,
            hunger: 82,
            hygiene: 90,
            happiness: 88,
        },
    },
];

export const Live = () => {
    const { currentScreen, navigate } = useNavigation();
    const insets = useSafeAreaInsets();
    const { height } = useWindowDimensions();
    // TopBar compacta (tabs + submenu) — host da live fica logo abaixo
    const topBarOffset = Math.max(insets.top, 8) + 72;
    const [activeTab, setActiveTab] = useState<'forYou' | 'lives'>('lives');
    const [liveMode, setLiveMode] = useState<'lives' | 'battle'>('lives');
    const [battles, setBattles] = useState<Battle[]>(mockBattles);
    const [soloLives, setSoloLives] = useState<SoloDemoLive[]>(mockSoloLives);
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

        // Merge por roomName (Firestore tem prioridade de título)
        const map = new Map<string, LiveSession>();
        for (const l of fromDaily) map.set(l.roomName, l);
        for (const l of fromFs) map.set(l.roomName || l.id, l);
        setActiveLives(Array.from(map.values()));
        setLoadingLives(false);
    };

    useEffect(() => {
        loadLives();
        const unsub = livesService.subscribeActiveLives((lives) => {
            if (lives.length > 0) {
                setActiveLives(lives);
                setLoadingLives(false);
            } else {
                loadLives();
            }
        });
        const poll = setInterval(loadLives, 15000);
        return () => {
            unsub();
            clearInterval(poll);
        };
    }, []);

    const openLive = async (live: LiveSession) => {
        await AsyncStorage.setItem(LIVE_ID_KEY, live.id);
        if (live.roomUrl) {
            await AsyncStorage.setItem(LIVE_ROOM_URL_KEY, live.roomUrl);
        } else {
            await AsyncStorage.removeItem(LIVE_ROOM_URL_KEY);
        }
        if (live.roomName) {
            await AsyncStorage.setItem(LIVE_ROOM_NAME_KEY, live.roomName);
        } else {
            await AsyncStorage.removeItem(LIVE_ROOM_NAME_KEY);
        }
        await AsyncStorage.setItem(LIVE_PROVIDER_KEY, live.provider || 'livekit');
        navigate('LiveWatch');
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

    const handleSoloSendMessage = (liveId: string, message: string) => {
        setSoloLives((prev) =>
            prev.map((live) => {
                if (live.id !== liveId) return live;
                return {
                    ...live,
                    chatMessages: [
                        ...live.chatMessages,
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

    /** Tap Tap em batalha: cada toque vale 1 ponto para o lado tocado */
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

    const handleSoloTap = (liveId: string, points: number) => {
        setSoloLives((prev) =>
            prev.map((live) =>
                live.id !== liveId ? live : { ...live, likeCount: live.likeCount + points }
            )
        );
    };

    /** Sem bottom nav: batalha e live usam quase a tela toda */
    const battlePageHeight = Math.max(height - topBarOffset, 500);
    const soloPageHeight = height;
    const soloTopOffset = Math.max(insets.top, 8) + 64;
    const soloBottomOffset = Math.max(insets.bottom, 12) + 14;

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

    const renderSoloDemo = ({ item, index }: { item: SoloDemoLive; index: number }) => (
        <View style={{ width: '100%', height: soloPageHeight }}>
            <LiveDemoItem
                liveId={item.id}
                videoUri={item.videoUri}
                host={item.host}
                title={item.title}
                viewerCount={item.viewerCount}
                likeCount={item.likeCount}
                isActive={index === currentIndex}
                chatMessages={item.chatMessages}
                pet={item.pet}
                topOffset={soloTopOffset}
                bottomOffset={soloBottomOffset}
                onSendMessage={(message) => handleSoloSendMessage(item.id, message)}
                onTapPoints={(points) => handleSoloTap(item.id, points)}
                onChatDragStart={() => setIsChatDragging(true)}
                onChatDragEnd={() => setIsChatDragging(false)}
            />
        </View>
    );

    const renderLiveCard = ({ item }: { item: LiveSession }) => (
        <TouchableOpacity style={liveListStyles.card} onPress={() => openLive(item)} activeOpacity={0.9}>
            <View style={liveListStyles.avatarWrap}>
                {item.hostPhotoURL ? (
                    <Image source={{ uri: item.hostPhotoURL }} style={liveListStyles.avatar} />
                ) : (
                    <View style={[liveListStyles.avatar, liveListStyles.avatarFallback]}>
                        <Text style={liveListStyles.avatarLetter}>
                            {(item.hostDisplayName || 'L')[0].toUpperCase()}
                        </Text>
                    </View>
                )}
                <View style={liveListStyles.livePill}>
                    <Text style={liveListStyles.livePillText}>AO VIVO</Text>
                </View>
            </View>
            <View style={liveListStyles.info}>
                <Text style={liveListStyles.title} numberOfLines={1}>
                    {item.title}
                </Text>
                <Text style={liveListStyles.host} numberOfLines={1}>
                    {item.hostDisplayName} · @{item.hostUsername}
                </Text>
                <Text style={liveListStyles.meta}>
                    {item.viewerCount} assistindo · {item.provider === 'livekit' ? 'LiveKit' : item.provider === 'daily' ? 'Daily' : 'Local'}
                </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="rgba(255,255,255,0.5)" />
        </TouchableOpacity>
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
                <View style={{ flex: 1 }}>
                    <FlatList
                        data={soloLives}
                        renderItem={renderSoloDemo}
                        keyExtractor={(item) => item.id}
                        pagingEnabled
                        showsVerticalScrollIndicator={false}
                        snapToInterval={soloPageHeight}
                        snapToAlignment="start"
                        decelerationRate="fast"
                        scrollEnabled={!isChatDragging}
                        onViewableItemsChanged={onViewableItemsChanged}
                        viewabilityConfig={viewabilityConfig}
                        getItemLayout={(_, index) => ({
                            length: soloPageHeight,
                            offset: soloPageHeight * index,
                            index,
                        })}
                    />
                    {activeLives.length > 0 && (
                        <View style={[liveListStyles.realStrip, { top: topBarOffset }]}>
                            <FlatList
                                data={activeLives}
                                keyExtractor={(item) => item.id}
                                renderItem={renderLiveCard}
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={liveListStyles.realStripList}
                            />
                        </View>
                    )}
                </View>
            ) : (
                <View style={{ flex: 1, paddingTop: topBarOffset }}>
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

const liveListStyles = {
    realStrip: {
        position: 'absolute' as const,
        left: 0,
        right: 0,
        zIndex: 40,
        paddingVertical: 6,
        backgroundColor: 'rgba(0,0,0,0.35)',
    },
    realStripList: {
        paddingHorizontal: 12,
        gap: 10,
    },
    card: {
        flexDirection: 'row' as const,
        alignItems: 'center' as const,
        backgroundColor: 'rgba(255,255,255,0.12)',
        borderRadius: 14,
        padding: 8,
        gap: 8,
        width: 220,
    },
    avatarWrap: { position: 'relative' as const },
    avatar: { width: 44, height: 44, borderRadius: 22 },
    avatarFallback: {
        backgroundColor: '#C0F93C',
        justifyContent: 'center' as const,
        alignItems: 'center' as const,
    },
    avatarLetter: { color: '#111', fontWeight: '800' as const, fontSize: 16 },
    livePill: {
        position: 'absolute' as const,
        bottom: -4,
        alignSelf: 'center' as const,
        backgroundColor: '#FF2D55',
        borderRadius: 4,
        paddingHorizontal: 5,
        paddingVertical: 1,
    },
    livePillText: { color: '#fff', fontSize: 8, fontWeight: '800' as const },
    info: { flex: 1, gap: 2 },
    title: { color: '#fff', fontWeight: '700' as const, fontSize: 13 },
    host: { color: 'rgba(255,255,255,0.65)', fontSize: 11 },
    meta: { color: 'rgba(255,255,255,0.45)', fontSize: 10, marginTop: 2 },
};
