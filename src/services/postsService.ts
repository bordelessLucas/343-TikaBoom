import { supabase, auth, refreshAuthUser } from '../lib/supabase';
import { mapPost, mapComment } from '../lib/mappers';
import { uploadLocalFile } from '../lib/storageUpload';
import type { Post, Comment } from '../types/models';

export type { Post, Comment };

async function enrichPosts(rows: any[]): Promise<Post[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const uid = auth.currentUser?.uid;

  // Só flags do usuário atual (contagens já vêm de posts.likes / posts.saves)
  let likedIds = new Set<string>();
  let savedIds = new Set<string>();
  if (uid) {
    const [{ data: likes }, { data: saves }] = await Promise.all([
      supabase.from('post_likes').select('post_id').in('post_id', ids).eq('user_id', uid),
      supabase.from('post_saves').select('post_id').in('post_id', ids).eq('user_id', uid),
    ]);
    likedIds = new Set((likes || []).map((l) => l.post_id as string));
    savedIds = new Set((saves || []).map((s) => s.post_id as string));
  }

  return rows.map((row) =>
    mapPost(row, likedIds.has(row.id) && uid ? [uid] : [], savedIds.has(row.id) && uid ? [uid] : [])
  );
}

export const postsService = {
  async createPost(
    postData: Omit<
      Post,
      | 'id'
      | 'createdAt'
      | 'updatedAt'
      | 'likes'
      | 'comments'
      | 'shares'
      | 'views'
      | 'saves'
      | 'likedBy'
      | 'savedBy'
    >
  ): Promise<string> {
    const { data, error } = await supabase
      .from('posts')
      .insert({
        author_id: postData.authorId,
        author_username: postData.authorUsername,
        author_display_name: postData.authorDisplayName,
        author_photo_url: postData.authorPhotoURL || null,
        media_type: postData.mediaType,
        media_url: postData.mediaURL,
        thumbnail_url: postData.thumbnailURL || null,
        title: postData.title,
        description: postData.description,
        hashtags: postData.hashtags || [],
        is_private: postData.isPrivate,
        // Só envia colunas de som quando houver (evita erro se a migration ainda não rodou)
        ...(postData.soundUrl
          ? {
              sound_id: postData.soundId ?? null,
              sound_title: postData.soundTitle ?? null,
              sound_artist: postData.soundArtist ?? null,
              sound_url: postData.soundUrl,
              ...(postData.soundCredit ? { sound_credit: postData.soundCredit } : {}),
            }
          : {}),
      })
      .select('id')
      .single();

    if (error) throw new Error(error.message);

    try {
      const { data: followers } = await supabase
        .from('follows')
        .select('follower_id')
        .eq('following_id', postData.authorId);
      const recipientIds = (followers || []).map((row) => row.follower_id).filter(Boolean);
      if (recipientIds.length) {
        const { notificationsService } = await import('./notificationsService');
        await Promise.all(
          recipientIds.map((userId) =>
            notificationsService.createNotification({
              userId,
              type: 'post',
              actorId: postData.authorId,
              actorUsername: postData.authorUsername,
              actorPhotoURL: postData.authorPhotoURL,
              postId: data.id,
              postTitle: postData.title,
              read: false,
            })
          )
        );
      }
    } catch (notificationError) {
      console.warn('Não foi possível avisar seguidores sobre o post:', notificationError);
    }
    return data.id;
  },

  async uploadMedia(
    uid: string,
    uri: string,
    type: 'photo' | 'video'
  ): Promise<{ mediaURL: string; thumbnailURL?: string }> {
    try {
      await refreshAuthUser();
      if (!auth.currentUser) {
        throw new Error('Usuário não autenticado. Faça login para publicar.');
      }

      const fileExtension =
        type === 'video' ? 'mp4' : uri.toLowerCase().includes('.png') ? 'png' : 'jpg';
      // path relativo ao bucket `media` (Blob usa prefixo media/<uid>/)
      const path = `${uid}/${type}_${Date.now()}.${fileExtension}`;
      const contentType =
        type === 'video'
          ? 'video/mp4'
          : fileExtension === 'png'
            ? 'image/png'
            : 'image/jpeg';

      const downloadURL = await uploadLocalFile({
        bucket: 'media',
        path,
        uri,
        contentType,
      });

      const thumbnailURL = type === 'video' ? downloadURL : undefined;
      return { mediaURL: downloadURL, thumbnailURL };
    } catch (error: any) {
      console.error('Erro no upload:', error?.message);
      throw new Error(error.message || 'Erro ao fazer upload da mídia');
    }
  },

  async getPost(postId: string): Promise<Post | null> {
    const { data, error } = await supabase.from('posts').select('*').eq('id', postId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const [post] = await enrichPosts([data]);
    return post;
  },

  async getFeedPosts(limitCount: number = 20): Promise<Post[]> {
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('*')
        .eq('is_private', false)
        .order('created_at', { ascending: false })
        .limit(limitCount);
      if (error) throw error;
      return enrichPosts(data || []);
    } catch (error: any) {
      console.warn('Feed indisponível:', error?.message);
      return [];
    }
  },

  async getUserPosts(userId: string, includePrivate: boolean = false): Promise<Post[]> {
    try {
      let q = supabase
        .from('posts')
        .select('*')
        .eq('author_id', userId)
        .order('created_at', { ascending: false });
      if (!includePrivate) q = q.eq('is_private', false);
      const { data, error } = await q;
      if (error) throw error;
      return enrichPosts(data || []);
    } catch (error: any) {
      console.warn('getUserPosts indisponível:', error?.message);
      return [];
    }
  },

  async searchPostsByHashtag(hashtag: string): Promise<Post[]> {
    const raw = hashtag.trim().replace(/^#/, '').toLowerCase();
    if (!raw) return [];
    // CreateVideo grava com `#`; aceita também sem
    const tags = [`#${raw}`, raw];
    const results = await Promise.all(
      tags.map(async (tag) => {
        const { data, error } = await supabase
          .from('posts')
          .select('*')
          .contains('hashtags', [tag])
          .eq('is_private', false)
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) {
          console.warn('searchPostsByHashtag:', error.message);
          return [] as any[];
        }
        return data || [];
      })
    );
    const map = new Map<string, any>();
    results.flat().forEach((row) => map.set(row.id, row));
    return enrichPosts(Array.from(map.values()));
  },

  /** Busca TikTok-like: texto em título/descrição/user + hashtag. */
  async searchPosts(query: string, limitCount: number = 40): Promise<Post[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];
    const raw = trimmed.replace(/^#/, '').toLowerCase();
    const safe = raw.replace(/[%_,."'\\]/g, '').slice(0, 40);
    if (!safe) return [];

    const byTag = await this.searchPostsByHashtag(safe).catch(() => [] as Post[]);

    const { data, error } = await supabase
      .from('posts')
      .select('*')
      .eq('is_private', false)
      .or(
        `title.ilike.%${safe}%,description.ilike.%${safe}%,author_username.ilike.%${safe}%,author_display_name.ilike.%${safe}%`
      )
      .order('created_at', { ascending: false })
      .limit(limitCount);

    if (error) {
      console.warn('searchPosts text:', error.message);
      return byTag;
    }

    const byText = await enrichPosts(data || []);
    const map = new Map<string, Post>();
    [...byTag, ...byText].forEach((p) => map.set(p.id, p));
    return Array.from(map.values()).slice(0, limitCount);
  },

  async incrementViews(postId: string): Promise<void> {
    try {
      const { data } = await supabase.from('posts').select('views').eq('id', postId).single();
      if (!data) return;
      await supabase
        .from('posts')
        .update({ views: (data.views || 0) + 1, updated_at: new Date().toISOString() })
        .eq('id', postId);
    } catch (error: any) {
      console.error('Erro ao incrementar visualizações:', error);
    }
  },

  async toggleLike(postId: string, userId: string): Promise<{ liked: boolean; likes: number }> {
    if (!userId) throw new Error('Usuário não autenticado');
    if (!postId) throw new Error('ID do post não fornecido');

    const { data: existing } = await supabase
      .from('post_likes')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('post_likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('post_likes').insert({ post_id: postId, user_id: userId });
      if (error) throw new Error(error.message);

      try {
        const post = await this.getPost(postId);
        if (post && post.authorId !== userId) {
          const { notificationsService } = await import('./notificationsService');
          const { authService } = await import('./authService');
          const actorProfile = await authService.getUserProfile(userId);
          if (actorProfile) {
            await notificationsService.createNotification({
              userId: post.authorId,
              type: 'like',
              actorId: userId,
              actorUsername: actorProfile.username,
              actorPhotoURL: actorProfile.photoURL,
              postId,
              postTitle: post.title,
              read: false,
            });
          }
        }
      } catch (notifError) {
        console.error('Erro ao criar notificação de like:', notifError);
      }
    }

    const { data: post } = await supabase.from('posts').select('likes').eq('id', postId).single();
    return { liked: !existing, likes: post?.likes ?? 0 };
  },

  async toggleSave(postId: string, userId: string): Promise<{ saved: boolean; saves: number }> {
    if (!userId) throw new Error('Usuário não autenticado');

    const { data: existing } = await supabase
      .from('post_saves')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('post_saves')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('post_saves').insert({ post_id: postId, user_id: userId });
      if (error) throw new Error(error.message);
    }

    const { data: post } = await supabase.from('posts').select('saves').eq('id', postId).single();
    return { saved: !existing, saves: post?.saves ?? 0 };
  },

  async sharePost(postId: string, actorId: string): Promise<void> {
    const { data } = await supabase.from('posts').select('shares').eq('id', postId).single();
    if (!data) return;
    const { error } = await supabase
      .from('posts')
      .update({ shares: (data.shares || 0) + 1, updated_at: new Date().toISOString() })
      .eq('id', postId);
    if (error) throw new Error(error.message);

    try {
      const post = await this.getPost(postId);
      if (post && post.authorId !== actorId) {
        const { authService } = await import('./authService');
        const { notificationsService } = await import('./notificationsService');
        const actor = await authService.getUserProfile(actorId);
        if (actor) {
          await notificationsService.createNotification({
            userId: post.authorId,
            type: 'share',
            actorId,
            actorUsername: actor.username,
            actorPhotoURL: actor.photoURL,
            postId,
            postTitle: post.title,
            read: false,
          });
        }
      }
    } catch (notificationError) {
      console.warn('Não foi possível criar notificação de compartilhamento:', notificationError);
    }
  },

  async addComment(
    postId: string,
    commentData: Omit<Comment, 'id' | 'createdAt' | 'likes' | 'likedBy' | 'replies'>
  ): Promise<string> {
    const { data, error } = await supabase
      .from('comments')
      .insert({
        post_id: postId,
        author_id: commentData.authorId,
        author_username: commentData.authorUsername,
        author_photo_url: commentData.authorPhotoURL || null,
        text: commentData.text,
        parent_id: commentData.parentId || null,
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);

    try {
      const post = await this.getPost(postId);
      if (post && post.authorId !== commentData.authorId) {
        const { notificationsService } = await import('./notificationsService');
        await notificationsService.createNotification({
          userId: post.authorId,
          type: 'comment',
          actorId: commentData.authorId,
          actorUsername: commentData.authorUsername,
          actorPhotoURL: commentData.authorPhotoURL,
          postId,
          postTitle: post.title,
          commentText: commentData.text,
          read: false,
        });
      }
    } catch (notifError) {
      console.error('Erro ao criar notificação de comentário:', notifError);
    }

    return data.id;
  },

  async getPostComments(postId: string): Promise<Comment[]> {
    const { data: top, error } = await supabase
      .from('comments')
      .select('*')
      .eq('post_id', postId)
      .is('parent_id', null)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);

    const comments: Comment[] = [];
    for (const row of top || []) {
      const { data: likes } = await supabase
        .from('comment_likes')
        .select('user_id')
        .eq('comment_id', row.id);
      const likedBy = (likes || []).map((l) => l.user_id);

      const { data: replies } = await supabase
        .from('comments')
        .select('*')
        .eq('parent_id', row.id)
        .order('created_at', { ascending: true });

      const mappedReplies: Comment[] = [];
      for (const r of replies || []) {
        const { data: rLikes } = await supabase
          .from('comment_likes')
          .select('user_id')
          .eq('comment_id', r.id);
        mappedReplies.push(mapComment(r, (rLikes || []).map((l) => l.user_id)));
      }

      comments.push(mapComment(row, likedBy, mappedReplies));
    }
    return comments;
  },

  async toggleCommentLike(
    commentId: string,
    userId: string
  ): Promise<{ liked: boolean; likes: number }> {
    const { data: existing } = await supabase
      .from('comment_likes')
      .select('comment_id')
      .eq('comment_id', commentId)
      .eq('user_id', userId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('comment_likes')
        .delete()
        .eq('comment_id', commentId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase
        .from('comment_likes')
        .insert({ comment_id: commentId, user_id: userId });
      if (error) throw new Error(error.message);
    }

    const { data } = await supabase.from('comments').select('likes').eq('id', commentId).single();
    return { liked: !existing, likes: data?.likes ?? 0 };
  },

  async getTrendingHashtags(limitCount: number = 10): Promise<{ hashtag: string; count: number }[]> {
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('hashtags')
        .eq('is_private', false)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw error;

      const hashtagCount: Record<string, number> = {};
      (data || []).forEach((row) => {
        (row.hashtags || []).forEach((hashtag: string) => {
          hashtagCount[hashtag] = (hashtagCount[hashtag] || 0) + 1;
        });
      });

      return Object.entries(hashtagCount)
        .map(([hashtag, count]) => ({ hashtag, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, limitCount);
    } catch (error: any) {
      throw new Error(error.message);
    }
  },

  async getLikedPosts(userId: string): Promise<Post[]> {
    try {
      const { data: likes, error } = await supabase
        .from('post_likes')
        .select('post_id')
        .eq('user_id', userId)
        .limit(50);
      if (error) throw error;
      const ids = (likes || []).map((l) => l.post_id);
      if (!ids.length) return [];

      const { data: posts, error: pErr } = await supabase
        .from('posts')
        .select('*')
        .in('id', ids)
        .order('created_at', { ascending: false });
      if (pErr) throw pErr;
      return enrichPosts(posts || []);
    } catch (error: any) {
      console.warn('getLikedPosts indisponível:', error?.message);
      return [];
    }
  },

  async getSavedPosts(userId: string): Promise<Post[]> {
    try {
      const { data: saves, error } = await supabase
        .from('post_saves')
        .select('post_id')
        .eq('user_id', userId)
        .limit(50);
      if (error) throw error;
      const ids = (saves || []).map((s) => s.post_id);
      if (!ids.length) return [];

      const { data: posts, error: pErr } = await supabase
        .from('posts')
        .select('*')
        .in('id', ids)
        .order('created_at', { ascending: false });
      if (pErr) throw pErr;
      return enrichPosts(posts || []);
    } catch (error: any) {
      console.warn('getSavedPosts indisponível:', error?.message);
      return [];
    }
  },
};
