import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import './word-chain-room.css';

const MAX_PLAYERS = 100;
const turkishNormalize = value => value.normalize('NFC').toLocaleLowerCase('tr-TR');

export default function WordChainRoom({ userId, onBack }) {
  const [roomId, setRoomId] = useState('');
  const [roomState, setRoomState] = useState(null);
  const [title, setTitle] = useState('Canlı Kelime Zinciri');
  const [playerLimit, setPlayerLimit] = useState(4);
  const [turnDuration, setTurnDuration] = useState('10');
  const [maxRounds, setMaxRounds] = useState('5');
  const [points, setPoints] = useState(10);
  const [uniqueWords, setUniqueWords] = useState(true);
  const [rules, setRules] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [word, setWord] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [validating, setValidating] = useState(false);
  const [now, setNow] = useState(Date.now());

  const room = roomState?.room || null;
  const players = roomState?.players || [];
  const entries = roomState?.entries || [];
  const playerCount = players.length;
  const isModerator = room?.moderator_id === userId;
  const isMyTurn = roomState?.active_player_id === userId && room?.status === 'running';
  const lastWord = roomState?.last_word || '';
  const nextLetter = roomState?.next_letter || '';
  const remainingMs = room?.status === 'running' && room?.current_deadline_at
    ? Math.max(0, new Date(room.current_deadline_at).getTime() - now)
    : room?.status === 'paused' && room?.paused_remaining_ms != null
      ? Number(room.paused_remaining_ms) : null;

  const refresh = useCallback(async (id = roomId) => {
    if (!id) return;
    const { data, error } = await supabase.rpc('get_word_chain_room_status', { p_room_id: id });
    if (error) { setNotice(error.message); return; }
    setRoomState(data);
    setPlayerLimit(data?.room?.max_players || 4);
    setTurnDuration(data?.room?.turn_duration_seconds == null ? '' : String(data.room.turn_duration_seconds));
    setMaxRounds(data?.room?.max_rounds == null ? '' : String(data.room.max_rounds));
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
    const poll = window.setInterval(() => refresh(roomId), 1000);
    return () => { window.clearInterval(poll); supabase.removeChannel(channel); };
  }, [roomId, refresh]);

  const run = async (label, fn) => {
    setBusy(true); setNotice('');
    try {
      const result = await fn();
      if (result?.error) throw result.error;
      await refresh(roomId);
    } catch (error) { setNotice(error.message || label + ' işlemi tamamlanamadı.'); }
    finally { setBusy(false); }
  };

  const createRoom = async event => {
    event.preventDefault();
    const count = Number(playerLimit);
    const seconds = turnDuration === '' ? null : Number(turnDuration);
    const rounds = maxRounds === '' ? null : Number(maxRounds);
    if (!Number.isInteger(count) || count < 2 || count > MAX_PLAYERS) {
      setNotice('Oyuncu sayısı 2–100 arasında olmalı.'); return;
    }
    if (seconds !== null && (!Number.isInteger(seconds) || seconds < 3 || seconds > 300)) {
      setNotice('Tur süresi 3–300 saniye arasında olmalı veya süresiz seçilmeli.'); return;
    }
    if (rounds !== null && (!Number.isInteger(rounds) || rounds < 1 || rounds > 1000)) {
      setNotice('Tur sayısı 1–1000 arasında olmalı veya sınırsız bırakılmalı.'); return;
    }
    setBusy(true); setNotice('');
    const { data, error } = await supabase.rpc('create_word_chain_room', {
      p_title: title, p_points_per_word: Number(points), p_require_unique_words: uniqueWords,
      p_rules: rules, p_max_players: count, p_turn_duration_seconds: seconds, p_max_rounds: rounds
    });
    setBusy(false);
    if (error) setNotice(error.message); else setRoomId(data.room_id);
  };

  const joinRoom = async event => {
    event.preventDefault(); setBusy(true); setNotice('');
    const { data, error } = await supabase.rpc('join_word_chain_room', { p_invite_code: joinCode.trim() });
    setBusy(false);
    if (error) setNotice(error.message); else setRoomId(data);
  };

  const submitWord = async event => {
    event.preventDefault();
    const candidate = word.trim();
    if (!candidate || !isMyTurn) return;
    setBusy(true); setValidating(true); setNotice('Kelime TDK sözlüğünde kontrol ediliyor…');
    try {
      const { data: check, error: checkError } = await supabase.functions.invoke('validate-word-chain-word', {
        body: { word: candidate }
      });
      if (checkError) throw checkError;
      if (check?.valid === null || check?.retryable) throw new Error(check?.error || 'Sözlük doğrulaması şu anda yapılamıyor. Tekrar dene.');
      if (check?.valid !== true) throw new Error('Bu kelime TDK Güncel Türkçe Sözlükte bulunamadı. Puan kazanmadın.');
      const { error } = await supabase.rpc('submit_word_chain_room_word', { p_room_id: roomId, p_word: candidate });
      if (error) throw error;
      setWord('');
      setNotice('Kelime doğrulandı ve zincire eklendi. +' + (room?.points_per_word ?? points) + ' puan');
      await refresh(roomId);
    } catch (error) {
      setNotice(error.message || 'Kelime doğrulanamadı.');
    } finally {
      setBusy(false); setValidating(false);
    }
  };

  const finishTurn = () => run('Turu bitir', () => supabase.rpc('finish_word_chain_turn', { p_room_id: roomId }));

  if (!room) return <section className="word-room-page">
    <div className="word-room-heading"><button type="button" className="text-button" onClick={onBack}>← Geri dön</button><span className="eyebrow">CANLI OYUN MODU</span><h1>Kelime Zinciri</h1><p>Her turda istediğin kadar geçerli kelime yaz. Zinciri doğru sürdür, puanları topla.</p></div>
    <div className="word-room-lobby-grid">
      <form className="word-room-card word-room-create" onSubmit={createRoom}>
        <div className="word-room-card-heading"><span className="eyebrow">YENİ ODA</span><h2>Oyunun kurallarını belirle.</h2><p>Moderatör oyuncu sayısını, tur süresini ve puanlamayı seçer.</p></div>
        <section className="word-room-form-section"><div className="word-room-form-section-title"><span>01</span><div><h3>Oyun bilgileri</h3><p>Oda ve oyuncu ayarları</p></div></div>
          <label>Oda adı<input value={title} maxLength={100} onChange={e=>setTitle(e.target.value)}/></label>
          <label>Oyuncu sayısı<input type="number" min="2" max={MAX_PLAYERS} step="1" value={playerLimit} onChange={e=>setPlayerLimit(e.target.value)}/><small>Oyun başlamadan önce oda bu sayıya ulaşmalı.</small></label>
          <div className="word-room-form-grid">
            <label>Oyuncu başına tur süresi (sn)<select value={turnDuration} onChange={e=>setTurnDuration(e.target.value)}><option value="5">5 saniye</option><option value="10">10 saniye</option><option value="15">15 saniye</option><option value="20">20 saniye</option><option value="30">30 saniye</option><option value="60">60 saniye</option><option value="">Süre sınırı yok</option></select></label>
            <label>Oyun tur sayısı<select value={maxRounds} onChange={e=>setMaxRounds(e.target.value)}><option value="1">1 tur</option><option value="3">3 tur</option><option value="5">5 tur</option><option value="10">10 tur</option><option value="20">20 tur</option><option value="">Moderatör bitirene kadar</option></select></label>
          </div>
        </section>
        <section className="word-room-form-section"><div className="word-room-form-section-title"><span>02</span><div><h3>Skor ve kurallar</h3><p>Her geçerli kelimenin puanı</p></div></div>
          <label>Kelime başına puan<input type="number" min="0" max="1000" step="1" value={points} onChange={e=>setPoints(e.target.value)}/></label>
          <label className="word-room-check"><input type="checkbox" checked={uniqueWords} onChange={e=>setUniqueWords(e.target.checked)}/> Aynı kelime oyun boyunca tekrar kullanılamasın</label>
          <label className="word-room-check"><input type="checkbox" checked readOnly/> Kelimeler TDK Güncel Türkçe Sözlükte doğrulansın</label>
          <label>Ek oyun kuralları<textarea rows="3" maxLength="1000" value={rules} onChange={e=>setRules(e.target.value)} placeholder="Oyuncuların uyması gereken ek kurallar…"/></label>
        </section>
        <div className="word-room-math"><strong>Oyun nasıl ilerler?</strong><p>{turnDuration ? 'Her oyuncunun '+turnDuration+' saniyelik bir turu olur.' : 'Oyuncu hazır olduğunda turunu bitirir.'} Her turda birden fazla kelime yazılabilir. Her kelime, önceki kelimenin son harfiyle başlamalıdır. {maxRounds ? maxRounds+' tur sonunda oyun tamamlanır.' : 'Moderatör oyunu bitirene kadar devam eder.'}</p></div>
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

  const activePlayer = players.find(player => player.user_id === roomState?.active_player_id);
  const currentRound = roomState?.current_round || 1;
  const secondsLeft = remainingMs == null ? null : Math.ceil(remainingMs / 1000);
  const sortedPlayers = [...players].sort((a,b)=>b.score-a.score || a.position-b.position);

  return <section className="word-room-page">
    <div className="word-room-heading"><button type="button" className="text-button" onClick={()=>{setRoomId('');setRoomState(null);}}>← Oda listesine dön</button><span className="eyebrow">CANLI KELİME ZİNCİRİ · ODA {room.invite_code}</span><h1>{room.title}</h1><p>{room.status==='waiting'?'Oyuncular bekleniyor':room.status==='running'?'Oyun devam ediyor':room.status==='paused'?'Oyun duraklatıldı':'Oyun tamamlandı'}</p></div>
    <div className="word-room-main-grid">
      <div className="word-room-play">
        <div className={'word-room-clock '+(isMyTurn?'is-my-turn':'')}>
          <span>{room.status==='running'?'AKTİF OYUNCU':room.status==='paused'?'OYUN DURAKLATILDI':'OYUN DURUMU'}</span>
          <strong>{room.status==='running' ? (secondsLeft == null ? '∞' : secondsLeft+'s') : room.status==='paused'?'Ⅱ':room.status==='finished'?'✓':'—'}</strong>
          <small>{activePlayer ? (isMyTurn?'Şimdi senin sıran':activePlayer.display_name+' oynuyor') : 'Oyuncular hazır olduğunda başlayın'}</small>
        </div>
        <div className="word-room-progress"><div><span>OYUN İLERLEMESİ</span><strong>{roomState.turn_number || 0}. tur · {currentRound}. tur döngüsü</strong></div><i><b style={{width:(roomState.total_rounds ? Math.min(100,(currentRound/roomState.total_rounds)*100) : 0)+'%'}}/></i></div>
        <div className="word-room-math"><strong>{lastWord ? 'Sıradaki harf: '+nextLetter : 'Zinciri ilk kelimeyle başlat'}</strong><p>{lastWord ? 'Son kelime: '+lastWord : 'İlk oyuncu sözlükte bulunan herhangi bir kelimeyi yazabilir.'}</p></div>
        {room.status==='running' && <form className="word-room-submit" onSubmit={submitWord}>
          <label htmlFor="word-room-word">{isMyTurn?'Turun bitmeden yeni bir kelime ekle':(activePlayer?.display_name || 'Sıradaki oyuncu')+' oynuyor'}</label>
          <div><input id="word-room-word" value={word} maxLength="40" onChange={e=>setWord(e.target.value)} disabled={!isMyTurn || busy} placeholder={isMyTurn?(nextLetter ? nextLetter+' harfiyle başlayan kelime…':'İlk kelimeyi yaz…'):'Sıranı bekle…'}/><button className="button" disabled={!isMyTurn || busy || !word.trim()}>{validating?'Kontrol…':'Kelimeyi ekle'}</button></div>
          <small>{secondsLeft == null ? 'Süresiz tur' : 'Turun bitmesine '+secondsLeft+' saniye kaldı'} · Her geçerli kelime +{room.points_per_word} puan</small>
          {isMyTurn && <button type="button" className="button light" disabled={busy} onClick={finishTurn}>Turumu bitir ve sırayı devret</button>}
        </form>}
        <div className="word-room-timeline"><div className="word-room-section-title"><h2>Kelime zinciri</h2><span>{entries.length} kelime</span></div>
          {entries.length ? <ol>{entries.filter(entry=>entry.word).map((entry,index)=><li key={entry.id || entry.chain_order || (entry.slot_number+'-'+index)}><span>{index+1}</span><div><strong>{entry.display_name}</strong><small>{entry.player_word_number}. kelimesi · {new Date(entry.submitted_at).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</small></div><b>{entry.word}</b><em>+{entry.points}</em></li>)}</ol> : <p className="word-room-empty">Oyun başladığında geçerli kelimeler burada sıralanacak.</p>}
        </div>
      </div>
      <aside className="word-room-sidebar">
        <div className="word-room-card"><span className="eyebrow">DAVET KODU</span><h2>Oyuncu davet et</h2><div className="word-room-code">{room.invite_code}</div><button type="button" className="button light" onClick={()=>navigator.clipboard?.writeText(room.invite_code)}>Kodu kopyala</button><p>Oyuncu sayısı: {playerCount} / {room.max_players}</p><small>{playerCount===room.max_players?'Oda doldu · Oyun başlatılabilir.':(room.max_players-playerCount)+' oyuncu daha bekleniyor.'}</small></div>
        <div className="word-room-card"><span className="eyebrow">OYUNCULAR & PUANLAR</span><h2>Skor tablosu</h2><ol className="word-room-scores">{sortedPlayers.map((player,index)=><li key={player.user_id}><span>{index+1}</span><strong>{player.display_name}{player.user_id===userId?' (sen)':''}</strong><b>{player.score}</b></li>)}</ol></div>
        <div className="word-room-card word-room-settings"><span className="eyebrow">OYUN AYARLARI</span><p>{room.turn_duration_seconds == null ? 'Süresiz turlar' : room.turn_duration_seconds+' saniye / oyuncu'} · {room.max_rounds == null ? 'Sınırsız tur' : room.max_rounds+' tur'}</p><p>{room.points_per_word} puan / geçerli kelime</p><p>{room.rules || 'Ek kural belirtilmedi.'}</p>
          {isModerator && <div className="word-room-moderator-actions">{room.status==='waiting' && <button type="button" className="button" disabled={busy || playerCount!==room.max_players} onClick={()=>run('Başlat',()=>supabase.rpc('start_word_chain_room',{p_room_id:roomId}))}>Oyunu başlat</button>}{room.status==='running' && <button type="button" className="button light" disabled={busy} onClick={()=>run('Duraklat',()=>supabase.rpc('pause_word_chain_room',{p_room_id:roomId}))}>Duraklat</button>}{room.status==='paused' && <button type="button" className="button" disabled={busy} onClick={()=>run('Sürdür',()=>supabase.rpc('resume_word_chain_room',{p_room_id:roomId}))}>Devam et</button>}{room.status!=='finished' && <button type="button" className="button light danger-button" disabled={busy} onClick={()=>run('Bitir',()=>supabase.rpc('end_word_chain_room',{p_room_id:roomId}))}>Oyunu bitir</button>}</div>}
        </div>
      </aside>
    </div>
    {notice && <p className="word-room-notice" role="status">{notice}</p>}
  </section>;
}
