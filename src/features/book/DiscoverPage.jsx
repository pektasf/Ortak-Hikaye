import React from 'react';

export default function DiscoverPage({
  authors,
  filter,
  onFilterChange,
  query,
  onQueryChange,
  onSearch,
  onOpenProfile,
  onToggleFollow,
}) {
  const filteredAuthors = authors.filter(author =>
    filter === 'following' ? Boolean(author.is_following) : true
  );

  return (
    <section className="discover-page">
      <div className="discover-heading">
        <div className="discover-heading-top">
          <div>
            <span className="eyebrow">ORTAK ROMAN TOPLULUĞU</span>
            <h1>Yazarları keşfet.</h1>
            <p>Yeni sesler bul, yazarları takip et ve birlikte yazacağın insanlarla tanış.</p>
          </div>
          <div className="discover-filter-pills" role="tablist" aria-label="Yazar filtresi">
            <button type="button" role="tab" aria-selected={filter === 'all'} className={filter === 'all' ? 'active' : ''} onClick={() => onFilterChange('all')}>Tüm yazarlar ({authors.length})</button>
            <button type="button" role="tab" aria-selected={filter === 'following'} className={filter === 'following' ? 'active' : ''} onClick={() => onFilterChange('following')}>Takip ettiklerim ({authors.filter(author => author.is_following).length})</button>
          </div>
        </div>
        <div className="discover-search-wrap">
          <input value={query} onChange={event => { onQueryChange(event.target.value); onSearch(event.target.value); }} placeholder="Yazar adı veya biyografide ara…" aria-label="Yazar ara"/>
          {query && <button type="button" className="discover-clear-btn" aria-label="Aramayı temizle" onClick={() => { onQueryChange(''); onSearch(''); }}>×</button>}
        </div>
      </div>
      <div className="discover-grid">
        {filteredAuthors.map(author => <article className="author-card" key={author.id}>
          <button type="button" className="author-card-main" onClick={() => onOpenProfile(author.id)}>
            <div className="author-card-head">
              <span className="profile-avatar">{(author.display_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span>
              {author.is_following && <span className="author-following-badge">✓ Takipte</span>}
            </div>
            <strong>{author.display_name}</strong>
            <p>{author.bio || 'Henüz kendini tanıtmadı.'}</p>
            <small>{author.followers_count} takipçi · {author.following_count} takip</small>
          </button>
          <div className="author-card-actions">
            <button type="button" className="button light" onClick={() => onOpenProfile(author.id)}>Profili gör</button>
            <button type="button" className={'button ' + (author.is_following ? 'light' : '')} onClick={() => onToggleFollow(author.id, author.is_following)}>{author.is_following ? 'Takibi bırak' : '+ Takip et'}</button>
          </div>
        </article>)}
      </div>
      {!filteredAuthors.length && <div className="chapter-empty"><span>✦</span><h2>{filter === 'following' ? 'Henüz takip ettiğin bir yazar yok.' : 'Henüz eşleşen yazar yok.'}</h2><p>{filter === 'following' ? 'Tüm yazarlar sekmesinden kalemini beğendiğin kişileri takip edebilirsin.' : 'Başka bir isimle ara veya topluluğa yeni yazarlar davet et.'}</p></div>}
    </section>
  );
}
