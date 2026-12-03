import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import './hangman-room.css';
import './live-games-hangman-editorial.css';
import './hangman-flow-fix.css';
import { getHangmanResultTitle, getHangmanWinner, shouldDiscardRestoredHangmanRoom } from './hangman-state.js';

const ALPHABET = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ'.split('');
const HANGMAN_CATEGORIES = ['Karışık','Doğa','Eşyalar','Ev ve yaşam','Genel','Hayvanlar','Kültür','Mekânlar','Meslekler','Ulaşım','Yiyecekler','Bilim','Teknoloji','Spor','Tarih','Müzik'];

function HangmanDrawing({ mistakes }) {
  const dead = mistakes >= 6;
  return <svg className={'hangman-drawing' + (dead ? ' is-dead' : '')} viewBox="0 0 220 220" role="img" aria-label={'Adam asmaca çizimi: ' + mistakes + ' yanlış tahmin'}>
    <path className="hangman-frame" d="M25 198H190M65 198V22H150V43" />
    {mistakes > 0 && <g className="hangman-part hangman-head"><circle cx="150" cy="61" r="18" /></g>}
    {mistakes > 1 && <path className="hangman-part" d="M150 79V135" />}
    {mistakes > 2 && <path className="hangman-part" d="M150 94L122 119" />}
    {mistakes > 3 && <path className="hangman-part" d="M150 94L178 119" />}
    {mistakes > 4 && <path className="hangman-part" d="M150 135L125 171" />}
    {mistakes > 5 && <path className="hangman-part hangman-last-limb" d="M150 135L175 171" />}
    {dead && <g className="hangman-death-mark"><path d="M143 55l5 5m0-5l-5 5M153 55l5 5m0-5l-5 5" /></g>}
  </svg>;
}
function formatDuration(value) {
  const seconds = Math.max(0, Number(value) || 0);
  return seconds < 60 ? seconds + ' sn' : Math.floor(seconds / 60) + ' dk ' + (seconds % 60) + ' sn';
}

function getAwards(players) {
  const awards = [];
  const best = (key, min = 1) => [...players].filter(p => Number(p[key]) >= min)
    .sort((a,b) => Number(b[key])-Number(a[key]) || a.position-b.position)[0];
  const solver = best('solved_words');
  const letters = best('correct_letters');
  const quick = [...players].filter(p => p.best_solve_seconds !== null && p.best_solve_seconds !== undefined)
    .sort((a,b) => Number(a.best_solve_seconds)-Number(b.best_solve_seconds))[0];
  if (solver) awards.push({label:'Kelime Avcısı',player:solver.display_name,icon:'🏆'});
  if (letters) awards.push({label:'Harf Ustası',player:letters.display_name,icon:'🔤'});
  if (quick) awards.push({label:'Hızlı Zihin',player:quick.display_name,icon:'⚡'});
  return awards;
}

export default function HangmanRoom({ userId, onBack, initialInviteCode = '', onInviteConsumed = () => {} }) {
  const [roomId, setRoomId] = useState(() => {
    try { return window.localStorage.getItem('ortak_roman_hangman_room') || ''; } catch { return ''; }
  });
  const [roomState, setRoomState] = useState(null);
  const [title, setTitle] = useState('Adam Asmaca');
  const [playerLimit, setPlayerLimit] = useState(4);
  const [totalRounds, setTotalRounds] = useState(5);
  const [categoryFilter, setCategoryFilter] = useState('Karışık');
  const [joinCode, setJoinCode] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [wordGuess, setWordGuess] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(20);
  const expiryRequestRef = useRef('');

  const room = roomState?.room || null;
  const players = roomState?.players || [];
  const guesses = roomState?.guesses || [];
  const wordHistory = roomState?.word_history || [];
  const guessedLetters = roomState?.guessed_letters || [];
  const remainingLetterCounts = roomState?.remaining_letter_counts || {};
  const wordGuesses = (roomState?.word_guesses || []).filter(item => item.round_number === room?.current_round);
  const jokerUsed = Boolean(roomState?.joker_used);
  const activePlayer = players.find(player => player.user_id === roomState?.active_player_id);
  const isMyTurn = room?.status === 'running' && roomState?.active_player_id === userId;
  const isModerator = room?.moderator_id === userId;
  const maskedWord = roomState?.masked_word || '';
  const isFinished = room?.status === 'finished';
  const roundReveal = roomState?.round_reveal || null;
  const usedLetters = useMemo(() => new Set(guessedLetters), [guessedLetters]);
  const roundGuesses = useMemo(() => guesses.filter(item => item.round_number === room?.current_round), [guesses, room?.current_round]);
  const roundGuessByLetter = useMemo(() => new Map(roundGuesses.map(item => [item.letter,item])), [roundGuesses]);
  const leaderboard = useMemo(() => [...players].sort((a,b) =>
    Number(b.score)-Number(a.score) ||
    Number(b.solved_words)-Number(a.solved_words) ||
    Number(b.correct_letters)-Number(a.correct_letters) ||
    a.position-b.position
  ), [players]);
  const awards = useMemo(() => getAwards(players), [players]);
  const solvedWords = wordHistory.filter(item => item.solved).length;
  const currentCorrect = roundGuesses.filter(item => item.is_correct).length;
  const currentWrong = roundGuesses.filter(item => !item.is_correct).length;
  const champion = getHangmanWinner(room, leaderboard);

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
    let active = true;
    const loadRoom = async ({ restoring = false } = {}) => {
      const { data, error } = await supabase.rpc('get_hangman_room_status', { p_room_id: roomId });
      if (!active) return;
      if (error) {
        setNotice(error.message);
        return;
      }
      // A finished room is useful as a scoreboard only during the session that
      // ended it. Never resurrect an old finished match from localStorage.
      if (restoring && shouldDiscardRestoredHangmanRoom(data?.room)) {
        try { window.localStorage.removeItem('ortak_roman_hangman_room'); } catch {}
        setRoomState(null);
        setRoomId('');
        setNotice('Önceki oyun sona ermiş. Yeni bir oyun kurabilir veya davet koduyla katılabilirsin.');
        return;
      }
      setRoomState(data);
    };
    loadRoom({ restoring: true });
    const timer = window.setInterval(() => loadRoom(), 1400);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [roomId]);

  useEffect(() => {
    if (room?.status !== 'running' || !room.turn_started_at) return;
    const updateClock = async () => {
      const remaining = Math.max(0, 20 - Math.floor((Date.now() - new Date(room.turn_started_at).getTime()) / 1000));
      setSecondsLeft(remaining);
      const turnKey = room.turn_started_at;
      if (remaining === 0 && expiryRequestRef.current !== turnKey) {
        expiryRequestRef.current = turnKey;
        const { data, error } = await supabase.rpc('expire_hangman_turn', { p_room_id: roomId });
        if (!error && data?.expired) {
          setNotice('Süre doldu. Sıra sonraki oyuncuya geçti.');
          await refresh(roomId);
        } else {
          expiryRequestRef.current = '';
        }
      }
    };
    updateClock();
    const clock = window.setInterval(updateClock, 500);
    return () => window.clearInterval(clock);
  }, [room?.status, room?.turn_started_at, roomId, refresh]);

  const createRoom = async event => {
    event.preventDefault();
    setBusy(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('create_hangman_room', {
        p_title: title.trim() || 'Adam Asmaca',
        p_max_players: Number(playerLimit),
        p_total_rounds: Number(totalRounds),
        p_category: categoryFilter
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
    if (!isMyTurn || busy || (usedLetters.has(letter) && !(Number(remainingLetterCounts[letter] || 0) > 0))) return;
    setBusy(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('guess_hangman_letter', { p_room_id: roomId, p_letter: letter });
      if (error) throw error;
      if (data?.turn_expired) setNotice('Süre doldu. Sıra sonraki oyuncuya geçti.');
      else if (data?.round_finished && !data?.finished) setNotice(data?.correct ? 'Kelime bulundu! Sıradaki kelime geliyor.' : 'Bu kelime bulunamadı. Yeni kelimeye geçiliyor.');
      else if (data?.finished) setNotice('Oyun tamamlandı. Skor tablosu hazır!');
      else setNotice(data?.correct ? letter + ' harfi kelimede var. +1 puan.' : letter + ' harfi kelimede yok.');
      await refresh(roomId);
    } catch (error) { setNotice(error.message || 'Harf tahmini gönderilemedi.'); }
    finally { setBusy(false); }
  };

  const guessWord = async event => {
    event.preventDefault();
    if (!isMyTurn || busy || !wordGuess.trim()) return;
    setBusy(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('guess_hangman_word', { p_room_id: roomId, p_word: wordGuess });
      if (error) throw error;
      setWordGuess('');
      if (data?.turn_expired) setNotice('Süre doldu. Sıra sonraki oyuncuya geçti.');
      else if (data?.round_finished && !data?.finished) setNotice(data?.correct ? 'Kelimeyi buldun! Yeni tura geçiliyor.' : 'Yanlış kelime tahmini: 1 yanlış hak. Sıra geçti.');
      else if (data?.finished) setNotice('Oyun tamamlandı. Skor tablosu hazır!');
      else setNotice(data?.correct ? 'Kelimeyi buldun!' : 'Yanlış kelime tahmini: 1 yanlış hak.');
      await refresh(roomId);
    } catch (error) { setNotice(error.message || 'Kelime tahmini gönderilemedi.'); }
    finally { setBusy(false); }
  };

  const useJoker = async () => {
    if (!isMyTurn || busy || jokerUsed) return;
    setBusy(true); setNotice('');
    try {
      const { data, error } = await supabase.rpc('use_hangman_joker', { p_room_id: roomId });
      if (error) throw error;
      setNotice(data?.round_finished ? 'Joker kelimeyi tamamladı!' : 'Jokerin açtığı harf gösterildi. Bu oyundaki joker hakkın kullanıldı.');
      await refresh(roomId);
    } catch (error) { setNotice(error.message || 'Joker kullanılamadı.'); }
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

  const newGame = () => {
    try { window.localStorage.removeItem('ortak_roman_hangman_room'); } catch {}
    setRoomId('');
    setRoomState(null);
    setWordGuess('');
    setNotice('Yeni oyununu kurabilir veya bir davet koduyla katılabilirsin.');
  };

  const exitToLiveGames = ({ preserveRoom = false } = {}) => {
    if (!preserveRoom) {
      // Clear synchronously: the component may unmount before the roomId effect runs.
      try { window.localStorage.removeItem('ortak_roman_hangman_room'); } catch {}
      setRoomId('');
    }
    setRoomState(null);
    setWordGuess('');
    onBack();
  };

  const leaveWaitingRoom = async () => {
    if (!roomId || busy || room?.status !== 'waiting') return;
    setBusy(true);
    setNotice('');
    try {
      const { error } = await supabase.rpc('leave_hangman_room', { p_room_id: roomId });
      if (error) throw error;
      exitToLiveGames();
    } catch (error) {
      setNotice(error.message || 'Odadan ayrılamadın.');
    } finally {
      setBusy(false);
    }
  };

  const endGame = async () => {
    if (!roomId || busy) return;
    setBusy(true);
    setNotice('');
    const { error } = await supabase.rpc('end_hangman_room', { p_room_id: roomId });
    if (error) {
      setBusy(false);
      setNotice(error.message || 'Oyun bitirilemedi.');
      return;
    }
    await refresh(roomId);
    setBusy(false);
  };

  const exitGame = () => {
    if (room?.status === 'waiting') {
      leaveWaitingRoom();
      return;
    }
    if (room?.status === 'running') exitToLiveGames({ preserveRoom: true });
  };

  if (!room) return <section className="word-room-page hangman-page">
    <div className="word-room-heading">
      <button type="button" className="text-button" onClick={onBack}>← Canlı oyunlara dön</button>
      <span className="eyebrow">CANLI OYUN MODU</span>
      <h1>Adam Asmaca</h1>
      <p>Birden fazla kelimede yarışın. Doğru harfler, kelimeyi bulma ve hızlı çözme puan kazandırır.</p>
    </div>
    <div className="hangman-lobby-grid">
      <form className="word-room-card" onSubmit={createRoom}>
        <span className="eyebrow">YENİ ODA</span>
        <h2>Yeni oyun kur</h2>
        <p>Kelimeyi sistem her turda sözlükten rastgele seçer. Kurucu dahil hiç kimse önceden göremez.</p>
        <label>Oda adı<input value={title} maxLength={80} onChange={event => setTitle(event.target.value)} /></label>
        <label>Oyuncu sayısı<select value={playerLimit} onChange={event => setPlayerLimit(Number(event.target.value))}>{[2,3,4,5,6,7,8].map(value => <option key={value} value={value}>{value} oyuncu</option>)}</select></label>
        <label>Kelime kategorisi<select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>{HANGMAN_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}</select></label>
        <label>Oyun uzunluğu<select value={totalRounds} onChange={event => setTotalRounds(Number(event.target.value))}><option value={3}>3 kelime · Kısa</option><option value={5}>5 kelime · Standart</option><option value={10}>10 kelime · Uzun mücadele</option></select></label>
        <div className="hangman-scoring-note"><strong>Puanlama</strong><span>Doğru harf +1 · Kelimeyi bulan +8 · Hız bonusu +5’e kadar · Yanlış kelime −1</span></div>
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

  if (isFinished) return <section className="word-room-page hangman-page hangman-scoreboard-page">
    <header className="hangman-scoreboard-header">
      <span className="eyebrow">ADAM ASMACA · OYUN TAMAMLANDI</span>
      <h1>Oyun sona erdi</h1>
      <p>{room.title} <span>·</span> {players.length} oyuncu <span>·</span> {solvedWords} / {room.total_rounds} kelime bulundu</p>
    </header>
    <section className="word-room-card hangman-scoreboard-card">
      <div className="hangman-scoreboard-title"><span className="eyebrow">SONUÇLAR</span><strong>{getHangmanResultTitle(room, leaderboard)}</strong></div>
      {champion && <div className="hangman-podium"><div className="hangman-podium-place place-1"><span>🏆</span><strong>{champion.display_name}</strong><b>{champion.score} puan</b><small>{champion.solved_words} kelime buldu</small></div></div>}{!champion && <p className="hangman-no-winner" role="status">Bu oyun kazanan belirlenmeden sona erdi. Aşağıda oyuncuların mevcut puanları yer alıyor.</p>}
      <ol className="hangman-scoreboard-list">{leaderboard.map((player,index)=><li key={player.user_id} className={player.user_id===userId?'is-me':''}><span className="hangman-scoreboard-rank">{index+1}</span><div><strong>{player.display_name}{player.user_id===userId?' · Sen':''}</strong><small>{player.solved_words} kelime · {player.correct_letters} doğru harf · {player.wrong_letters} yanlış harf</small></div><b>{player.score}<small>puan</small></b></li>)}</ol>
      <div className="hangman-scoreboard-actions">
        <button type="button" className="button" onClick={newGame}>Yeniden başla</button>
        <button type="button" className="button light" onClick={exitToLiveGames}>Canlı oyunlara dön</button>
      </div>
    </section>
  </section>;

  return <section className="word-room-page hangman-page">
    <div className="word-room-heading hangman-live-heading">
      <span className="eyebrow">ADAM ASMACA · {room.status === 'waiting' ? 'BEKLEME ODASI' : 'CANLI OYUN'}</span>
      <h1>{room.title}</h1>
      <p>{players.length} / {room.max_players} oyuncu <span className="hangman-heading-separator">·</span> {room.current_round || 0} / {room.total_rounds} tur</p>
      {room.status === 'waiting'
        ? <button type="button" className="hangman-exit-button" disabled={busy} onClick={exitGame}>Odadan ayrıl</button>
        : <div className="hangman-header-actions">
          {isModerator && <button type="button" className="hangman-end-button" disabled={busy} onClick={() => { if (window.confirm('Oyunu şimdi bitirmek istediğine emin misin? Diğer oyuncuların oyunu da sona erecek.')) endGame(); }}>Oyunu bitir</button>}
          <button type="button" className="hangman-exit-button" disabled={busy} onClick={exitGame}>Oyun ekranından çık</button>
        </div>}
    </div>

    <div className="hangman-game-progress">
      <div><span>Bulunan kelime</span><strong>{solvedWords} / {room.total_rounds}</strong></div>
      <div className="hangman-progress-track"><span style={{width: (solvedWords / Math.max(1,room.total_rounds))*100 + '%'}} /></div>
      <div><span>Tur</span><strong>{room.current_round || '—'} / {room.total_rounds}</strong></div>
    </div>

    <div className="hangman-room-layout">
      <main className="word-room-card hangman-board">
        <div className="hangman-board-top">
          <div><span className="eyebrow">KATEGORİ</span><strong>{room.status === 'waiting' ? (room.category_filter || 'Karışık') : roomState?.category || '—'}</strong></div>
          <div><span className="eyebrow">YANLIŞ TAHMİN</span><strong>{room.wrong_guesses} / 6</strong></div>
        </div>
        <HangmanDrawing mistakes={room.wrong_guesses || 0} />
        <div className="hangman-word" aria-label="Gizli kelime">{room.status === 'waiting' ? 'Oyun başlamayı bekliyor' : maskedWord}</div>
        {(room.status === 'running' || isFinished) && <div className="hangman-definition"><span>{isFinished ? 'KELİMENİN ANLAMI' : 'BU TURUN İPUCU · KELİMENİN ANLAMI'}</span><p>{roomState?.definition || 'Anlam bilgisi bulunamadı.'}</p></div>}
        {roundReveal && <div className="hangman-round-reveal" key={roundReveal.round_number}><div><span>{roundReveal.solved ? 'KELİME BULUNDU' : 'TURUN CEVABI'} · {roundReveal.round_number}. TUR</span><strong>{roundReveal.word}</strong><small>{roundReveal.category}</small></div><p>{roundReveal.definition}</p></div>}

        {room.status === 'waiting' && <div className="hangman-waiting"><p>Oyun {room.total_rounds} kelime üzerinden oynanacak. Her turda farklı bir oyuncu ilk tahmine başlayacak.</p>{isModerator && <><small className="hangman-start-requirement">{players.length < 2 ? "Başlatmak için en az 2 oyuncu gerekli. Davet bağlantısını paylaşarak arkadaşlarını bekle." : "Oyuncular hazır. Oyunu başlatabilirsin."}</small><button className="button" disabled={busy || players.length < 2} onClick={startGame}>Oyunu başlat</button></>}</div>}
        {room.status === 'running' && !roundReveal && <>
          <div className="hangman-turn"><span>SIRA</span><strong>{activePlayer?.display_name || 'Oyuncu'}</strong>{isMyTurn && <em>Şimdi senin sıran</em>}<div className={'hangman-timer' + (secondsLeft <= 5 ? ' is-urgent' : '')}><strong>{secondsLeft}</strong><span>sn</span><div className="hangman-time-track"><i style={{width:(secondsLeft/20*100)+'%'}} /></div></div>{isMyTurn && <small>{room.consecutive_guesses ? 'Son tahmin hakkın' : 'Doğru harf +1 ek tahmin'}</small>}</div>
          <div className="hangman-alphabet" aria-label="Harf tahminleri">
            {ALPHABET.map(letter => <button key={letter} type="button" disabled={!isMyTurn || busy || (usedLetters.has(letter) && !(Number(remainingLetterCounts[letter] || 0) > 0))} className={roundGuessByLetter.has(letter) ? (roundGuessByLetter.get(letter).is_correct ? 'is-correct' : 'is-wrong') : ''} onClick={() => guessLetter(letter)}>{letter}</button>)}
          </div>
          <div className="hangman-actions"><section className="hangman-word-entry"><div className="hangman-word-entry-heading"><strong>Kelimeyi tek seferde tahmin et</strong><small>Yanlış tahmin 1 yanlış hak götürür</small></div><form className="hangman-word-guess" onSubmit={guessWord}><input aria-label="Kelimenin tamamını tahmin et" value={wordGuess} onChange={event => setWordGuess(event.target.value)} placeholder="Kelimenin tamamını yaz…" disabled={!isMyTurn || busy} maxLength={30}/><button type="submit" disabled={!isMyTurn || busy || !wordGuess.trim()}>Kelimeyi tahmin et</button></form></section><button type="button" className="hangman-joker" onClick={useJoker} disabled={!isMyTurn || busy || jokerUsed}>✦ {jokerUsed ? 'Joker kullanıldı' : 'Joker · 1 harf aç'}</button></div><p className="hangman-guidance">{isMyTurn ? 'Doğru harf +1 puan. Aynı harfi, kelimedeki diğer eşleşmeler için yeniden seçebilirsin.' : 'Sıra sana gelince harf veya kelime tahmini yapabilirsin.'}</p>
        </>}

      </main>

      <aside className="hangman-side">
        <section className="word-room-card hangman-leaderboard">
          <div className="hangman-section-heading"><span className="eyebrow">CANLI SKOR TABLOSU</span><strong>{players.length} oyuncu</strong></div>
          {leaderboard.length ? <ol className="hangman-ranking">{leaderboard.map((player,index) => <li key={player.user_id} className={(player.user_id === userId ? 'is-me ' : '') + (player.user_id === roomState?.active_player_id && room.status === 'running' ? 'is-active' : '')}>
            <span className="hangman-rank">{index===0?'🥇':index===1?'🥈':index===2?'🥉':index+1}</span>
            <div className="hangman-rank-player"><strong>{player.display_name}{player.user_id===room.moderator_id?' · Kurucu':''}{player.user_id===userId?' · Sen':''}</strong><small>{player.solved_words} kelime · {player.correct_letters} doğru · {player.wrong_letters} yanlış</small></div>
            <b className="hangman-rank-score">{player.score}<small>puan</small></b>
          </li>)}</ol> : <p className="word-room-empty">Henüz oyuncu yok.</p>}
          {room.status==='running' && <small className="hangman-turn-hint">Sıradaki: {activePlayer?.display_name || '—'}</small>}
        </section>

        <section className="word-room-card hangman-round-history">
          <div className="hangman-section-heading"><span className="eyebrow">BULUNAN KELİMELER</span><strong>{solvedWords} / {room.total_rounds}</strong></div>
          {wordHistory.length ? <ol>{wordHistory.map(item => <li key={item.round_number} className={item.solved?'is-solved':'is-missed'}>
            <div className="hangman-history-round"><span>{String(item.round_number).padStart(2,'0')}</span><div><strong>{item.word}</strong><small>{item.category}</small></div></div>
            <div className="hangman-history-meta"><b>{item.solved ? '✓ '+item.winner_name : 'Bulunamadı'}</b><small>{item.guess_count} tahmin · {formatDuration(item.duration_seconds)}</small></div>
          </li>)}</ol> : <p className="word-room-empty">İlk kelime bulunduğunda burada kimin çözdüğü görünecek.</p>}
          {room.status==='running' && <p className="hangman-history-current">Tur {room.current_round}: kelime gizli tutuluyor…</p>}
        </section>

        <section className="word-room-card hangman-awards">
          <span className="eyebrow">OYUN BAŞARILARI</span>
          {awards.length ? awards.map(award => <div key={award.label}><span>{award.icon}</span><p><strong>{award.label}</strong><small>{award.player}</small></p></div>) : <p className="word-room-empty">Başarı rozetleri kelimeler bulundukça kazanılacak.</p>}
        </section>

        <section className="word-room-card">
          <span className="eyebrow">DAVET ET</span>
          <strong className="word-room-code">{room.invite_code}</strong>
          <button type="button" className="button light" onClick={shareRoom}>{copied ? 'Bağlantı kopyalandı' : 'Davet bağlantısını kopyala'}</button>
        </section>

        <section className="word-room-card">
          <span className="eyebrow">BU TURUN TAHMİNLERİ</span>
          {roundGuesses.length || wordGuesses.length ? <ol className="hangman-guess-list">{[...roundGuesses.map(guess => ({...guess,display:guess.letter})),...wordGuesses.map(guess => ({...guess,display:guess.word}))].sort((a,b) => new Date(a.created_at)-new Date(b.created_at)).map((guess,index) => <li key={index}><b className={guess.is_correct ? 'is-correct' : 'is-wrong'}>{guess.display}</b><span>{guess.display_name}</span><small>{guess.is_correct ? 'Doğru' : 'Yanlış'}</small></li>)}</ol> : <p className="word-room-empty">Bu turda henüz tahmin yapılmadı.</p>}
          <small>{currentCorrect} doğru harf · {currentWrong} yanlış harf</small>
        </section>
      </aside>
    </div>
    
    {notice && <p className="word-room-notice" role="status">{notice}</p>}
  </section>;
}
