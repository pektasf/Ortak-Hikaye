import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const fail = (message: string, status = 400) => json({ error: message }, status)

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return fail('Yalnızca POST desteklenir.', 405)

  try {
    const authorization = req.headers.get('Authorization') || ''
    if (!authorization.startsWith('Bearer ')) return fail('Oturum doğrulanamadı.', 401)

    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !anonKey || !serviceKey) return fail('Sunucu yapılandırması eksik.', 500)

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: authData, error: authError } = await userClient.auth.getUser()
    const actor = authData?.user
    if (authError || !actor) return fail('Oturum geçersiz veya süresi dolmuş.', 401)

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    // Verify the caller's own role through their authenticated session.
    // The service client below remains server-side for privileged admin actions.
    const { data: actorProfile, error: actorError } = await userClient
      .from('profiles').select('role,access_granted').eq('id', actor.id).single()
    if (actorError) {
      console.error('admin-moderation role lookup failed', { code: actorError.code, message: actorError.message })
      return fail('Yönetici yetkisi doğrulanamadı. Profil erişimini kontrol et.', 403)
    }
    if (actorProfile?.role !== 'owner' || actorProfile?.access_granted !== true) {
      console.warn('admin-moderation caller lacks owner role', { user_id: actor.id, role: actorProfile?.role, access_granted: actorProfile?.access_granted })
      return fail('Bu işlem yalnızca ana yönetici tarafından yapılabilir.', 403)
    }

    const payload = await req.json()
    const action = String(payload?.action || '')
    const targetUserId = String(payload?.user_id || '')
    const contentId = String(payload?.content_id || '')
    const reason = String(payload?.reason || '').trim().slice(0, 500)

    const audit = async (values: Record<string, unknown>) => {
      const { error } = await admin.from('admin_audit_log').insert({
        actor_id: actor.id,
        reason,
        ...values,
      })
      if (error) throw error
    }

    if (action === 'list_users') {
      const [{ data: profiles, error: profilesError }, { data: restrictions, error: restrictionsError }, { data: stories, error: storiesError }, { data: posts, error: postsError }] = await Promise.all([
        admin.from('profiles').select('id,display_name,role,access_granted,created_at').order('created_at', { ascending: false }),
        admin.from('user_restrictions').select('user_id,expires_at,reason'),
        admin.from('stories').select('owner_id'),
        admin.from('author_posts').select('author_id'),
      ])
      if (profilesError) throw profilesError
      if (restrictionsError) throw restrictionsError
      if (storiesError) throw storiesError
      if (postsError) throw postsError

      const authUsers = []
      for (let page = 1; ; page += 1) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
        if (error) throw error
        authUsers.push(...(data.users || []))
        if (!data.users || data.users.length < 1000) break
      }
      const authById = new Map(authUsers.map((item: { id: string }) => [item.id, item]))
      const restrictionById = new Map((restrictions || []).map((item: { user_id: string }) => [item.user_id, item]))
      const storyCounts = new Map<string, number>()
      const postCounts = new Map<string, number>()
      for (const item of stories || []) storyCounts.set(item.owner_id, (storyCounts.get(item.owner_id) || 0) + 1)
      for (const item of posts || []) postCounts.set(item.author_id, (postCounts.get(item.author_id) || 0) + 1)
      const users = (profiles || []).map((profile: { id: string; display_name: string; role: string; access_granted: boolean; created_at: string }) => {
        const authUser = authById.get(profile.id)
        const restriction = restrictionById.get(profile.id)
        const expiresAt = restriction?.expires_at || null
        return {
          ...profile,
          email: authUser?.email || null,
          is_anonymous: authUser?.is_anonymous ?? false,
          restriction_expires_at: expiresAt,
          restriction_reason: restriction?.reason || '',
          is_restricted: Boolean(restriction && (!expiresAt || new Date(expiresAt).getTime() > Date.now())),
          stories_count: storyCounts.get(profile.id) || 0,
          posts_count: postCounts.get(profile.id) || 0,
        }
      })
      return json({ ok: true, users })
    }

    if (action === 'restrict_user') {
      if (!targetUserId || targetUserId === actor.id) return fail('Kendini kısıtlayamazsın.')
      if (!reason) return fail('Kısıtlama nedeni yazmalısın.')
      const { data: target, error: targetError } = await admin
        .from('profiles').select('role').eq('id', targetUserId).single()
      if (targetError || !target || target.role !== 'writer') return fail('Yalnızca normal yazar hesapları kısıtlanabilir.', 404)
      let expiresAt: string | null = null
      if (payload?.duration_hours !== null && payload?.duration_hours !== undefined) {
        const hours = Number(payload.duration_hours)
        if (!Number.isFinite(hours) || hours < 1 || hours > 8760) return fail('Kısıtlama süresi 1 saat ile 365 gün arasında olmalı.')
        expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
      }
      const { error } = await admin.from('user_restrictions').upsert({
        user_id: targetUserId,
        expires_at: expiresAt,
        reason,
        created_by: actor.id,
        updated_at: new Date().toISOString(),
      })
      if (error) throw error
      await audit({ action: 'restrict_user', target_user_id: targetUserId, details: { expires_at: expiresAt } })
      return json({ ok: true, message: expiresAt ? 'Kullanıcı geçici olarak kısıtlandı.' : 'Kullanıcı süresiz olarak kısıtlandı.' })
    }

    if (action === 'unrestrict_user') {
      if (!targetUserId) return fail('Kullanıcı seçilmedi.')
      const { error } = await admin.from('user_restrictions').delete().eq('user_id', targetUserId)
      if (error) throw error
      await audit({ action: 'unrestrict_user', target_user_id: targetUserId })
      return json({ ok: true, message: 'Kullanıcı kısıtlaması kaldırıldı.' })
    }

    if (action === 'delete_post') {
      if (!contentId) return fail('Paylaşım seçilmedi.')
      const { data: post, error: postError } = await admin
        .from('author_posts').select('id,author_id').eq('id', contentId).maybeSingle()
      if (postError) throw postError
      if (!post) return fail('Paylaşım bulunamadı.', 404)
      const { data: media, error: mediaError } = await admin
        .from('author_post_media').select('storage_path').eq('post_id', contentId)
      if (mediaError) throw mediaError
      const paths = (media || []).map((item: { storage_path: string }) => item.storage_path).filter(Boolean)
      if (paths.length) {
        const { error } = await admin.storage.from('post-media').remove(paths)
        if (error) throw new Error('Paylaşım görselleri silinemedi: ' + error.message)
      }
      const { error } = await admin.from('author_posts').delete().eq('id', contentId)
      if (error) throw error
      await audit({ action: 'delete_post', target_user_id: post.author_id, target_content_id: contentId })
      return json({ ok: true, message: 'Paylaşım ve ilişkili içerikleri akıştan kaldırıldı.' })
    }

    if (action === 'delete_comment') {
      if (!contentId) return fail('Yorum seçilmedi.')
      const { data: comment, error: commentError } = await admin
        .from('author_post_comments').select('id,author_id,post_id').eq('id', contentId).maybeSingle()
      if (commentError) throw commentError
      if (!comment) return fail('Yorum bulunamadı.', 404)
      const { error } = await admin.from('author_post_comments').delete().eq('id', contentId)
      if (error) throw error
      await audit({ action: 'delete_comment', target_user_id: comment.author_id, target_content_id: contentId, details: { post_id: comment.post_id } })
      return json({ ok: true, message: 'Yorum kaldırıldı.' })
    }

    if (action === 'delete_user') {
      if (!targetUserId || targetUserId === actor.id) return fail('Kendi yönetici hesabını buradan silemezsin.')
      const { data: target, error: targetError } = await admin
        .from('profiles').select('role,display_name').eq('id', targetUserId).single()
      if (targetError || !target) return fail('Kullanıcı bulunamadı.', 404)
      if (target.role !== 'writer') return fail('Yönetici ve moderatör hesapları bu ekrandan silinemez.', 403)

      const { data: postMedia, error: postMediaError } = await admin
        .from('author_post_media').select('storage_path').eq('author_id', targetUserId)
      if (postMediaError) throw postMediaError
      const postPaths = (postMedia || []).map((item: { storage_path: string }) => item.storage_path).filter(Boolean)
      if (postPaths.length) {
        const { error } = await admin.storage.from('post-media').remove(postPaths)
        if (error) throw new Error('Kullanıcının paylaşım görselleri silinemedi: ' + error.message)
      }

      const { data: profileFiles, error: filesError } = await admin.storage.from('author-media').list(targetUserId, { limit: 100 })
      if (filesError) throw filesError
      const authorPaths = (profileFiles || []).filter((item: { name: string }) => item.name).map((item: { name: string }) => targetUserId + '/' + item.name)
      if (authorPaths.length) {
        const { error } = await admin.storage.from('author-media').remove(authorPaths)
        if (error) throw new Error('Profil görselleri silinemedi: ' + error.message)
      }

      // Keep every story owned by the deleted writer accessible to the admin.
      const { data: ownedStories, error: ownedStoriesError } = await admin
        .from('stories').select('id').eq('owner_id', targetUserId)
      if (ownedStoriesError) throw ownedStoriesError
      for (const story of ownedStories || []) {
        const { error } = await admin.from('story_members').upsert({
          story_id: story.id,
          user_id: actor.id,
          role: 'owner',
          invited_by: actor.id,
        }, { onConflict: 'story_id,user_id' })
        if (error) throw new Error('Silinecek kullanıcının hikâye sahipliği devredilemedi: ' + error.message)
      }

      // Preserve shared story text and history by transferring ownership/provenance to the acting owner.
      const transfers = [
        ['stories', 'owner_id'],
        ['chapters', 'created_by'],
        ['chapter_revisions', 'editor_id'],
        ['invites', 'created_by'],
        ['story_invites', 'created_by'],
        ['story_entries', 'user_id'],
      ] as const
      for (const [table, column] of transfers) {
        const { error } = await admin.from(table).update({ [column]: actor.id }).eq(column, targetUserId)
        if (error) throw new Error('Hesap verileri güvenli biçimde devredilemedi (' + table + '): ' + error.message)
      }

      await audit({
        action: 'delete_user',
        target_user_id: targetUserId,
        reason: reason || 'Yönetici tarafından hesap silme',
        details: { display_name: target.display_name, shared_story_content_preserved: true },
      })

      const { error: deleteError } = await admin.auth.admin.deleteUser(targetUserId)
      if (deleteError) throw deleteError
      return json({ ok: true, message: 'Hesap silindi. Ortak hikâye metinleri ve sürüm geçmişleri korundu; sahiplik yöneticiye devredildi.' })
    }

    return fail('Desteklenmeyen yönetim işlemi.')
  } catch (error) {
    console.error('admin-moderation error', error)
    return fail(error instanceof Error ? error.message : 'Yönetim işlemi başarısız oldu.', 500)
  }
})
