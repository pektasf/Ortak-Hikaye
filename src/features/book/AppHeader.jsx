import React from 'react';

export default function AppHeader({
  session,
  view,
  setView,
  role,
  navOpen,
  setNavOpen,
  profileBusy,
  onOpenProfile,
  onSignOut,
  theme,
  setTheme,
}) {
  const toggleTheme = () => setTheme(value => value === 'dark' ? 'light' : 'dark');
  const themeLabel = theme === 'dark'
    ? { action: 'Gündüz kâğıdına geç', title: 'Gündüz Kâğıdı', text: 'Gündüz', icon: '☼' }
    : { action: 'Gece mürekkebine geç', title: 'Gece Mürekkebi', text: 'Gece', icon: '☾' };

  return (
    <header className="topbar">
      <a className="brand" href={window.location.pathname} aria-label="Ortak Roman ana sayfa">
        <span className="brand-mark" aria-hidden="true">✦</span> ORTAK <b>ROMAN</b>
      </a>
      {session ? (
        <>
          <button
            type="button"
            className={'nav-menu-toggle' + (navOpen ? ' is-open' : '')}
            aria-label={navOpen ? 'Menüyü kapat' : 'Menüyü aç'}
            aria-expanded={navOpen}
            aria-controls="app-primary-nav"
            onClick={() => setNavOpen(value => !value)}
          >
            <span aria-hidden="true">{navOpen ? '×' : '☰'}</span>
            <small>{navOpen ? 'Kapat' : 'Menü'}</small>
          </button>
          <nav id="app-primary-nav" className={'app-navigation' + (navOpen ? ' is-open' : '')} aria-label="Ana navigasyon">
            <div className="nav-links">
              <button type="button" className={'nav-link' + (view === 'home' ? ' active' : '')} aria-current={view === 'home' ? 'page' : undefined} onClick={() => setView('home')}><span aria-hidden="true">⌂</span> Ana sayfa</button>
              <button type="button" className={'nav-link' + (view === 'workspace' ? ' active' : '')} aria-current={view === 'workspace' ? 'page' : undefined} onClick={() => setView('workspace')}><span aria-hidden="true">▤</span> Çalışma alanı</button>
              <button type="button" className={'nav-link' + (view === 'reader' ? ' active' : '')} aria-current={view === 'reader' ? 'page' : undefined} onClick={() => setView('reader')}><span aria-hidden="true">◫</span> Kitaplığı oku</button>
              <button type="button" className={'nav-link' + (view === 'word-game' ? ' active' : '')} aria-current={view === 'word-game' ? 'page' : undefined} onClick={() => setView('word-game')}><span aria-hidden="true">↝</span> Canlı oyunlar</button>
              <button type="button" className={'nav-link' + (view === 'feed' ? ' active' : '')} aria-current={view === 'feed' ? 'page' : undefined} onClick={() => setView('feed')}><span aria-hidden="true">▤</span> Akış</button>
              <button type="button" className={'nav-link' + (view === 'feedback' ? ' active' : '')} aria-current={view === 'feedback' ? 'page' : undefined} onClick={() => setView('feedback')}><span aria-hidden="true">✧</span> Fikirler</button>
              {role === 'owner' && <button type="button" className={'nav-link' + (view === 'admin' ? ' active' : '')} aria-current={view === 'admin' ? 'page' : undefined} onClick={() => setView('admin')}><span aria-hidden="true">⚙</span> Yönetim</button>}
              <button type="button" className={'nav-link' + (view === 'discover' ? ' active' : '')} aria-current={view === 'discover' ? 'page' : undefined} onClick={() => setView('discover')}><span aria-hidden="true">⌕</span> Yazarları keşfet</button>
            </div>
            <div className="nav-account">
              <button type="button" className={'nav-link nav-profile' + (view === 'profile' ? ' active' : '')} aria-current={view === 'profile' ? 'page' : undefined} disabled={profileBusy} onClick={onOpenProfile}><span aria-hidden="true">◉</span> {profileBusy ? 'Açılıyor…' : 'Profilim'}</button>
              <button type="button" className="nav-signout" onClick={onSignOut}><span aria-hidden="true">↗</span> Çıkış yap</button>
              <button type="button" className="nav-theme-toggle" onClick={toggleTheme} aria-label={themeLabel.action} title={themeLabel.title}><span aria-hidden="true">{themeLabel.icon}</span><small>{themeLabel.text}</small></button>
            </div>
          </nav>
        </>
      ) : (
        <div className="header-guest-tools">
          <span className="eyebrow">DAVETLİ YAZARLAR</span>
          <button type="button" className="nav-theme-toggle" onClick={toggleTheme} aria-label={themeLabel.action} title={themeLabel.title}><span aria-hidden="true">{themeLabel.icon}</span><small>{themeLabel.text}</small></button>
        </div>
      )}
    </header>
  );
}
