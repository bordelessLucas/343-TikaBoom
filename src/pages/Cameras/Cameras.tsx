import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { TopBar, type TopBarTab } from '../../components/TopBar/TopBar';
import { NativeDailyCall } from '../../components/LiveRoom/NativeDailyCall';
import { useNavigation } from '../../routes/NavigationContext';
import { auth } from '../../lib/supabase';
import {
  createPrivateCameraRoom,
  createDailyMeetingToken,
  isDailyConfigured,
} from '../../services/dailyService';
import {
  securityCamerasService,
  type SecurityCamera,
  type SecurityCameraType,
} from '../../services/securityCamerasService';
import { styles } from './Cameras.styles';

function statusLabel(status: SecurityCamera['status']) {
  if (status === 'live') return 'Ao vivo';
  if (status === 'offline') return 'Offline';
  return 'Parada';
}

function statusColor(status: SecurityCamera['status']) {
  if (status === 'live') return '#C0F93C';
  if (status === 'offline') return '#ff8a80';
  return 'rgba(255,255,255,0.35)';
}

function IpPlayer({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  useEffect(() => {
    try {
      player.play();
    } catch {
      // ignore
    }
  }, [player, url]);
  return <VideoView player={player} style={styles.viewerFill} contentFit="contain" nativeControls />;
}

export const Cameras = () => {
  const { currentScreen, navigate } = useNavigation();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<TopBarTab>('cameras');
  const [cameras, setCameras] = useState<SecurityCamera[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [addType, setAddType] = useState<SecurityCameraType>('phone');
  const [name, setName] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [hlsUrl, setHlsUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [selected, setSelected] = useState<SecurityCamera | null>(null);
  const [roomUrl, setRoomUrl] = useState('');
  const [roomToken, setRoomToken] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [bootBusy, setBootBusy] = useState(false);
  const [viewerError, setViewerError] = useState('');

  const topPad = Math.max(insets.top, 8) + 56;
  const bottomPad = Math.max(insets.bottom, 8) + 88;

  const reload = useCallback(async () => {
    try {
      setLoading(true);
      const list = await securityCamerasService.listMine();
      setCameras(list);
    } catch (e: any) {
      console.warn('cameras list:', e?.message);
      setCameras([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentScreen === 'Cameras') {
      setActiveTab('cameras');
      reload();
    }
  }, [currentScreen, reload]);

  const handleTabChange = (tab: TopBarTab) => {
    setActiveTab(tab);
    if (tab === 'forYou') navigate('Home');
    else if (tab === 'lives') navigate('Live');
    else navigate('Cameras');
  };

  const openAdd = (type: SecurityCameraType = 'phone') => {
    setAddType(type);
    setName('');
    setStreamUrl('');
    setHlsUrl('');
    setUsername('');
    setPassword('');
    setFormError('');
    setAddOpen(true);
  };

  const saveCamera = async () => {
    setFormError('');
    setSaving(true);
    try {
      if (addType === 'phone') {
        await securityCamerasService.createPhone(name || 'Câmera celular');
      } else {
        await securityCamerasService.createIp({
          name: name || 'Câmera IP',
          streamUrl,
          hlsUrl: hlsUrl || undefined,
          username: username || undefined,
          password: password || undefined,
        });
      }
      setAddOpen(false);
      await reload();
    } catch (e: any) {
      setFormError(e?.message || 'Não foi possível salvar a câmera.');
    } finally {
      setSaving(false);
    }
  };

  const closeViewer = () => {
    setSelected(null);
    setRoomUrl('');
    setRoomToken(null);
    setPublishing(false);
    setViewerError('');
    setBootBusy(false);
  };

  const openViewer = async (cam: SecurityCamera) => {
    setSelected(cam);
    setViewerError('');
    setPublishing(false);
    setRoomUrl('');
    setRoomToken(null);

    if (cam.type === 'phone' && cam.dailyRoomUrl && cam.dailyRoomName && cam.status === 'live') {
      setBootBusy(true);
      try {
        if (!isDailyConfigured()) throw new Error('Daily não configurado.');
        const token = await createDailyMeetingToken({
          roomName: cam.dailyRoomName,
          userName: auth.currentUser?.displayName || 'Viewer',
          isOwner: false,
          enablePrejoinUi: false,
        });
        setRoomUrl(cam.dailyRoomUrl);
        setRoomToken(token);
      } catch (e: any) {
        setViewerError(e?.message || 'Não foi possível abrir a câmera.');
      } finally {
        setBootBusy(false);
      }
    }
  };

  const startPhoneBroadcast = async () => {
    if (!selected || selected.type !== 'phone') return;
    setBootBusy(true);
    setViewerError('');
    try {
      if (!isDailyConfigured()) {
        throw new Error('Daily não configurado. Adicione EXPO_PUBLIC_DAILY_API_KEY.');
      }
      const uid = auth.currentUser?.uid || 'user';
      const roomName = `cam-${uid.slice(0, 8)}-${selected.id.replace(/-/g, '').slice(0, 10)}`;
      const room = await createPrivateCameraRoom(roomName);
      const token = await createDailyMeetingToken({
        roomName: room.name,
        userName: auth.currentUser?.displayName || 'Câmera',
        isOwner: true,
        enablePrejoinUi: false,
      });
      await securityCamerasService.update(selected.id, {
        status: 'live',
        dailyRoomName: room.name,
        dailyRoomUrl: room.url,
      });
      setRoomUrl(room.url);
      setRoomToken(token);
      setPublishing(true);
      setSelected({
        ...selected,
        status: 'live',
        dailyRoomName: room.name,
        dailyRoomUrl: room.url,
      });
      await reload();
    } catch (e: any) {
      setViewerError(e?.message || 'Falha ao iniciar transmissão.');
    } finally {
      setBootBusy(false);
    }
  };

  const stopPhoneBroadcast = async () => {
    if (!selected) return;
    try {
      await securityCamerasService.update(selected.id, {
        status: 'idle',
      });
      setPublishing(false);
      setRoomUrl('');
      setRoomToken(null);
      setSelected({ ...selected, status: 'idle' });
      await reload();
    } catch (e: any) {
      setViewerError(e?.message || 'Não foi possível parar.');
    }
  };

  const removeCamera = (cam: SecurityCamera) => {
    Alert.alert('Remover câmera', `Remover "${cam.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          try {
            await securityCamerasService.remove(cam.id);
            if (selected?.id === cam.id) closeViewer();
            await reload();
          } catch (e: any) {
            Alert.alert('Erro', e?.message || 'Não foi possível remover.');
          }
        },
      },
    ]);
  };

  const playUrl = useMemo(
    () => (selected ? securityCamerasService.playableUrl(selected) : null),
    [selected]
  );

  return (
    <View style={styles.root}>
      <TopBar activeTab={activeTab} onTabChange={handleTabChange} />

      <ScrollView
        style={styles.content}
        contentContainerStyle={{ paddingTop: topPad, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.intro}>
          Suas câmeras privadas — só você vê. Celular via Daily ou câmera IP (HLS / RTSP).
        </Text>

        {loading ? (
          <View style={styles.loadingCenter}>
            <ActivityIndicator color="#C0F93C" />
          </View>
        ) : cameras.length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="videocam" size={48} color="rgba(255,255,255,0.3)" />
            <Text style={styles.emptyTitle}>Nenhuma câmera ainda</Text>
            <Text style={styles.emptyHint}>
              Adicione o celular como câmera de segurança ou cole a URL de uma câmera IP.
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {cameras.map((cam) => (
              <TouchableOpacity
                key={cam.id}
                style={styles.card}
                activeOpacity={0.88}
                onPress={() => openViewer(cam)}
                onLongPress={() => removeCamera(cam)}
              >
                <View style={styles.cardPreview}>
                  <MaterialIcons
                    name={cam.type === 'phone' ? 'smartphone' : 'videocam'}
                    size={36}
                    color={cam.status === 'live' ? '#C0F93C' : 'rgba(255,255,255,0.35)'}
                  />
                </View>
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {cam.name}
                  </Text>
                  <Text style={styles.cardMeta}>
                    {cam.type === 'phone' ? 'Celular' : cam.streamKind?.toUpperCase() || 'IP'}
                  </Text>
                  <View style={styles.statusRow}>
                    <View style={[styles.statusDot, { backgroundColor: statusColor(cam.status) }]} />
                    <Text style={styles.statusText}>{statusLabel(cam.status)}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      <TouchableOpacity
        style={[styles.fab, { bottom: bottomPad - 12 }]}
        onPress={() => openAdd('phone')}
        activeOpacity={0.9}
      >
        <Ionicons name="add" size={22} color="#111" />
        <Text style={styles.fabText}>Adicionar</Text>
      </TouchableOpacity>

      {/* Cadastro */}
      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <KeyboardAvoidingView
          style={styles.sheetOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setAddOpen(false)} />
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 18) + 10 }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Nova câmera</Text>

            <View style={styles.typeRow}>
              <TouchableOpacity
                style={[styles.typeChip, addType === 'phone' && styles.typeChipActive]}
                onPress={() => setAddType('phone')}
              >
                <Text style={[styles.typeChipText, addType === 'phone' && styles.typeChipTextActive]}>
                  Celular
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeChip, addType === 'ip' && styles.typeChipActive]}
                onPress={() => setAddType('ip')}
              >
                <Text style={[styles.typeChipText, addType === 'ip' && styles.typeChipTextActive]}>
                  Câmera IP
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Nome</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder={addType === 'phone' ? 'Ex.: Sala' : 'Ex.: Portão'}
              placeholderTextColor="rgba(255,255,255,0.35)"
              editable={!saving}
            />

            {addType === 'ip' ? (
              <>
                <Text style={styles.label}>URL do stream (RTSP / HLS / HTTP)</Text>
                <TextInput
                  style={styles.input}
                  value={streamUrl}
                  onChangeText={setStreamUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="rtsp://… ou https://…/stream.m3u8"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  editable={!saving}
                />
                <Text style={styles.label}>URL HLS (opcional, se a principal for RTSP)</Text>
                <TextInput
                  style={styles.input}
                  value={hlsUrl}
                  onChangeText={setHlsUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="https://seu-nvr/cam.m3u8"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  editable={!saving}
                />
                <Text style={styles.hint}>
                  RTSP puro precisa de conversão HLS (NVR, MediaMTX ou go2rtc). Com HLS, o app toca na hora.
                </Text>
                <Text style={styles.label}>Usuário (opcional)</Text>
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  editable={!saving}
                />
                <Text style={styles.label}>Senha (opcional)</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  editable={!saving}
                />
              </>
            ) : (
              <Text style={styles.hint}>
                Depois de criar, abra a câmera e toque em Iniciar transmissão neste celular. Em outro aparelho
                com a mesma conta, você assiste ao vivo.
              </Text>
            )}

            {!!formError && <Text style={styles.error}>{formError}</Text>}

            <View style={styles.sheetActions}>
              <TouchableOpacity style={styles.btnGhost} onPress={() => setAddOpen(false)} disabled={saving}>
                <Text style={styles.btnGhostText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnPrimary} onPress={saveCamera} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color="#111" />
                ) : (
                  <Text style={styles.btnPrimaryText}>Salvar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Viewer */}
      <Modal visible={!!selected} animationType="slide" onRequestClose={closeViewer}>
        <View style={styles.viewerRoot}>
          {selected?.type === 'phone' ? (
            roomUrl ? (
              <NativeDailyCall
                roomUrl={roomUrl}
                token={roomToken}
                userName={auth.currentUser?.displayName || 'Cam'}
                publish={publishing}
                style={styles.viewerFill}
                onError={(m) => setViewerError(m)}
              />
            ) : (
              <View style={styles.waitBox}>
                <MaterialIcons name="videocam-off" size={48} color="rgba(255,255,255,0.35)" />
                <Text style={styles.waitTitle}>
                  {selected.status === 'live' ? 'Conectando…' : 'Câmera parada'}
                </Text>
                <Text style={styles.waitHint}>
                  Inicie a transmissão neste aparelho para publicar o vídeo. Em outro aparelho logado na mesma
                  conta, abra esta câmera para assistir.
                </Text>
              </View>
            )
          ) : playUrl ? (
            <IpPlayer url={playUrl} />
          ) : (
            <View style={styles.waitBox}>
              <MaterialIcons name="settings-input-antenna" size={48} color="rgba(255,255,255,0.35)" />
              <Text style={styles.waitTitle}>RTSP sem HLS</Text>
              <Text style={styles.waitHint}>
                Esta câmera está em RTSP. Adicione uma URL HLS (NVR / MediaMTX / go2rtc) no cadastro para
                reproduzir no app nesta versão.
              </Text>
            </View>
          )}

          {(bootBusy || !!viewerError) && (
            <View style={[styles.waitBox, { backgroundColor: 'rgba(0,0,0,0.55)' }]} pointerEvents="none">
              {bootBusy ? <ActivityIndicator color="#C0F93C" size="large" /> : null}
              {!!viewerError && <Text style={styles.waitHint}>{viewerError}</Text>}
            </View>
          )}

          <View style={[styles.viewerTop, { paddingTop: Math.max(insets.top, 10) + 4 }]}>
            <TouchableOpacity style={styles.viewerBtn} onPress={closeViewer}>
              <Ionicons name="close" size={22} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.viewerTitle} numberOfLines={1}>
              {selected?.name}
            </Text>
            <TouchableOpacity
              style={styles.viewerBtn}
              onPress={() => selected && removeCamera(selected)}
            >
              <Ionicons name="trash-outline" size={20} color="#fff" />
            </TouchableOpacity>
          </View>

          {selected?.type === 'phone' ? (
            <View style={[styles.viewerBottom, { bottom: Math.max(insets.bottom, 12) + 12 }]}>
              {publishing ? (
                <TouchableOpacity
                  style={[styles.viewerAction, styles.viewerActionDanger]}
                  onPress={stopPhoneBroadcast}
                  activeOpacity={0.88}
                >
                  <Ionicons name="stop" size={18} color="#fff" />
                  <Text style={[styles.viewerActionText, styles.viewerActionTextLight]}>
                    Parar transmissão
                  </Text>
                </TouchableOpacity>
              ) : selected.status === 'live' ? (
                <TouchableOpacity
                  style={styles.viewerAction}
                  onPress={startPhoneBroadcast}
                  activeOpacity={0.88}
                  disabled={bootBusy}
                >
                  <Ionicons name="videocam" size={18} color="#111" />
                  <Text style={styles.viewerActionText}>Publicar neste aparelho</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.viewerAction}
                  onPress={startPhoneBroadcast}
                  activeOpacity={0.88}
                  disabled={bootBusy}
                >
                  <Ionicons name="radio-button-on" size={18} color="#111" />
                  <Text style={styles.viewerActionText}>Iniciar transmissão</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
};
