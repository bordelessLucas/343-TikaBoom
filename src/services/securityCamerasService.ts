import { supabase, auth } from '../lib/supabase';

export type SecurityCameraType = 'phone' | 'ip';
export type SecurityCameraStatus = 'idle' | 'live' | 'offline';
export type SecurityStreamKind = 'hls' | 'http' | 'rtsp';

export type SecurityCamera = {
  id: string;
  ownerId: string;
  name: string;
  type: SecurityCameraType;
  status: SecurityCameraStatus;
  dailyRoomName?: string;
  dailyRoomUrl?: string;
  streamUrl?: string;
  streamKind?: SecurityStreamKind;
  hlsUrl?: string;
  username?: string;
  password?: string;
  thumbUrl?: string;
  sortOrder: number;
  createdAt: number;
};

export function detectStreamKind(url: string): SecurityStreamKind {
  const u = url.trim().toLowerCase();
  if (u.startsWith('rtsp://')) return 'rtsp';
  if (u.includes('.m3u8') || u.includes('/hls') || u.includes('playlist.m3u8')) return 'hls';
  return 'http';
}

function mapRow(r: any): SecurityCamera {
  return {
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    type: r.type,
    status: r.status || 'idle',
    dailyRoomName: r.daily_room_name ?? undefined,
    dailyRoomUrl: r.daily_room_url ?? undefined,
    streamUrl: r.stream_url ?? undefined,
    streamKind: r.stream_kind ?? undefined,
    hlsUrl: r.hls_url ?? undefined,
    username: r.username ?? undefined,
    password: r.password ?? undefined,
    thumbUrl: r.thumb_url ?? undefined,
    sortOrder: r.sort_order ?? 0,
    createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
  };
}

function requireUid() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Faça login para gerenciar suas câmeras.');
  return uid;
}

export const securityCamerasService = {
  async listMine(): Promise<SecurityCamera[]> {
    const uid = requireUid();
    const { data, error } = await supabase
      .from('security_cameras')
      .select('*')
      .eq('owner_id', uid)
      .order('sort_order')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map(mapRow);
  },

  async createPhone(name: string): Promise<SecurityCamera> {
    const uid = requireUid();
    const { data: last } = await supabase
      .from('security_cameras')
      .select('sort_order')
      .eq('owner_id', uid)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data, error } = await supabase
      .from('security_cameras')
      .insert({
        owner_id: uid,
        name: name.trim() || 'Câmera celular',
        type: 'phone',
        status: 'idle',
        sort_order: ((last as any)?.sort_order ?? 0) + 1,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapRow(data);
  },

  async createIp(input: {
    name: string;
    streamUrl: string;
    hlsUrl?: string;
    username?: string;
    password?: string;
  }): Promise<SecurityCamera> {
    const uid = requireUid();
    const streamUrl = input.streamUrl.trim();
    if (!streamUrl) throw new Error('Informe a URL da câmera (RTSP, HLS ou HTTP).');
    const kind = detectStreamKind(streamUrl);

    const { data: last } = await supabase
      .from('security_cameras')
      .select('sort_order')
      .eq('owner_id', uid)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data, error } = await supabase
      .from('security_cameras')
      .insert({
        owner_id: uid,
        name: input.name.trim() || 'Câmera IP',
        type: 'ip',
        status: 'idle',
        stream_url: streamUrl,
        stream_kind: kind,
        hls_url: input.hlsUrl?.trim() || null,
        username: input.username?.trim() || null,
        password: input.password || null,
        sort_order: ((last as any)?.sort_order ?? 0) + 1,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapRow(data);
  },

  async update(
    id: string,
    patch: Partial<{
      name: string;
      status: SecurityCameraStatus;
      dailyRoomName: string | null;
      dailyRoomUrl: string | null;
      streamUrl: string | null;
      streamKind: SecurityStreamKind | null;
      hlsUrl: string | null;
      username: string | null;
      password: string | null;
    }>
  ): Promise<void> {
    requireUid();
    const row: Record<string, any> = {};
    if (patch.name !== undefined) row.name = patch.name.trim();
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.dailyRoomName !== undefined) row.daily_room_name = patch.dailyRoomName;
    if (patch.dailyRoomUrl !== undefined) row.daily_room_url = patch.dailyRoomUrl;
    if (patch.streamUrl !== undefined) row.stream_url = patch.streamUrl;
    if (patch.streamKind !== undefined) row.stream_kind = patch.streamKind;
    if (patch.hlsUrl !== undefined) row.hls_url = patch.hlsUrl;
    if (patch.username !== undefined) row.username = patch.username;
    if (patch.password !== undefined) row.password = patch.password;
    const { error } = await supabase.from('security_cameras').update(row).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async remove(id: string): Promise<void> {
    requireUid();
    const { error } = await supabase.from('security_cameras').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  /** URL efetiva para o player (HLS preferido quando RTSP). */
  playableUrl(cam: SecurityCamera): string | null {
    if (cam.type !== 'ip') return null;
    if (cam.hlsUrl) return cam.hlsUrl;
    if (cam.streamKind === 'rtsp') return null;
    return cam.streamUrl || null;
  },
};
