import React from 'react';

export default function ReaderPage({
  readerFocusMode,
  setView,
  readerCoverOpen,
  stories,
  activeStoryId,
  setActiveStoryId,
  setReadingIndex,
  setReaderPageIndex,
  readerChapter,
  readerChapters,
  readerLayout,
  setReaderLayout,
  setReaderTurn,
  readerFontSize,
  setReaderFontSize,
  readerTone,
  setReaderTone,
  setReaderFocusMode,
  readerSelectedSentence,
  captureSentenceSelection,
  addReaderSentenceHighlight,
  isCompactReader,
  effectiveReaderLayout,
  book,
  activeStory,
  readerAuthors,
  readingIndex,
  setReaderCoverOpen,
  readerProgressTimerRef,
  supabase,
  userId,
  renderReaderParagraph,
  readerParagraphs,
  readerParagraphBlocks,
  sentenceHighlights,
  readerPageIndex,
  readerPages,
  readerPageMeasureRef,
  readerTurn,
  readerPageStep,
  turnBookPage,
  readerMaxPageIndex
}) {
  return (
    <section className={'reader-page' + (readerFocusMode ? ' reader-focus-mode' : '')}>
          <div className="reader-topline"><button className="text-button" onClick={() => setView('workspace')}>← Çalışma alanı</button><span className="eyebrow">ORTAK ROMAN · KİTAP OKUYUCU</span><button className="text-button" onClick={() => setView('home')}>Kitaplığıma dön</button></div>
          {readerCoverOpen && <div className="reader-toolbar">
            {stories.length > 1 && <label className="reader-select-field"><span>ESER</span><select value={activeStoryId} onChange={e=>{setActiveStoryId(e.target.value);setReadingIndex(0);setReaderPageIndex(0);}}>{stories.map(story=><option key={story.id} value={story.id}>{story.title}</option>)}</select></label>}
            <label className="reader-select-field"><span>BÖLÜM</span><select value={readerChapter?.id || ''} onChange={e=>{const index=readerChapters.findIndex(item=>item.id===e.target.value);setReadingIndex(Math.max(0,index));setReaderPageIndex(0);}}>{readerChapters.map((chapter,index)=><option key={chapter.id} value={chapter.id}>{String(index+1).padStart(2,'0')} · {chapter.title}{chapter.status==='published'?'':' · Çalışma nüshası'}</option>)}</select></label>
            <label className="reader-select-field"><span>GÖRÜNÜM</span><select value={readerLayout} onChange={e=>{setReaderLayout(e.target.value);setReaderPageIndex(0);setReaderTurn(null);}}><option value="spread">Açık kitap · iki sayfa</option><option value="single">Tek sayfa</option><option value="scroll">Kesintisiz kaydırma</option></select></label>
            <div className="reader-type-tools" role="group" aria-label="Yazı boyutu">
              <span>YAZI BOYUTU</span>
              <button type="button" aria-label="Yazıyı küçült" title="Yazıyı küçült" disabled={readerFontSize<=17} onClick={()=>setReaderFontSize(size=>Math.max(17,size-1))}>A−</button>
              <output aria-live="polite">{readerFontSize}</output>
              <button type="button" aria-label="Yazıyı büyüt" title="Yazıyı büyüt" disabled={readerFontSize>=27} onClick={()=>setReaderFontSize(size=>Math.min(27,size+1))}>A+</button>
            </div>
            <label className="reader-select-field reader-tone-field"><span>SAYFA TONU</span><select value={readerTone} onChange={e=>setReaderTone(e.target.value)}><option value="paper">Kitap kâğıdı</option><option value="warm">Sıcak krem</option><option value="night">Gece</option></select></label>
            <button type="button" className="reader-focus-toggle" onClick={() => setReaderFocusMode(value => !value)}>{readerFocusMode ? 'Odak modundan çık' : 'Odak moduna geç'}</button>
            <div className="sentence-highlight-actions reader-highlight-actions">
              <button type="button" className="sentence-highlight-button" disabled={!readerSelectedSentence} onMouseDown={e=>e.preventDefault()} onClick={addReaderSentenceHighlight}>↗ Cümlenin altını çiz</button>
              <span>{readerSelectedSentence ? 'Seçilen cümle hazır' : 'Bir cümle seçerek notla'}</span>
            </div>
            {isCompactReader && readerLayout === 'spread' && <small className="reader-responsive-note">Mobil ekranda tek sayfa görünümü kullanılıyor.</small>}
          </div>}
          <div className={'reader-book reader-layout-' + effectiveReaderLayout + ' reader-tone-' + readerTone}
               style={{'--reader-font-size': readerFontSize + 'px'}}
               onMouseUp={captureSentenceSelection} onTouchEnd={captureSentenceSelection}>
            {readerCoverOpen && <div className="reader-running-head"><span>{book?.title || 'Ortak Roman'}</span><span>{activeStory?.title || ''}</span></div>}
            {readerCoverOpen && readerFocusMode && <button type="button" className="reader-focus-exit" onClick={() => setReaderFocusMode(false)}>Odak modundan çık · Esc</button>}
            {!readerCoverOpen && <section className="reader-cover-stage" aria-label="Kitap kapağı">
              <div className="reader-front-cover">
                <span className="reader-front-symbol">✦</span>
                <h1>{book?.title || 'Ortak Roman'}</h1>
                {book?.subtitle && <p className="reader-front-subtitle">{book.subtitle}</p>}
                <div className="reader-front-rule"/>
                <h2>{activeStory?.title || 'Hikâye'}</h2>
                {book?.note && <p className="reader-front-description">{book.note}</p>}
                <div className="reader-front-authors"><small>YAZARLAR</small><strong>{readerAuthors.length ? readerAuthors.join(' · ') : 'Ortak yazarlar'}</strong></div>
                <small className="reader-front-date">{'OLUŞTURULMA TARİHİ · ' + (activeStory?.created_at ? new Date(activeStory.created_at).toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'}) : 'Tarih belirtilmedi')}</small>
                <button type="button" className="reader-open-book-button" onClick={() => { const scrollPosition = window.scrollY; setReaderCoverOpen(true); requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, scrollPosition))); }}>Kitabı aç <span aria-hidden="true">→</span></button>
              </div>
            </section>}
            {readerCoverOpen && <>
            {readerChapters.length > 1 && <nav className="reader-toc" aria-label="Kitap içindekiler">
              <span className="eyebrow">KİTAP İÇERİĞİ</span>
              <h2>İçindekiler</h2>
              <ol>{readerChapters.map((chapter,index)=><li key={chapter.id}>
                <button type="button" className={index===readingIndex?'active':''} aria-current={index===readingIndex?'page':undefined} onClick={()=>{setReadingIndex(index);setReaderPageIndex(0);}}>
                  <span className="reader-toc-number">{String(index+1).padStart(2,'0')}</span>
                  <span className="reader-toc-title">{chapter.title}</span>
                  <span className="reader-toc-status">{chapter.status==='published'?'Yayında':'Çalışma nüshası'}</span>
                </button>
              </li>)}</ol>
            </nav>}
            {!readerChapter ? <div className="reader-empty"><span>✦</span><h2>Henüz okunabilir kayıtlı metin yok.</h2><p>Yazarlar metinlerini kaydettikçe yayın öncesinde de burada birlikte okuyabilirsiniz.</p></div> : effectiveReaderLayout === 'scroll' ? <article className="reader-scroll-sheet" onScroll={event=>{const position=Math.max(0,Math.round(event.currentTarget.scrollTop));if(readerProgressTimerRef.current)window.clearTimeout(readerProgressTimerRef.current);readerProgressTimerRef.current=window.setTimeout(()=>supabase.from('reading_progress').upsert({user_id:userId,story_id:activeStoryId,chapter_id:readerChapter.id,page_index:0,reader_layout:'scroll',scroll_position:position},{onConflict:'user_id,story_id'}),300);}}>
              <span className="eyebrow">BÖLÜM {String(readingIndex+1).padStart(2,'0')} · {readerChapter.status==='published'?'YAYINDA':'ÇALIŞMA NÜSHASI · YAYINLANMADI'}</span><h1>{readerChapter.title}</h1>
              <div className="reader-prose">{readerParagraphs.map((paragraph,index)=>renderReaderParagraph(paragraph.content, readerParagraphBlocks, sentenceHighlights, (paragraph.id||'legacy')+'-'+index))}</div>
            </article> : <div className={'reader-spread' + (readerTurn ? ' turning-' + readerTurn : '')}>
              <article className="reader-page-sheet page-left">
                <span className="reader-page-kicker">{readerPageIndex === 0 ? readerChapter.title : 'ORTAK ROMAN'}{readerChapter.status!=='published'?' · ÇALIŞMA NÜSHASI':''}</span>
                <div className="reader-page-prose" ref={readerPageMeasureRef}>{readerPages.length ? (readerPages[readerPageIndex] || []).map((paragraph,index)=>renderReaderParagraph(paragraph.content, readerParagraphBlocks, sentenceHighlights, 'left-'+index, paragraph.blockId, paragraph.blockOffset)) : readerParagraphs.map((paragraph,index)=>renderReaderParagraph(paragraph.content, readerParagraphBlocks, sentenceHighlights, 'fallback-'+index, paragraph.id || null, 0))}</div>
                <span className="reader-page-number">{readerPageIndex+1}</span>
              </article>
              <article className="reader-page-sheet page-right" aria-label={readerPages[readerPageIndex+1] ? 'Sağ sayfa' : 'Boş sayfa'}>
                {readerPages[readerPageIndex+1] && <>
                  <span className="reader-page-kicker">{readerChapter.title}</span>
                  <div className="reader-page-prose">{readerPages[readerPageIndex+1].map((paragraph,index)=>renderReaderParagraph(paragraph.content, readerParagraphBlocks, sentenceHighlights, 'right-'+index, paragraph.blockId, paragraph.blockOffset))}</div>
                  <span className="reader-page-number">{readerPageIndex+2}</span>
                </>}
              </article>
              {readerTurn && <div className={'page-flip-overlay ' + readerTurn}><div className="page-flip-front"><span>{readerChapter.title}</span><p>{(readerPages[readerTurn==='forward' && effectiveReaderLayout==='spread' ? readerPageIndex+1 : readerPageIndex] || []).map(paragraph=>paragraph.content).join('\n\n').slice(0,450)}</p></div><div className="page-flip-back"><span>{readerChapter.title}</span><p>{(readerPages[readerTurn==='forward' ? readerPageIndex+(effectiveReaderLayout==='spread'?2:1) : readerPageIndex-1] || []).map(paragraph=>paragraph.content).join('\n\n').slice(0,450)}</p></div></div>}
            </div>}
            <div className="reader-controls">
              <button className="button light" disabled={readingIndex===0 && readerPageIndex===0} onClick={()=>{if(effectiveReaderLayout!=='scroll' && readerPageIndex>0)turnBookPage(-1);else if(readingIndex>0){setReadingIndex(i=>i-1);setReaderPageIndex(0);}}}>← Önceki</button>
              <span aria-live="polite" aria-atomic="true">{effectiveReaderLayout==='scroll' ? 'Bölüm '+(readingIndex+1)+' / '+readerChapters.length : 'Sayfa '+(Math.min(readerPageIndex+1,readerPages.length)||0)+'–'+(Math.min(readerPageIndex+readerPageStep,readerPages.length)||0)+' / '+readerPages.length}</span>
              <button className="button" disabled={readingIndex>=readerChapters.length-1 && (effectiveReaderLayout==='scroll' || readerPageIndex>=readerMaxPageIndex)} onClick={()=>{if(effectiveReaderLayout!=='scroll' && readerPageIndex<readerMaxPageIndex)turnBookPage(1);else if(readingIndex<readerChapters.length-1){setReadingIndex(i=>i+1);setReaderPageIndex(0);}}}>Sonraki →</button>
            </div>
            <div className="reader-progress" aria-label="Kitapta okuma ilerlemesi">
              <div className="reader-progress-label"><span>OKUMA İLERLEMESİ</span><strong>{readerChapters.length ? Math.round(((readingIndex + (effectiveReaderLayout==='scroll' ? 0.5 : Math.min(readerPageIndex+readerPageStep,readerPages.length)/Math.max(1,readerPages.length))) / readerChapters.length) * 100) : 0}%</strong></div>
              <div className="reader-progress-track"><span style={{width:(readerChapters.length ? Math.min(100,Math.round(((readingIndex + (effectiveReaderLayout==='scroll' ? 0.5 : Math.min(readerPageIndex+readerPageStep,readerPages.length)/Math.max(1,readerPages.length))) / readerChapters.length) * 100)) : 0)+'%'}}/></div>
            </div>
            <button type="button" className="reader-back-cover-button" onClick={() => { const root = document.querySelector('.reader-page'); const top = root ? root.getBoundingClientRect().top + window.scrollY : window.scrollY; setReaderCoverOpen(false); requestAnimationFrame(() => window.scrollTo(0, top)); }}>← Kapağa dön</button>
          </>}
          </div>
        </section>
  );
}
