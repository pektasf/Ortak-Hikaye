import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import './word-chain-room.css';

const MIN_GAME_SECONDS = 30;
const MAX_GAME_SECONDS = 1800;
const MIN_SLOT_MS = 3000;
const MAX_PLAYERS = 600;

export default function WordChainRoom({ userId, onBack }) {
  const [roomId, setRoomId] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [roomState, setRoomState] = useState(null);
  const [title, setTitle] = useState('Canlı Kelime Zinciri');
  const [duration, setDuration] = useState(60);
  const [wordsPerPlayer, setWordsPerPlayer] = useState(4);
  const [playerLimit, setPlayerLimit] = useState(4);
  const [points, setPoints] = useState(10);
  const [uniqueWords, setUniqueWords] = useState(true);
  const [rules, setRules] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [word, setWord] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  const players = roomState?.players || [];
  const room = roomState?.room || null;
  const playerCount = players.length;
  const totalSlots = playerCount * Number(wordsPerPlayer || room?.words_per_player || 1);
  const slotMs = roomState?.slot_duration_ms ?? (playerCount && room
    ? room.total_duration_seconds * 1000 / (playerCount * room.words_per_player) : 0);
  const maxPlayersByTime = Math.min(MAX_PLAYERS, Math.floor((Number(duration) * 1000) / (MIN_SLOT_MS * Number(wordsPerPlayer || 1))));
  const maxWordsByTime = playerCount ? Math.floor((Number(duration) * 1000) / (MIN_SLOT_MS * playerCount)) : Math.floor((Number(duration) * 1000) / (MIN_SLOT_MS * 2));
  const activePlayer = players.find(player => player.user_id === roomState?.active_player_id);
  const isModerator = room?.moderator_id === userId;
  const isMyTurn = roomState?.active_player_id === userId && room?.status === 'running';
  const remainingMs = room?.status === 'running' && room?.current_deadline_at
    ? Math.max(0, new Date(room.current_deadline_at).getTime() - now)
    : room?.status === 'paused' ? Number(room.paused_remaining_ms || 0) : 0;

  const refresh = useCallback(async (id = roomId) => {
    if (!id) return;
    const { data, error } = await supabase.rpc('get_word_chain_room_status', { p_room_id: id });
    if (error) { setNotice(error.message); return; }
    setRoomState(data);
    setRoomCode(data?.room?.invite_code || '');
    setDuration(data?.room?.total_duration_seconds || 60);
    setWordsPerPlayer(data?.room?.words_per_player || 1);
    setPlayerLimit(data?.room?.max_players || 4);
  }, [roomId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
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

  const run = async (label, fn) => {
    setBusy(true); setNotice('');
    try {
      const result = await fn();
      if (result?.error) throw result.error;
      if (result?.data) {
        const id = typeof result.data === 'string' ? result.data : result.data.room_id;
        if (id) setRoomId(id);
      }
      if (roomId) await refresh(roomId);
    } catch (error) { setNotice(error.message || label + ' işlemi tamamlanamadı.'); }
    finally { setBusy(false); }
  };

  const createRoom = async event => {
    event.preventDefault();
    const seconds = Number(duration), perPlayer = Number(wordsPerPlayer);
    if (!Number.isInteger(seconds) || seconds < MIN_GAME_SECONDS || seconds > MAX_GAME_SECONDS) {
      setNotice('Oyun süresi 30 saniye ile 30 dakika arasında olmalı.'); return;
    }
    if (!Number.isInteger(perPlayer) || perPlayer < 1 || perPlayer > 500) {
      setNotice('Oyuncu başına kelime sayısı 1–500 arasında olmalı.'); return;
    }
    const requestedPlayers = Number(playerLimit);
    const allowedPlayers = Math.floor((seconds * 1000) / (MIN_SLOT_MS * perPlayer));
    if (!Number.isInteger(requestedPlayers) || requestedPlayers < 2 || requestedPlayers > allowedPlayers) {
      setNotice(`Oyuncu sayısı 2–${allowedPlayers} arasında olmalı. Bu ayarda her kelime için en az 3 saniye gerekir.`); return;
    }
    setBusy(true); setNotice('');
    const { data, error } = await supabase.rpc('create_word_chain_room', {
      p_title: title, p_total_duration_seconds: seconds, p_words_per_player: perPlayer,
      p_points_per_word: Number(points), p_require_unique_words: uniqueWords, p_rules: rules,
      p_max_players: requestedPlayers
    });
    setBusy(false);
    if (error) setNotice(error.message);
    else setRoomId(data.room_id);
  };

  const joinRoom = async event => {
    event.preventDefault(); setBusy(true); setNotice('');
    const { data, error } = await supabase.rpc('join_word_chain_room', { p_invite_code: joinCode.trim() });
    setBusy(false);
    if (error) setNotice(error.message); else setRoomId(data);
  };

  const submitWord = async event => {
    event.preventDefault();
    if (!word.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc('submit_word_chain_room_word', { p_room_id: roomId, p_word: word.trim() });
    setBusy(false);
    if (error) setNotice(error.message);
    else { setWord(''); setNotice('Kelimen kaydedildi.'); await refresh(roomId); }
  };

  const deadlineSeconds = room?.status === 'running' && roomState?.total_slots
    ? Math.ceil(remainingMs / 1000) : 0;
  const currentSlot = room?.current_slot || 0;
  const currentWordIndex = roomState?.active_player_id
    ? (roomState.entries || []).filter(entry => entry.player_id === roomState.active_player_id).length + 1 : 0;

  if (!room) return <section className="word-room-page">
    <div className="word-room-heading"><button type="button" className="text-button" onClick={onBack}>← Geri dön</button><span className="eyebrow">CANLI OYUN MODU</span><h1>Kelime Zinciri</h1><p>Kitaplardan ve bölümlerden bağımsız, aynı odada gerçek zamanlı kelime oyunu.</p></div>
    <div className="word-room-lobby-grid">
      <form className="word-room-card word-room-create" onSubmit={createRoom}>
        <div className="word-room-card-heading"><span className="eyebrow">YENİ ODA</span><h2>Oyunun kurallarını belirle.</h2><p>Oda ayarlarını yap, oyuncu sayısını seç ve davet kodunu oluştur.</p></div>
        <section className="word-room-form-section"><div className="word-room-form-section-title"><span>01</span><div><h3>Oyun bilgileri</h3><p>Oyunun adı ve toplam süresi</p></div></div>
        <label>Oda adı<input value={title} maxLength={100} onChange={e=>setTitle(e.target.value)}/></label>
        <div className="word-room-form-grid">
          <label>Toplam oyun süresi (sn)<input type="number" min={MIN_GAME_SECONDS} max={MAX_GAME_SECONDS} step="1" value={duration} onChange={e=>setDuration(e.target.value)}/><small>30–1800 saniye (30 dakika)</small></label>
          <label>Oyuncu sayısı<input type="number" min="2" max={Math.max(2,maxPlayersByTime)} step="1" value={playerLimit} onChange={e=>setPlayerLimit(e.target.value)}/><small>Bu oyun için 2–{maxPlayersByTime} oyuncu seçebilirsin. Oda bu sayıya ulaştığında başlatılabilir.</small></label>
          <label>Oyuncu başına kelime<input type="number" min="1" max="500" value={wordsPerPlayer} onChange={e=>setWordsPerPlayer(e.target.value)}/><small>En az 1; süreye göre otomatik sınır: {Math.max(1,maxWordsByTime)}</small></label>
        </div></section>
        <section className="word-room-form-section"><div className="word-room-form-section-title"><span>02</span><div><h3>Skor ve kurallar</h3><p>Kelime puanı ve tekrar kullanımı</p></div></div>
        <label>Doğru kelime puanı<input type="number" min="0" max="1000" value={points} onChange={e=>setPoints(e.target.value)}/></label>
        <label className="word-room-check"><input type="checkbox" checked={uniqueWords} onChange={e=>setUniqueWords(e.target.checked)}/> Aynı kelime tekrar kullanılamasın</label>
        <label>Oyun kuralları<textarea rows="3" maxLength="1000" value={rules} onChange={e=>setRules(e.target.value)} placeholder="Oyuncuların uyması gereken ek kurallar…"/></label></section>
        <div className="word-room-math"><strong>Oyun süresi hesaplaması</strong><p>{duration} saniye ÷ ({playerLimit} oyuncu × {wordsPerPlayer} kelime) = <b>{(Number(duration)*1000/(Math.max(1,Number(playerLimit))*Math.max(1,Number(wordsPerPlayer)))/1000).toFixed(2)} saniye</b> / kelime. Her oyuncu tam {playerLimit} kişi olduğunda oyuna geçilir.</p></div>
        <button className="button" disabled={busy}>{busy?'Oluşturuluyor…':'Oda oluştur ve davet et'}</button>
      </form>
      <form className="word-room-card word-room-join" onSubmit={joinRoom}>
        <span className="word-room-join-icon" aria-hidden="true">↗</span><span className="eyebrow">DAVET KODU</span><h2>Bir oyuna katıl.</h2><p>Moderatörün paylaştığı altı karakterli kodu gir.</p>
        <label>Oda kodu<input value={joinCode} maxLength="6" onChange={e=>setJoinCode(e.target.value.toUpperCase())} placeholder="ÖRN. A1B2C3"/></label>
        <button className="button" disabled={busy || joinCode.trim().length!==6}>Odaya katıl</button>
      </form>
    </div>
    {notice && <p className="word-room-notice" role="status">{notice}</p>}
  </section>;

  return <section className="word-room-page">
    <div className="word-room-heading"><button type="button" className="text-button" onClick={()=>{setRoomId('');setRoomState(null);}}>← Oda listesine dön</button><span className="eyebrow">CANLI KELİME ZİNCİRİ · ODA {room.invite_code}</span><h1>{room.title}</h1><p>{room.status==='waiting'?'Oyuncular bekleniyor':room.status==='running'?'Oyun devam ediyor':room.status==='paused'?'Oyun duraklatıldı':'Oyun tamamlandı'}</p></div>
    <div className="word-room-main-grid">
      <div className="word-room-play">
        <div className={'word-room-clock '+(isMyTurn?'is-my-turn':'')}>
          <span>{room.status==='running'?'SIRADAKİ KELİME':'OYUN SAYACI'}</span><strong>{room.status==='running' ? (remainingMs/1000).toFixed(1) : room.status==='paused' ? (remainingMs/1000).toFixed(1) : room.status==='finished'?'00.0':'—'}</strong>
          <small>{roomState?.active_player_name ? (isMyTurn?'Şimdi senin sıran':roomState.active_player_name+' yazıyor') : 'Oyuncular hazır olduğunda başlayın'}</small>
        </div>
        <div className="word-room-progress"><div><span>OYUN İLERLEMESİ</span><strong>{currentSlot} / {roomState.total_slots || (playerCount*room.words_per_player)} kelime turu</strong></div><i><b style={{width:((currentSlot/Math.max(1,roomState.total_slots))*100)+'%'}}/></i></div>
        {room.status==='running' && <form className="word-room-submit" onSubmit={submitWord}>
          <label htmlFor="word-room-word">{isMyTurn?'Süren dolmadan bir kelime yaz':'Sıra sende olduğunda kelime girebilirsin'}</label>
          <div><input id="word-room-word" value={word} maxLength="40" onChange={e=>setWord(e.target.value)} disabled={!isMyTurn || busy} placeholder={isMyTurn?'Tek kelime…':'Sıranı bekle…'}/><button className="button" disabled={!isMyTurn || busy || !word.trim()}>Gönder</button></div>
          <small>Bu kelime için kalan süre: {deadlineSeconds} saniye · {Math.floor(slotMs/100)/10} saniye / kelime</small>
        </form>}
        <div className="word-room-timeline"><div className="word-room-section-title"><h2>Kelime akışı</h2><span>{roomState.entries?.length || 0} / {roomState.total_slots || 0}</span></div>
          {(roomState.entries || []).length ? <ol>{roomState.entries.map(entry=><li key={entry.slot_number} className={entry.word?'':'missed'}><span>{entry.slot_number}</span><div><strong>{entry.display_name}</strong><small>{entry.player_word_number}. kelime</small></div><b>{entry.word || 'Süre doldu · Kelime yok'}</b><em>+{entry.points}</em></li>)}</ol> : <p className="word-room-empty">Oyun başladığında kelimeler burada herkese aynı anda görünecek.</p>}
        </div>
      </div>
      <aside className="word-room-sidebar">
        <div className="word-room-card"><span className="eyebrow">DAVET BAĞLANTISI</span><h2>Oyuncu davet et</h2><div className="word-room-code">{room.invite_code}</div><button type="button" className="button light" onClick={()=>navigator.clipboard?.writeText(room.invite_code)}>Kodu kopyala</button><p>Oyuncu sayısı: {playerCount} / {room.max_players}</p>
          <small>{playerCount===room.max_players?'Oda doldu · Oyun başlatılabilir.':`${room.max_players-playerCount} oyuncu daha bekleniyor.`}</small></div>
        <div className="word-room-card"><span className="eyebrow">OYUNCULAR & PUANLAR</span><h2>Skor tablosu</h2><ol className="word-room-scores">{[...players].sort((a,b)=>b.score-a.score || a.position-b.position).map((player,index)=><li key={player.user_id}><span>{index+1}</span><strong>{player.display_name}{player.user_id===userId?' (sen)':''}</strong><b>{player.score}</b></li>)}</ol></div>
        <div className="word-room-card word-room-settings"><span className="eyebrow">OYUN AYARLARI</span><p>{room.total_duration_seconds} saniye toplam süre · {room.words_per_player} kelime/oyuncu · {room.points_per_word} puan/kelime</p><p>Kelime başına süre: {Math.floor((room.total_duration_seconds*1000/Math.max(1,playerCount*room.words_per_player))/100)/10} saniye</p><p>{room.rules || 'Ek kural belirtilmedi.'}</p>
          {isModerator && <div className="word-room-moderator-actions">{room.status==='waiting' && <button type="button" className="button" disabled={busy || playerCount!==room.max_players || slotMs<MIN_SLOT_MS} onClick={()=>run('Başlat',()=>supabase.rpc('start_word_chain_room',{p_room_id:roomId}))}>Oyunu başlat</button>}{room.status==='running' && <button type="button" className="button light" disabled={busy} onClick={()=>run('Duraklat',()=>supabase.rpc('pause_word_chain_room',{p_room_id:roomId}))}>Duraklat</button>}{room.status==='paused' && <button type="button" className="button" disabled={busy} onClick={()=>run('Sürdür',()=>supabase.rpc('resume_word_chain_room',{p_room_id:roomId}))}>Devam et</button>}{room.status!=='finished' && <button type="button" className="button light danger-button" disabled={busy} onClick={()=>run('Bitir',()=>supabase.rpc('end_word_chain_room',{p_room_id:roomId}))}>Oyunu bitir</button>}</div>}
        </div>
      </aside>
    </div>
    {notice && <p className="word-room-notice" role="status">{notice}</p>}
  </section>;
}
