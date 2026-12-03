import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import './feedback-hub.css';

const CATEGORIES = [
  ['feature', 'Yeni özellik'],
  ['bug', 'Hata bildirimi'],
  ['design', 'Arayüz ve tasarım'],
  ['community', 'Topluluk'],
  ['other', 'Diğer'],
];
const STATUSES = [
  ['new', 'Yeni'],
  ['under_review', 'İnceleniyor'],
  ['planned', 'Planlandı'],
  ['in_progress', 'Geliştiriliyor'],
  ['completed', 'Tamamlandı'],
  ['declined', 'Değerlendirmeye alınmadı'],
];
const STATUS_LABELS = Object.fromEntries(STATUSES);

export default function FeedbackHub({ userId, role }) {
  const [ideas, setIdeas] = useState([]);
  const [category, setCategory] = useState('feature');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('popular');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [adminDrafts, setAdminDrafts] = useState({});

  const loadIdeas = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from('feedback_ideas')
      .select('id, author_id, category, title, description, status, admin_response, created_at, updated_at, feedback_idea_votes(user_id)')
      .order('created_at', { ascending: false });
    if (loadError) {
      setError(loadError.message.includes('feedback_ideas') ? 'Öneri alanı henüz veritabanında etkinleştirilmemiş.' : 'Öneriler yüklenemedi. Lütfen yeniden dene.');
    } else {
      setError('');
      setIdeas((data || []).map(item => ({
        ...item,
        votes: item.feedback_idea_votes || [],
        voteCount: (item.feedback_idea_votes || []).length,
        voted: (item.feedback_idea_votes || []).some(vote => vote.user_id === userId),
      })));
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => { loadIdeas(); }, [loadIdeas]);

  const visibleIdeas = useMemo(() => {
    const result = ideas.filter(item => filter === 'all' || item.category === filter);
    return result.sort((a, b) => sort === 'popular'
      ? b.voteCount - a.voteCount || new Date(b.created_at) - new Date(a.created_at)
      : new Date(b.created_at) - new Date(a.created_at));
  }, [ideas, filter, sort]);

  async function submitIdea(event) {
    event.preventDefault();
    if (!supabase || !userId || busy) return;
    setBusy(true); setNotice(''); setError('');
    const { error: insertError } = await supabase.from('feedback_ideas').insert({
      author_id: userId, category, title: title.trim(), description: description.trim(),
    });
    if (insertError) {
      setError('Önerin gönderilemedi. Metni kontrol edip tekrar dene.');
    } else {
      setTitle(''); setDescription('');
      setNotice('Fikrin topluluğa ulaştı. Katkın için teşekkür ederiz.');
      await loadIdeas();
    }
    setBusy(false);
  }

  async function toggleVote(idea) {
    if (!supabase || busy) return;
    setBusy(true); setError('');
    const result = idea.voted
      ? await supabase.from('feedback_idea_votes').delete().eq('idea_id', idea.id).eq('user_id', userId)
      : await supabase.from('feedback_idea_votes').insert({ idea_id: idea.id, user_id: userId });
    if (result.error) setError('Oy işlemi tamamlanamadı. Biraz sonra tekrar dene.');
    else await loadIdeas();
    setBusy(false);
  }

  async function moderateIdea(idea) {
    if (!supabase || role !== 'owner' || busy) return;
    const draft = adminDrafts[idea.id] || {};
    setBusy(true); setError(''); setNotice('');
    const { error: updateError } = await supabase.from('feedback_ideas').update({
      status: draft.status || idea.status,
      admin_response: (draft.response ?? idea.admin_response).trim(),
      updated_at: new Date().toISOString(),
    }).eq('id', idea.id);
    if (updateError) setError('Yönetici güncellemesi kaydedilemedi.');
    else { setNotice('Öneri durumu güncellendi.'); await loadIdeas(); }
    setBusy(false);
  }

  return <section className="feedback-hub">
    <header className="feedback-heading">
      <span className="eyebrow">ORTAK ROMAN · TOPLULUK ATÖLYESİ</span>
      <h1>Birlikte <em>geliştirelim.</em></h1>
      <p>Fikirlerini, karşılaştığın sorunları ve geliştirme önerilerini paylaş. Topluluğun desteği, sıradaki adımları belirlememize yardımcı olsun.</p>
      <div className="feedback-heading-meta"><span>✦ Her öneri değerlidir</span><span>◌ Şeffaf değerlendirme</span><span>↗ Birlikte ilerleme</span></div>
    </header>

    <div className="feedback-layout">
      <form className="feedback-composer" onSubmit={submitIdea}>
        <span className="eyebrow">YENİ BİR KATKI</span>
        <h2>Aklındaki fikri anlat.</h2>
        <p>Net bir başlık ve kısa bir açıklama, fikrinin anlaşılmasını kolaylaştırır.</p>
        <label htmlFor="feedback-category">Kategori</label>
        <select id="feedback-category" value={category} onChange={event => setCategory(event.target.value)}>
          {CATEGORIES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <label htmlFor="feedback-title">Öneri başlığı</label>
        <input id="feedback-title" value={title} onChange={event => setTitle(event.target.value)} minLength={5} maxLength={120} required placeholder="Örn. Okuma listesi oluşturabilelim"/>
        <label htmlFor="feedback-description">Açıklama</label>
        <textarea id="feedback-description" value={description} onChange={event => setDescription(event.target.value)} minLength={20} maxLength={2000} rows={5} required placeholder="Bu özellik nasıl çalışmalı? Hangi sorunu çözer?"/>
        <div className="feedback-form-footer"><small>{description.length}/2000</small><button className="button" disabled={busy || title.trim().length < 5 || description.trim().length < 20}>{busy ? 'Gönderiliyor…' : 'Öneriyi paylaş ↗'}</button></div>
        <small className="feedback-privacy-note">Önerin toplulukta görünür. E-posta veya özel iletişim bilgisi ekleme.</small>
      </form>

      <div className="feedback-board">
        <div className="feedback-board-heading">
          <div><span className="eyebrow">TOPLULUK PANOSU</span><h2>Paylaşılan fikirler</h2><p>{ideas.length} öneri · En çok desteklenenden başlayarak</p></div>
          <button type="button" className="feedback-refresh" onClick={loadIdeas} disabled={loading}>↻ Yenile</button>
        </div>
        <div className="feedback-toolbar">
          <label><span className="sr-only">Kategoriye göre filtrele</span><select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Tüm kategoriler</option>{CATEGORIES.map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          <label><span className="sr-only">Sıralama</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="popular">En çok desteklenen</option><option value="recent">En yeni</option></select></label>
        </div>
        {notice && <p className="feedback-notice" role="status">{notice}</p>}
        {error && <p className="feedback-error" role="alert">{error}</p>}
        {loading ? <p className="feedback-empty">Öneriler yükleniyor…</p> : visibleIdeas.length ? <div className="feedback-list">
          {visibleIdeas.map(idea => <article className="feedback-idea" key={idea.id}>
            <div className="feedback-idea-top"><span className="feedback-category">{CATEGORIES.find(([value]) => value === idea.category)?.[1] || 'Diğer'}</span><span className={'feedback-status status-' + idea.status}>{STATUS_LABELS[idea.status] || 'Yeni'}</span></div>
            <h3>{idea.title}</h3><p>{idea.description}</p>
            {idea.admin_response && <div className="feedback-admin-response"><strong>Yönetimden yanıt</strong><p>{idea.admin_response}</p></div>}
            <footer className="feedback-idea-footer">
              <small>{new Date(idea.created_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
              <button type="button" className={'feedback-vote' + (idea.voted ? ' is-voted' : '')} aria-pressed={idea.voted} disabled={busy || idea.author_id === userId} onClick={() => toggleVote(idea)} title={idea.author_id === userId ? 'Kendi önerine oy veremezsin' : 'Öneriyi destekle'}>↑ <strong>{idea.voteCount}</strong> Destekle</button>
            </footer>
            {role === 'owner' && <div className="feedback-admin-controls">
              <label>Durum<select value={adminDrafts[idea.id]?.status ?? idea.status} onChange={event => setAdminDrafts(current => ({ ...current, [idea.id]: { ...current[idea.id], status: event.target.value } }))}>{STATUSES.map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label>
              <label>Yönetici yanıtı<textarea rows={2} maxLength={1000} value={adminDrafts[idea.id]?.response ?? idea.admin_response} onChange={event => setAdminDrafts(current => ({ ...current, [idea.id]: { ...current[idea.id], response: event.target.value } }))} placeholder="Öneri hakkında kısa bir açıklama…"/></label>
              <button type="button" className="button light" disabled={busy} onClick={() => moderateIdea(idea)}>Güncellemeyi kaydet</button>
            </div>}
          </article>)}
        </div> : <div className="feedback-empty"><span>✧</span><strong>İlk fikri sen paylaş.</strong><p>Ortak Roman'ın bir sonraki adımı senin önerin olabilir.</p></div>}
      </div>
    </div>
  </section>;
}
