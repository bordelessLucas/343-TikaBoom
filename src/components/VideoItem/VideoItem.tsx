import React, { useEffect, useRef, useState, memo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    Dimensions,
    TouchableOpacity,
    Image,
    Alert,
    AppState,
    Platform,
    Animated,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Comments } from '../Comments/Comments';
import { ShareModal } from '../ShareModal/ShareModal';
import { useNavigation } from '../../routes/NavigationContext';
import { auth } from '../../lib/supabase';
import { postsService } from '../../services/postsService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createTrackPlayer } from '../../services/soundService';

interface Comment {
    id: string;
    username: string;
    text: string;
    likes: number;
    timeAgo: string;
}

interface VideoItemProps {
    videoUri: string;
    mediaType?: 'photo' | 'video';
    username: string;
    description: string;
    isActive: boolean;
    /** Monta/pré-buffer o player só no ativo ±1 */
    isNearActive?: boolean;
    isPaused?: boolean;
    likes: number;
    comments: Comment[];
    saves: number;
    shares: number;
    userProfileImage?: string;
    creatorProfileImage?: string;
    postId?: string;
    authorId?: string;
    soundUrl?: string;
    soundTitle?: string;
    soundArtist?: string;
    soundCredit?: string;
    /** Estado já enriquecido no feed — evita getPost por célula */
    initialLiked?: boolean;
    initialSaved?: boolean;
    /** Incrementa no double-tap do feed para curtir (não descurte) */
    likeSignal?: number;
    likeAtX?: number;
    likeAtY?: number;
    onView?: () => void;
    onUserInteract?: () => void;
    pageWidth?: number;
    pageHeight?: number;
}

const { width, height } = Dimensions.get('window');

function VideoItemComponent({
    videoUri,
    mediaType = 'video',
    username,
    description,
    isActive,
    isNearActive = false,
    isPaused = false,
    likes: initialLikes,
    comments,
    saves: initialSaves,
    shares: initialShares,
    userProfileImage,
    creatorProfileImage,
    postId,
    authorId,
    soundUrl,
    soundTitle,
    soundArtist,
    soundCredit,
    initialLiked = false,
    initialSaved = false,
    likeSignal = 0,
    likeAtX,
    likeAtY,
    onView,
    onUserInteract,
    pageWidth,
    pageHeight,
}: VideoItemProps) {
    const { navigate } = useNavigation();
    const insets = useSafeAreaInsets();
    const bottomPad = Math.max(insets.bottom, 8) + 78;

    const openAuthorProfile = () => {
        if (!authorId) return;
        const currentUid = auth.currentUser?.uid;
        if (currentUid && authorId === currentUid) {
            navigate('MyProfile');
            return;
        }
        navigate('Profile', { userId: authorId });
    };

    const [isLiked, setIsLiked] = useState(initialLiked);
    const isLikedRef = useRef(initialLiked);
    const lastLikeSignalRef = useRef(0);
    const heartScale = useRef(new Animated.Value(0)).current;
    const heartOpacity = useRef(new Animated.Value(0)).current;
    const [heartPos, setHeartPos] = useState({ x: width / 2, y: height / 2 });
    const [likes, setLikes] = useState(initialLikes);
    const [isSaved, setIsSaved] = useState(initialSaved);
    const [saves, setSaves] = useState(initialSaves);
    const [commentsVisible, setCommentsVisible] = useState(false);
    const [shareVisible, setShareVisible] = useState(false);
    const [hasViewed, setHasViewed] = useState(false);
    const soundTrackRef = useRef<ReturnType<typeof createTrackPlayer> | null>(null);
    const isPausedRef = useRef(isPaused);
    const isPhoto = mediaType === 'photo';
    isPausedRef.current = isPaused;

    // Só cria decoder/buffer no ativo e vizinhos (TikTok-style)
    const mountPlayer = !isPhoto && (isActive || isNearActive);
    const playerSource = mountPlayer ? videoUri : null;

    const player = useVideoPlayer(playerSource, (p) => {
        p.loop = true;
        p.muted = false;
        try {
            p.bufferOptions = {
                preferredForwardBufferDuration: 6,
                minBufferForPlayback: 0.8,
                prioritizeTimeOverSizeThreshold: true,
                waitsToMinimizeStalling: true,
            };
        } catch {
            // ignore older native builds
        }
    });

    const [videoFailed, setVideoFailed] = useState(false);
    const [photoFailed, setPhotoFailed] = useState(false);

    useEffect(() => {
        setIsLiked(initialLiked);
        isLikedRef.current = initialLiked;
        setLikes(initialLikes);
        setIsSaved(initialSaved);
        setSaves(initialSaves);
    }, [postId, initialLiked, initialLikes, initialSaved, initialSaves]);

    const spawnLikeHeart = (x?: number, y?: number) => {
        setHeartPos({
            x: typeof x === 'number' ? x : width / 2,
            y: typeof y === 'number' ? y : height / 2,
        });
        heartScale.setValue(0.35);
        heartOpacity.setValue(1);
        Animated.parallel([
            Animated.spring(heartScale, {
                toValue: 1,
                friction: 4,
                tension: 160,
                useNativeDriver: true,
            }),
            Animated.sequence([
                Animated.delay(320),
                Animated.timing(heartOpacity, {
                    toValue: 0,
                    duration: 280,
                    useNativeDriver: true,
                }),
            ]),
        ]).start();
    };

    const likeOnly = async () => {
        const user = auth.currentUser;
        if (!user) {
            Alert.alert('Login necessário', 'Você precisa estar logado para curtir posts');
            return;
        }
        if (!postId) return;
        spawnLikeHeart(likeAtX, likeAtY);
        if (isLikedRef.current) return;

        const prevLikes = likes;
        isLikedRef.current = true;
        setIsLiked(true);
        setLikes((n) => n + 1);
        try {
            const result = await postsService.toggleLike(postId, user.uid);
            setIsLiked(result.liked);
            isLikedRef.current = result.liked;
            setLikes(result.likes);
        } catch (error: any) {
            isLikedRef.current = false;
            setIsLiked(false);
            setLikes(prevLikes);
            Alert.alert('Erro', error.message || 'Não foi possível curtir o post');
        }
    };

    useEffect(() => {
        if (isPhoto || !mountPlayer) return;
        setVideoFailed(false);
        let sub: { remove: () => void } | null = null;
        try {
            sub = player.addListener('statusChange', ({ status }) => {
                if (status === 'error') setVideoFailed(true);
                else if (status === 'readyToPlay') setVideoFailed(false);
            });
        } catch {
            // ignore
        }
        return () => sub?.remove();
    }, [player, videoUri, isPhoto, mountPlayer]);

    const retryMedia = () => {
        if (isPhoto) {
            setPhotoFailed(false);
            return;
        }
        if (!mountPlayer) return;
        setVideoFailed(false);
        try {
            player.replace(videoUri);
            if (isActive && !isPaused) player.play();
        } catch {
            setVideoFailed(true);
        }
    };

    useEffect(() => {
        if (isPhoto || !mountPlayer) return;
        try {
            if (isActive && !isPaused) {
                player.play();
                soundTrackRef.current?.play();
            } else {
                player.pause();
                soundTrackRef.current?.pause();
                // Vizinho: mantém buffer, volta pro início pra swipe instantâneo
                if (isNearActive && !isActive) {
                    try {
                        player.currentTime = 0;
                    } catch {
                        // ignore
                    }
                }
            }
        } catch {
            // ignore
        }
    }, [isActive, isPaused, player, isPhoto, mountPlayer, isNearActive]);

    useEffect(() => {
        if (!isActive || isPhoto || !postId || hasViewed) return;
        postsService.incrementViews(postId).catch(() => {});
        setHasViewed(true);
        onView?.();
    }, [isActive, isPhoto, postId, hasViewed, onView]);

    useEffect(() => {
        if (!isActive || !postId || commentsVisible) return;
        const t = setTimeout(async () => {
            try {
                const shouldOpen = await AsyncStorage.getItem('shouldOpenComments');
                if (shouldOpen === 'true') {
                    await AsyncStorage.removeItem('shouldOpenComments');
                    setCommentsVisible(true);
                }
            } catch {
                // ignore
            }
        }, 400);
        return () => clearTimeout(t);
    }, [isActive, postId, commentsVisible]);

    useEffect(() => {
        if (isPhoto || !soundUrl || !isActive || !mountPlayer) {
            return;
        }
        player.muted = true;
        const track = createTrackPlayer(soundUrl, { loop: true });
        soundTrackRef.current = track;
        if (!isPausedRef.current) track.play(true);
        let sub: { remove: () => void } | null = null;
        try {
            sub = player.addListener('playToEnd', () => {
                if (!isPausedRef.current) track.play(true);
            });
        } catch {
            // ignore
        }
        const appSub = AppState.addEventListener('change', (state) => {
            if (state === 'active' && !isPausedRef.current) track.play();
            else track.pause();
        });
        return () => {
            appSub.remove();
            sub?.remove();
            soundTrackRef.current = null;
            track.release();
            try {
                player.muted = false;
            } catch {
                // ignore
            }
        };
    }, [isActive, soundUrl, isPhoto, player, mountPlayer]);

    useEffect(() => {
        if (isPhoto && isActive && postId && !hasViewed) {
            postsService.incrementViews(postId).catch(() => {});
            setHasViewed(true);
            onView?.();
        }
    }, [isPhoto, isActive, postId, hasViewed, onView]);

    useEffect(() => {
        if (!likeSignal || likeSignal === lastLikeSignalRef.current) return;
        lastLikeSignalRef.current = likeSignal;
        void likeOnly();
        // likeAt acompanha o mesmo sinal do feed
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [likeSignal]);

    const handleLike = async () => {
        const user = auth.currentUser;
        if (!user) {
            Alert.alert('Login necessário', 'Você precisa estar logado para curtir posts');
            return;
        }
        if (!postId) {
            Alert.alert('Erro', 'Post não encontrado. Não é possível curtir.');
            return;
        }

        const prevLiked = isLiked;
        const prevLikes = likes;
        const nextLiked = !isLiked;
        isLikedRef.current = nextLiked;
        setIsLiked(nextLiked);
        setLikes(nextLiked ? likes + 1 : Math.max(0, likes - 1));

        try {
            const result = await postsService.toggleLike(postId, user.uid);
            setIsLiked(result.liked);
            isLikedRef.current = result.liked;
            setLikes(result.likes);
        } catch (error: any) {
            setIsLiked(prevLiked);
            isLikedRef.current = prevLiked;
            setLikes(prevLikes);
            Alert.alert('Erro', error.message || 'Não foi possível curtir o post');
        }
    };

    const handleSave = async () => {
        const user = auth.currentUser;
        if (!user) {
            Alert.alert('Login necessário', 'Você precisa estar logado para salvar posts');
            return;
        }
        if (!postId) {
            Alert.alert('Erro', 'Post não encontrado. Não é possível salvar.');
            return;
        }

        const prevSaved = isSaved;
        const prevSaves = saves;
        const nextSaved = !isSaved;
        setIsSaved(nextSaved);
        setSaves(nextSaved ? saves + 1 : Math.max(0, saves - 1));

        try {
            const result = await postsService.toggleSave(postId, user.uid);
            setIsSaved(result.saved);
            setSaves(result.saves);
        } catch (error: any) {
            setIsSaved(prevSaved);
            setSaves(prevSaves);
            Alert.alert('Erro', error.message || 'Não foi possível salvar o post');
        }
    };

    const handleShare = async () => {
        if (postId) {
            try {
                const user = auth.currentUser;
                if (!user) {
                    Alert.alert('Login necessário', 'Você precisa estar logado para compartilhar posts');
                    return;
                }
                await postsService.sharePost(postId, user.uid);
                setShareVisible(true);
            } catch {
                Alert.alert('Erro', 'Não foi possível compartilhar');
            }
        } else {
            setShareVisible(true);
        }
    };

    const frameStyle = [
        styles.container,
        pageWidth && pageHeight ? { width: pageWidth, height: pageHeight } : null,
    ];

    const avatarUri = userProfileImage || creatorProfileImage;

    return (
        <View style={frameStyle}>
            {isPhoto ? (
                <Image
                    source={{ uri: videoUri }}
                    style={styles.video}
                    resizeMode="cover"
                    onError={() => setPhotoFailed(true)}
                />
            ) : mountPlayer ? (
                <View style={styles.video} pointerEvents="none" collapsable={false}>
                    <VideoView
                        player={player}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        nativeControls={false}
                        {...(Platform.OS === 'android' ? { surfaceType: 'textureView' as const } : null)}
                    />
                </View>
            ) : (
                <View style={styles.videoPlaceholder} />
            )}

            {!isPhoto && isPaused && isActive ? (
                <View style={styles.pauseBadge} pointerEvents="none">
                    <MaterialIcons name="play-arrow" size={72} color="#FFFFFF" />
                </View>
            ) : null}

            <Animated.View
                pointerEvents="none"
                style={[
                    styles.doubleTapHeart,
                    {
                        left: heartPos.x - 48,
                        top: heartPos.y - 48,
                        opacity: heartOpacity,
                        transform: [{ scale: heartScale }],
                    },
                ]}
            >
                <MaterialIcons name="favorite" size={96} color="#FF2D55" />
            </Animated.View>

            {(videoFailed || photoFailed) && isActive && (
                <View style={styles.mediaError} accessibilityRole="alert">
                    <MaterialIcons name="videocam-off" size={40} color="rgba(255,255,255,0.7)" />
                    <Text style={styles.mediaErrorTitle}>
                        {isPhoto ? 'Foto indisponível' : 'Vídeo indisponível'}
                    </Text>
                    <Text style={styles.mediaErrorText}>Não conseguimos carregar este conteúdo agora.</Text>
                    <TouchableOpacity
                        style={styles.mediaErrorBtn}
                        onPress={retryMedia}
                        accessibilityLabel="Tentar de novo"
                    >
                        <Text style={styles.mediaErrorBtnText}>Tentar de novo</Text>
                    </TouchableOpacity>
                </View>
            )}

            <View style={[styles.actionsContainer, { bottom: bottomPad }]} pointerEvents="box-none">
                <TouchableOpacity style={styles.actionButton} onPress={openAuthorProfile} onPressIn={onUserInteract}>
                    <View style={styles.profileImageContainer}>
                        {avatarUri ? (
                            <Image source={{ uri: avatarUri }} style={styles.profileImage} />
                        ) : (
                            <View style={styles.profileImagePlaceholder}>
                                <MaterialIcons name="person" size={24} color="#FFFFFF" />
                            </View>
                        )}
                    </View>
                </TouchableOpacity>

                <TouchableOpacity style={styles.actionButton} onPress={handleLike} onPressIn={onUserInteract}>
                    <View style={[styles.actionIconContainer, isLiked && styles.likedContainer]}>
                        <MaterialIcons
                            name={isLiked ? 'favorite' : 'favorite-border'}
                            size={28}
                            color={isLiked ? '#FF6B6B' : '#FFFFFF'}
                        />
                    </View>
                    <Text style={[styles.actionCount, isLiked && styles.likedCount]}>{likes}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => setCommentsVisible(true)}
                    onPressIn={onUserInteract}
                >
                    <View style={styles.actionIconContainer}>
                        <MaterialIcons name="comment" size={24} color="#FFFFFF" />
                    </View>
                    <Text style={styles.actionCount}>{comments.length}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.actionButton} onPress={handleSave} onPressIn={onUserInteract}>
                    <View style={[styles.actionIconContainer, isSaved && styles.savedContainer]}>
                        <MaterialIcons
                            name={isSaved ? 'bookmark' : 'bookmark-border'}
                            size={28}
                            color={isSaved ? '#FFD700' : '#FFFFFF'}
                        />
                    </View>
                    <Text style={[styles.actionCount, isSaved && styles.savedCount]}>{saves}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.actionButton} onPress={handleShare} onPressIn={onUserInteract}>
                    <View style={styles.actionIconContainer}>
                        <MaterialIcons name="share" size={24} color="#FFFFFF" />
                    </View>
                    <Text style={styles.actionCount}>{initialShares}</Text>
                </TouchableOpacity>
            </View>

            <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.7)']}
                style={[styles.gradient, { paddingBottom: bottomPad }]}
                pointerEvents="box-none"
            >
                <View style={styles.infoContainer} pointerEvents="box-none">
                    <TouchableOpacity onPress={openAuthorProfile} onPressIn={onUserInteract} activeOpacity={0.7}>
                        <Text style={styles.username}>@{username}</Text>
                    </TouchableOpacity>
                    <Text style={styles.description} pointerEvents="none">
                        {description}
                    </Text>
                    {soundUrl && !isPhoto ? (
                        <View style={styles.soundRow} pointerEvents="none">
                            <MaterialIcons name="music-note" size={16} color="#FFFFFF" />
                            <Text style={styles.soundText} numberOfLines={2}>
                                {soundCredit
                                    ? soundCredit
                                    : `${soundTitle || 'Som original'}${soundArtist ? ` · ${soundArtist}` : ''}`}
                            </Text>
                        </View>
                    ) : null}
                </View>
            </LinearGradient>

            {commentsVisible ? (
                <Comments
                    visible={commentsVisible}
                    onClose={() => setCommentsVisible(false)}
                    comments={comments}
                    videoId=""
                    postId={postId}
                />
            ) : null}

            {shareVisible ? (
                <ShareModal
                    visible={shareVisible}
                    onClose={() => setShareVisible(false)}
                    postId={postId}
                    mediaUrl={videoUri}
                    title={description}
                    username={username}
                />
            ) : null}
        </View>
    );
}

export const VideoItem = memo(VideoItemComponent);

const styles = StyleSheet.create({
    container: {
        width: width,
        height: height,
        backgroundColor: '#000',
    },
    video: {
        width: '100%',
        height: '100%',
    },
    videoPlaceholder: {
        width: '100%',
        height: '100%',
        backgroundColor: '#000',
    },
    doubleTapHeart: {
        position: 'absolute',
        width: 96,
        height: 96,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 45,
    },
    pauseBadge: {
        position: 'absolute',
        top: '50%',
        left: '50%',
        marginTop: -36,
        marginLeft: -36,
        width: 72,
        height: 72,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 40,
    },
    mediaError: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 40,
        backgroundColor: '#0a0a1a',
    },
    mediaErrorTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 6 },
    mediaErrorText: {
        color: 'rgba(255,255,255,0.65)',
        fontSize: 14,
        textAlign: 'center',
        lineHeight: 20,
    },
    mediaErrorBtn: {
        marginTop: 10,
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderRadius: 14,
        backgroundColor: '#C0F93C',
    },
    mediaErrorBtnText: { color: '#111111', fontSize: 14, fontWeight: '800' },
    actionsContainer: {
        position: 'absolute',
        right: 12,
        alignItems: 'center',
        gap: 16,
        zIndex: 30,
    },
    actionButton: {
        alignItems: 'center',
    },
    actionIconContainer: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: 'rgba(0,0,0,0.6)',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 5,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    actionCount: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '600',
    },
    likedContainer: {
        backgroundColor: 'rgba(255,0,0,0.2)',
    },
    likedCount: {
        color: '#FF6B6B',
    },
    savedContainer: {
        backgroundColor: 'rgba(255,255,0,0.3)',
    },
    savedCount: {
        color: '#FFD700',
    },
    profileImageContainer: {
        width: 50,
        height: 50,
        borderRadius: 25,
        borderWidth: 2,
        borderColor: '#FFFFFF',
        overflow: 'hidden',
        marginBottom: 5,
    },
    profileImage: {
        width: '100%',
        height: '100%',
    },
    profileImagePlaceholder: {
        width: '100%',
        height: '100%',
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    gradient: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        minHeight: 180,
        justifyContent: 'flex-end',
        paddingHorizontal: 16,
        paddingTop: 40,
        zIndex: 25,
        paddingRight: 86,
    },
    infoContainer: {
        marginBottom: 10,
    },
    username: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: 'bold',
        marginBottom: 8,
    },
    description: {
        color: '#FFFFFF',
        fontSize: 14,
    },
    soundRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 10,
        maxWidth: '75%',
    },
    soundText: {
        color: '#FFFFFF',
        fontSize: 13,
        fontWeight: '600',
        flexShrink: 1,
    },
});
