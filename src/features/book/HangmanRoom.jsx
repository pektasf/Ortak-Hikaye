import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import './hangman-room.css';

const ALPHABET = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ'.split('');

function HangmanDrawing({ mistakes }) {
  return <svg className="hangman-drawing" viewBox="0 0 220 220" role="img" aria-label={'Adam asmaca çizimi: ' + mistakes + ' yanlış tahmin'}>
    <path d="M25 198H190M65 198V22H150V43" />
    {mistakes > 0 && <circle cx="150" cy="61" r="18" />}
    {mistakes > 1 && <path d="M150 79V135" />}
    {mistakes > 2 && <path d="M150 94L122 119" />}
    {mistakes > 3 && <path d="M150 94L178 119" />}
    {mistakes > 4 && <path d="M150 135L125 171" />}
    {mistakes > 5 && <path d="M150 135L175 171" />}
  </svg>;
}

export default function HangmanRoom({ userId, onBack, initialInviteCode = '', onInviteConsumed = () => {} }) {
  const [roomId, setRoomId] = useState(() => {
    try { return window.localStorage.getItem('ortak_roman_hangman_room') || ''; } catch { return ''; }
  });
  const [roomState, setRoomState] = useState(null);
  const [title, setTitle] = useState('Adam Asmaca');
  const [playerLimit, setPlayerLimit] = useState(4);
  const [joinCode, setJoinCode] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const room = roomState?.room || null;
  const players = roomState?.players || [];
  const guesses = roomState?.guesses || [];
  const guessedLetters = roomState?.guessed_letters || [];
  const activePlayer = players.find(player => player.user_id === roomState?.active_player_id);
  const isMyTurn = room?.status === 'running' && roomState?.active_player_id === userId;
  const isModerator = room?.moderator_id === userId;
  const maskedWord = roomState?.masked_word || '';
  const isFinished = room?.status === 'finished';
  const usedLetters = useMemo(() => new Set(guessedLetters), [guessedLetters]);

  const refresh = useCallback(async (id = roomId) => {
    if (!id) return;
    const { data, error } = await supabase.rpc('get_hangman_room_status', { p_room_id: id });
    if (error) { setNotice(error.message); return; }
    setRoomState(data);
  }, [roomId]);

  useEffect(() => {
    try {
      if (roomId) window.localStorage.setItem('ortak_roman_hangman_room', roomId);
      else window.localStorage.removeItem('ortak_roman_hangman_room');
    } catch {}
  }, [roomId]);

  useEffect(() => {
    const code = String(initialInviteCode || '').trim().toUpperCase();
    if (!code || roomId) return;
    let active = true;
    (async () => {
      setBusy(true);
      const { data, error } = await supabase.rpc('join_hangman_room', { p_invite_code: code });
      if (!active) return;
      setBusy(false);
      if (error) setNotice(error.message || 'Davet bağlantısı kullanılamadı.');
      else { setRoomId(data); setNotice('Oyun odasına katıldın.'); }
      try { window.localStorage.removeItem('ortak_roman_hangman_invite'); } catch {}
      onInviteConsumed();
    })();
    return () => { active = false; };
  }, [initialInviteCode, roomId, onInviteConsumed]);

  useEffect(() => {
    if (!roomId) return;
    refresh(roomId);
    const timer = window.setInterval(() => refresh(roomId), 1400);
    return () => window.clearInterval(timer);
  }, [roomId, refresh]);

  const createRoom = async event => {
    event.preventDefault();
    setBusy(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('create_hangman_room', {
        p_title: title.trim() || 'Adam Asmaca',
        p_max_players: Number(playerLimit)
      });
      if (error) throw error;
      setRoomId(data.room_id);
      setNotice('Oyun odası oluşturuldu. Davet bağlantısını arkadaşlarınla paylaş.');
    } catch (error) { setNotice(error.message || 'Oda oluşturulamadı.'); }
    finally { setBusy(false); }
  };

  const joinRoom = async event => {
    event.preventDefault();
    setBusy(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('join_hangman_room', { p_invite_code: joinCode.trim().toUpperCase() });
      if (error) throw error;
      setRoomId(data);
    } catch (error) { setNotice(error.message || 'Odaya katılınamadı.'); }
    finally { setBusy(false); }
  };

  const startGame = async () => {
    setBusy(true); setNotice('');
    try {
      const { error } = await supabase.rpc('start_hangman_room', { p_room_id: roomId });
      if (error) throw error;
      await refresh(roomId);
    } catch (error) { setNotice(error.message || 'Oyun başlatılamadı.'); }
    finally { setBusy(false); }
  };

  const guessLetter = async letter => {
    if (!isMyTurn || busy || usedLetters.has(letter)) return;
    setBusy(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('guess_hangman_letter', { p_room_id: roomId, p_letter: letter });
      if (error) throw error;
      setNotice(data?.correct ? letter + ' harfi kelimede var.' : letter + ' harfi kelimede yok.');
      await refresh(roomId);
    } catch (error) { setNotice(error.message || 'Harf tahmini gönderilemedi.'); }
    finally { setBusy(false); }
  };

  const shareRoom = async () => {
    if (!room?.invite_code) return;
    const url = window.location.origin + window.location.pathname + '?hangman_invite=' + encodeURIComponent(room.invite_code);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setNotice('Davet bağlantısı kopyalanamadı.'); }
  };

  const endGame = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('end_hangman_room', { p_room_id: roomId });
    setBusy(false);
    if (error) setNotice(error.message);
    else await refresh(roomId);
  };

  if (!room) return <section className="word-room-page hangman-page">
    <div className="word-room-heading">
      <button type="button" className="text-button" onClick={onBack}>← Canlı oyunlara dön</button>
      <span className="eyebrow">CANLI OYUN MODU</span>
      <h1>Adam Asmaca</h1>
      <p>Gizli kelimeyi birlikte bulun. Her oyuncu sırası geldiğinde bir harf tahmin eder.</p>
    </div>
    <div className="hangman-lobby-grid">
      <form className="word-room-card" onSubmit={createRoom}>
        <span className="eyebrow">YENİ ODA</span>
        <h2>Yeni oyun kur</h2>
        <p>Kelime sözlükten rastgele seçilir. Oyun kurucusu dahil hiç kimse kelimeyi önceden göremez.</p>
        <label>Oda adı<input value={title} maxLength={80} onChange={event => setTitle(event.target.value)} /></label>
        <label>Oyuncu sayısı<select value={playerLimit} onChange={event => setPlayerLimit(Number(event.target.value))}>{[2,3,4,5,6,7,8].map(value => <option key={value} value={value}>{value} oyuncu</option>)}</select></label>
        <button className="button" disabled={busy}>Odayı oluştur</button>
      </form>
      <form className="word-room-card" onSubmit={joinRoom}>
        <span className="eyebrow">DAVET KODU</span>
        <h2>Bir oyuna katıl</h2>
        <p>Arkadaşının paylaştığı altı karakterli oyun kodunu gir.</p>
        <label>Oda kodu<input value={joinCode} maxLength={6} onChange={event => setJoinCode(event.target.value.toUpperCase())} placeholder="ÖRN. A1B2C3" /></label>
        <button className="button" disabled={busy || joinCode.trim().length !== 6}>Odaya katıl</button>
      </form>
    </div>
    {notice && <p className="word-room-notice" role="status">{notice}</p>}
  </section>;

  const correctCount = guesses.filter(item => item.is_correct).length;
  return <section className="word-room-page hangman-page">
    <div className="word-room-heading">
      <button type="button" className="text-button" onClick={() => { setRoomId(''); setRoomState(null); onBack(); }}>← Canlı oyunlara dön</button>
      <span className="eyebrow">ADAM ASMACA · {room.status === 'waiting' ? 'BEKLEME ODASI' : room.status === 'running' ? 'OYUN DEVAM EDİYOR' : 'OYUN TAMAMLANDI'}</span>
      <h1>{room.title}</h1>
      <p>{players.length} / {room.max_players} oyuncu</p>
    </div>

    <div className="hangman-room-layout">
      <main className="word-room-card hangman-board">
        <div className="hangman-board-top">
          <div><span className="eyebrow">KATEGORİ</span><strong>{room.status === 'waiting' ? 'Oyun başlayınca açıklanacak' : roomState?.category || '—'}</strong></div>
          <div><span className="eyebrow">YANLIŞ TAHMİN</span><strong>{room.wrong_guesses} / 6</strong></div>
        </div>
        <HangmanDrawing mistakes={room.wrong_guesses || 0} />
        <div className="hangman-word" aria-label="Gizli kelime">{room.status === 'waiting' ? 'Oyun başlamayı bekliyor' : maskedWord}</div>
        {isFinished && <div className="hangman-result"><strong>{room.winner_id ? 'Kelimeyi buldunuz!' : 'Oyun sona erdi'}</strong><span>Kelime: {maskedWord}</span></div>}
        {room.status === 'waiting' && <div className="hangman-waiting"><p>Kurucu oyunu başlattığında sistem sözlükten gizli bir kelime seçecek.</p>{isModerator && <button className="button" disabled={busy || players.length < 2} onClick={startGame}>Oyunu başlat</button>}</div>}
        {room.status === 'running' && <>
          <div className="hangman-turn"><span>SIRA</span><strong>{activePlayer?.display_name || 'Oyuncu'}</strong>{isMyTurn && <em>Şimdi senin sıran</em>}</div>
          <div className="hangman-alphabet" aria-label="Harf tahminleri">
            {ALPHABET.map(letter => <button key={letter} type="button" disabled={!isMyTurn || busy || usedLetters.has(letter)} className={usedLetters.has(letter) ? (guesses.find(item => item.letter === letter)?.is_correct ? 'is-correct' : 'is-wrong') : ''} onClick={() => guessLetter(letter)}>{letter}</button>)}
          </div>
          <p className="hangman-guidance">{isMyTurn ? 'Bir harf seç. Tahminin ardından sıra sonraki oyuncuya geçecek.' : 'Sıra sana gelince bir harf seçebilirsin.'}</p>
        </>}
        {isModerator && room.status !== 'finished' && <button type="button" className="button light hangman-end" disabled={busy} onClick={endGame}>Oyunu bitir</button>}
      </main>
      <aside className="hangman-side">
        <section className="word-room-card">
          <span className="eyebrow">OYUNCULAR</span>
          <ol className="word-room-scores">{players.map(player => <li key={player.user_id} className={player.user_id === roomState?.active_player_id && room.status === 'running' ? 'is-active' : ''}><span>{player.position}</span><strong>{player.display_name}{player.user_id === room.moderator_id ? ' · Kurucu' : ''}</strong><b>{player.score} puan</b></li>)}</ol>
          {room.status === 'waiting' && <small>Oyun en az iki kişiyle başlayabilir. Oda dolana kadar davet gönderebilirsin.</small>}
        </section>
        <section className="word-room-card">
          <span className="eyebrow">DAVET ET</span>
          <strong className="word-room-code">{room.invite_code}</strong>
          <button type="button" className="button light" onClick={shareRoom}>{copied ? 'Bağlantı kopyalandı' : 'Davet bağlantısını kopyala'}</button>
        </section>
        <section className="word-room-card">
          <span className="eyebrow">TAHMİNLER</span>
          {guesses.length ? <ol className="hangman-guess-list">{guesses.map((guess,index) => <li key={index}><b className={guess.is_correct ? 'is-correct' : 'is-wrong'}>{guess.letter}</b><span>{guess.display_name}</span><small>{guess.is_correct ? 'Doğru' : 'Yanlış'}</small></li>)}</ol> : <p className="word-room-empty">Henüz harf tahmini yapılmadı.</p>}
          <small>{correctCount} doğru harf · {room.wrong_guesses} yanlış harf</small>
        </section>
      </aside>
    </div>
    {notice && <p className="word-room-notice" role="status">{notice}</p>}
  </section>;
}
