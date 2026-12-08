import React, { useState, useRef, useEffect } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    Image,
    ActivityIndicator,
    Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, type ScreenName } from '../../routes/NavigationContext';
import { styles } from './Chat.styles';
import { auth } from '../../lib/supabase';
import { messagesService, Message } from '../../services/messagesService';
import { authService } from '../../services/authService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafePad } from '../../hooks/useSafePad';

type OtherUser = { uid: string; username: string; photoURL?: string };

export const Chat = () => {
    const { navigate } = useNavigation();
    const safe = useSafePad(10, 10);
    const [messages, setMessages] = useState<Message[]>([]);
    const [newMessage, setNewMessage] = useState('');
    const [chatId, setChatId] = useState<string | null>(null);
    const [otherUser, setOtherUser] = useState<OtherUser | null>(null);
    const [returnScreen, setReturnScreen] = useState<ScreenName>('Messages');
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [sending, setSending] = useState(false);
    const scrollViewRef = useRef<ScrollView>(null);
    const unsubscribeRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        loadChat();
        return () => {
            unsubscribeRef.current?.();
        };
    }, []);

    useEffect(() => {
        if (messages.length === 0) return;
        const t = setTimeout(() => {
            scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 60);
        return () => clearTimeout(t);
    }, [messages]);

    const goBack = () => {
        navigate(returnScreen || 'Messages');
    };

    const loadChat = async () => {
        try {
            setLoading(true);
            setLoadError('');
            const user = auth.currentUser;
            if (!user) {
                navigate('Login');
                return;
            }

            const [savedChatId, savedOtherUser, savedReturn] = await AsyncStorage.multiGet([
                'currentChatId',
                'currentChatOtherUser',
                'chatReturnScreen',
            ]);

            const id = savedChatId[1];
            const otherRaw = savedOtherUser[1];
            const back = (savedReturn[1] as ScreenName) || 'Messages';
            setReturnScreen(back === 'Profile' || back === 'Friends' ? back : 'Messages');

            if (!id || !otherRaw) {
                setLoadError('Nenhuma conversa selecionada.');
                return;
            }

            let other: OtherUser;
            try {
                other = JSON.parse(otherRaw);
            } catch {
                setLoadError('Dados da conversa inválidos. Volte e abra de novo.');
                return;
            }

            // Repara membership se o chat existia sem o usuário nos participants
            await messagesService.getOrCreateChat(user.uid, other.uid);

            setChatId(id);
            setOtherUser(other);

            const chatMessages = await messagesService.getChatMessages(id);
            setMessages(chatMessages);

            messagesService.markMessagesAsRead(id, user.uid).catch(() => {});

            unsubscribeRef.current?.();
            unsubscribeRef.current = messagesService.subscribeToMessages(id, (newMessages) => {
                setMessages(newMessages);
                messagesService.markMessagesAsRead(id, user.uid).catch(() => {});
            });
        } catch (error: any) {
            console.error('❌ Erro ao carregar chat:', error);
            setLoadError(error?.message || 'Não foi possível carregar a conversa');
        } finally {
            setLoading(false);
        }
    };

    const handleSendMessage = async () => {
        if (!newMessage.trim() || !chatId || sending) return;

        const user = auth.currentUser;
        if (!user) return;

        const text = newMessage.trim();
        setNewMessage('');

        try {
            setSending(true);
            let userProfile = await authService.getUserProfile(user.uid);
            if (!userProfile) {
                await authService.ensureUserProfile(user.uid, user.email || '', user.displayName);
                userProfile = await authService.getUserProfile(user.uid);
            }
            if (!userProfile) {
                throw new Error('Perfil não encontrado. Faça login de novo.');
            }

            await messagesService.sendMessage(
                chatId,
                user.uid,
                text,
                userProfile.username,
                userProfile.photoURL
            );
        } catch (error: any) {
            console.error('Erro ao enviar mensagem:', error);
            setNewMessage(text);
            Alert.alert('Mensagem', error?.message || 'Não foi possível enviar');
        } finally {
            setSending(false);
        }
    };

    const formatTime = (timestamp: number): string => {
        const date = new Date(timestamp);
        return `${date.getHours()}:${date.getMinutes().toString().padStart(2, '0')}`;
    };

    const renderMessage = (message: Message) => {
        const user = auth.currentUser;
        const isMe = message.senderId === user?.uid;

        return (
            <View
                key={message.id}
                style={[
                    styles.messageContainer,
                    isMe ? styles.messageContainerMe : styles.messageContainerOther,
                ]}
            >
                <View
                    style={[
                        styles.messageBubble,
                        isMe ? styles.messageBubbleMe : styles.messageBubbleOther,
                    ]}
                >
                    <Text
                        style={[
                            styles.messageText,
                            isMe ? styles.messageTextMe : styles.messageTextOther,
                        ]}
                    >
                        {message.text}
                    </Text>
                    <Text
                        style={[
                            styles.messageTime,
                            isMe ? styles.messageTimeMe : styles.messageTimeOther,
                        ]}
                    >
                        {formatTime(message.createdAt)}
                    </Text>
                </View>
            </View>
        );
    };

    if (loading) {
        return (
            <View style={styles.container}>
                <View style={styles.centerState}>
                    <ActivityIndicator size="large" color="#C0F93C" />
                </View>
            </View>
        );
    }

    if (!chatId || !otherUser || loadError) {
        return (
            <View style={styles.container}>
                <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
                    <TouchableOpacity onPress={goBack} style={styles.backButton}>
                        <MaterialIcons name="arrow-back" size={22} color="#FFFFFF" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Chat</Text>
                </View>
                <View style={styles.centerState}>
                    <MaterialIcons name="chat-bubble-outline" size={40} color="rgba(255,255,255,0.35)" />
                    <Text style={styles.centerStateText}>
                        {loadError || 'Nenhuma conversa selecionada'}
                    </Text>
                    <TouchableOpacity style={styles.retryBtn} onPress={loadChat}>
                        <Text style={styles.retryBtnText}>Tentar de novo</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={goBack}>
                        <Text style={[styles.centerStateText, { color: '#C0F93C' }]}>Voltar</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
                style={styles.keyboardView}
            >
                <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
                    <TouchableOpacity onPress={goBack} style={styles.backButton}>
                        <MaterialIcons name="arrow-back" size={22} color="#FFFFFF" />
                    </TouchableOpacity>
                    <View style={styles.headerInfo}>
                        {otherUser.photoURL ? (
                            <Image source={{ uri: otherUser.photoURL }} style={styles.headerAvatar} />
                        ) : (
                            <View style={styles.headerAvatarPlaceholder}>
                                <Text style={{ color: '#C0F93C', fontWeight: '800', fontSize: 16 }}>
                                    {(otherUser.username || 'U')[0].toUpperCase()}
                                </Text>
                            </View>
                        )}
                        <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.headerUsername} numberOfLines={1}>
                                @{otherUser.username}
                            </Text>
                            <Text style={styles.headerStatus}>conversa</Text>
                        </View>
                    </View>
                </View>

                <ScrollView
                    ref={scrollViewRef}
                    style={styles.messagesList}
                    contentContainerStyle={styles.messagesContent}
                    keyboardShouldPersistTaps="handled"
                >
                    {messages.length === 0 ? (
                        <View style={styles.emptyWrap}>
                            <MaterialIcons name="forum" size={36} color="rgba(192,249,60,0.45)" />
                            <Text style={styles.emptyTitle}>Comece a conversa</Text>
                            <Text style={styles.emptyText}>
                                Mande a primeira mensagem para @{otherUser.username}
                            </Text>
                        </View>
                    ) : (
                        messages.map(renderMessage)
                    )}
                </ScrollView>

                <View style={[styles.inputContainer, { paddingBottom: safe.paddingBottom }]}>
                    <View style={styles.inputWrapper}>
                        <TextInput
                            style={styles.input}
                            placeholder="Mensagem..."
                            placeholderTextColor="rgba(255,255,255,0.35)"
                            value={newMessage}
                            onChangeText={setNewMessage}
                            multiline
                            maxLength={500}
                            editable={!sending}
                        />
                    </View>
                    <TouchableOpacity
                        style={[
                            styles.sendButton,
                            (!newMessage.trim() || sending) && styles.sendButtonDisabled,
                        ]}
                        onPress={handleSendMessage}
                        disabled={!newMessage.trim() || sending}
                        accessibilityLabel="Enviar mensagem"
                    >
                        {sending ? (
                            <ActivityIndicator size="small" color="#111111" />
                        ) : (
                            <MaterialIcons name="send" size={22} color="#111111" />
                        )}
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        </View>
    );
};
