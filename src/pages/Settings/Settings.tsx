import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Switch, TextInput, Modal } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '../../routes/NavigationContext';
import { auth, supabase } from '../../lib/supabase';
import { authService } from '../../services/authService';
import { realGiftService } from '../../services/realGiftService';
import { adminService } from '../../services/adminService';
import { useAppDialog } from '../../components/AppDialog/AppDialog';
import { useToast } from '../../components/ActionToast/ActionToast';
import { pushNotificationsService } from '../../services/pushNotificationsService';
import { notificationsService } from '../../services/notificationsService';
import { styles } from './Settings.styles';
import { useSafePad } from '../../hooks/useSafePad';
import { LegalConsent } from '../LegalConsent/LegalConsent';
import { LEGAL_VERSION } from '../../legal/legalDocuments';
import { profilePrivateService } from '../../services/profilePrivateService';
import {
  formatBirthDate,
  formatCpf,
  formatPhone,
  isMinAge,
  isValidCpf,
  isValidPhone,
  onlyDigits,
  parseBirthDateBr,
} from '../../lib/brPayments';

const PREFS_KEY = '@tikaboom_notification_prefs';

type Prefs = {
  notificationsEnabled: boolean;
  pushNotifications: boolean;
  emailNotifications: boolean;
  commentsNotifications: boolean;
  likesNotifications: boolean;
  messagesNotifications: boolean;
};

const defaultPrefs: Prefs = {
  notificationsEnabled: true,
  pushNotifications: true,
  emailNotifications: false,
  commentsNotifications: true,
  likesNotifications: true,
  messagesNotifications: true,
};

export const Settings = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad();
  const { dialog, showDialog } = useAppDialog();
  const toast = useToast();
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [isPrivate, setIsPrivate] = useState(false);
  const [passwordModal, setPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [legalModal, setLegalModal] = useState<null | 'terms' | 'lgpd'>(null);
  const [privateModal, setPrivateModal] = useState(false);
  const [privPhone, setPrivPhone] = useState('');
  const [privCpf, setPrivCpf] = useState('');
  const [privBirth, setPrivBirth] = useState('');
  const [privError, setPrivError] = useState('');
  const [privSaving, setPrivSaving] = useState(false);

  useEffect(() => {
    adminService.isAdmin(true).then(setIsAdmin);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(PREFS_KEY);
        if (raw) setPrefs({ ...defaultPrefs, ...JSON.parse(raw) });
      } catch {
        // ignore
      }
      const uid = auth.currentUser?.uid;
      if (uid) {
        const profile = await authService.getUserProfile(uid);
        if (profile) setIsPrivate(!!profile.isPrivate);
      }
    })();
  }, []);

  const updatePref = async <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    const next = { ...prefs, [key]: value };
    if (key === 'notificationsEnabled' && value === false) {
      next.pushNotifications = false;
    }
    setPrefs(next);
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next));
  };

  const handleTestPush = async () => {
    if (!prefs.notificationsEnabled || !prefs.pushNotifications) {
      toast.show('Ative as notificações e o Push para testar o aviso.', 'error');
      return;
    }
    try {
      const registration = await pushNotificationsService.registerCurrentDevice();
      if (!registration.token) {
        toast.show(registration.reason || 'Não foi possível registrar este aparelho.', 'error');
        return;
      }
      const user = auth.currentUser;
      if (!user) return;
      const profile = await authService.getUserProfile(user.uid);
      const notificationId = await notificationsService.createNotification({
        userId: user.uid,
        type: 'message',
        actorId: user.uid,
        actorUsername: profile?.username || 'TikaBoom',
        actorPhotoURL: profile?.photoURL,
        messageText: 'Esta é uma mensagem de teste do push externo.',
        read: false,
      }, { sendPush: false });
      await notificationsService.deliverPush(notificationId);
      toast.show('Push de teste enviado. Bloqueie o celular ou deixe o app em segundo plano para conferir.', 'ok');
    } catch (error: any) {
      toast.show(error?.message || 'Não foi possível enviar o push de teste.', 'error');
    }
  };

  const handleLogout = () => {
    showDialog({
      icon: 'logout',
      title: 'Sair da Conta',
      message: 'Tem certeza que deseja sair?',
      buttons: [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: () => {
            setTimeout(async () => {
              try {
                await authService.logout();
                await AsyncStorage.multiRemove([
                  'currentChatId',
                  'currentChatOtherUser',
                  'savedEmail',
                  'savedPassword',
                  'rememberMe',
                  'viewingUserId',
                  'viewingPostId',
                ]);
                navigate('Login');
                toast.show('Você saiu da conta', 'info');
              } catch (error: any) {
                toast.show(error?.message || 'Não foi possível sair', 'error');
              }
            }, 280);
          },
        },
      ],
    });
  };

  const handleTogglePrivate = async (value: boolean) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setIsPrivate(value);
    try {
      await authService.updateUserProfile(uid, { isPrivate: value });
      toast.show(value ? 'Conta agora é privada' : 'Conta agora é pública', 'ok');
    } catch (e: any) {
      setIsPrivate(!value);
      toast.show(e?.message || 'Não foi possível atualizar a privacidade', 'error');
    }
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 6) {
      toast.show('Use pelo menos 6 caracteres na senha', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.show('As senhas não coincidem', 'error');
      return;
    }
    try {
      setSavingPassword(true);
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPasswordModal(false);
      setNewPassword('');
      setConfirmPassword('');
      toast.show('Senha atualizada', 'ok');
    } catch (e: any) {
      toast.show(e?.message || 'Não foi possível alterar a senha', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleClearCache = () => {
    showDialog({
      icon: 'storage',
      title: 'Limpar Cache',
      message: 'Isso remove mídias locais e dados temporários do app.',
      buttons: [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar',
          onPress: () => {
            setTimeout(async () => {
              await AsyncStorage.multiRemove([
                '@tikaboom_captured_media',
                '@tikaboom_posts',
                'viewingPostId',
                'openComments',
                'shouldOpenComments',
                '@tikaboom_active_live_room',
                '@tikaboom_active_daily_room',
              ]);
              toast.show('Cache limpo', 'ok');
            }, 280);
          },
        },
      ],
    });
  };

  const confirmDeleteAccount = async () => {
    if (deletingAccount) return;
    setDeletingAccount(true);
    try {
      await authService.deleteAccount();
      await AsyncStorage.clear();
      navigate('Login');
      toast.show('Conta encerrada neste dispositivo', 'ok');
    } catch (e: any) {
      toast.show(e?.message || 'Não foi possível excluir a conta', 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleDeleteAccount = () => {
    if (deletingAccount) return;
    showDialog({
      icon: 'delete-forever',
      title: 'Excluir Conta',
      message:
        'Seu perfil será anonimizado e você sairá do app. Esta ação não pode ser desfeita facilmente.',
      buttons: [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: deletingAccount ? 'Excluindo…' : 'Excluir',
          style: 'destructive',
          onPress: () => {
            setTimeout(() => {
              void confirmDeleteAccount();
            }, 280);
          },
        },
      ],
    });
  };

  const openEditProfile = async () => {
    await AsyncStorage.setItem('@tikaboom_open_profile_edit', '1');
    navigate('MyProfile');
  };

  const openPrivateData = async () => {
    setPrivError('');
    try {
      const p = await profilePrivateService.getMine();
      setPrivPhone(p?.phone ? formatPhone(p.phone) : '');
      setPrivCpf(p?.cpf ? formatCpf(p.cpf) : '');
      if (p?.birthDate) {
        const [y, m, d] = p.birthDate.split('-');
        setPrivBirth(y && m && d ? `${d}/${m}/${y}` : '');
      } else setPrivBirth('');
    } catch {
      setPrivPhone('');
      setPrivCpf('');
      setPrivBirth('');
    }
    setPrivateModal(true);
  };

  const savePrivateData = async () => {
    setPrivError('');
    setPrivSaving(true);
    try {
      if (!isValidPhone(privPhone)) throw new Error('Celular inválido.');
      const birthIso = parseBirthDateBr(privBirth);
      if (!birthIso) throw new Error('Data de nascimento inválida.');
      if (!isMinAge(birthIso, 13)) throw new Error('Idade mínima: 13 anos.');
      const cpfDigits = onlyDigits(privCpf);
      if (cpfDigits && !isValidCpf(privCpf)) throw new Error('CPF inválido.');
      await profilePrivateService.upsertMine({
        phoneDigits: onlyDigits(privPhone),
        birthDateIso: birthIso,
        cpfDigits: cpfDigits.length === 11 ? cpfDigits : null,
      });
      setPrivateModal(false);
      toast.show('Dados pessoais atualizados', 'ok');
    } catch (e: any) {
      setPrivError(e?.message || 'Não foi possível salvar.');
    } finally {
      setPrivSaving(false);
    }
  };

  const SettingSection = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <View style={styles.section}>
      {!!title && <Text style={styles.sectionTitle}>{title}</Text>}
      {children}
    </View>
  );

  const SettingItem = ({
    icon,
    title,
    subtitle,
    onPress,
    rightComponent,
    showArrow = true,
  }: {
    icon: string;
    title: string;
    subtitle?: string;
    onPress?: () => void;
    rightComponent?: React.ReactNode;
    showArrow?: boolean;
  }) => (
    <TouchableOpacity style={styles.settingItem} onPress={onPress} disabled={!onPress}>
      <View style={styles.settingItemLeft}>
        <View style={styles.iconContainer}>
          <MaterialIcons name={icon as any} size={24} color="#FFFFFF" />
        </View>
        <View style={styles.settingItemText}>
          <Text style={styles.settingItemTitle}>{title}</Text>
          {subtitle && <Text style={styles.settingItemSubtitle}>{subtitle}</Text>}
        </View>
      </View>
      {rightComponent ||
        (showArrow && onPress && <MaterialIcons name="chevron-right" size={24} color="#999" />)}
    </TouchableOpacity>
  );

  const SwitchItem = ({
    icon,
    title,
    subtitle,
    value,
    onValueChange,
  }: {
    icon: string;
    title: string;
    subtitle?: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
  }) => (
    <View style={styles.settingItem}>
      <View style={styles.settingItemLeft}>
        <View style={styles.iconContainer}>
          <MaterialIcons name={icon as any} size={24} color="#FFFFFF" />
        </View>
        <View style={styles.settingItemText}>
          <Text style={styles.settingItemTitle}>{title}</Text>
          {subtitle && <Text style={styles.settingItemSubtitle}>{subtitle}</Text>}
        </View>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: '#3e3e3e', true: '#6F0175' }}
        thumbColor={value ? '#FFFFFF' : '#f4f3f4'}
      />
    </View>
  );

  return (
    <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={styles.container}>
      <View style={[styles.header, { paddingTop: safe.paddingTop }]}>
        <TouchableOpacity onPress={() => navigate('MyProfile')} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Configurações</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <SettingSection title="Notificações">
          <SwitchItem
            icon="notifications"
            title="Notificações"
            subtitle="Ativar preferências de notificação"
            value={prefs.notificationsEnabled}
            onValueChange={(v) => updatePref('notificationsEnabled', v)}
          />
          {prefs.notificationsEnabled && (
            <>
              <SwitchItem
                icon="notifications-active"
                title="Notificações Push"
                subtitle="Receber no dispositivo"
                value={prefs.pushNotifications}
                onValueChange={(v) => updatePref('pushNotifications', v)}
              />
              <SwitchItem
                icon="email"
                title="Notificações por Email"
                value={prefs.emailNotifications}
                onValueChange={(v) => updatePref('emailNotifications', v)}
              />
              <SwitchItem
                icon="comment"
                title="Comentários"
                value={prefs.commentsNotifications}
                onValueChange={(v) => updatePref('commentsNotifications', v)}
              />
              <SwitchItem
                icon="favorite"
                title="Curtidas"
                value={prefs.likesNotifications}
                onValueChange={(v) => updatePref('likesNotifications', v)}
              />
              <SwitchItem
                icon="message"
                title="Mensagens"
                value={prefs.messagesNotifications}
                onValueChange={(v) => updatePref('messagesNotifications', v)}
              />
            </>
          )}
          <SettingItem
            icon="notifications-active"
            title="Testar push externo"
            subtitle="Envia uma notificação real para este aparelho"
            onPress={handleTestPush}
          />
        </SettingSection>

        <SettingSection title="Privacidade">
          <SwitchItem
            icon="lock"
            title="Conta privada"
            subtitle="Apenas quem você aprovar vê seus posts"
            value={isPrivate}
            onValueChange={handleTogglePrivate}
          />
          <SettingItem
            icon="badge"
            title="Dados pessoais"
            subtitle="Telefone, CPF e nascimento (só você vê)"
            onPress={openPrivateData}
          />
        </SettingSection>

        <SettingSection title="Presente Real">
          <SettingItem
            icon="card-giftcard"
            title="Medidas + Endereço"
            subtitle="Cadastro para receber presentes na live"
            onPress={() => navigate('GiftProfile')}
          />
          <SettingItem
            icon="redeem"
            title="Galeria de Presentes Reais"
            subtitle="Camisa, calça, tênis e mais — envie para amigos"
            onPress={async () => {
              await realGiftService.setEntry({ backTo: 'Settings' });
              navigate('RealGifts');
            }}
          />
        </SettingSection>

        {isAdmin && (
          <SettingSection title="Administração">
            <SettingItem
              icon="admin-panel-settings"
              title="Painel do Admin"
              subtitle="Presentes reais e músicas — vale para todos os usuários"
              onPress={() => navigate('Admin')}
            />
          </SettingSection>
        )}

        <SettingSection title="Conta">
          <SettingItem
            icon="person"
            title="Editar Perfil"
            subtitle="Nome, username, bio e foto"
            onPress={openEditProfile}
          />
          <SettingItem
            icon="security"
            title="Alterar senha"
            subtitle="Definir uma nova senha"
            onPress={() => setPasswordModal(true)}
          />
          <SettingItem
            icon="email"
            title="Email da conta"
            subtitle={auth.currentUser?.email || '—'}
            showArrow={false}
          />
        </SettingSection>

        <SettingSection title="Conteúdo">
          <SettingItem icon="storage" title="Limpar Cache" subtitle="Mídias e dados temporários" onPress={handleClearCache} />
        </SettingSection>

        <SettingSection title="Legal">
          <SettingItem
            icon="description"
            title="Termos de Uso"
            subtitle={`Versão ${LEGAL_VERSION}`}
            onPress={() => setLegalModal('terms')}
          />
          <SettingItem
            icon="privacy-tip"
            title="Privacidade (LGPD)"
            subtitle="Aviso de privacidade e direitos"
            onPress={() => setLegalModal('lgpd')}
          />
        </SettingSection>

        <SettingSection title="Sobre">
          <SettingItem
            icon="info"
            title="Sobre o TikaBoom"
            onPress={() =>
              showDialog({
                icon: 'info',
                title: 'Sobre o TikaBoom',
                message: 'Versão 1.0.0\nPlataforma de vídeos curtos.',
                buttons: [{ text: 'OK' }],
              })
            }
          />
          <SettingItem
            icon="help"
            title="Ajuda e Suporte"
            onPress={() =>
              showDialog({
                icon: 'help-outline',
                title: 'Ajuda e Suporte',
                message: 'suporte@tikaboom.com',
                buttons: [{ text: 'OK' }],
              })
            }
          />
        </SettingSection>

        {legalModal ? (
          <Modal visible animationType="slide" onRequestClose={() => setLegalModal(null)}>
            <LegalConsent
              mode="read"
              initialTab={legalModal}
              onClose={() => setLegalModal(null)}
            />
          </Modal>
        ) : null}

        <Modal visible={privateModal} animationType="slide" onRequestClose={() => setPrivateModal(false)}>
          <LinearGradient colors={['#28002b', '#1a1a2e', '#0a0a1a']} style={{ flex: 1, padding: 20, paddingTop: safe.paddingTop + 16 }}>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', marginBottom: 8 }}>Dados pessoais</Text>
            <Text style={{ color: 'rgba(255,255,255,0.65)', marginBottom: 16, lineHeight: 20 }}>
              Esses campos ficam no perfil privado (RLS). Não aparecem para outros usuários.
            </Text>
            <TextInput
              style={styles.passwordInput}
              placeholder="Celular (11) 91234-5678"
              placeholderTextColor="#999"
              value={privPhone}
              onChangeText={(t) => setPrivPhone(formatPhone(t))}
              keyboardType="phone-pad"
              maxLength={15}
            />
            <TextInput
              style={styles.passwordInput}
              placeholder="Nascimento DD/MM/AAAA"
              placeholderTextColor="#999"
              value={privBirth}
              onChangeText={(t) => setPrivBirth(formatBirthDate(t))}
              keyboardType="number-pad"
              maxLength={10}
            />
            <TextInput
              style={styles.passwordInput}
              placeholder="CPF 000.000.000-00"
              placeholderTextColor="#999"
              value={privCpf}
              onChangeText={(t) => setPrivCpf(formatCpf(t))}
              keyboardType="number-pad"
              maxLength={14}
            />
            {privError ? <Text style={{ color: '#FF6B6B', marginBottom: 10 }}>{privError}</Text> : null}
            <TouchableOpacity style={styles.savePasswordButton} onPress={savePrivateData} disabled={privSaving}>
              <Text style={styles.savePasswordText}>{privSaving ? 'Salvando…' : 'Salvar'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ marginTop: 14, alignItems: 'center' }} onPress={() => setPrivateModal(false)}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>Fechar</Text>
            </TouchableOpacity>
          </LinearGradient>
        </Modal>

        <SettingSection title="">
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <MaterialIcons name="logout" size={24} color="#FF6B6B" />
            <Text style={styles.logoutText}>Sair da Conta</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.deleteButton, deletingAccount && { opacity: 0.55 }]}
            onPress={handleDeleteAccount}
            disabled={deletingAccount}
          >
            <MaterialIcons name="delete-forever" size={24} color="#FF6B6B" />
            <Text style={styles.deleteText}>
              {deletingAccount ? 'Excluindo…' : 'Excluir Conta'}
            </Text>
          </TouchableOpacity>
        </SettingSection>

        <View style={styles.versionContainer}>
          <Text style={styles.versionText}>Versão 1.0.0</Text>
        </View>
      </ScrollView>

      <Modal visible={passwordModal} transparent animationType="fade" onRequestClose={() => setPasswordModal(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: '#1a1a2e', borderRadius: 16, padding: 20 }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', marginBottom: 12 }}>
              Nova senha
            </Text>
            <TextInput
              style={{
                backgroundColor: 'rgba(255,255,255,0.08)',
                color: '#fff',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                marginBottom: 10,
              }}
              placeholder="Nova senha"
              placeholderTextColor="#888"
              secureTextEntry
              value={newPassword}
              onChangeText={setNewPassword}
            />
            <TextInput
              style={{
                backgroundColor: 'rgba(255,255,255,0.08)',
                color: '#fff',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                marginBottom: 16,
              }}
              placeholder="Confirmar senha"
              placeholderTextColor="#888"
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity onPress={() => setPasswordModal(false)}>
                <Text style={{ color: '#aaa', fontWeight: '600', padding: 8 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleChangePassword} disabled={savingPassword}>
                <Text style={{ color: '#C0F93C', fontWeight: '800', padding: 8 }}>
                  {savingPassword ? 'Salvando…' : 'Salvar'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {dialog}
    </LinearGradient>
  );
};
