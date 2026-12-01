import React from 'react';

export default function CommunityFeedPage({
  createAuthorPost,
  postType,
  setPostType,
  postPollQuestion,
  setPostPollQuestion,
  postPollOptions,
  setPostPollOptions,
  postPollMultiple,
  setPostPollMultiple,
  postPollDuration,
  setPostPollDuration,
  postQuoteTitle,
  setPostQuoteTitle,
  postQuoteAuthor,
  setPostQuoteAuthor,
  postContent,
  setPostContent,
  handlePostMediaChange,
  postMediaFiles,
  setPostMediaFiles,
  postBusy,
  feedPosts,
  userId,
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
  postCommentBusy
}) {
  return (
    <section className="community-feed-page">
          <div className="community-feed-heading"><span className="eyebrow">ORTAK ROMAN TOPLULUĞU</span><h1>Yazarların dünyasından.</h1><p>Okuduklarını, düşündüklerini ve yazma yolculuğundan küçük parçaları paylaş.</p></div>
          <form className="author-post-composer feed-composer rich-post-composer" onSubmit={createAuthorPost}>
            <div className="feed-composer-author"><span className="eyebrow">YENİ BİR PAYLAŞIM</span><strong>Bugün ne paylaşmak istersin?</strong><small>Bir düşünce, bir kare veya topluluğa bir soru bırak.</small></div>
            <div className="post-type-switcher" role="group" aria-label="Paylaşım türü">
              <button type="button" className={postType === 'text' ? 'active' : ''} onClick={() => setPostType('text')}><span>✎</span> Metin</button>
              <button type="button" className={postType === 'photo' ? 'active' : ''} onClick={() => setPostType('photo')}><span>▧</span> Fotoğraf</button>
              <button type="button" className={postType === 'poll' ? 'active' : ''} onClick={() => setPostType('poll')}><span>▥</span> Anket</button>
              <button type="button" className={postType === 'quote' ? 'active' : ''} onClick={() => setPostType('quote')}><span>“</span> Alıntı</button>
            </div>
            {postType === 'poll' ? <>
              <label className="feed-composer-label" htmlFor="feed-poll-question">Anket sorusu</label>
              <input id="feed-poll-question" className="feed-composer-input" maxLength={140} value={postPollQuestion} onChange={event => setPostPollQuestion(event.target.value)} placeholder="Topluluğa ne sormak istiyorsun?"/>
              <div className="feed-poll-builder">
                {postPollOptions.map((option, index) => <div className="feed-poll-option-editor" key={index}><input aria-label={'Seçenek ' + (index + 1)} maxLength={100} value={option} onChange={event => setPostPollOptions(current => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={'Seçenek ' + (index + 1)}/>{postPollOptions.length > 2 && <button type="button" onClick={() => setPostPollOptions(current => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Seçeneği kaldır">×</button>}</div>)}
                {postPollOptions.length < 8 && <button type="button" className="text-button" onClick={() => setPostPollOptions(current => [...current, ''])}>+ Seçenek ekle</button>}
              </div>
              <label className="feed-poll-setting"><input type="checkbox" checked={postPollMultiple} onChange={event => setPostPollMultiple(event.target.checked)}/> Katılımcılar birden fazla seçenek işaretleyebilsin</label>
              <label className="feed-composer-label" htmlFor="feed-poll-duration">Anket süresi</label>
              <select id="feed-poll-duration" className="feed-composer-input" value={postPollDuration} onChange={event => setPostPollDuration(event.target.value)}><option value="24h">24 saat</option><option value="3d">3 gün</option><option value="7d">7 gün</option><option value="never">Süresiz</option></select>
            </> : <>
              {postType === 'quote' && <div className="feed-quote-fields"><input aria-label="Eser adı" maxLength={120} value={postQuoteTitle} onChange={event => setPostQuoteTitle(event.target.value)} placeholder="Eser adı (isteğe bağlı)"/><input aria-label="Alıntının yazarı" maxLength={120} value={postQuoteAuthor} onChange={event => setPostQuoteAuthor(event.target.value)} placeholder="Yazar (isteğe bağlı)"/></div>}
              <label className="feed-composer-label" htmlFor="feed-post-content">{postType === 'quote' ? 'Alıntı metni' : postType === 'photo' ? 'Fotoğraflarına bir not ekle (isteğe bağlı)' : 'Paylaşım metni'}</label>
              <textarea id="feed-post-content" rows={4} maxLength={140} value={postContent} onChange={event => setPostContent(event.target.value)} placeholder={postType === 'quote' ? 'Paylaşmak istediğin alıntıyı buraya yaz…' : postType === 'photo' ? 'Bu fotoğrafların hikâyesi…' : 'Bir kitap, bir cümle, bir fikir ya da yazma sürecinden küçük bir not…'}/>
              {postType === 'photo' && <div className="feed-photo-picker"><label htmlFor="feed-photo-files"><span>＋</span> Fotoğraf ekle <small>En fazla 8 fotoğraf · JPG, PNG, WebP · 8 MB / fotoğraf</small></label><input id="feed-photo-files" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handlePostMediaChange}/>{postMediaFiles.length > 0 && <div className="feed-photo-previews">{postMediaFiles.map((item, index) => <div key={item.preview}><img src={item.preview} alt={'Fotoğraf önizlemesi ' + (index + 1)}/><button type="button" onClick={() => { URL.revokeObjectURL(item.preview); setPostMediaFiles(current => current.filter((_, itemIndex) => itemIndex !== index)); }} aria-label="Fotoğrafı kaldır">×</button></div>)}</div>}</div>}
            </>}
            <div className="feed-composer-footer"><span>{(postType === 'poll' ? postPollQuestion : postContent).length}/140</span><button className="button" disabled={postBusy || (postType === 'text' && !postContent.trim()) || (postType === 'quote' && !postContent.trim()) || (postType === 'photo' && !postMediaFiles.length) || (postType === 'poll' && (!postPollQuestion.trim() || postPollOptions.filter(item => item.trim()).length < 2))}>{postBusy ? 'Paylaşılıyor…' : 'Paylaşımı yayımla'}</button></div>
          </form>
          <div className="author-post-list community-post-list">{feedPosts.length ? feedPosts.map(post => <article className="author-post-card" key={post.id}>
            <div className="author-post-head">
              <button type="button" className="author-post-author" onClick={() => openProfile(post.author_id)}>
                {post.avatar_url ? <img src={post.avatar_url} alt="" /> : <span>{(post.author_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span>}
                <span><strong>{post.author_name}</strong><small>{new Date(post.created_at).toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'})}</small></span>
              </button>
              {post.author_id === userId && <button type="button" className="author-post-delete" onClick={() => deleteAuthorPost(post.id)} aria-label="Paylaşımı sil">×</button>}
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
                    {comment.author_id === userId && <button type="button" className="author-post-comment-delete" onClick={() => deletePostComment(post.id, comment.id)} aria-label="Yorumu sil">×</button>}
                  </article>)}
                </div> : <p className="author-post-comments-empty">Henüz yorum yok. İlk yorumu sen yaz.</p>}
                <form className="author-post-comment-form" onSubmit={event => createPostComment(event, post.id)}>
                  <textarea rows={2} maxLength={1000} value={postCommentDrafts[post.id] || ''} onChange={event => setPostCommentDrafts(current => ({ ...current, [post.id]: event.target.value }))} placeholder="Bu paylaşım hakkında ne düşünüyorsun?"/>
                  <div><small>{(postCommentDrafts[post.id] || '').length}/1000</small><button type="submit" className="button" disabled={Boolean(postCommentBusy[post.id]) || !(postCommentDrafts[post.id] || '').trim()}>{postCommentBusy[post.id] ? 'Gönderiliyor…' : 'Yorumu gönder'}</button></div>
                </form>
              </section>}
          </article>) : <div className="author-post-empty"><span>✧</span><strong>Akış henüz sessiz.</strong><p>Topluluğun ilk paylaşımını sen yapabilirsin.</p></div>}</div>
        </section>
  );
}
