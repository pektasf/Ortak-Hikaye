import React from 'react';

export default function ProfilePage({
  setView,
  profile,
  profileBusy,
  publicProfileId,
  userId,
  role,
  toggleFollow,
  stories,
  setActiveStoryId,
  setReadingIndex,
  setReaderPageIndex,
  postContent,
  setPostContent,
  postBusy,
  createAuthorPost,
  authorPosts,
  openProfile,
  deleteAuthorPost,
  renderPostContent,
  togglePostLike,
  togglePostComments,
  postCommentsOpen,
  postComments,
  postCommentDrafts,
  setPostCommentDrafts,
  deletePostComment,
  createPostComment,
  postCommentBusy,
  session,
  linkCurrentAccount,
  accountEmail,
  setAccountEmail,
  accountLinkBusy,
  profileForm,
  profileAvatarFile,
  setProfileAvatarFile,
  setProfileForm,
  profileCoverFile,
  setProfileCoverFile,
  saveProfile
}) {
  return (
    <section className="profile-page">
          <div className="profile-page-heading">
            <button className="text-button" onClick={() => setView('workspace')}>← Çalışma alanına dön</button>
            <span className="eyebrow">ORTAK ROMAN · YAZAR KARTI</span>
            <button className="text-button" onClick={() => setView('discover')}>Topluluğu keşfet →</button>
          </div>

          {!profile && profileBusy ? <div className="profile-loading-card" role="status" aria-live="polite">
            <span className="eyebrow">YAZAR ARŞİVİ</span>
            <h2>Yazar kartı hazırlanıyor…</h2>
            <p>Katkı istatistikleri ve biyografi bilgileri yükleniyor.</p>
          </div> : <>
          <header className="profile-hero-card">
            <div className="profile-cover-art" style={profile?.cover_url ? {backgroundImage: 'linear-gradient(180deg,rgba(28,22,18,.04),rgba(28,22,18,.32)),url("' + profile.cover_url + '")'} : undefined}>
              {!profile?.cover_url && <span>HER YAZARIN BİR DÜNYASI VAR</span>}
            </div>
            <div className="profile-hero-top">
              <div className="profile-avatar-wrap">
                {profile?.avatar_url ? <img className="profile-avatar profile-avatar-image" src={profile.avatar_url} alt={profile?.display_name + ' profil fotoğrafı'} /> : <div className="profile-avatar" aria-hidden="true">{(profile?.display_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</div>}
                <span className="profile-seal" title="Atölye Yazarı">✦</span>
              </div>
              <div className="profile-identity">
                <div className="profile-badges">
                  <span className="eyebrow">{publicProfileId === userId ? 'KİŞİSEL YAZAR KARTIN' : 'ATÖLYE YAZARI'}</span>
                  {publicProfileId === userId && role === 'owner' && <span className="profile-role-pill">Kurucu Editör</span>}
                </div>
                <h1>{profile?.display_name || 'Yazar'}</h1>
                <p className="profile-bio">{profile?.bio || (publicProfileId === userId ? 'Henüz bir yazar biyografisi eklemedin. Aşağıdaki kalem alanından kendini ve edebî dünyanı tanıtabilirsin.' : 'Bu yazar henüz kısa tanıtım metni eklemedi.')}</p>
                <div className="profile-meta-strip">
                  <span>Katılım: <strong>{profile?.member_since ? new Date(profile.member_since).toLocaleDateString('tr-TR',{year:'numeric',month:'long'}) : 'Yeni yazar'}</strong></span>
                  <i aria-hidden="true"/>
                  <span><b>{profile?.followers_count ?? 0}</b> takipçi</span>
                  <i aria-hidden="true"/>
                  <span><b>{profile?.following_count ?? 0}</b> takip</span>
                </div>
                {Object.entries(profile?.social_links || {}).filter(([,url]) => ((url || '').toLowerCase().startsWith('https://') || (url || '').toLowerCase().startsWith('http://'))).length > 0 && <div className="profile-social-links">
                  {Object.entries(profile.social_links).filter(([,url]) => ((url || '').toLowerCase().startsWith('https://') || (url || '').toLowerCase().startsWith('http://'))).map(([key,url]) => <a key={key} href={url} target="_blank" rel="noopener noreferrer">{({instagram:'Instagram',x:'X',tiktok:'TikTok',youtube:'YouTube',website:'Web sitesi'})[key] || key} ↗</a>)}
                </div>}
              </div>
              <div className="profile-hero-actions">
                {publicProfileId !== userId ? (
                  <button className={'button ' + (profile?.is_following ? 'light' : '') + ' profile-follow-button'} onClick={() => toggleFollow(publicProfileId, profile?.is_following)}>
                    {profile?.is_following ? '✓ Takip ediliyor' : '+ Yazarı takip et'}
                  </button>
                ) : (
                  <>
                    <button type="button" className="button" onClick={() => setView('workspace')}>✎ Yazmaya devam et</button>
                    <button type="button" className="button light" onClick={() => document.getElementById('profile-edit-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Profili düzenle</button>
                  </>
                )}
              </div>
            </div>

            <div className="profile-highlight-strip">
              <div>
                <small>NET KELİME KATKISI</small>
                <strong>{Number(profile?.stats?.words_authored_current || 0).toLocaleString('tr-TR')}</strong>
              </div>
              <div>
                <small>YAZILAN PARAGRAF</small>
                <strong>{profile?.stats?.paragraphs_written ?? 0}</strong>
              </div>
              <div>
                <small>BAŞLATILAN &amp; KATILINAN ESER</small>
                <strong>{(profile?.stats?.stories_created ?? 0) + (profile?.stats?.stories_joined ?? 0)}</strong>
              </div>
              <div>
                <small>CÜMLE VURGUSU</small>
                <strong>{profile?.stats?.sentences_highlighted ?? 0}</strong>
              </div>
            </div>
          </header>

          <div className="profile-section-block">
            <div className="profile-block-head">
              <span className="eyebrow">DETAYLI KALEM DÖKÜMÜ</span>
              <h2>Atölye İstatistikleri</h2>
            </div>
            <div className="profile-stats-grid">
              <article><small>ESER KURGUSU</small><strong>{profile?.stats?.stories_created ?? 0}</strong><span>Hikâye başlattı</span></article>
              <article><small>KOLEKTİF KATILIM</small><strong>{profile?.stats?.stories_joined ?? 0}</strong><span>Hikâyeye katıldı</span></article>
              <article><small>BÖLÜM MİMARİSİ</small><strong>{profile?.stats?.chapters_written ?? 0}</strong><span>Bölüm oluşturdu</span></article>
              <article><small>ÖZGÜN METİN</small><strong>{Number(profile?.stats?.words_authored_current || 0).toLocaleString('tr-TR')}</strong><span>Paragraflarındaki kelime</span></article>
              <article><small>PARAGRAF İZİ</small><strong>{profile?.stats?.paragraphs_written ?? 0}</strong><span>Yazdığı paragraf</span></article>
              <article><small>ORTAK DOKUNUŞ</small><strong>{profile?.stats?.paragraphs_last_edited ?? 0}</strong><span>Başkasının paragrafına katkı</span></article>
              <article><small>DAVET ETKİSİ</small><strong>{profile?.stats?.writers_invited ?? 0}</strong><span>Davetle katılan yazar</span></article>
              <article><small>DAVET BAĞLANTISI</small><strong>{profile?.stats?.invite_links_created ?? 0}</strong><span>Davet bağlantısı oluşturdu</span></article>
              <article><small>SÜRÜM GEÇMİŞİ</small><strong>{profile?.stats?.chapter_edits ?? 0}</strong><span>Bölüm düzenlemesi</span></article>
              <article><small>OKUR NOTU</small><strong>{profile?.stats?.sentences_highlighted ?? 0}</strong><span>Altını çizdiği cümle</span></article>
            </div>
            <p className="profile-stat-note">Kelime sayısı, ilk yazarı olduğun paragrafların güncel metninden hesaplanır; paragrafı sonradan düzenleyen kişinin eklediği veya çıkardığı kelimeler ayrı hesaplanmaz. Eski metinlerin yazarı bilinmediği için katkı istatistiklerine dahil edilmez.</p>
          </div>

          {publicProfileId === userId && stories.length > 0 && <div className="profile-section-block">
            <div className="profile-block-head">
              <div><span className="eyebrow">KÜTÜPHANE VİTRİNİ</span><h2>Kaleminin Geçtiği Eserler</h2></div>
              <button type="button" className="text-button" onClick={() => setView('workspace')}>Çalışma alanına git →</button>
            </div>
            <div className="profile-works-grid">
              {stories.slice(0, 6).map(story => (
                <article className="profile-work-card" key={story.id}>
                  <div className="profile-work-meta">
                    <span className="profile-work-role">{story.owner_id === userId ? 'KURUCU YAZAR' : 'ORTAK YAZAR'}</span>
                    <span className={'status-pill ' + story.status}>{story.status === 'published' ? 'Yayında' : story.status === 'archived' ? 'Arşiv' : 'Taslak'}</span>
                  </div>
                  <h3>{story.title}</h3>
                  <p>{story.description || 'Bu eser henüz özet metni eklenmeden geliştiriliyor.'}</p>
                  <div className="profile-work-actions">
                    <button type="button" className="button light" onClick={() => { setActiveStoryId(story.id); setView('workspace'); }}>Stüdyoda aç</button>
                    <button type="button" className="text-button" onClick={() => { setActiveStoryId(story.id); setReadingIndex(0); setReaderPageIndex(0); setView('reader'); }}>Kitabı oku →</button>
                  </div>
                </article>
              ))}
            </div>
          </div>}

          <section className="profile-section-block profile-posts-section">
            <div className="profile-block-head"><span className="eyebrow">YAZARIN NOT DEFTERİ</span><h2>Paylaşımlar</h2><p>Bu yazarın toplulukla paylaştığı düşünceler ve okuma notları.</p></div>
            {publicProfileId === userId && <form className="author-post-composer" onSubmit={createAuthorPost}>
              <label htmlFor="profile-post-content">Aklından geçenleri paylaş</label>
              <textarea id="profile-post-content" rows={3} maxLength={140} value={postContent} onChange={e=>setPostContent(e.target.value)} placeholder="Bir kitap, bir cümle, bir fikir ya da yazma sürecinden küçük bir not…"/>
              <div><span>{postContent.length}/140</span><button className="button" disabled={postBusy || !postContent.trim()}>{postBusy ? 'Paylaşılıyor…' : 'Paylaş'}</button></div>
            </form>}
            {authorPosts.length ? <div className="author-post-list">{authorPosts.map(post => <article className="author-post-card" key={post.id}>
              <div className="author-post-head">
                <button type="button" className="author-post-author" onClick={() => openProfile(post.author_id)}>
                  {post.avatar_url ? <img src={post.avatar_url} alt="" /> : <span>{(post.author_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span>}
                  <span><strong>{post.author_name}</strong><small>{new Date(post.created_at).toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'})}</small></span>
                </button>
                {(post.author_id === userId || role === 'owner') && <button type="button" className="author-post-delete" onClick={() => deleteAuthorPost(post.id, post.author_id)} aria-label="Paylaşımı sil">×</button>}
              </div>
              {renderPostContent(post)}
              <button type="button" className={'author-post-like' + (post.is_liked ? ' is-liked' : '')} onClick={() => togglePostLike(post)} aria-pressed={post.is_liked}>♡ <span>{post.likes_count}</span> Beğen</button>
              <div className="author-post-actions">
                <button type="button" className="author-post-comment-toggle" onClick={() => togglePostComments(post.id)} aria-expanded={Boolean(postCommentsOpen[post.id])}>
                  <span aria-hidden="true">◌</span> {postCommentsOpen[post.id] ? 'Yorumları gizle' : 'Yorum yap / yorumları gör'}
                  {Object.prototype.hasOwnProperty.call(postComments, post.id) && <span className="author-post-comment-count">{postComments[post.id].length}</span>}
                </button>
              </div>
              {postCommentsOpen[post.id] && <section className="author-post-comments" aria-label="Paylaşım yorumları">
                {(postComments[post.id] || []).length ? <div className="author-post-comment-list">
                  {postComments[post.id].map(comment => <article className="author-post-comment" key={comment.id}>
                    {comment.avatar_url ? <img src={comment.avatar_url} alt="" /> : <span className="author-post-comment-avatar">{(comment.author_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span>}
                    <div className="author-post-comment-body"><div><strong>{comment.author_name || 'Yazar'}</strong><small>{new Date(comment.created_at).toLocaleDateString('tr-TR',{day:'numeric',month:'short',year:'numeric'})}</small></div><p>{comment.body}</p></div>
                    {(comment.author_id === userId || role === 'owner') && <button type="button" className="author-post-comment-delete" onClick={() => deletePostComment(post.id, comment.id, comment.author_id)} aria-label="Yorumu sil">×</button>}
                  </article>)}
                </div> : <p className="author-post-comments-empty">Henüz yorum yok. İlk yorumu sen yaz.</p>}
                <form className="author-post-comment-form" onSubmit={event => createPostComment(event, post.id)}>
                  <textarea rows={2} maxLength={1000} value={postCommentDrafts[post.id] || ''} onChange={event => setPostCommentDrafts(current => ({ ...current, [post.id]: event.target.value }))} placeholder="Bu paylaşım hakkında ne düşünüyorsun?"/>
                  <div><small>{(postCommentDrafts[post.id] || '').length}/1000</small><button type="submit" className="button" disabled={Boolean(postCommentBusy[post.id]) || !(postCommentDrafts[post.id] || '').trim()}>{postCommentBusy[post.id] ? 'Gönderiliyor…' : 'Yorumu gönder'}</button></div>
                </form>
              </section>}
            </article>)}</div> : <div className="author-post-empty"><span>✧</span><strong>Henüz bir paylaşım yok.</strong><p>{publicProfileId === userId ? 'İstersen ilk notunu burada paylaşabilirsin. Paylaşım yapmak tamamen isteğe bağlı.' : 'Bu yazar henüz toplulukla bir not paylaşmamış.'}</p></div>}
          </section>

          {publicProfileId === userId && <section className="account-link-card" aria-labelledby="account-link-title">
            <div>
              <span className="eyebrow">HESAP GÜVENLİĞİ · CİHAZLAR ARASI ERİŞİM</span>
              <h2 id="account-link-title">Hesabın</h2>
              {session?.user?.is_anonymous ? <>
                <p>Şu an bu cihazda anonim oturum kullanıyorsun. E-postanı doğrulayarak mevcut hesabını kalıcı hâle getir. Hikâye üyeliklerin, yazıların ve profilin aynı kullanıcı kimliğinde korunur.</p>
                <form className="account-link-form" onSubmit={linkCurrentAccount}>
                  <label htmlFor="account-link-email">E-posta adresin</label>
                  <input id="account-link-email" type="email" autoComplete="email" required value={accountEmail} onChange={event => setAccountEmail(event.target.value)} placeholder="ornek@eposta.com"/>
                  <button className="button" disabled={accountLinkBusy || !accountEmail.trim()}>{accountLinkBusy ? 'Gönderiliyor…' : 'Hesabımı e-postaya bağla'}</button>
                </form>
              </> : <>
                <p>Bu hesap kalıcı. Farklı cihazlarda aynı e-posta adresiyle giriş yaptığında aynı yazar profiline ve hikâyelerine erişirsin.</p>
                <div className="account-linked-email">{session?.user?.email || 'E-posta bilgisi bulunamadı'}</div>
              </>}
            </div>
          </section>}
          {publicProfileId === userId && <form id="profile-edit-section" className="profile-edit-card" onSubmit={saveProfile}>
            <div className="profile-edit-head">
              <div><span className="eyebrow">KİŞİSEL ALAN · YAZAR KÜNYEN</span><h2>Profilini düzenle</h2><p>Diğer hikâye üyeleri görünen adını, kalem biyografini ve katkı kartını görebilir.</p></div>
            </div>
            <div className="profile-media-edit-grid">
              <div className="profile-media-control">
                <div className="profile-media-preview">{profileForm.avatar_url && !profileAvatarFile ? <img src={profileForm.avatar_url} alt="Mevcut profil fotoğrafı"/> : <span>{profileAvatarFile ? profileAvatarFile.name : 'Fotoğraf eklenmedi'}</span>}</div>
                <label>Profil fotoğrafı<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setProfileAvatarFile(e.target.files?.[0] || null)}/></label>
                {profileForm.avatar_url && <button type="button" className="text-button" onClick={()=>{setProfileForm(v=>({...v,avatar_url:null}));setProfileAvatarFile(null);}}>Fotoğrafı kaldır</button>}
              </div>
              <div className="profile-media-control">
                <div className="profile-cover-preview">{profileCoverFile ? profileCoverFile.name : profileForm.cover_url ? 'Kapak görseli eklendi' : 'Kapak görseli eklenmedi'}</div>
                <label>Kapak görseli<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setProfileCoverFile(e.target.files?.[0] || null)}/></label>
                {profileForm.cover_url && <button type="button" className="text-button" onClick={()=>{setProfileForm(v=>({...v,cover_url:null}));setProfileCoverFile(null);}}>Kapağı kaldır</button>}
              </div>
              <p className="profile-media-note">Fotoğraf ve kapak tamamen isteğe bağlıdır. JPG, PNG veya WebP · En fazla 5 MB.</p>
            </div>
            <div className="profile-edit-fields">
              <label>Görünen ad (Kalem adın)<input required minLength={2} maxLength={40} value={profileForm.display_name} onChange={e => setProfileForm(v => ({...v,display_name:e.target.value}))} placeholder="Örn. Selin Karahan"/></label>
              <label>Hakkımda &amp; Edebî İlgi Alanların<textarea rows={4} maxLength={500} value={profileForm.bio} onChange={e => setProfileForm(v => ({...v,bio:e.target.value}))} placeholder="Kendinden, sevdiğin anlatı türlerinden ve yazma alışkanlıklarından bahset…"/></label>
            </div>
            <div className="profile-social-edit">
              <div><strong>Sosyal medya ve web</strong><p>Yalnızca eklediğin bağlantılar profilinde görünür.</p></div>
              <div className="profile-social-fields">
                {['instagram','x','tiktok','youtube','website'].map(key=><label key={key}>{({instagram:'Instagram',x:'X',tiktok:'TikTok',youtube:'YouTube',website:'Web sitesi'})[key]}<input type="text" inputMode="url" value={profileForm.social_links?.[key] || ''} onChange={e=>setProfileForm(v=>({...v,social_links:{...(v.social_links||{}),[key]:e.target.value}}))} placeholder="Kullanıcı adı veya bağlantı"/></label>)}
              </div>
            </div>
            <div className="profile-edit-footer">
              <div className="profile-char-meter">
                <span>{profileForm.bio.length} / 500 karakter</span>
                <div className="profile-char-bar"><i style={{width: Math.min(100, (profileForm.bio.length / 500) * 100) + '%'}}/></div>
              </div>
              <button className="button" disabled={profileBusy || !profileForm.display_name.trim()}>{profileBusy ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}</button>
            </div>
          </form>}
          </>}
        </section>
  );
}
