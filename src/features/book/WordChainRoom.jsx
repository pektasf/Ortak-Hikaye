import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import './word-chain-room.css';

const MAX_PLAYERS = 50;
const MIN_TURN_SECONDS = 3;
const STORY_PLAYERS = 4;
const MIN_STORY_TURN_SECONDS = 10;
const MAX_TURN_SECONDS = 300;
const MIN_GAME_SECONDS = 60;
const MAX_GAME_SECONDS = 7200;

export default function WordChainRoom({ userId, onBack, onOpenHangman = () => {}, initialInviteCode = '', onInviteConsumed = () => {} }) {
  const [roomId, setRoomId] = useState(() => { try { return window.localStorage.getItem('ortak_roman_word_game_room') || ''; } catch { return ''; } });
  const [roomState, setRoomState] = useState(null);
  const [title, setTitle] = useState('Canlı Kelime Zinciri');
  const [gameMode, setGameMode] = useState('word_chain');
  const [topic, setTopic] = useState('');
  const [storyText, setStoryText] = useState('');
  const [seedWord, setSeedWord] = useState('elma');
  const [turnDuration, setTurnDuration] = useState('60');
  const [gameDuration, setGameDuration] = useState('600');
  const [unlimitedTurn, setUnlimitedTurn] = useState(false);
  const [playerLimit, setPlayerLimit] = useState(4);
  const [points, setPoints] = useState(10);
  const [uniqueWords, setUniqueWords] = useState(true);
  const [rules, setRules] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [word, setWord] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [validating, setValidating] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [pendingInvites, setPendingInvites] = useState([]);
  const [gameHistory, setGameHistory] = useState([]);
  const [authorSearch, setAuthorSearch] = useState('');
  const [authorResults, setAuthorResults] = useState([]);
  const [inviteSearchBusy, setInviteSearchBusy] = useState(false);
  const [invitingAuthorId, setInvitingAuthorId] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);
  const [selectedGame, setSelectedGame] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const room = roomState?.room || null;
  const players = roomState?.players || [];
  const entries = roomState?.entries || [];
  // The database advances turns using active players only; keep the UI's turn
  // number calculation in sync when a player has left or been removed.
  const activePlayers = players.filter(player => player.is_active !== false);
  const playerCount = activePlayers.length;
  const activePlayer = activePlayers.find(player => player.position === roomState?.current_turn_position);
  const isModerator = room?.moderator_id === userId;
  const isStoryMode = room?.game_mode === 'story_chain';
  const isMyTurn = roomState?.active_player_id === userId && room?.status === 'running';
  const deadline = room?.turn_deadline_at ? new Date(room.turn_deadline_at).getTime() : null;
  const remainingMs = room?.status === 'running' && deadline
    ? Math.max(0, deadline - now)
    : room?.status === 'paused' && room?.turn_paused_remaining_ms != null
      ? Number(room.turn_paused_remaining_ms) : null;
  const gameDeadline = room?.game_deadline_at ? new Date(room.game_deadline_at).getTime() : null;
  const gameRemainingMs = room?.status === 'running' && gameDeadline
    ? Math.max(0, gameDeadline - now)
    : room?.status === 'paused' && room?.game_paused_remaining_ms != null
      ? Number(room.game_paused_remaining_ms) : null;
  const formatDuration = milliseconds => {
    if (milliseconds == null) return '—';
    const seconds = Math.ceil(milliseconds / 1000);
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  };
  const currentWord = roomState?.chain_current_word || room?.chain_seed_word || '';
  const latestWordEntry = [...entries].reverse().find(entry => entry.word);
  const nextLetter = roomState?.chain_next_letter || currentWord.slice(-1).toLocaleLowerCase('tr-TR');
  const currentTurnNumber = ((Number(roomState?.current_round || 1) - 1) * Math.max(playerCount, 1)) + Number(roomState?.current_turn_position || 1);
  const turnEntries = entries.filter(entry => entry.turn_number === currentTurnNumber).sort((a, b) => (a.word_index_in_turn || 0) - (b.word_index_in_turn || 0));
  const myTurnWords = turnEntries.filter(entry => entry.player_id === userId).length;
  const turnRequiredLetter = myTurnWords > 0
    ? String(turnEntries[0]?.word || '').slice(0, 1).toLocaleLowerCase('tr-TR')
    : nextLetter;
  const turnWordLimitReached = myTurnWords >= 3;

  const validateDictionaryWord = async candidate => {
    const { data, error } = await supabase.functions.invoke('validate-word-chain-word', {
      body: { word: candidate }
    });
    if (error) throw new Error(data?.error || 'TDK sözlük doğrulaması şu anda yapılamıyor. Tekrar dene.');
    if (data?.valid === null || data?.retryable) {
      throw new Error(data?.error || 'Sözlük servisine ulaşılamadı. Kelime puanlanmadı; tekrar dene.');
    }
    if (data?.valid !== true) {
      throw new Error('“' + candidate + '” TDK Güncel Türkçe Sözlükte bulunamadı. Bu kelime kabul edilmedi.');
    }
    return data;
  };

  const loadLobbyData = useCallback(async () => {
    const [invitesResult, historyResult] = await Promise.all([supabase.rpc('get_my_word_chain_room_invites'),supabase.rpc('get_my_word_chain_room_history', { p_limit: 20 })]);
    if (!invitesResult.error) setPendingInvites(Array.isArray(invitesResult.data) ? invitesResult.data : []);
    if (!historyResult.error) setGameHistory(Array.isArray(historyResult.data) ? historyResult.data : []);
  }, []);

  const refresh = useCallback(async (id = roomId) => {
    if (!id) return;
    const { data, error } = await supabase.rpc('get_word_chain_room_status', { p_room_id: id });
    if (error) { setNotice(error.message); return; }
    setRoomState(data);
  }, [roomId]);

  useEffect(() => { try { if (roomId) window.localStorage.setItem('ortak_roman_word_game_room', roomId); else window.localStorage.removeItem('ortak_roman_word_game_room'); } catch {} }, [roomId]);

  useEffect(() => {
    const code = String(initialInviteCode || '').trim().toUpperCase();
    if (!code || roomId) return;
    let active = true;
    (async () => {
      setBusy(true); setNotice('Davet bağlantısı kontrol ediliyor…');
      const { data, error } = await supabase.rpc('join_word_chain_room', { p_invite_code: code });
      if (!active) return;
      setBusy(false);
      if (error) { setNotice(error.message || 'Oyun daveti kullanılamadı.'); try { window.localStorage.removeItem('ortak_roman_word_game_invite'); } catch {} onInviteConsumed(); return; }
      try { window.localStorage.removeItem('ortak_roman_word_game_invite'); } catch {}
      onInviteConsumed(); setNotice('Davet kabul edildi. Oyun odasına katıldın.'); setRoomId(data);
    })();
    return () => { active = false; };
  }, [initialInviteCode, roomId, onInviteConsumed]);

  useEffect(() => {
    if (roomId) return;
    loadLobbyData(); const timer = window.setInterval(loadLobbyData, 10000);
    return () => window.clearInterval(timer);
  }, [roomId, loadLobbyData]);

  const searchAuthors = async () => {
    const query = authorSearch.trim();
    if (query.length < 2) { setNotice('Yazar aramak için en az iki karakter yaz.'); return; }
    setInviteSearchBusy(true);
    const { data, error } = await supabase.rpc('search_author_profiles', { p_query: query, p_limit: 12 });
    setInviteSearchBusy(false);
    if (error) { setNotice('Yazarlar aranamadı: ' + error.message); return; }
    setAuthorResults((data || []).filter(author => author.id !== userId));
  };

  const sendAuthorInvite = async author => {
    if (!room?.id) return;
    setInvitingAuthorId(author.id);
    const { error } = await supabase.rpc('send_word_chain_room_invite', { p_room_id: room.id, p_invitee_id: author.id });
    setInvitingAuthorId('');
    if (error) setNotice(error.message);
    else { setNotice(author.display_name + ' adlı yazara oyun daveti gönderildi.'); setAuthorResults(items => items.filter(item => item.id !== author.id)); }
  };

  const respondInvite = async (invite, accept) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('respond_word_chain_room_invite', { p_invite_id: invite.invite_id, p_accept: accept });
    setBusy(false);
    if (error) { setNotice(error.message); await loadLobbyData(); return; }
    if (accept) setRoomId(data); else { setNotice('Oyun daveti reddedildi.'); await loadLobbyData(); }
  };

  const shareRoomLink = async () => {
    if (!room?.invite_code) return;
    const url = window.location.origin + window.location.pathname + '?word_invite=' + encodeURIComponent(room.invite_code);
    try { await navigator.clipboard.writeText(url); setCopiedShare(true); window.setTimeout(() => setCopiedShare(false), 2200); }
    catch { setNotice('Bağlantı kopyalanamadı. Tarayıcı izinlerini kontrol et.'); }
  };
  const copyRoomCode = async () => { try { await navigator.clipboard.writeText(room.invite_code); setNotice('Oyun kodu kopyalandı.'); } catch { setNotice('Kod kopyalanamadı.'); } };

  useEffect(() => {
    const ticker = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(ticker);
  }, []);

  useEffect(() => {
    if (!roomId) return;
    refresh(roomId);
    const channel = supabase.channel('word-chain-room-' + roomId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'word_chain_rooms', filter: 'id=eq.' + roomId }, () => refresh(roomId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'word_chain_room_players', filter: 'room_id=eq.' + roomId }, () => refresh(roomId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'word_chain_room_entries', filter: 'room_id=eq.' + roomId }, () => refresh(roomId))
      .subscribe();
    const poll = window.setInterval(() => refresh(roomId), 1200);
    return () => { window.clearInterval(poll); supabase.removeChannel(channel); };
  }, [roomId, refresh]);

  const run = async (label, action) => {
    setBusy(true);
    setNotice('');
    try {
      const { error } = await action();
      if (error) throw error;
      await refresh(roomId);
    } catch (error) {
      setNotice(error.message || label + ' işlemi tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  };

  const createRoom = async event => {
    event.preventDefault();
    if (gameMode === 'story_chain') {
      const cleanTopic = topic.trim();
      const duration = Number(turnDuration);
      const totalDuration = Number(gameDuration);
      if (!Number.isInteger(totalDuration) || totalDuration < MIN_GAME_SECONDS || totalDuration > MAX_GAME_SECONDS) { setNotice('Toplam oyun süresi 60–7200 saniye arasında olmalı.'); return; }
      if (cleanTopic.length < 10 || cleanTopic.length > 500) { setNotice('Hikâye konusu 10–500 karakter arasında olmalı.'); return; }
      if (!Number.isInteger(duration) || duration < MIN_STORY_TURN_SECONDS || duration > MAX_TURN_SECONDS) { setNotice('Oyuncu başına süre 10–300 saniye arasında olmalı.'); return; }
      setBusy(true); setNotice('');
      try {
        const { data, error } = await supabase.rpc('create_story_chain_room', { p_title: title.trim() || 'Hikâye Zinciri', p_topic: cleanTopic, p_turn_duration_seconds: duration, p_total_duration_seconds: totalDuration });
        if (error) throw error;
        if (data?.room_id) setRoomId(data.room_id);
      } catch (error) { setNotice(error.message || 'Hikâye odası oluşturulamadı.'); }
      finally { setBusy(false); }
      return;
    }
    const count = Number(playerLimit);
    const score = Number(points);
    const duration = unlimitedTurn ? null : Number(turnDuration);
    const totalDuration = Number(gameDuration);
    const cleanSeed = seedWord.trim();
    if (!Number.isInteger(totalDuration) || totalDuration < MIN_GAME_SECONDS || totalDuration > MAX_GAME_SECONDS) { setNotice('Toplam oyun süresi 60–7200 saniye arasında olmalı.'); return; }
    if (!Number.isInteger(count) || count < 2 || count > MAX_PLAYERS) {
      setNotice('Oyuncu sayısı 2–50 arasında olmalı.'); return;
    }
    if (!cleanSeed || cleanSeed.length > 40 || !/^\p{L}+$/u.test(cleanSeed)) {
      setNotice('Başlangıç kelimesi yalnızca harflerden oluşan tek bir kelime olmalı.'); return;
    }
    if (duration !== null && (!Number.isInteger(duration) || duration < MIN_TURN_SECONDS || duration > MAX_TURN_SECONDS)) {
      setNotice('Tur süresi 3–300 saniye arasında olmalı veya süresiz seçilmeli.'); return;
    }
    if (!Number.isInteger(score) || score < 0 || score > 1000) {
      setNotice('Kelime puanı 0–1000 arasında olmalı.'); return;
    }

    setBusy(true);
    setValidating(true);
    setNotice('Başlangıç kelimesi TDK sözlüğünde doğrulanıyor…');
    try {
      await validateDictionaryWord(cleanSeed);
      const { data, error } = await supabase.rpc('create_word_chain_room', {
        p_title: title,
        p_max_players: count,
        p_chain_seed_word: cleanSeed,
        p_turn_duration_seconds: duration,
        p_points_per_word: score,
        p_require_unique_words: uniqueWords,
        p_rules: rules,
        p_total_duration_seconds: totalDuration
      });
      if (error) throw error;
      if (data?.room_id) setRoomId(data.room_id);
    } catch (error) {
      setNotice(error.message || 'Oda oluşturulamadı.');
    } finally {
      setBusy(false);
      setValidating(false);
    }
  };

  const joinRoom = async event => {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    const { data, error } = await supabase.rpc('join_word_chain_room', { p_invite_code: joinCode.trim() });
    setBusy(false);
    if (error) setNotice(error.message);
    else setRoomId(data);
  };

  const submitWord = async event => {
    event.preventDefault();
    if (!word.trim() || !isMyTurn) return;
    const candidate = word.trim();
    setBusy(true);
    setValidating(true);
    setNotice('Kelime TDK sözlüğünde kontrol ediliyor…');
    try {
      await validateDictionaryWord(candidate);
      const { error } = await supabase.rpc('submit_word_chain_room_word', {
        p_room_id: roomId,
        p_word: candidate
      });
      if (error) throw error;
      setWord('');
      setNotice('Kelime TDK tarafından doğrulandı ve zincire eklendi. Sıran devam ediyor.');
      await refresh(roomId);
    } catch (error) {
      setNotice(error.message || 'Kelime doğrulanamadı.');
    } finally {
      setBusy(false);
      setValidating(false);
    }
  };

  const submitStory = async event => {
    event.preventDefault();
    if (!storyText.trim() || !isMyTurn) return;
    setBusy(true); setNotice('');
    try {
      const { error } = await supabase.rpc('submit_story_chain_contribution', { p_room_id: roomId, p_text: storyText.trim() });
      if (error) throw error;
      setStoryText(''); setNotice('Katkın hikâyeye eklendi. Sıra sonraki yazara geçti.'); await refresh(roomId);
    } catch (error) { setNotice(error.message || 'Hikâye katkın gönderilemedi.'); }
    finally { setBusy(false); }
  };

  const finishTurn = () => run('Turu bitir', () =>
    supabase.rpc('finish_word_chain_room_turn', { p_room_id: roomId })
  );

  if (!room) return (
    <section className="word-room-page">
      <div className="word-room-heading">
        <button type="button" className="text-button" onClick={onBack}>← Geri dön</button>
        <span className="eyebrow">ORTAK ROMAN · OYUN KÜTÜPHANESİ</span>
        <h1>Canlı Oyunlar</h1>
        <p>Bir oyun seç, kurallarını keşfet ve diğer yazarlarla aynı masada buluş.</p>
      </div>

      {!selectedGame ? <section className="live-game-catalog" aria-label="Oyun türleri">
        <div className="live-game-catalog-intro"><span className="eyebrow">OYUNLAR</span><h2>Bugün hangi oyunu oynayalım?</h2><p>Her oyun kendi kuralları ve temposuyla seni bekliyor.</p></div>
        <div className="live-game-catalog-grid">
          <button type="button" className="live-game-card live-game-card-word" onClick={() => setSelectedGame('word_chain')}>
            <span className="live-game-card-index">01 · KELİME OYUNU</span><span className="live-game-card-art" aria-hidden="true">A<span>→</span>Z</span>
            <strong>Kelime Zinciri</strong><p>Son harften yeni kelimeler üret. Sıranı kullan, puanları topla ve zinciri uzat.</p><span className="live-game-card-meta">2–50 oyuncu · Süreli veya süresiz</span><span className="live-game-card-action">Oyunu keşfet <b>→</b></span>
          </button>
          <button type="button" className="live-game-card live-game-card-story" onClick={() => setSelectedGame('story_chain')}>
            <span className="live-game-card-index">02 · YARATICI OYUN</span><span className="live-game-card-art" aria-hidden="true">“ ”</span>
            <strong>Hikâye Zinciri</strong><p>Dört yazar, tek konu ve sırayla eklenen bölümler. Ortak bir hikâyenin sonunu birlikte yazın.</p><span className="live-game-card-meta">4 oyuncu · Süreli turlar</span><span className="live-game-card-action">Oyunu keşfet <b>→</b></span>
          </button>
          <button type="button" className="live-game-card live-game-card-hangman" onClick={() => setSelectedGame('hangman')}>
            <span className="live-game-card-index">03 · TAHMİN OYUNU</span><span className="live-game-card-art" aria-hidden="true">_ _ _ _</span>
            <strong>Adam Asmaca</strong><p>Gizli kelimeyi harf harf çöz. Doğru tahminler, hız bonusları ve çok turlu rekabet.</p><span className="live-game-card-meta">Çok oyunculu · Skor tablosu</span><span className="live-game-card-action">Oyunu keşfet <b>→</b></span>
          </button>
        </div>
      </section> : <section className="live-game-detail" aria-live="polite">
        <button type="button" className="text-button" onClick={() => { setSelectedGame(''); setShowCreateForm(false); }}>← Tüm oyunlara dön</button>
        <span className="eyebrow">{selectedGame === 'hangman' ? 'TAHMİN VE REKABET' : selectedGame === 'story_chain' ? 'BİRLİKTE ANLAT' : 'KELİME DAĞARCIĞINI KONUŞTUR'}</span>
        <h2>{selectedGame === 'hangman' ? 'Adam Asmaca' : selectedGame === 'story_chain' ? 'Hikâye Zinciri' : 'Kelime Zinciri'}</h2>
        <p>{selectedGame === 'hangman' ? 'Sistemin gizlice seçtiği kelimeyi diğer oyuncularla birlikte bul. Her doğru harf puan kazandırır; kelimeyi ilk çözen oyuncu ek puan ve hız bonusu alır. Maç sonunda skor tablosu ve bulunan kelimelerin geçmişi gösterilir.' : selectedGame === 'story_chain' ? 'Dört yazar aynı başlangıç konusundan yola çıkar. Her oyuncu sırası geldiğinde hikâyeye yeni bir bölüm ekler. Süre dolduğunda ortaya çıkan ortak anlatıyı ve katkıları birlikte görün.' : 'Başlangıç kelimesinin son harfiyle yeni kelimeler üret. TDK sözlük kontrolü, isteğe bağlı tekrar yasağı, tur süresi ve puan ayarlarıyla kendi odanı kur.'}</p>
        <div className="live-game-detail-facts">
          {(selectedGame === 'hangman' ? ['Sistem tarafından seçilen gizli kelimeler','3, 5 veya 10 turluk maçlar','Doğru harf + kelime + hız puanı','Canlı skor tablosu ve tur geçmişi'] : selectedGame === 'story_chain' ? ['Tam 4 oyuncu','Ortak konu ve sırayla yazım','Oyuncu başına süre','Katkı ve oyun geçmişi'] : ['2–50 oyuncu','TDK sözlük doğrulaması','Tur ve toplam oyun süresi','Puan ve tekrar kuralları']) .map(item => <span key={item}>✦ {item}</span>)}
        </div>
        {!showCreateForm && <button type="button" className="button live-game-detail-cta" onClick={() => {
          if (selectedGame === 'hangman') { onOpenHangman(); return; }
          setGameMode(selectedGame);
          setTitle(selectedGame === 'story_chain' ? 'Hikâye Zinciri' : 'Canlı Kelime Zinciri');
          if (selectedGame === 'story_chain') { setPlayerLimit(STORY_PLAYERS); setTurnDuration('60'); setGameDuration('600'); setUnlimitedTurn(false); }
          setShowCreateForm(true);
        }}>{selectedGame === 'hangman' ? 'Adam Asmaca odalarına geç' : 'Oda kurmaya başla'} <span aria-hidden="true">→</span></button>}
        {showCreateForm && <div className="live-game-setup-heading"><strong>Yeni {selectedGame === 'story_chain' ? 'Hikâye Zinciri' : 'Kelime Zinciri'} odası</strong><span>Oyun ayarlarını belirle ve davet kodunu paylaş.</span></div>}
      </section>}

      {pendingInvites.length > 0 && <section className="word-room-lobby-section"><div className="word-room-section-title"><h2>Bekleyen oyun davetleri</h2><span>{pendingInvites.length} davet</span></div>{pendingInvites.map(invite => <article className="word-room-lobby-item" key={invite.invite_id}><div><strong>{invite.title}</strong><small>{invite.inviter_name} seni {invite.game_mode === "story_chain" ? "Hikâye Zinciri" : "Kelime Zinciri"} oyununa çağırıyor · {invite.invite_code}</small></div><button type="button" className="button light" disabled={busy} onClick={() => respondInvite(invite,false)}>Reddet</button><button type="button" className="button" disabled={busy} onClick={() => respondInvite(invite,true)}>Katıl</button></article>)}</section>}
      {showCreateForm && <div className="live-game-setup-back"><button type="button" className="text-button" onClick={() => setShowCreateForm(false)}>← Oyun bilgilerine dön</button></div>}
      <div className="word-room-lobby-grid">
        {showCreateForm && <form className="word-room-card word-room-create" onSubmit={createRoom}>
          <div className="word-room-card-heading">
            <span className="eyebrow">YENİ ODA</span>
            <h2>Oyunun kurallarını belirle.</h2>
            <p>Kelime zinciri veya dört kişilik hikâye zinciri kur. Davet kodunu paylaş ve oyunu başlat.</p>
          </div>

          <section className="word-room-form-section">
            <div className="word-room-form-section-title"><span>01</span><div><h3>Oyun türü</h3><p>Nasıl bir oyun oynamak istiyorsunuz?</p></div></div>
            <div className="word-room-mode-picker">
              <button type="button" className={gameMode === 'word_chain' ? 'is-selected' : ''} onClick={() => { setGameMode('word_chain'); setTitle('Canlı Kelime Zinciri'); }}>
                <strong>Kelime Zinciri</strong><span>Son harfle başlayan, TDK doğrulamalı kelimeler</span>
              </button>
              <button type="button" className={gameMode === 'story_chain' ? 'is-selected' : ''} onClick={() => { setGameMode('story_chain'); setTitle('Hikâye Zinciri'); setPlayerLimit(STORY_PLAYERS); setTurnDuration('60'); setGameDuration('600'); setUnlimitedTurn(false); }}>
                <strong>Hikâye Zinciri</strong><span>Dört kişi, ortak konu ve süreli hikâye yazımı</span>
              </button>
            </div>
          </section>
          {gameMode === 'story_chain' ? (
            <>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>02</span><div><h3>Hikâyenin konusu</h3><p>Dört yazarın birlikte işleyeceği tema</p></div></div>
                <label>Oda adı<input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} /></label>
                <label>Ortak konu / başlangıç durumu<textarea rows="4" maxLength="500" value={topic} onChange={e => setTopic(e.target.value)} placeholder="Örn. Fırtınalı bir gecede dört yabancı, terk edilmiş bir tren istasyonunda karşılaşır. Herkesin sakladığı bir sır vardır…" /><small>Hikâyenin dünyasını ve başlangıç durumunu belirle. Her oyuncu bu konuyu takip ederek anlatıyı devam ettirecek.</small></label>
              </section>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>03</span><div><h3>Oyuncu sırası ve süre</h3><p>Her yazara eşit süre verilir</p></div></div>
                <div className="word-room-turn-preview"><strong>4 oyuncu · {turnDuration} saniye / kişi</strong><span>Oyuncular sırayla hikâyeye bir metin bölümü ekler. Katkı gönderildiğinde veya süre dolduğunda sıra otomatik olarak sonraki yazara geçer.</span></div>
                <label>Oyuncu başına süre (saniye)<input type="number" min={MIN_STORY_TURN_SECONDS} max={MAX_TURN_SECONDS} step="1" value={turnDuration} onChange={e => setTurnDuration(e.target.value)} /><small>10–300 saniye. Her turda aynı süre uygulanır.</small></label>
              </section>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>04</span><div><h3>Toplam oyun süresi</h3><p>Oyun başladığında geri sayım başlar</p></div></div>
                <label>Oyunun tamamı (saniye)<input type="number" min={MIN_GAME_SECONDS} max={MAX_GAME_SECONDS} step="1" value={gameDuration} onChange={e => setGameDuration(e.target.value)} /><small>60–7200 saniye. Süre dolduğunda oyun otomatik sona erer. Duraklatıldığında bu süre de durur.</small></label>
                <div className="word-room-turn-preview"><strong>Toplam: {formatDuration(Number(gameDuration) * 1000)}</strong><span>Bu süre, oyuncu başına tur süresinden bağımsızdır.</span></div>
              </section>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>05</span><div><h3>Yazım kuralları</h3><p>Hikâyenin bütünlüğünü koruyun</p></div></div>
                <p className="word-room-story-guidance">Anlamsız kelime dizileri yerine konuya uygun, anlamlı cümleler ve olaylar yazın. Önceki katkıyı okuyup hikâyeyi tutarlı biçimde devam ettirin. Her turda en az 8 kelimelik bir bölüm yazılması gerekir.</p>
              </section>
            </>
          ) : (
            <>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>02</span><div><h3>Oyun bilgileri</h3><p>Oda adı ve zincirin başlangıcı</p></div></div>
                <label>Oda adı<input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} /></label>
                <div className="word-room-form-grid">
                  <label>Başlangıç kelimesi<input value={seedWord} maxLength={40} onChange={e => setSeedWord(e.target.value)} placeholder="Örn. elma" /><small>İlk oyuncu bu kelimenin son harfiyle başlayan bir kelime yazar.</small></label>
                  <label>Oyuncu sayısı<input type="number" min="2" max={MAX_PLAYERS} step="1" value={playerLimit} onChange={e => setPlayerLimit(e.target.value)} /><small>Oyun bu sayıya ulaştığında başlatılabilir.</small></label>
                </div>
              </section>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>03</span><div><h3>Tur süresi</h3><p>Her oyuncuya verilecek süre</p></div></div>
                <label className="word-room-check"><input type="checkbox" checked={unlimitedTurn} onChange={e => setUnlimitedTurn(e.target.checked)} /> Süre sınırı olmasın</label>
                {!unlimitedTurn && <label>Oyuncu başına tur süresi (saniye)<input type="number" min={MIN_TURN_SECONDS} max={MAX_TURN_SECONDS} step="1" value={turnDuration} onChange={e => setTurnDuration(e.target.value)} /><small>Her oyuncu bu süre içinde istediği kadar geçerli kelime yazabilir.</small></label>}
                <div className="word-room-turn-preview"><strong>{unlimitedTurn ? 'Süresiz tur' : turnDuration + ' saniyelik tur'}</strong><span>{unlimitedTurn ? 'Oyuncu, turunu bitir düğmesine basınca sıra geçer.' : 'Süre dolunca otomatik olarak sıradaki oyuncuya geçilir.'}</span></div>
              </section>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>04</span><div><h3>Toplam oyun süresi</h3><p>Oyun başladığında geri sayım başlar</p></div></div>
                <label>Oyunun tamamı (saniye)<input type="number" min={MIN_GAME_SECONDS} max={MAX_GAME_SECONDS} step="1" value={gameDuration} onChange={e => setGameDuration(e.target.value)} /><small>60–7200 saniye. Süre dolduğunda oyun otomatik sona erer. Duraklatıldığında bu süre de durur.</small></label>
                <div className="word-room-turn-preview"><strong>Toplam: {formatDuration(Number(gameDuration) * 1000)}</strong><span>Bu süre, oyuncu başına tur süresinden bağımsızdır.</span></div>
              </section>
              <section className="word-room-form-section">
                <div className="word-room-form-section-title"><span>05</span><div><h3>Skor ve kurallar</h3><p>Geçerli kelimelerin puanı</p></div></div>
                <label>Her geçerli kelime kaç puan?<input type="number" min="0" max="1000" step="1" value={points} onChange={e => setPoints(e.target.value)} /></label>
                <label className="word-room-check"><input type="checkbox" checked={uniqueWords} onChange={e => setUniqueWords(e.target.checked)} /> Aynı kelime tekrar kullanılamasın</label>
                <label>Ek oyun kuralları<textarea rows="3" maxLength="1000" value={rules} onChange={e => setRules(e.target.value)} placeholder="Oyuncuların uyması gereken ek kurallar…" /></label>
              </section>
            </>
          )}
          <button className="button" disabled={busy}>{busy ? 'Oluşturuluyor…' : validating ? 'Sözlükte doğrulanıyor…' : gameMode === 'story_chain' ? 'Hikâye odasını oluştur' : 'Kelime zinciri odasını oluştur'}</button>
        </form>}

        <form className="word-room-card word-room-join" onSubmit={joinRoom}>
          <span className="word-room-join-icon" aria-hidden="true">↗</span>
          <span className="eyebrow">DAVET KODU</span>
          <h2>Bir oyuna katıl.</h2>
          <p>Moderatörün paylaştığı altı karakterli kodu gir.</p>
          <label>Oda kodu<input value={joinCode} maxLength="6" onChange={e => setJoinCode(e.target.value.toUpperCase())} placeholder="ÖRN. A1B2C3" /></label>
          <button className="button" disabled={busy || joinCode.trim().length !== 6}>Odaya katıl</button>
        </form>
      </div>
      {gameHistory.length > 0 && <section className="word-room-lobby-history"><div className="word-room-section-title"><h2>Oyun geçmişim</h2><span>{gameHistory.length} tamamlanan oyun</span></div>{gameHistory.map(game => <article className="word-room-history-item" key={game.room_id}><div><strong>{game.title}</strong><small>{game.game_mode === "story_chain" ? "Hikâye Zinciri" : "Kelime Zinciri"} · {game.finished_at ? new Date(game.finished_at).toLocaleString("tr-TR") : ""} · {game.player_count} oyuncu</small></div><div><b>{game.game_mode === "story_chain" ? (game.my_contributions || 0) + " bölüm katkısı" : (game.my_score ?? 0) + " puan"}</b><small>{game.winner_name ? "Birinci: " + game.winner_name : ""}{game.results?.length ? " · " + game.results.slice(0,3).map(result => result.rank + ". " + result.display_name + (game.game_mode === "story_chain" ? " (" + result.contributions + " bölüm / " + result.word_count + " kelime)" : " (" + result.score + " puan)")).join(" · ") : ""}</small></div></article>)}</section>}
      {notice && <p className="word-room-notice" role="status">{notice}</p>}
    </section>
  );

  const statusLabel = room.status === 'waiting' ? 'Oyuncular bekleniyor'
    : room.status === 'running' ? 'Oyun devam ediyor'
      : room.status === 'paused' ? 'Oyun duraklatıldı' : 'Oyun tamamlandı';
  const turnNumber = (Number(roomState.current_round || 1) - 1) * playerCount + Number(roomState.current_turn_position || 1);

  return (
    <section className="word-room-page">
      <div className="word-room-heading">
        <button type="button" className="text-button" onClick={() => { try { window.localStorage.removeItem('ortak_roman_word_game_room'); } catch {} setRoomId(''); setRoomState(null); onBack?.(); }}>← Oyun listesine dön</button>
        <div className="word-room-invite-code"><span>{isStoryMode ? 'HİKÂYE ZİNCİRİ DAVET KODU' : 'CANLI KELİME ZİNCİRİ DAVET KODU'}</span><strong>{room.invite_code}</strong><small>Arkadaşların bu kodu “Bir oyuna katıl” alanına girebilir.</small><button type="button" className="button light" onClick={copyRoomCode}>Kodu kopyala</button><button type="button" className="button" onClick={shareRoomLink}>{copiedShare ? "Bağlantı kopyalandı" : "Davet bağlantısını kopyala"}</button></div>
        <h1>{room.title}</h1>
        <p>{statusLabel} · Tur {roomState.current_round || 1}</p>
      </div>

      <div className="word-room-main-grid">
        <div className="word-room-play">
          {isStoryMode ? (
            <div className="word-room-story-topic">
              <span className="eyebrow">ORTAK HİKÂYENİN KONUSU</span>
              <p>{room.topic}</p>
              <small>Önceki bölümleri okuyup anlatıyı bu konuya bağlı kalarak devam ettir.</small>
            </div>
          ) : (
            <div className="word-room-chain-current">
              <span className="eyebrow">KELİME ZİNCİRİNİN SON HALKASI</span>
              <strong>{currentWord}</strong>
              {latestWordEntry && <small className="word-room-last-word-author">Bu kelimeyi {latestWordEntry.display_name} yazdı</small>}
              <p>{isMyTurn && myTurnWords > 0 ? 'Bu turdaki kelimeler ' : 'Sıradaki kelime '}<b>{(isMyTurn ? turnRequiredLetter : nextLetter).toLocaleUpperCase('tr-TR')}</b> harfiyle başlamalı.</p>
            </div>
          )}

          <div className="word-room-total-clock">
            <span>TOPLAM OYUN SÜRESİ</span>
            <strong>{room.status === 'running' || room.status === 'paused' ? formatDuration(gameRemainingMs) : room.status === 'finished' ? '00:00' : formatDuration(Number(room.total_duration_seconds || 0) * 1000)}</strong>
            <small>{room.status === 'waiting' ? 'Oyun başladığında geri sayım başlar' : room.status === 'paused' ? 'Oyun duraklatıldı · süre işlemiyor' : room.status === 'finished' ? 'Oyun sona erdi' : 'Oyun için kalan süre'}</small>
          </div>
          <div className={'word-room-clock ' + (isMyTurn ? 'is-my-turn' : '')}>
            <span>{room.status === 'running' ? 'AKTİF OYUNCU' : 'OYUN DURUMU'}</span>
            <strong>{room.status === 'running' ? (remainingMs == null ? '∞' : (remainingMs / 1000).toFixed(1)) : room.status === 'paused' ? 'DURAKLATILDI' : room.status === 'finished' ? 'BİTTİ' : '—'}</strong>
            <small>{room.status === 'running' ? (isMyTurn ? (isStoryMode ? 'Şimdi senin yazma sıran' : 'Şimdi senin sıran · istediğin kadar kelime yaz') : (activePlayer?.display_name || 'Sıradaki oyuncu') + (isStoryMode ? ' yazıyor' : ' oynuyor')) : room.status === 'waiting' ? 'Oyuncular tamamlandığında moderatör başlatabilir' : statusLabel}</small>
          </div>

          {room.status === 'running' && (
            isStoryMode ? (
              <div className="word-room-submit-panel word-room-story-submit">
                <div className="word-room-section-title"><h2>{isMyTurn ? 'Hikâyeyi devam ettir' : 'Sıranı bekle'}</h2><span>{isMyTurn ? 'Şimdi sen yazıyorsun' : 'Tur ' + turnNumber}</span></div>
                {isMyTurn ? (
                  <form className="word-room-submit" onSubmit={submitStory}>
                    <label htmlFor="word-room-story-text">Hikâyeye ekleyeceğin bölüm</label>
                    <textarea id="word-room-story-text" rows="8" maxLength="2000" value={storyText} onChange={e => setStoryText(e.target.value)} disabled={busy} placeholder="Önceki bölümün devamını yaz… Karakterleri, olayları ve konuyu tutarlı biçimde ilerlet." />
                    <small>{storyText.trim() ? storyText.trim().split(/\s+/).length : 0} / 250 kelime · En az 8 kelime ve 40 karakter yazmalısın. Katkıyı gönderdiğinde sıran sonraki yazara geçer.</small>
                    <button className="button" disabled={busy || storyText.trim().length < 40 || storyText.trim().split(/\s+/).filter(Boolean).length < 8}>{busy ? 'Gönderiliyor…' : 'Katkıyı gönder ve sırayı geçir'}</button>
                  </form>
                ) : <p className="word-room-story-wait">Hikâyenin önceki bölümlerini okuyabilir, sıra sana geldiğinde devam edebilirsin.</p>}
                {(isMyTurn || isModerator) && <button type="button" className="button light word-room-end-turn" disabled={busy} onClick={finishTurn}>{isStoryMode ? (isModerator && !isMyTurn ? 'Aktif oyuncunun turunu geç' : 'Bu turu pas geç') : 'Turumu bitir ve sırayı geçir'}</button>}
              </div>
            ) : (
              <div className="word-room-submit-panel">
                <div className="word-room-section-title"><h2>{isMyTurn ? 'Zinciri devam ettir' : 'Sıranı bekle'}</h2><span>{isMyTurn ? myTurnWords + ' kelime yazdın' : 'Tur ' + turnNumber}</span></div>
                <form className="word-room-submit" onSubmit={submitWord}>
                  <label htmlFor="word-room-word">{isMyTurn ? 'Bu tur için aynı harfle başlayan kelime' : 'Sıra sende olduğunda kelime yazabilirsin'}</label>
                  <div>
                    <input id="word-room-word" value={word} maxLength="40" onChange={e => setWord(e.target.value)} disabled={!isMyTurn || busy || turnWordLimitReached} placeholder={isMyTurn ? turnRequiredLetter.toLocaleUpperCase('tr-TR') + ' harfiyle başlayan kelime…' : 'Sıranı bekle…'} />
                    <button className="button" disabled={!isMyTurn || busy || turnWordLimitReached || !word.trim()}>{validating ? 'Sözlükte kontrol…' : 'Kelimeyi ekle'}</button>
                  </div>
                  <small>{isMyTurn ? (turnWordLimitReached ? 'Üç kelime hakkını kullandın. Turunu bitirebilirsin.' : 'Bu turda en fazla 3 kelime yazabilirsin; hepsi aynı harfle başlamalı. ' + (remainingMs == null ? 'Süre sınırı yok.' : 'Kalan süre: ' + Math.ceil(remainingMs / 1000) + ' saniye.')) : 'Diğer oyuncuların kelimeleri anlık olarak burada görünür.'}</small>
                </form>
                {isMyTurn && <button type="button" className="button light word-room-end-turn" disabled={busy} onClick={finishTurn}>Turumu bitir ve sırayı geçir</button>}
              </div>
            )
          )}

          {room.status === "finished" && <section className="word-room-result"><span className="eyebrow">OYUN SONUÇLANDI</span><h2>{isStoryMode ? "Ortak hikâye tamamlandı" : "Kelime zinciri tamamlandı"}</h2><p>{players.length} oyuncu · {entries.length} {isStoryMode ? "hikâye katkısı" : "geçerli kelime"} · {room.finished_at ? new Date(room.finished_at).toLocaleString("tr-TR") : "Tamamlandı"}</p><ol>{[...players].sort((a,b) => isStoryMode ? entries.filter(e=>e.player_id===b.user_id).length-entries.filter(e=>e.player_id===a.user_id).length || a.position-b.position : b.score-a.score || a.position-b.position).map((player,index) => <li key={player.user_id}><b>{index+1}.</b><strong>{player.display_name}</strong><span>{isStoryMode ? entries.filter(e=>e.player_id===player.user_id).length + " bölüm · " + entries.filter(e=>e.player_id===player.user_id).reduce((sum,e)=>sum + (e.word || "").trim().split(/\s+/).filter(Boolean).length,0) + " kelime" : player.score + " puan"}</span></li>)}</ol></section>}
          <div className="word-room-timeline">
            <div className="word-room-section-title"><h2>{isStoryMode ? 'Birlikte yazılan hikâye' : 'Kelime akışı'}</h2><span>{entries.length} {isStoryMode ? 'bölüm' : 'geçerli kelime'}</span></div>
            {entries.length ? (
              isStoryMode ? (
                <div className="word-room-story-pages">{entries.map(entry => (
                  <article key={entry.slot_number} className="word-room-story-entry">
                    <div className="word-room-story-entry-meta"><strong>{entry.display_name}</strong><span>Tur {entry.turn_number}</span><time>{entry.submitted_at ? new Date(entry.submitted_at).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'}) : ''}</time></div>
                    <p>{entry.word}</p>
                  </article>
                ))}</div>
              ) : (
                <ol>{entries.map(entry => (
                  <li key={entry.slot_number}>
                    <span>{entry.slot_number}</span>
                    <div><strong>{entry.display_name}</strong><small>Tur {entry.turn_number} · {entry.word_index_in_turn}. kelime</small></div>
                    <b className="word-room-word-value">{entry.word || 'Kelime görünmüyor'}</b>
                    <em>+{entry.points}</em>
                  </li>
                ))}</ol>
              )
            ) : <p className="word-room-empty">{isStoryMode ? 'İlk oyuncu katkısını gönderdiğinde hikâye burada başlayacak.' : 'İlk oyuncu başlangıç kelimesinin son harfiyle yeni bir kelime yazdığında zincir burada başlayacak.'}</p>}
          </div>
        </div>

        <aside className="word-room-sidebar">
          <div className="word-room-card">
            <span className="eyebrow">OYUNCULAR</span>
            <h2>{isStoryMode ? 'Yazar sırası' : 'Skor tablosu'}</h2>
            <ol className="word-room-scores">{[...players].sort((a, b) => isStoryMode ? a.position - b.position : b.score - a.score || a.position - b.position).map((player, index) => {
              const contributionCount = entries.filter(entry => entry.player_id === player.user_id).length;
              return (
                <li key={player.user_id} className={player.position === roomState.current_turn_position && room.status === 'running' ? 'is-active' : ''}>
                  <span>{index + 1}</span><strong>{player.display_name}{player.user_id === userId ? ' (sen)' : ''}{player.position === roomState.current_turn_position && room.status === 'running' ? ' · sırada' : ''}</strong><b>{isStoryMode ? contributionCount + ' bölüm' : player.score}</b>
                </li>
              );
            })}</ol>
          </div>

          <div className="word-room-card word-room-settings">
            <span className="eyebrow">OYUN KURALLARI</span>
            {isStoryMode ? (
              <>
                <p>Mod: <b>Hikâye Zinciri</b></p>
                <p>Katılımcı: <b>4 yazar</b></p>
                <p>Tur süresi: <b>{room.turn_duration_seconds} saniye / kişi</b></p>
                <p>Toplam oyun: <b>{Math.floor(room.total_duration_seconds / 60)} dk {room.total_duration_seconds % 60 ? room.total_duration_seconds % 60 + ' sn' : ''}</b></p>
                <p>Her turda en az 8 kelimelik bir hikâye bölümü yazılır.</p>
              </>
            ) : (
              <>
                <p>Başlangıç kelimesi: <b>{room.chain_seed_word}</b></p>
                <p>Tur süresi: <b>{room.turn_duration_seconds == null ? 'Süresiz' : room.turn_duration_seconds + ' saniye'}</b></p>
                <p>Toplam oyun: <b>{Math.floor(room.total_duration_seconds / 60)} dk {room.total_duration_seconds % 60 ? room.total_duration_seconds % 60 + ' sn' : ''}</b></p>
                <p>Geçerli kelime: <b>{room.points_per_word} puan</b></p>
                <p>{room.require_unique_words ? 'Kelimeler tekrar kullanılamaz.' : 'Tekrar eden kelimelere izin verilir.'}</p>
                <p>{room.rules || 'Ek kural belirtilmedi.'}</p>
              </>
            )}
            {isModerator && <div className="word-room-moderator-actions">
              {room.status === 'waiting' && <button type="button" className="button" disabled={busy || playerCount !== room.max_players} onClick={() => run('Başlat', () => supabase.rpc('start_word_chain_room', { p_room_id: roomId }))}>Oyunu başlat</button>}
              {room.status === 'running' && <button type="button" className="button light" disabled={busy} onClick={() => run('Duraklat', () => supabase.rpc('pause_word_chain_room', { p_room_id: roomId }))}>Oyunu duraklat</button>}
              {room.status === 'paused' && <button type="button" className="button" disabled={busy} onClick={() => run('Sürdür', () => supabase.rpc('resume_word_chain_room', { p_room_id: roomId }))}>Oyuna devam et</button>}
              {room.status !== 'finished' && <button type="button" className="button light danger-button" disabled={busy} onClick={() => run('Bitir', () => supabase.rpc('end_word_chain_room', { p_room_id: roomId }))}>Oyunu bitir</button>}
            </div>}
          </div>
          {isModerator && room.status === 'waiting' && <div className="word-room-card word-room-author-invites"><span className="eyebrow">YAZAR DAVETİ</span><h2>Ortak Roman yazarlarını çağır.</h2><div className="word-room-author-search"><input value={authorSearch} onChange={event => setAuthorSearch(event.target.value)} placeholder="Yazar adı ara…" /><button type="button" className="button" disabled={inviteSearchBusy || authorSearch.trim().length < 2} onClick={searchAuthors}>{inviteSearchBusy ? 'Aranıyor…' : 'Ara'}</button></div>{authorResults.map(author => <div className="word-room-author-result" key={author.id}><span>{author.display_name}</span><button type="button" className="button light" disabled={Boolean(invitingAuthorId)} onClick={() => sendAuthorInvite(author)}>{invitingAuthorId === author.id ? 'Gönderiliyor…' : 'Davet et'}</button></div>)}<small>Yalnızca kayıtlı yazar hesapları aranır. Davet, yazarın Canlı Oyunlar alanında görünür.</small></div>}
        </aside>
      </div>
      {notice && <p className="word-room-notice" role="status">{notice}</p>}
    </section>
  );
}
