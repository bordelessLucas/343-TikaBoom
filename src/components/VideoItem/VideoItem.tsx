import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Dimensions, TouchableOpacity, Image, Alert, AppState } from 'react-native';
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
    onView?: () => void;
    /** Tamanho real da área do feed (medido no layout). Sem isso usa o tamanho da janela. */
    pageWidth?: number;
    pageHeight?: number;
}

const { width, height } = Dimensions.get('window');

export const VideoItem = ({ 
    videoUri,
    mediaType = 'video',
    username, 
    description, 
    isActive,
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
    onView,
    pageWidth,
    pageHeight,
}: VideoItemProps) => {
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
    const [isLiked, setIsLiked] = useState(false);
    const [likes, setLikes] = useState(initialLikes);
    const [isSaved, setIsSaved] = useState(false);
    const [saves, setSaves] = useState(initialSaves);
    const [commentsVisible, setCommentsVisible] = useState(false);
    const [shareVisible, setShareVisible] = useState(false);
    const [hasViewed, setHasViewed] = useState(false);
    const [isLoadingState, setIsLoadingState] = useState(false);
    const isPhoto = mediaType === 'photo';

    const player = useVideoPlayer(isPhoto ? null : videoUri, (p) => {
        p.loop = true;
        p.muted = false;
    });

    // Vídeo que não carrega (link quebrado, sem permissão, sem internet) não pode virar tela preta muda
    const [videoFailed, setVideoFailed] = useState(false);
    const [photoFailed, setPhotoFailed] = useState(false);
    useEffect(() => {
        if (isPhoto) return;
        setVideoFailed(false);
        let sub: { remove: () => void } | null = null;
        try {
            sub = player.addListener('statusChange', ({ status }) => {
                if (status === 'error') setVideoFailed(true);
                else if (status === 'readyToPlay') setVideoFailed(false);
            });
        } catch {
            // listener indisponível: segue sem aviso de erro
        }
        return () => sub?.remove();
    }, [player, videoUri, isPhoto]);

    const retryMedia = () => {
        if (isPhoto) {
            setPhotoFailed(false);
            return;
        }
        setVideoFailed(false);
        try {
            player.replace(videoUri);
            if (isActive) player.play();
        } catch {
            setVideoFailed(true);
        }
    };

    useEffect(() => {
        if (isPhoto) return;
        if (isActive) {
            player.play();

            // Incrementar visualizações quando o vídeo começa a tocar
            if (postId && !hasViewed) {
                postsService.incrementViews(postId);
                setHasViewed(true);
                onView?.();
            }
            
            // Recarregar estado quando o vídeo se torna ativo (ao voltar para a página)
            if (postId && auth.currentUser && !isLoadingState) {
                const reloadState = async () => {
                    try {
                        const post = await postsService.getPost(postId);
                        if (post) {
                            const likedBy = post.likedBy || [];
                            const savedBy = post.savedBy || [];
                            const user = auth.currentUser;
                            if (user) {
                                setIsLiked(likedBy.includes(user.uid));
                                setIsSaved(savedBy.includes(user.uid));
                                setLikes(post.likes || 0);
                                setSaves(post.saves || 0);
                            }
                        }
                    } catch (error) {
                        console.error('Erro ao recarregar estado ao ativar:', error);
                    }
                };
                reloadState();
            }

            // Verificar se deve abrir comentários automaticamente
            if (postId && !commentsVisible) {
                const checkShouldOpenComments = async () => {
                    try {
                        const shouldOpen = await AsyncStorage.getItem('shouldOpenComments');
                        if (shouldOpen === 'true') {
                            await AsyncStorage.removeItem('shouldOpenComments');
                            setCommentsVisible(true);
                        }
                    } catch (error) {
                        console.error('Erro ao verificar se deve abrir comentários:', error);
                    }
                };
                // Aguardar um pouco para garantir que o vídeo está carregado
                setTimeout(checkShouldOpenComments, 500);
            }
        } else {
            player.pause();
        }
    }, [isActive, postId, hasViewed, isLoadingState, commentsVisible, player, isPhoto]);

    // Som da galeria: toca junto do vídeo enquanto ele está ativo no feed
    useEffect(() => {
        if (isPhoto || !soundUrl) return;
        if (!isActive) {
            player.muted = false;
            return;
        }
        player.muted = true; // o som escolhido substitui o áudio original
        const track = createTrackPlayer(soundUrl, { loop: true });
        track.play(true);
        let sub: { remove: () => void } | null = null;
        try {
            sub = player.addListener('playToEnd', () => track.play(true));
        } catch {
            // sem sincronização no loop – a trilha segue em loop própria
        }
        // Música só enquanto o app está na tela (some ao ir para segundo plano)
        const appSub = AppState.addEventListener('change', (state) => {
            if (state === 'active') track.play();
            else track.pause();
        });
        return () => {
            appSub.remove();
            sub?.remove();
            track.release(); // pausa + libera: a música para ao sair do vídeo
            player.muted = false;
        };
    }, [isActive, soundUrl, isPhoto, player]);

    useEffect(() => {
        if (isPhoto && isActive && postId && !hasViewed) {
            postsService.incrementViews(postId);
            setHasViewed(true);
            onView?.();
        }
    }, [isPhoto, isActive, postId, hasViewed, onView]);

    // Verificar se o usuário já curtiu/salvou e sincronizar estado
    useEffect(() => {
        const user = auth.currentUser;
        if (postId && user) {
            const loadPostState = async () => {
                try {
                    setIsLoadingState(true);
                    console.log('🔄 Carregando estado do post do Firebase:', postId);
                    const post = await postsService.getPost(postId);
                    if (post) {
                        const likedBy = post.likedBy || [];
                        const savedBy = post.savedBy || [];
                        const userLiked = likedBy.includes(user.uid);
                        const userSaved = savedBy.includes(user.uid);
                        console.log('📊 Estado carregado do Firebase:', {
                            userLiked,
                            userSaved,
                            likes: post.likes,
                            saves: post.saves,
                            likedByCount: likedBy.length,
                        });
                        // SEMPRE usar valores do Firebase, não dos props iniciais
                        setIsLiked(userLiked);
                        setIsSaved(userSaved);
                        setLikes(post.likes || 0);
                        setSaves(post.saves || 0);
                    } else {
                        console.warn('⚠️ Post não encontrado no Firebase:', postId);
                        // Se não encontrar, usar valores iniciais
                        setIsLiked(false);
                        setIsSaved(false);
                        setLikes(initialLikes);
                        setSaves(initialSaves);
                    }
                } catch (error) {
                    console.error('❌ Erro ao carregar estado do post:', error);
                    // Em caso de erro, usar valores iniciais
                    setIsLiked(false);
                    setIsSaved(false);
                    setLikes(initialLikes);
                    setSaves(initialSaves);
                } finally {
                    setIsLoadingState(false);
                }
            };
            loadPostState();
        } else {
            // Reset para posts mockados
            setIsLiked(false);
            setIsSaved(false);
            setLikes(initialLikes);
            setSaves(initialSaves);
        }
    }, [postId]); // Removido initialLikes e initialSaves das dependências para sempre recarregar do Firebase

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

        try {
            console.log('❤️ Iniciando like no post:', { postId, userId: user.uid });
            
            // Atualizar estado local imediatamente para feedback visual
            const newLikedState = !isLiked;
            setIsLiked(newLikedState);
            setLikes(newLikedState ? likes + 1 : Math.max(0, likes - 1));
            
            // Salvar no Firebase
            const result = await postsService.toggleLike(postId, user.uid);
            console.log('✅ Like salvo no Firebase:', result);
            
            // Atualizar com valores reais do Firebase
            setIsLiked(result.liked);
            setLikes(result.likes);
            
            // Recarregar o post completo para garantir sincronização total
            setTimeout(async () => {
                try {
                    const post = await postsService.getPost(postId);
                    if (post) {
                        const likedBy = post.likedBy || [];
                        const userLiked = likedBy.includes(user.uid);
                        console.log('🔄 Estado sincronizado:', {
                            likes: post.likes,
                            userLiked,
                            likedByCount: likedBy.length,
                        });
                        setLikes(post.likes || 0);
                        setIsLiked(userLiked);
                    }
                } catch (error) {
                    console.error('❌ Erro ao recarregar post após like:', error);
                }
            }, 500);
        } catch (error: any) {
            console.error('❌ Erro ao curtir:', error);
            // Reverter estado local em caso de erro
            setIsLiked(!isLiked);
            setLikes(isLiked ? likes - 1 : likes + 1);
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

        try {
            const result = await postsService.toggleSave(postId, user.uid);
            setIsSaved(result.saved);
            setSaves(result.saves);
            // Recarregar post para garantir sincronização
            const post = await postsService.getPost(postId);
            if (post) {
                setSaves(post.saves || 0);
                setIsSaved((post.savedBy || []).includes(user.uid));
            }
        } catch (error: any) {
            console.error('Erro ao salvar:', error);
            Alert.alert('Erro', error.message || 'Não foi possível salvar o post');
        }
    };

    const handleShare = async () => {
        if (postId) {
            try {
                await postsService.sharePost(postId);
                setShareVisible(true);
            } catch (error: any) {
                Alert.alert('Erro', 'Não foi possível compartilhar');
            }
        } else {
            setShareVisible(true);
        }
    };

    return (
        <View
            style={[
                styles.container,
                pageWidth && pageHeight ? { width: pageWidth, height: pageHeight } : null,
            ]}
        >
            {isPhoto ? (
                <Image
                    source={{ uri: videoUri }}
                    style={styles.video}
                    resizeMode="cover"
                    onError={() => setPhotoFailed(true)}
                />
            ) : (
                <VideoView
                    player={player}
                    style={styles.video}
                    contentFit="cover"
                    nativeControls={false}
                />
            )}

            {(videoFailed || photoFailed) && (
                <View style={styles.mediaError} accessibilityRole="alert">
                    <MaterialIcons name="videocam-off" size={40} color="rgba(255,255,255,0.7)" />
                    <Text style={styles.mediaErrorTitle}>
                        {isPhoto ? 'Foto indisponível' : 'Vídeo indisponível'}
                    </Text>
                    <Text style={styles.mediaErrorText}>Não conseguimos carregar este conteúdo agora.</Text>
                    <TouchableOpacity style={styles.mediaErrorBtn} onPress={retryMedia} accessibilityLabel="Tentar de novo">
                        <Text style={styles.mediaErrorBtnText}>Tentar de novo</Text>
                    </TouchableOpacity>
                </View>
            )}
            
            {/* Botões de interação na lateral direita */}
            <View style={[styles.actionsContainer, { bottom: bottomPad }]}>
                {/* Botão de perfil do usuário (topo) */}
                <TouchableOpacity style={styles.actionButton} onPress={openAuthorProfile}>
                    <View style={styles.profileImageContainer}>
                        {userProfileImage ? (
                            <Image source={{ uri: userProfileImage }} style={styles.profileImage} />
                        ) : (
                            <View style={styles.profileImagePlaceholder}>
                                <MaterialIcons name="person" size={24} color="#FFFFFF" />
                            </View>
                        )}
                    </View>
                </TouchableOpacity>

                {/* Botão de Like */}
                <TouchableOpacity style={styles.actionButton} onPress={handleLike}>
                    <View style={[styles.actionIconContainer, isLiked && styles.likedContainer]}>
                        <MaterialIcons 
                            name={isLiked ? "favorite" : "favorite-border"} 
                            size={28} 
                            color={isLiked ? "#FF6B6B" : "#FFFFFF"} 
                        />
                    </View>
                    <Text style={[styles.actionCount, isLiked && styles.likedCount]}>{likes}</Text>
                </TouchableOpacity>

                {/* Botão de Comentários */}
                <TouchableOpacity style={styles.actionButton} onPress={() => setCommentsVisible(true)}>
                    <View style={styles.actionIconContainer}>
                        <MaterialIcons name="comment" size={24} color="#FFFFFF" />
                    </View>
                    <Text style={styles.actionCount}>{comments.length}</Text>
                </TouchableOpacity>

                {/* Botão de Favoritar */}
                <TouchableOpacity style={styles.actionButton} onPress={handleSave}>
                    <View style={[styles.actionIconContainer, isSaved && styles.savedContainer]}>
                        <MaterialIcons 
                            name={isSaved ? "bookmark" : "bookmark-border"} 
                            size={28} 
                            color={isSaved ? "#FFD700" : "#FFFFFF"} 
                        />
                    </View>
                    <Text style={[styles.actionCount, isSaved && styles.savedCount]}>{saves}</Text>
                </TouchableOpacity>

                {/* Botão de Compartilhar */}
                <TouchableOpacity style={styles.actionButton} onPress={handleShare}>
                    <View style={styles.actionIconContainer}>
                        <MaterialIcons name="share" size={24} color="#FFFFFF" />
                    </View>
                    <Text style={styles.actionCount}>{initialShares}</Text>
                </TouchableOpacity>

                {/* Foto do criador (embaixo) */}
                <TouchableOpacity style={styles.actionButton} onPress={openAuthorProfile}>
                    <View style={styles.profileImageContainer}>
                        {creatorProfileImage ? (
                            <Image source={{ uri: creatorProfileImage }} style={styles.profileImage} />
                        ) : (
                            <View style={styles.profileImagePlaceholder}>
                                <MaterialIcons name="person" size={24} color="#FFFFFF" />
                            </View>
                        )}
                    </View>
                </TouchableOpacity>
            </View>

            {/* Informações do vídeo na parte inferior */}
            <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.7)']}
                style={[styles.gradient, { paddingBottom: bottomPad }]}
            >
                <View style={styles.infoContainer}>
                    <TouchableOpacity onPress={openAuthorProfile} activeOpacity={0.7}>
                        <Text style={styles.username}>@{username}</Text>
                    </TouchableOpacity>
                    <Text style={styles.description}>{description}</Text>
                    {soundUrl && !isPhoto ? (
                        <View style={styles.soundRow}>
                            <MaterialIcons name="music-note" size={16} color="#FFFFFF" />
                            <Text style={styles.soundText} numberOfLines={1}>
                                {soundTitle || 'Som original'}
                                {soundArtist ? ` · ${soundArtist}` : ''}
                            </Text>
                        </View>
                    ) : null}
                </View>
            </LinearGradient>

            {/* Modal de Comentários */}
            <Comments
                visible={commentsVisible}
                onClose={() => setCommentsVisible(false)}
                comments={comments}
                videoId=""
                postId={postId}
            />

            {/* Modal de Compartilhamento */}
            <ShareModal
                visible={shareVisible}
                onClose={() => setShareVisible(false)}
                postId={postId}
                mediaUrl={videoUri}
                title={description}
                username={username}
            />
        </View>
    );
};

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
    mediaErrorText: { color: 'rgba(255,255,255,0.65)', fontSize: 14, textAlign: 'center', lineHeight: 20 },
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
