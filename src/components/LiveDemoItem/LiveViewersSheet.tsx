import React from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type LiveViewer = {
  uid: string;
  displayName: string;
  username: string;
  photoURL?: string | null;
};

type Props = {
  visible: boolean;
  viewers: LiveViewer[];
  viewerCount: number;
  onClose: () => void;
  onOpenProfile: (viewer: LiveViewer) => void;
};

export function LiveViewersSheet({
  visible,
  viewers,
  viewerCount,
  onClose,
  onOpenProfile,
}: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.root}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 14) + 8 }]}>
          <View style={s.handle} />
          <View style={s.header}>
            <View>
              <Text style={s.title}>Na live agora</Text>
              <Text style={s.sub}>
                {viewerCount.toLocaleString('pt-BR')} na sala
                  {viewers.length ? ` · ${viewers.length} visíveis` : ''}
              </Text>
            </View>
            <TouchableOpacity style={s.close} onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={18} color="#fff" />
            </TouchableOpacity>
          </View>

          <FlatList
            data={viewers}
            keyExtractor={(item) => item.uid}
            style={{ maxHeight: 420 }}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={s.empty}>
                <Ionicons name="people-outline" size={28} color="rgba(255,255,255,0.35)" />
                <Text style={s.emptyText}>Ninguém listado no momento</Text>
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={s.row}
                activeOpacity={0.85}
                onPress={() => {
                  onOpenProfile(item);
                  onClose();
                }}
              >
                {item.photoURL ? (
                  <Image source={{ uri: item.photoURL }} style={s.avatar} />
                ) : (
                  <View style={[s.avatar, s.avatarFallback]}>
                    <Text style={s.avatarLetter}>
                      {(item.displayName || item.username || '?')[0].toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={s.name} numberOfLines={1}>
                    {item.displayName || item.username}
                  </Text>
                  <Text style={s.handle} numberOfLines={1}>
                    @{item.username.replace(/^@/, '')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.35)" />
              </TouchableOpacity>
            )}
          />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    backgroundColor: 'rgba(16,16,24,0.98)',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 10,
  },
  title: { color: '#fff', fontWeight: '800', fontSize: 17 },
  sub: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 2 },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: {
    backgroundColor: '#C0F93C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { color: '#111', fontWeight: '900', fontSize: 16 },
  name: { color: '#fff', fontWeight: '700', fontSize: 14 },
  handle: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 1 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 36 },
  emptyText: { color: 'rgba(255,255,255,0.45)', fontSize: 13 },
});
