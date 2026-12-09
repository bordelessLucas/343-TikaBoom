import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Dimensions, FlatList, Image, Alert, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '../../routes/NavigationContext';
import { styles } from './Profile.styles';
import { auth } from '../../lib/supabase';
import { authService, UserProfile } from '../../services/authService';
import { postsService, Post } from '../../services/postsService';
import { usersService } from '../../services/usersService';
import { messagesService } from '../../services/messagesService';
import { realGiftService } from '../../services/realGiftService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FollowersModal } from '../../components/FollowersModal/FollowersModal';
import { PostGridThumb } from '../../components/PostGridThumb/PostGridThumb';
import { useSafePad } from '../../hooks/useSafePad';
import { openPostInFeed } from '../../lib/openPost';

const { width } = Dimensions.get('window');
const videoWidth = (width - 4) / 3;

export const Profile = () => {
    const { navigate } = useNavigation();
    const safe = useSafePad();
    const [profileData, setProfileData] = useState<UserProfile | null>(null);
    const [userPosts, setUserPosts] = useState<Post[]>([]);
    const [loading, setLoading] = useState(true);
    const [isFollowing, setIsFollowing] = useState(false);
    const [isFollowedBy, setIsFollowedBy] = useState(false);
    const [isCurrentUser, setIsCurrentUser] = useState(false);
    const [modalVisible, setModalVisible] = useState(false);
    const [modalType, setModalType] = useState<'followers' | 'following'>('followers');

    useEffect(() => {
        loadProfile();
    }, []);

    const loadProfile = async () => {
        try {
            setLoading(true);
            const currentUser = auth.currentUser;
            if (!currentUser) {
                navigate('Login');
                return;
            }


            const viewingUserId = await AsyncStorage.getItem('viewingUserId');
            if (!viewingUserId) {
                navigate('MyProfile');
                return;
            }

            if (viewingUserId === currentUser.uid) {
                setIsCurrentUser(true);
                navigate('MyProfile');
                return;
            }

            let profile: UserProfile | null = null;
            try {
                profile = await authService.getUserProfile(viewingUserId);
            } catch (e) {
                console.warn('Perfil remoto indisponível:', e);
            }

            if (!profile) {
                profile = {
                    uid: viewingUserId,
                    email: '',
                    displayName: 'Usuário',
                    username: 'user',
                    followers: 0,
                    following: 0,
                    posts: 0,
                    likes: 0,
                    isPrivate: false,
                    createdAt: Date.now(),
                    isVerified: false,
                };
            }

            setProfileData(profile);

            Promise.all([
                usersService.isFollowing(currentUser.uid, viewingUserId),
                usersService.isFollowing(viewingUserId, currentUser.uid),
            ])
                .then(([following, followedBy]) => {
                    setIsFollowing(following);
                    setIsFollowedBy(followedBy);
                })
                .catch(() => {
                    setIsFollowing(false);
                    setIsFollowedBy(false);
                });

            postsService.getUserPosts(viewingUserId, false)
                .then(setUserPosts)
                .catch(() => setUserPosts([]));
        } catch (error) {
            console.error('Erro ao carregar perfil:', error);
            Alert.alert('Erro', 'Não foi possível carregar o perfil');
            navigate('Home');
        } finally {
            setLoading(false);
        }
    };

    const followBusyRef = React.useRef(false);

    const handleFollow = async () => {
        if (!profileData || followBusyRef.current) return;
        followBusyRef.current = true;

        try {
            const currentUser = auth.currentUser;
            if (!currentUser) return;

            if (isFollowing) {
                await usersService.unfollowUser(currentUser.uid, profileData.uid);
                Alert.alert('Sucesso', 'Você deixou de seguir este usuário');
            } else {
                const created = await usersService.followUser(currentUser.uid, profileData.uid);

                // Criar chat automaticamente ao seguir
                try {
                    await messagesService.getOrCreateChat(currentUser.uid, profileData.uid);
                } catch (error) {
                    console.warn('⚠️ Não foi possível criar chat automaticamente:', error);
                }

                if (created) Alert.alert('Sucesso', 'Agora você está seguindo este usuário!');
            }
        } catch (error: any) {
            Alert.alert('Erro', error.message || 'Não foi possível seguir/deixar de seguir');
        } finally {
            // Sempre re-sincroniza estado e contadores com o banco
            await loadProfile();
            followBusyRef.current = false;
        }
    };

    const handleMessage = async () => {
        if (!profileData) return;

        try {
            const currentUser = auth.currentUser;
            if (!currentUser) {
                Alert.alert('Erro', 'Você precisa estar logado para enviar mensagens');
                return;
            }

            // Garante perfil do remetente no banco (FK de chat_participants)
            await authService.ensureUserProfile(
                currentUser.uid,
                currentUser.email || '',
                currentUser.displayName
            );

            const chatId = await messagesService.getOrCreateChat(currentUser.uid, profileData.uid);

            await AsyncStorage.multiSet([
                ['currentChatId', chatId],
                [
                    'currentChatOtherUser',
                    JSON.stringify({
                        uid: profileData.uid,
                        username: profileData.username || 'usuario',
                        photoURL: profileData.photoURL,
                    }),
                ],
                ['chatReturnScreen', 'Profile'],
            ]);

            navigate('Chat');
        } catch (error: any) {
            console.error('❌ Erro ao abrir chat:', error);
            Alert.alert('Erro', error.message || 'Não foi possível abrir o chat');
        }
    };

    const renderVideoItem = ({ item }: { item: Post }) => {
        const views = item.views > 1000 ? `${(item.views / 1000).toFixed(1)}k` : item.views.toString();
        return (
            <TouchableOpacity 
                style={styles.videoThumbnail}
                onPress={async () => {
                    await openPostInFeed(item.id);
                    navigate('Home');
                }}
                activeOpacity={0.85}
            >
                <View style={styles.thumbnailContainer}>
                    <PostGridThumb post={item} />
                </View>
                <View style={styles.videoInfo}>
                    <MaterialIcons name="play-arrow" size={12} color="#FFFFFF" />
                    <Text style={styles.viewCount}>{views}</Text>
                </View>
            </TouchableOpacity>
        );
    };

    if (loading && !profileData) {
        return (
            <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <ActivityIndicator size="large" color="#FFFFFF" />
                </View>
            </LinearGradient>
        );
    }

    if (!profileData) {
        return (
            <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
                    <Text style={{ color: '#fff', marginBottom: 12 }}>Perfil indisponível</Text>
                    <TouchableOpacity onPress={() => navigate('Home')}>
                        <Text style={{ color: '#C0F93C', fontWeight: '700' }}>Voltar</Text>
                    </TouchableOpacity>
                </View>
            </LinearGradient>
        );
    }

    return (
        <LinearGradient
            colors={['#28002b', '#1a1a2e', '#0a0a1a']}
            style={styles.container}
        >
            <ScrollView 
                style={styles.scrollView} 
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                {/* Header */}
                <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
                    <TouchableOpacity onPress={() => navigate('Home')} style={styles.backButton}>
                        <MaterialIcons name="arrow-back" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                    <View style={styles.headerRight}>
                        <TouchableOpacity style={styles.headerIcon}>
                            <MaterialIcons name="notifications-none" size={24} color="#FFFFFF" />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.headerIcon}>
                            <MaterialIcons name="arrow-forward" size={24} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Profile Picture */}
                <View style={styles.profileSection}>
                    <View style={styles.profileImageContainer}>
                        {profileData.photoURL ? (
                            <Image source={{ uri: profileData.photoURL }} style={styles.profileImage} />
                        ) : (
                            <View style={styles.profileImagePlaceholder}>
                                <MaterialIcons name="person" size={50} color="rgba(255,255,255,0.5)" />
                            </View>
                        )}
                    </View>

                    {/* Profile Info */}
                    <View style={styles.profileInfo}>
                        <View style={styles.nameContainer}>
                            <Text style={styles.displayName}>{profileData.displayName}</Text>
                            {profileData.isVerified && (
                                <MaterialIcons name="verified" size={18} color="#1DA1F2" />
                            )}
                        </View>
                        <Text style={styles.username}>@{profileData.username}</Text>
                    </View>

                    {/* Statistics */}
                    <View style={styles.statsContainer}>
                        <TouchableOpacity 
                            style={styles.statItem}
                            onPress={() => {
                                setModalType('following');
                                setModalVisible(true);
                            }}
                            activeOpacity={0.7}
                        >
                            <Text style={styles.statNumber}>{profileData.following}</Text>
                            <Text style={styles.statLabel}>Seguindo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                            style={styles.statItem}
                            onPress={() => {
                                setModalType('followers');
                                setModalVisible(true);
                            }}
                            activeOpacity={0.7}
                        >
                            <Text style={styles.statNumber}>{profileData.followers}</Text>
                            <Text style={styles.statLabel}>Seguidores</Text>
                        </TouchableOpacity>
                        <View style={styles.statItem}>
                            <Text style={styles.statNumber}>{profileData.posts}</Text>
                            <Text style={styles.statLabel}>Posts</Text>
                        </View>
                    </View>

                    {/* Action Buttons */}
                    <View style={styles.actionButtons}>
                        <TouchableOpacity 
                            style={[styles.followButton, isFollowing && styles.followingButton]}
                            onPress={handleFollow}
                        >
                            <Text style={[styles.followButtonText, isFollowing && styles.followingButtonText]}>
                                {isFollowing ? 'Seguindo' : isFollowedBy ? 'Seguir de volta' : 'Seguir'}
                            </Text>
                        </TouchableOpacity>
                        
                        <TouchableOpacity style={styles.messageButton} onPress={handleMessage}>
                            <MaterialIcons name="send" size={18} color="#FFFFFF" />
                            <Text style={styles.messageButtonText}>Mensagem</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.iconButton}
                            onPress={async () => {
                                await realGiftService.setEntry({
                                    recipient: {
                                        id: profileData.uid,
                                        name: profileData.displayName || profileData.username,
                                        username: profileData.username,
                                        photoURL: profileData.photoURL,
                                    },
                                    backTo: 'Profile',
                                });
                                navigate('RealGifts');
                            }}
                        >
                            <MaterialIcons name="card-giftcard" size={20} color="#C0F93C" />
                        </TouchableOpacity>
                    </View>

                    {/* Description */}
                    <View style={styles.descriptionContainer}>
                        <Text style={styles.description}>{profileData.bio || 'Sem descrição'}</Text>
                    </View>

                    {/* Grid Selector */}
                    <View style={styles.gridSelector}>
                        <TouchableOpacity style={styles.gridButton}>
                            <MaterialIcons name="grid-view" size={24} color="#FFFFFF" />
                            <MaterialIcons name="arrow-drop-down" size={16} color="#FFFFFF" />
                        </TouchableOpacity>
                        <View style={styles.gridUnderline} />
                    </View>
                </View>

                {/* Videos Grid */}
                <View style={styles.videosGrid}>
                    {userPosts.length > 0 ? (
                        <FlatList
                            data={userPosts}
                            renderItem={renderVideoItem}
                            keyExtractor={(item) => item.id}
                            numColumns={3}
                            scrollEnabled={false}
                            columnWrapperStyle={styles.row}
                        />
                    ) : (
                        <View style={styles.emptyPosts}>
                            <MaterialIcons name="videocam-off" size={40} color="rgba(255,255,255,0.3)" />
                            <Text style={styles.emptyPostsText}>Nenhum post ainda</Text>
                        </View>
                    )}
                </View>
            </ScrollView>

            {/* Followers/Following Modal */}
            {profileData && (
                <FollowersModal
                    visible={modalVisible}
                    onClose={() => setModalVisible(false)}
                    userId={profileData.uid}
                    type={modalType}
                />
            )}
        </LinearGradient>
    );
};
