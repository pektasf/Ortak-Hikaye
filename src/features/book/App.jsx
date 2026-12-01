import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import { words } from '../../lib/text.js';
import SetupScreen from '../../components/setup/SetupScreen.jsx';
import '../../styles/global.css';
import '../../styles/editorial-design.css';
import '../../styles/reader-pagination.css';
import '../../styles/reference-literary-atelier.css';
import '../../styles/gemini-editorial-dashboard.css';
import '../../styles/stability-fixes.css';
import '../../styles/workspace-layout.css';
import '../../styles/tokens.css';
import '../../styles/home-landing.css';
import '../../styles/reader-experience.css';
import '../../styles/reader-book-flow.css';
import '../../styles/editorial-theme.css';
import '../../styles/atelier-reference.css';
import '../../styles/admin-moderation.css';
import '../../styles/author-blogs.css';
import { findReaderAuthorBlock, findReaderParagraphOffset, getReaderParagraphCredits } from './reader-attribution.js';
import { normalizeWriterPaste } from './writer-input.js';
import { readWriterCanvasBlocks, validateWriterBlockOwnership, mergeProtectedBlocksForDraft } from './writer-blocks.js';

function renderHighlightedText(content, blockId, highlights) {
  const text = String(content || '');
  const matches = (highlights || [])
    .filter(item => item.block_id === blockId
      && item.start_offset >= 0
      && item.end_offset <= text.length
      && item.end_offset > item.start_offset
      && text.slice(item.start_offset, item.end_offset) === item.sentence_text)
    .sort((a, b) => a.start_offset - b.start_offset || a.end_offset - b.end_offset);
  if (!matches.length) return text;
  const nodes = [];
  let cursor = 0;
  for (const item of matches) {
    if (item.start_offset < cursor) continue;
    if (item.start_offset > cursor) nodes.push(text.slice(cursor, item.start_offset));
    nodes.push(<span className="sentence-highlight" key={item.id} title="Cümle vurgusu">{text.slice(item.start_offset, item.end_offset)}</span>);
    cursor = item.end_offset;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function renderReaderHighlightedText(content, blockId, blockOffset, highlights) {
  const text = String(content || '');
  if (!blockId) return text;
  const matches = (highlights || [])
    .filter(item => item.block_id === blockId
      && Number.isInteger(item.start_offset)
      && Number.isInteger(item.end_offset)
      && item.start_offset >= blockOffset
      && item.end_offset <= blockOffset + text.length
      && item.end_offset > item.start_offset
      && text.slice(item.start_offset - blockOffset, item.end_offset - blockOffset) === item.sentence_text)
    .map(item => ({ item, start: item.start_offset - blockOffset, end: item.end_offset - blockOffset }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  if (!matches.length) return text;
  const nodes = [];
  let cursor = 0;
  matches.forEach(({ item, start, end }) => {
    if (start < cursor) return;
    if (start > cursor) nodes.push(text.slice(cursor, start));
    nodes.push(<span className="sentence-highlight" key={item.id} title="Altı çizili cümle">{text.slice(start, end)}</span>);
    cursor = end;
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function renderReaderParagraph(content, blocks, highlights, key, sourceBlockId = null, sourceBlockOffset = null) {
  const block = sourceBlockId
    ? blocks.find(item => item.id === sourceBlockId) || null
    : findReaderAuthorBlock(content, blocks);
  const fallbackCredits = block ? null : getReaderParagraphCredits(content, blocks);
  const authorName = block ? (block.author_id ? (block.author_name || 'Yazar') : null) : (fallbackCredits?.authorName || null);
  const blockOffset = Number.isInteger(sourceBlockOffset)
    ? sourceBlockOffset
    : block ? findReaderParagraphOffset(content, block.content) : 0;
  return (
    <div className="reader-paragraph-group" key={key}>
      <p className="reader-attributed-text" data-block-id={block?.id || undefined} data-block-offset={blockOffset}>
        {renderReaderHighlightedText(content, block?.id, blockOffset, highlights)}
      </p>
      {authorName && <div className="reader-paragraph-credits" aria-label="Paragraf yazarı">
        <span className="reader-paragraph-credit"><small>YAZAR</small><strong title={authorName}>{authorName}</strong></span>
      </div>}
    </div>
  );
}

function measureBookPages(value, element, authorBlocks = []) {
 const paragraphs = authorBlocks.length
  ? authorBlocks.flatMap(block => String(block.content || '').split(/\r?\n+/).map(text => text.trim()).filter(Boolean).map(text => ({
      text,
      blockId: block.id || null,
      blockOffset: findReaderParagraphOffset(text, block.content),
      block
    })))
  : String(value || '').split(/\r?\n+/).map(text => text.trim()).filter(Boolean).map(text => ({
      text, blockId: null, blockOffset: 0, block: null
    }));
 if(!paragraphs.length||!element||!element.clientWidth||!element.clientHeight)return [];
 const probe=element.cloneNode(false),rect=element.getBoundingClientRect();
 Object.assign(probe.style,{position:'fixed',left:'-10000px',top:'0',visibility:'hidden',display:'block',width:rect.width+'px',height:element.clientHeight+'px',overflow:'hidden',contain:'layout style paint',pointerEvents:'none'});
 const inheritedReaderFontSize=window.getComputedStyle(element).getPropertyValue('--reader-font-size').trim()||window.getComputedStyle(element).fontSize;
 if(inheritedReaderFontSize)probe.style.setProperty('--reader-font-size',inheritedReaderFontSize);
 document.body.appendChild(probe);
 const makeParagraph=(text,block)=>{
  const group=document.createElement('div');group.className='reader-paragraph-group';
  const p=document.createElement('p');p.className='reader-attributed-text';p.textContent=text;group.appendChild(p);
  const authorName=block?.author_id?(block.author_name||'Yazar'):null;
  if(authorName){
   const meta=document.createElement('div');meta.className='reader-paragraph-credits';
   const item=document.createElement('span');item.className='reader-paragraph-credit';const label=document.createElement('small');label.textContent='YAZAR';const name=document.createElement('strong');name.textContent=authorName;item.append(label,name);meta.appendChild(item);
   group.appendChild(meta);
  }
  return group;
 };
 const fits=(text,block)=>{const group=makeParagraph(text,block);probe.appendChild(group);const ok=probe.scrollHeight<=probe.clientHeight+1;group.remove();return ok;};
 const pages=[];let page=[];
 const flush=()=>{if(page.length)pages.push(page);page=[];};
 const append=(text,paragraph,relativeOffset)=>{probe.appendChild(makeParagraph(text,paragraph.block));page.push({content:text,blockId:paragraph.blockId,blockOffset:paragraph.blockOffset+relativeOffset});};
 for(const paragraph of paragraphs){
  if(fits(paragraph.text,paragraph.block)){append(paragraph.text,paragraph,0);continue;}
  const tokens=Array.from(paragraph.text.matchAll(/\S+/g)).map(match=>({text:match[0],start:match.index,end:match.index+match[0].length}));
  let cursor=0;
  while(cursor<tokens.length){
   let low=1,high=tokens.length-cursor,best=0;
   while(low<=high){
    const mid=Math.floor((low+high)/2);
    const candidate=paragraph.text.slice(tokens[cursor].start,tokens[cursor+mid-1].end);
    if(fits(candidate,paragraph.block)){best=mid;low=mid+1;}else high=mid-1;
   }
   if(!best){
    if(page.length){flush();probe.innerHTML='';continue;}
    best=1;
   }
   const first=tokens[cursor],last=tokens[cursor+best-1];
   const part=paragraph.text.slice(first.start,last.end);
   if(page.length&&!fits(part,paragraph.block)){flush();probe.innerHTML='';continue;}
   append(part,paragraph,first.start);
   cursor+=best;
   if(cursor<tokens.length){flush();probe.innerHTML='';}
  }
 }
 flush();probe.remove();return pages;
}
export default function App() {
  const [session, setSession] = useState(null);
  const [authorized, setAuthorized] = useState(false);
  const [role, setRole] = useState('writer');
  const [email, setEmail] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountLinkBusy, setAccountLinkBusy] = useState(false);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [book, setBook] = useState(null);
  const [settings, setSettings] = useState({ title: '', subtitle: '', note: '', target_words: 1000, extension_words: 1000 });
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [stories, setStories] = useState([]);
  const [activeStoryId, setActiveStoryId] = useState('');
  const [storyTitleDraft, setStoryTitleDraft] = useState('');
  const [storyThemeDraft, setStoryThemeDraft] = useState('');
  const [storyDescriptionDraft, setStoryDescriptionDraft] = useState('');
  const [storyTargetWordsDraft, setStoryTargetWordsDraft] = useState(0);
  const [storyWritingModeDraft, setStoryWritingModeDraft] = useState('collaborative');
  const [newStoryWritingMode, setNewStoryWritingMode] = useState('collaborative');
  const [newStoryModeChosen, setNewStoryModeChosen] = useState(false);
  const [storySettingsBusy, setStorySettingsBusy] = useState(false);
  const [storyTitleBusy, setStoryTitleBusy] = useState(false);
  const [readerAuthors, setReaderAuthors] = useState([]);
  const [readerCoverOpen, setReaderCoverOpen] = useState(false);
  const [readerFocusMode, setReaderFocusMode] = useState(false);
  const [chapters, setChapters] = useState([]);
  const [activeChapterId, setActiveChapterId] = useState('');
  const [editorTitle, setEditorTitle] = useState('');
  const [editorContent, setEditorContent] = useState('');
  const [editorBlocks, setEditorBlocks] = useState([]);
  const [selectedWriterBlockIndex, setSelectedWriterBlockIndex] = useState(-1);
  const [sentenceHighlights, setSentenceHighlights] = useState([]);
  const [readerParagraphBlocks, setReaderParagraphBlocks] = useState([]);
  const [readerSelectedSentence, setReaderSelectedSentence] = useState(null);
  const [selectedSentence, setSelectedSentence] = useState(null);
  const [editorStatus, setEditorStatus] = useState('draft');
  const [editorDirty, setEditorDirty] = useState(false);
  const [newStoryTitle, setNewStoryTitle] = useState('');
  const [newStoryDescription, setNewStoryDescription] = useState('');
  const [newStoryTheme, setNewStoryTheme] = useState('');
  const [newStoryTargetWords, setNewStoryTargetWords] = useState(0);
  const [newStoryWordsPerTurn, setNewStoryWordsPerTurn] = useState(50);
  const [newStoryTurnDuration, setNewStoryTurnDuration] = useState(300);
  const [newStoryRequiredPhrase, setNewStoryRequiredPhrase] = useState('');
  const [storyWordsPerTurnDraft, setStoryWordsPerTurnDraft] = useState(50);
  const [storyTurnDurationDraft, setStoryTurnDurationDraft] = useState(300);
  const [storyRequiredPhraseDraft, setStoryRequiredPhraseDraft] = useState('');
  const [wordChainMembers, setWordChainMembers] = useState([]);
  const [wordChainOrder, setWordChainOrder] = useState([]);
  const [wordChainStatus, setWordChainStatus] = useState(null);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyInviteLinks, setStoryInviteLinks] = useState({});
  const [revisions, setRevisions] = useState([]);
  const [showRevisions, setShowRevisions] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [writingWidth, setWritingWidth] = useState('notebook');
  const [profile, setProfile] = useState(null);
  const [profileForm, setProfileForm] = useState({ display_name: '', bio: '', avatar_url: null, cover_url: null, social_links: {} });
  const [profileAvatarFile, setProfileAvatarFile] = useState(null);
  const [profileCoverFile, setProfileCoverFile] = useState(null);
  const [authorPosts, setAuthorPosts] = useState([]);
  const [feedPosts, setFeedPosts] = useState([]);
  const [postComments, setPostComments] = useState({});
  const [postCommentsOpen, setPostCommentsOpen] = useState({});
  const [postCommentDrafts, setPostCommentDrafts] = useState({});
  const [postCommentBusy, setPostCommentBusy] = useState({});
  const [postContent, setPostContent] = useState('');
  const [postType, setPostType] = useState('text');
  const [postMediaFiles, setPostMediaFiles] = useState([]);
  const [postPollQuestion, setPostPollQuestion] = useState('');
  const [postPollOptions, setPostPollOptions] = useState(['', '']);
  const [postPollMultiple, setPostPollMultiple] = useState(false);
  const [postPollDuration, setPostPollDuration] = useState('7d');
  const [postQuoteTitle, setPostQuoteTitle] = useState('');
  const [postQuoteAuthor, setPostQuoteAuthor] = useState('');
  const [pollSelections, setPollSelections] = useState({});
  const [pollBusy, setPollBusy] = useState({});
  const [postBusy, setPostBusy] = useState(false);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminAudit, setAdminAudit] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminReason, setAdminReason] = useState('');
  const [authorBlog, setAuthorBlog] = useState(null);
  const [blogPosts, setBlogPosts] = useState([]);
  const [publicBlogPosts, setPublicBlogPosts] = useState([]);
  const [selectedBlogPostId, setSelectedBlogPostId] = useState(null);
  const [blogTitle, setBlogTitle] = useState('');
  const [blogSlug, setBlogSlug] = useState('');
  const [blogDescription, setBlogDescription] = useState('');
  const [blogArticleTitle, setBlogArticleTitle] = useState('');
  const [blogArticleSlug, setBlogArticleSlug] = useState('');
  const [blogArticleExcerpt, setBlogArticleExcerpt] = useState('');
  const [blogArticleContent, setBlogArticleContent] = useState('');
  const [editingBlogPostId, setEditingBlogPostId] = useState(null);
  const [blogBusy, setBlogBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [discoverAuthors, setDiscoverAuthors] = useState([]);
  const [authorQuery, setAuthorQuery] = useState('');
  const [discoverFilter, setDiscoverFilter] = useState('all');
  const [publicProfileId, setPublicProfileId] = useState(null);
  const [readingIndex, setReadingIndex] = useState(0);
  const [writingLock, setWritingLock] = useState(null);
  const [activeWritingLocks, setActiveWritingLocks] = useState({});
  const [writingPresenceReady, setWritingPresenceReady] = useState(false);
  const [loadingChapterContent, setLoadingChapterContent] = useState(false);
  const [lockNotice, setLockNotice] = useState('');
  const [view, setView] = useState(() => { try { const saved = window.localStorage.getItem('ortak_roman_view'); return ['home','workspace','reader','discover','profile','feed','admin'].includes(saved) ? saved : 'home'; } catch { return 'home'; } });
  const [navOpen, setNavOpen] = useState(false);
  const [theme, setTheme] = useState(() => { try { return window.localStorage.getItem('ortak_roman_theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } });
  useEffect(() => { setNavOpen(false); }, [view]);
  useEffect(() => { if (view === 'feed' && session?.user?.id) loadAuthorPosts(null); }, [view, session?.user?.id]);
  useEffect(() => { if (view === 'admin' && role === 'owner' && session?.user?.id) loadAdminData(); }, [view, role, session?.user?.id]);
  useEffect(() => { if (view === 'blogs' && authorized && userId) loadPersonalBlog(); }, [view, authorized, userId]);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const metaTheme = document.getElementById('theme-color-meta');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#12121A' : '#FAFAEF');
    try { window.localStorage.setItem('ortak_roman_theme', theme); } catch { /* Theme still works for this session. */ }
  }, [theme]);
  const [writingFont, setWritingFont] = useState('serif');
  const [writingSize, setWritingSize] = useState('20');
  const [writingLineHeight, setWritingLineHeight] = useState('1.9');
  const [readerLayout, setReaderLayout] = useState('spread');
  const [readerFontSize, setReaderFontSize] = useState(21);
  const [readerTone, setReaderTone] = useState('paper');
  const [readerPageIndex, setReaderPageIndex] = useState(0);
  const [readerPages, setReaderPages] = useState([]);
  const readerPageMeasureRef = useRef(null);
  const readerRestorePendingRef = useRef(false);
  const readerPageRestoreRef = useRef(null);
  const readerProgressTimerRef = useRef(null);
  const [readerScrollRestore, setReaderScrollRestore] = useState(0);
  const [draftSaveState, setDraftSaveState] = useState('idle');
  const draftSaveTimerRef = useRef(null);
  const draftRestorePromptRef = useRef(new Set());
  const focusRestoreCheckedRef = useRef(false);
  const [readerTurn, setReaderTurn] = useState(null);
  const [isCompactReader, setIsCompactReader] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 760px)').matches
      : false
  );
  const readerTurnTimerRef = useRef(null);

  const userId = session?.user?.id;
  const activeStory = stories.find(item => item.id === activeStoryId) || null;
  const activeChapter = chapters.find(item => item.id === activeChapterId) || null;

  // Restore an interrupted writing session after a page refresh, but only in the
  // same tab, for the same signed-in author and the same chapter.
  useEffect(() => {
    if (!authorized || !userId || !activeChapterId || focusRestoreCheckedRef.current) return;
    focusRestoreCheckedRef.current = true;
    try {
      const saved = JSON.parse(window.sessionStorage.getItem('ortak_roman_writing_session') || 'null');
      if (saved?.user_id === userId && saved?.chapter_id === activeChapterId) {
        setLoadingChapterContent(true);
        setFocusMode(true);
      } else if (saved) {
        window.sessionStorage.removeItem('ortak_roman_writing_session');
      }
    } catch {
      try { window.sessionStorage.removeItem('ortak_roman_writing_session'); } catch {}
    }
  }, [authorized, userId, activeChapterId]);

  useEffect(() => {
    if (!authorized || !userId || !activeChapterId) return;
    try {
      const key = 'ortak_roman_writing_session';
      if (focusMode) {
        window.sessionStorage.setItem(key, JSON.stringify({ user_id: userId, chapter_id: activeChapterId }));
      } else {
        const saved = JSON.parse(window.sessionStorage.getItem(key) || 'null');
        if (saved?.user_id === userId && saved?.chapter_id === activeChapterId) {
          window.sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Session restoration is an enhancement; writing and autosave remain available.
    }
  }, [focusMode, authorized, userId, activeChapterId]);
  const isStoryOwner = Boolean(activeStory && activeStory.owner_id === userId);
  // Saved chapters are readable by story members before publication; publication is a separate status.
  // The reader always shows the latest saved snapshot, even while another author holds the writing lock.
  // Unsaved edits stay private because only chapters.content (the last saved version) is rendered here.
  // Reader content must not wait for the writing-presence/lock query. Presence is
  // only a collaboration indicator; a failed or delayed lock lookup must never hide saved prose.
  const readerChapters = chapters.filter(item => String(item.content || '').trim().length > 0);
  const readerChapter = readerChapters[readingIndex] || readerChapters[0] || null;
  const readerParagraphs = readerParagraphBlocks.length ? readerParagraphBlocks : String(readerChapter?.content || '').split(/\r?\n+/).map(content => ({ id: null, content: content.trim() })).filter(item => item.content);
  const effectiveReaderLayout = isCompactReader && readerLayout === 'spread' ? 'single' : readerLayout;
  const readerPageStep = effectiveReaderLayout === 'spread' ? 2 : 1;
  useEffect(()=>{if(view!=='reader'||effectiveReaderLayout==='scroll')return;setReaderPages([]);let frame=0;const measure=()=>{window.cancelAnimationFrame(frame);frame=window.requestAnimationFrame(()=>setReaderPages(measureBookPages(readerChapter?.content||'',readerPageMeasureRef.current,readerParagraphBlocks)));};measure();const el=readerPageMeasureRef.current;const observer=typeof ResizeObserver!=='undefined'&&el?new ResizeObserver(measure):null;if(observer&&el)observer.observe(el);window.addEventListener('resize',measure,{passive:true});document.fonts?.ready?.then(measure);return()=>{window.cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',measure);};},[view,readerCoverOpen,readerChapter?.id,readerChapter?.content,effectiveReaderLayout,readerParagraphBlocks,readerFontSize]);
  const readerMaxPageIndex = effectiveReaderLayout === 'spread'
    ? Math.max(0, Math.ceil(readerPages.length / 2) * 2 - 2)
    : Math.max(0, readerPages.length - 1);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      const syncLayout = () => setIsCompactReader(window.innerWidth <= 760);
      syncLayout();
      window.addEventListener('resize', syncLayout, { passive: true });
      return () => window.removeEventListener('resize', syncLayout);
    }
    const media = window.matchMedia('(max-width: 760px)');
    const syncLayout = event => setIsCompactReader(event.matches);
    setIsCompactReader(media.matches);
    if (media.addEventListener) media.addEventListener('change', syncLayout);
    else media.addListener(syncLayout);
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', syncLayout);
      else media.removeListener(syncLayout);
    };
  }, []);

  useEffect(() => () => {
    if (readerTurnTimerRef.current !== null) window.clearTimeout(readerTurnTimerRef.current);
  }, []);

  useEffect(() => {
    if (readerTurnTimerRef.current !== null) {
      window.clearTimeout(readerTurnTimerRef.current);
      readerTurnTimerRef.current = null;
    }
    setReaderTurn(null);
    if(readerRestorePendingRef.current) readerRestorePendingRef.current=false;
    else setReaderPageIndex(0);
  }, [readerChapter?.id]);

  useEffect(() => {
    if (readerTurnTimerRef.current !== null) {
      window.clearTimeout(readerTurnTimerRef.current);
      readerTurnTimerRef.current = null;
    }
    setReaderTurn(null);
    setReaderPageIndex(current => {
      const bounded = Math.min(current, readerMaxPageIndex);
      return effectiveReaderLayout === 'spread' ? bounded - (bounded % 2) : bounded;
    });
  }, [effectiveReaderLayout, readerMaxPageIndex]);

  useEffect(() => {
    if (view !== 'reader') return;
    const handleReaderKeys = event => {
      if (event.key === 'Escape' && readerFocusMode) { setReaderFocusMode(false); return; }
      if (effectiveReaderLayout === 'scroll') return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      const focused = document.activeElement;
      const typing = focused instanceof HTMLElement && (
        focused.isContentEditable || focused.matches('input, textarea, select, [role="textbox"]')
      );
      if (typing) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        turnBookPage(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        turnBookPage(-1);
      }
    };
    window.addEventListener('keydown', handleReaderKeys);
    return () => window.removeEventListener('keydown', handleReaderKeys);
  }, [view, effectiveReaderLayout, readerFocusMode, readerChapter?.id, readerPageIndex, readerTurn, readerPages.length]);

  async function loadChapterBlocks(chapterId) {
    const { data, error } = await supabase.from('chapter_blocks')
      .select('id,content,author_id,updated_by,position').eq('chapter_id', chapterId).order('position');
    if (error) { setNotice('Paragraflar yüklenemedi: ' + error.message); return []; }
    const { data: authors } = await supabase.rpc('get_story_author_names', { p_chapter_id: chapterId });
    const names = Object.fromEntries((authors || []).map(item => [item.user_id, item.display_name]));
    let blocks = (data || []).map(block => ({...block,author_name:names[block.author_id] || (block.author_id ? 'Yazar' : 'Eski metin'),editor_name:names[block.updated_by] || 'Yazar'}));
    // Older chapters (and partially migrated records) may still keep the
    // authoritative text in chapters.content. Fall back whenever block rows
    // do not contain readable prose, not only when the query returns zero rows.
    const chapterRecord = chapters.find(item => item.id === chapterId);
    const hasReadableBlockText = blocks.some(block => String(block.content || '').trim());
    if (!hasReadableBlockText && String(chapterRecord?.content || '').trim()) {
      blocks = chapterRecord.content.split(/\n\s*\n/).filter(text => text.trim())
        .map(content => ({id:null,content,author_id:null,updated_by:null}));
    }
    setEditorBlocks(blocks);
    setEditorContent(blocks.map(block => block.content).join('\n\n') || '');
    const localKey='ortak_roman_draft:'+userId+':'+chapterId;let localDraft=null;try{localDraft=JSON.parse(window.localStorage.getItem(localKey)||'null');}catch{localDraft=null;}
    const {data:remoteDraft,error:draftError}=await supabase.from('chapter_drafts').select('title,status,blocks,updated_at').eq('chapter_id',chapterId).eq('user_id',userId).maybeSingle();
    if(draftError)setNotice('Taslak kontrol edilemedi: '+draftError.message);
    const newest=[remoteDraft,localDraft].filter(item=>item?.updated_at&&Array.isArray(item.blocks)).sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at))[0];
    if(newest&&new Date(newest.updated_at).getTime()>new Date(chapters.find(item=>item.id===chapterId)?.updated_at||0).getTime()){setEditorTitle(newest.title||activeChapter?.title||'');setEditorStatus(newest.status||'draft');const serverBlocks=new Map(blocks.filter(item=>item.id).map(item=>[item.id,item]));const restored=mergeProtectedBlocksForDraft(newest.blocks.map(item=>{const saved=item.id?serverBlocks.get(item.id):null;if(saved&&saved.author_id!==userId)return {...saved};return {...item,id:saved?.id||null,author_id:saved?.author_id||userId,updated_by:userId};}),blocks,userId);setEditorBlocks(restored);setEditorContent(restored.map(item=>item.content).join('\n\n'));setEditorDirty(true);}
    const { data: highlights, error: highlightError } = await supabase
      .from('chapter_sentence_highlights')
      .select('id,chapter_id,block_id,author_id,sentence_text,start_offset,end_offset,created_at')
      .eq('chapter_id', chapterId)
      .order('created_at', { ascending: true });
    if (highlightError) setNotice('Cümle vurguları yüklenemedi: ' + highlightError.message);
    else setSentenceHighlights(highlights || []);
    setSelectedSentence(null);
    return blocks;
  }

  useEffect(() => {
    if (view !== 'reader' || !readerChapter?.id) return;
    let alive = true;
    setReaderParagraphBlocks([]);
    setSentenceHighlights([]);
    supabase.from('chapter_blocks')
      .select('id,content,author_id,updated_by,position')
      .eq('chapter_id', readerChapter.id)
      .order('position')
      .then(async ({ data: blocks, error: blocksError }) => {
        if (!alive) return;
        if (blocksError) { setNotice('Paragraf yazarları yüklenemedi: ' + blocksError.message); return; }
        const { data: authors, error: authorsError } = await supabase.rpc('get_story_author_names', { p_chapter_id: readerChapter.id });
        if (!alive) return;
        if (authorsError) { setNotice('Yazar adları yüklenemedi: ' + authorsError.message); return; }
        const names = Object.fromEntries((authors || []).map(item => [item.user_id, item.display_name || 'Yazar']));
        setReaderParagraphBlocks((blocks || []).map(block => ({ ...block, author_name: names[block.author_id] || null, editor_name: names[block.updated_by] || null })));
      });
    supabase.from('chapter_sentence_highlights')
      .select('id,chapter_id,block_id,author_id,sentence_text,start_offset,end_offset,created_at')
      .eq('chapter_id', readerChapter.id)
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setNotice('Cümle altı çizgileri yüklenemedi: ' + error.message);
        else setSentenceHighlights(data || []);
      });
    return () => { alive = false; };
  }, [view, readerChapter?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const storyInvite = params.get('story_invite');
    const setup = params.get('setup');
    if (storyInvite) window.localStorage.setItem('ortak_roman_story_invite', storyInvite);
    if (setup === '1') window.localStorage.setItem('ortak_roman_bootstrap', '1');
    if (storyInvite || setup) window.history.replaceState({}, '', window.location.pathname);
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, value) => setSession(value));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) {
      setAuthorized(false);
      setStories([]);
      setChapters([]);
      setActiveStoryId('');
      return;
    }
    let active = true;
    async function checkAccess() {
      const token = window.localStorage.getItem('ortak_roman_story_invite');
      if (token) {
        const { error } = await supabase.rpc('redeem_story_invite', { p_token: token });
        window.localStorage.removeItem('ortak_roman_story_invite');
        if (error && active) setNotice('Hikâye daveti doğrulanamadı: ' + error.message);
      }
      window.localStorage.removeItem('ortak_roman_bootstrap');
      const [{ data: profile, error: profileError }, { data: memberships, error: membershipError }, { data: restriction, error: restrictionError }] = await Promise.all([
        supabase.from('profiles').select('role,display_name').eq('id', session.user.id).maybeSingle(),
        supabase.from('story_members').select('story_id,role').eq('user_id', session.user.id),
        supabase.from('user_restrictions').select('reason,expires_at').eq('user_id', session.user.id).maybeSingle()
      ]);
      if (!active) return;
      if (profileError) setNotice('Profil kontrolü yapılamadı: ' + profileError.message);
      if (membershipError) setNotice('Hikâye üyeliği kontrol edilemedi: ' + membershipError.message);
      if (restrictionError) setNotice('Hesap durumu kontrol edilemedi: ' + restrictionError.message);
      const nextRole = profile?.role || 'writer';
      const restricted = Boolean(restriction && (!restriction.expires_at || new Date(restriction.expires_at).getTime() > Date.now()));
      const allowed = !restricted && (['owner', 'moderator'].includes(nextRole) || Boolean(memberships?.length));
      setRole(nextRole);
      setAuthorized(allowed);
      if (profile?.display_name && profile.display_name !== 'Yazar') setName(profile.display_name);
      if (restricted) {
        const expiry = restriction.expires_at ? ' Kısıtlama bitişi: ' + new Date(restriction.expires_at).toLocaleString('tr-TR') + '.' : ' Kısıtlama süresiz.';
        setNotice('Hesabın yönetici tarafından kısıtlandı.' + expiry + (restriction.reason ? ' Gerekçe: ' + restriction.reason : ''));
      } else if (!allowed) setNotice('Bu hesap henüz bir hikâyeye üye değil. Geçerli hikâye davet bağlantısını açıp yeniden giriş yap.');
    }
    checkAccess();
    return () => { active = false; };
  }, [session]);

  async function refreshWorkspace() {
    if (!supabase || !session || !authorized) return;
    const [bookResult, storyResult] = await Promise.all([
      supabase.from('books').select('*').limit(1).maybeSingle(),
      supabase.from('stories').select('id,title,description,theme,status,owner_id,target_words,writing_mode,words_per_turn,turn_duration_seconds,required_phrase,mode_settings,created_at,updated_at').order('updated_at', { ascending: false })
    ]);
    if (bookResult.error) setNotice('Kitap bilgisi yüklenemedi: ' + bookResult.error.message);
    else if (bookResult.data) setBook(bookResult.data);
    if (storyResult.error) setNotice('Hikâyeler yüklenemedi: ' + storyResult.error.message);
    else {
      const nextStories = storyResult.data || [];
      setStories(nextStories);
      // Keep the user's explicit selection across Realtime refreshes.
      // An empty initial selection remains empty, so existing stories are never auto-opened.
      setActiveStoryId(current => current && nextStories.some(item => item.id === current) ? current : '');
    }
  }

  async function refreshChapters(storyId = activeStoryId) {
    if (!supabase || !storyId) { setChapters([]); return; }
    const { data, error } = await supabase.from('chapters')
      .select('id,story_id,title,content,status,target_words,sort_order,created_by,created_at,updated_at')
      .eq('story_id', storyId).order('sort_order').order('created_at');
    if (error) setNotice('Bölümler yüklenemedi: ' + error.message);
    else {
      setChapters(data || []);
      const { data: progress } = await supabase.from('reading_progress')
        .select('chapter_id,page_index,reader_layout,scroll_position').eq('user_id', userId).eq('story_id', storyId).maybeSingle();
      const restoredChapterId=(data||[]).some(item=>item.id===progress?.chapter_id)?progress.chapter_id:(data?.[0]?.id||'');
      setActiveChapterId(current=>{
        let savedChapter = current;
        if (!savedChapter) { try { savedChapter = window.localStorage.getItem('ortak_roman_active_chapter') || ''; } catch {} }
        return (data||[]).some(item=>item.id===savedChapter)?savedChapter:restoredChapterId;
      });
      const restoredReaderIndex=(data||[]).filter(item=>String(item.content||'').trim().length>0).findIndex(item=>item.id===progress?.chapter_id);if(restoredReaderIndex>=0)setReadingIndex(restoredReaderIndex);
      if(progress?.reader_layout&&['single','spread','scroll'].includes(progress.reader_layout))setReaderLayout(progress.reader_layout);
      if(progress?.chapter_id===restoredChapterId){readerRestorePendingRef.current=true;readerPageRestoreRef.current=Math.max(0,progress.page_index||0);setReaderPageIndex(0);setReaderScrollRestore(Math.max(0,progress.scroll_position||0));}
    }
  }

  useEffect(() => {    if (!authorized || !session) return;
    refreshWorkspace();
    const channel = supabase.channel('ortak-roman-workspace-' + session.user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, refreshWorkspace)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chapters' }, () => refreshChapters())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'story_members' }, refreshWorkspace)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session, authorized]);

  useEffect(() => {
    if (!authorized || !activeStoryId) {
      setChapters([]);
      setActiveChapterId('');
      return;
    }
    setChapters([]);
    setActiveChapterId('');
    refreshChapters(activeStoryId);
  }, [activeStoryId, authorized]);

  useEffect(() => {
    if (!authorized || !activeStoryId) { setActiveWritingLocks({}); setWritingPresenceReady(false); return; }
    setWritingPresenceReady(false);
    let alive = true;
    const refreshPresence = async () => {
      const ids = chapters.map(item => item.id);
      if (!ids.length) { if (alive) { setActiveWritingLocks({}); setWritingPresenceReady(true); } return; }
      const { data, error } = await supabase.from('chapter_writing_locks').select('chapter_id,user_id,expires_at').in('chapter_id', ids).gt('expires_at', new Date().toISOString());
      if (error) { if (alive) setNotice('Yazma durumu alınamadı: ' + error.message); return; }
      const rows = data || [];
      const { data: authors } = await supabase.rpc('get_story_author_names', { p_chapter_id: ids[0] });
      const names = Object.fromEntries((authors || []).map(item => [item.user_id, item.display_name || 'Bir yazar']));
      const next = Object.fromEntries(rows.map(item => [item.chapter_id, {user_id:item.user_id,display_name:names[item.user_id] || 'Bir yazar',expires_at:item.expires_at}]));
      if (alive) { setActiveWritingLocks(next); setWritingPresenceReady(true); }
    };
    refreshPresence();
    const channel = supabase.channel('story-writing-presence-' + activeStoryId).on('postgres_changes', {event:'*',schema:'public',table:'chapter_writing_locks'}, refreshPresence).subscribe();
    const timer = window.setInterval(refreshPresence, 15000);
    return () => { alive=false; window.clearInterval(timer); supabase.removeChannel(channel); };
  }, [authorized, activeStoryId, chapters.map(item => item.id).join('|')]);

  useEffect(() => {
    if (!authorized || !focusMode || !writingLock?.acquired || !loadingChapterContent || !activeChapterId) return;
    let alive = true;
    (async () => {
      const chapter = chapters.find(item => item.id === activeChapterId);
      if (!chapter) { setLoadingChapterContent(false); return; }
      setEditorTitle(chapter.title || ''); setEditorStatus(chapter.status || 'draft');
      await loadChapterBlocks(chapter.id);
      if (!alive) return;
      // Keep a restored personal draft marked as dirty so it remains protected
      // and can be resumed without silently replacing it with the shared version.
      setLoadingChapterContent(false);
    })();
    return () => { alive=false; };
  }, [authorized, focusMode, writingLock?.acquired, loadingChapterContent, activeChapterId]);

  useEffect(()=>{if(!authorized||!userId||!activeStoryId||!readerChapter||view!=='reader')return;if(readerProgressTimerRef.current)window.clearTimeout(readerProgressTimerRef.current);readerProgressTimerRef.current=window.setTimeout(async()=>{const sheet=document.querySelector('.reader-scroll-sheet');const scrollPosition=effectiveReaderLayout==='scroll'?Math.max(0,Math.round(sheet?.scrollTop||0)):0;const {error}=await supabase.from('reading_progress').upsert({user_id:userId,story_id:activeStoryId,chapter_id:readerChapter.id,page_index:readerPageIndex,reader_layout:readerLayout,scroll_position:scrollPosition},{onConflict:'user_id,story_id'});if(error)setNotice('Okuma konumu kaydedilemedi: '+error.message);},350);return()=>{if(readerProgressTimerRef.current)window.clearTimeout(readerProgressTimerRef.current);};},[readerPageIndex,readerLayout,readingIndex,readerChapter?.id,activeStoryId,authorized,userId,view,effectiveReaderLayout]);

  useEffect(() => {
    if (!authorized || !focusMode || !activeChapterId || !userId) { setWritingLock(null); return; }
    let alive = true;
    let timer;
    let ownsLock = false;
    const acquire = async () => {
      const { data, error } = await supabase.rpc('acquire_chapter_writing_lock', { p_chapter_id: activeChapterId });
      if (!alive) return;
      if (error) { setLoadingChapterContent(false); setWritingLock({ acquired:false, display_name:'Yazma izni alınamadı', error:error.message }); setNotice('Yazma izni alınamadı: ' + error.message); return; }
      ownsLock = Boolean(data?.acquired && data.user_id === userId);
      setWritingLock(data);
      if (!data?.acquired) setLoadingChapterContent(false);
      setLockNotice(data?.acquired ? '' : (data?.display_name || 'Bir yazar') + ' şu anda bu bölümü yazıyor.');
    };
    acquire();
    timer = window.setInterval(async () => {
      if (!alive) return;
      if (ownsLock) {
        const { data, error } = await supabase.rpc('renew_chapter_writing_lock', { p_chapter_id: activeChapterId });
        if (error || data !== true) { ownsLock=false; setWritingLock({ acquired:false, display_name:'Yazma oturumu sona erdi' }); }
      } else acquire();
    }, 12000);
    const channel = supabase.channel('chapter-lock-' + activeChapterId)
      .on('postgres_changes', { event:'*', schema:'public', table:'chapter_writing_locks', filter:'chapter_id=eq.' + activeChapterId }, () => {
        // Re-check only while waiting for another writer. Our own release event
        // must never trigger a fresh acquire and immediately hide the saved chapter.
        if (alive && !ownsLock) acquire();
      })
      .subscribe();
    return () => {
      alive=false;
      window.clearInterval(timer);
      supabase.removeChannel(channel);
      if (ownsLock) supabase.rpc('release_chapter_writing_lock', { p_chapter_id: activeChapterId });
    };
  }, [authorized, activeChapterId, userId, focusMode]);

  useEffect(() => {
    if (!authorized || !userId) return;
    if (view === 'discover') loadDiscover('');
    if (view === 'profile' && !profile && !profileBusy) {
      openProfile(publicProfileId || userId);
    }
  }, [view, authorized, userId]);

  useEffect(() => {
    if (!focusMode) return;
    document.documentElement.classList.add('writing-studio-active');
    return () => document.documentElement.classList.remove('writing-studio-active');
  }, [focusMode]);

  useEffect(() => {
    if (!focusMode) return;
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const syncVisualViewport = () => {
      const height = viewport?.height || window.innerHeight;
      const top = viewport?.offsetTop || 0;
      const keyboardOpen = Boolean(viewport && window.innerHeight - height > 120);
      root.classList.toggle('writer-keyboard-open', keyboardOpen);
      root.style.setProperty('--writer-visual-height', `${Math.round(height)}px`);
      root.style.setProperty('--writer-visual-top', `${Math.round(top)}px`);
    };
    syncVisualViewport();
    viewport?.addEventListener('resize', syncVisualViewport);
    viewport?.addEventListener('scroll', syncVisualViewport);
    window.addEventListener('resize', syncVisualViewport, { passive: true });
    return () => {
      viewport?.removeEventListener('resize', syncVisualViewport);
      viewport?.removeEventListener('scroll', syncVisualViewport);
      window.removeEventListener('resize', syncVisualViewport);
      root.classList.remove('writer-keyboard-open');
      root.style.removeProperty('--writer-visual-height');
      root.style.removeProperty('--writer-visual-top');
    };
  }, [focusMode]);

  useEffect(() => {
    if (!focusMode) return;
    const onKeyDown = event => {
      if (event.key === 'Escape') exitWritingStudio();
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        document.querySelector('.chapter-editor')?.requestSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, editorDirty]);

  useEffect(() => {
    // The focus-mode loader is the single source of truth while a writing session is active.
    // Avoid racing it with the preview loader and accidentally replacing restored draft text.
    if (!activeChapter || editorDirty || focusMode) return;
    let cancelled = false;
    setEditorTitle(activeChapter.title);
    setEditorStatus(activeChapter.status || 'draft');
    loadChapterBlocks(activeChapter.id).then(loaded => {
      if (cancelled) return;
      if (!loaded.length && activeChapter.content) {
        const legacyBlocks = activeChapter.content.split(/\n\s*\n/).filter(Boolean).map(content => ({id:null,content,author_id:null,updated_by:null}));
        setEditorBlocks(legacyBlocks);
        setEditorContent(activeChapter.content);
      }
    });
    return () => { cancelled = true; };
  }, [activeChapterId, activeChapter?.updated_at, editorDirty, focusMode]);

  useEffect(()=>{if(!activeChapter||!userId||!editorDirty)return;if(draftSaveTimerRef.current)window.clearTimeout(draftSaveTimerRef.current);setDraftSaveState('pending');draftSaveTimerRef.current=window.setTimeout(async()=>{const localKey='ortak_roman_draft:'+userId+':'+activeChapter.id;const canvas=document.querySelector('.writer-rich-canvas');const currentBlocks=canvas?readWriterCanvasBlocks(canvas,userId,editorBlocks):editorBlocks;const safeDraftBlocks=mergeProtectedBlocksForDraft(currentBlocks,editorBlocks,userId);const blocks=safeDraftBlocks.map(block=>({id:block.id||null,content:block.content,author_id:block.author_id||userId}));const updatedAt=new Date().toISOString();const draft={title:editorTitle,status:editorStatus,blocks,updated_at:updatedAt};try{window.localStorage.setItem(localKey,JSON.stringify(draft));}catch{setDraftSaveState('device-error');}const {error}=await supabase.from('chapter_drafts').upsert({chapter_id:activeChapter.id,user_id:userId,title:editorTitle.trim()||activeChapter.title,status:editorStatus,blocks,updated_at:updatedAt},{onConflict:'chapter_id,user_id'});setDraftSaveState(error?'device-only':'saved');if(error)setNotice('Taslak cihazda korundu; sunucuya eşitlenemedi: '+error.message);},1000);return()=>{if(draftSaveTimerRef.current)window.clearTimeout(draftSaveTimerRef.current);};},[activeChapter?.id,userId,editorDirty,editorTitle,editorStatus,editorBlocks,editorContent]);

  useEffect(() => {
    try {
      window.localStorage.setItem('ortak_roman_view', view);
      if (activeStoryId) window.localStorage.setItem('ortak_roman_active_story', activeStoryId);
      else window.localStorage.removeItem('ortak_roman_active_story');
      if (activeChapterId) window.localStorage.setItem('ortak_roman_active_chapter', activeChapterId);
    } catch {}
  }, [view, activeStoryId, activeChapterId]);

  useEffect(() => {
    if (activeStory) {
      setStoryTitleDraft(activeStory.title || '');
      setStoryThemeDraft(activeStory.theme || '');
      setStoryDescriptionDraft(activeStory.description || '');
      setStoryTargetWordsDraft(activeStory.target_words ?? 0);
      setStoryWritingModeDraft(activeStory.writing_mode || 'collaborative');
      setStoryWordsPerTurnDraft(activeStory.words_per_turn ?? 50);
      setStoryTurnDurationDraft(activeStory.turn_duration_seconds ?? 300);
      setStoryRequiredPhraseDraft(activeStory.required_phrase || '');
    }
  }, [activeStory?.id, activeStory?.title, activeStory?.theme, activeStory?.description, activeStory?.target_words, activeStory?.writing_mode, activeStory?.words_per_turn, activeStory?.turn_duration_seconds, activeStory?.required_phrase]);

  useEffect(() => {
    if (!activeStory) {
      setWordChainMembers([]); setWordChainOrder([]); setWordChainStatus(null); return;
    }
    let alive = true;
    (async () => {
      const { data, error } = await supabase.rpc('get_story_member_names', { p_story_id: activeStory.id });
      if (!alive) return;
      if (error) { setNotice('Kelime zinciri yazarları yüklenemedi: ' + error.message); return; }
      const members = (data || []).map(row => ({ user_id: row.user_id, role: row.role, display_name: row.display_name || 'Yazar' }));
      setWordChainMembers(members);
      const { data: orderRows, error: orderError } = await supabase.from('word_chain_order')
        .select('user_id,position').eq('story_id', activeStory.id).order('position');
      if (!alive) return;
      if (orderError) { setNotice('Yazar sırası yüklenemedi: ' + orderError.message); return; }
      const saved = (orderRows || []).map(row => row.user_id);
      const ordered = [...saved, ...members.map(member => member.user_id).filter(id => !saved.includes(id))];
      setWordChainOrder(ordered);
      if (activeStory.writing_mode === 'word_chain') {
        const { data: status, error: statusError } = await supabase.rpc('get_word_chain_status', { p_story_id: activeStory.id });
        if (!alive) return;
        if (!statusError) setWordChainStatus(status);
      } else setWordChainStatus(null);
    })();
    const channel = supabase.channel('word-chain-' + activeStory.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'word_chain_state', filter: 'story_id=eq.' + activeStory.id }, async () => {
        const { data } = await supabase.rpc('get_word_chain_status', { p_story_id: activeStory.id });
        if (alive && data) setWordChainStatus(data);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'story_members', filter: 'story_id=eq.' + activeStory.id }, async () => {
        const { data } = await supabase.rpc('get_story_member_names', { p_story_id: activeStory.id });
        if (!alive || !data) return;
        const members = data.map(row => ({ user_id: row.user_id, role: row.role, display_name: row.display_name || 'Yazar' }));
        setWordChainMembers(members);
        setWordChainOrder(current => [...current, ...members.map(member => member.user_id).filter(id => !current.includes(id))]);
      }).subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [activeStory?.id, activeStory?.writing_mode, stories.length]);

  useEffect(() => {
    if (!book || settingsDirty) return;
    setSettings({
      title: book.title || '', subtitle: book.subtitle || '', note: book.note || '',
      target_words: book.target_words ?? 0, extension_words: book.extension_words ?? 0
    });
  }, [book?.id, book?.title, book?.subtitle, book?.note, book?.target_words, book?.extension_words, settingsDirty]);

  useEffect(() => {
    if (view !== 'reader' || !activeStoryId) return;
    const storyChapters = chapters.filter(item => item.story_id === activeStoryId);
    if (!storyChapters.length) { setReaderAuthors([]); return; }
    let alive = true;
    Promise.all(storyChapters.map(chapter =>
      supabase.rpc('get_story_author_names', { p_chapter_id: chapter.id })
    )).then(results => {
      if (!alive) return;
      const failed = results.find(result => result.error);
      if (failed) {
        setReaderAuthors([]);
        setNotice('Yazar bilgileri yüklenemedi: ' + failed.error.message);
        return;
      }
      const uniqueAuthors = new Map();
      results.forEach(({ data }) => (data || []).forEach(item => {
        if (item.user_id && item.display_name) uniqueAuthors.set(item.user_id, item.display_name);
      }));
      setReaderAuthors([...uniqueAuthors.values()]);
    });
    return () => { alive = false; };
  }, [view, activeStoryId, chapters.map(item => item.id).join('|')]);

  useEffect(()=>{if(readerPageRestoreRef.current===null||!readerPages.length)return;setReaderPageIndex(Math.min(readerPageRestoreRef.current,readerMaxPageIndex));readerPageRestoreRef.current=null;},[readerPages.length,readerMaxPageIndex]);
  useEffect(()=>{if(view!=='reader'||effectiveReaderLayout!=='scroll'||!readerScrollRestore)return;const sheet=document.querySelector('.reader-scroll-sheet');if(sheet){sheet.scrollTop=readerScrollRestore;setReaderScrollRestore(0);}},[view,effectiveReaderLayout,readerChapter?.id,readerScrollRestore]);

  if (!supabase) return <SetupScreen />;

  async function signIn(event) {
    event.preventDefault();
    const storyInvite = window.localStorage.getItem('ortak_roman_story_invite');
    const bootstrap = window.localStorage.getItem('ortak_roman_bootstrap') === '1';
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) { setNotice('Devam etmek için e-posta adresini yazmalısın.'); return; }
    setBusy(true);
    const redirect = new URL(window.location.origin + window.location.pathname);
    if (storyInvite) redirect.searchParams.set('story_invite', storyInvite);
    if (bootstrap) redirect.searchParams.set('setup', '1');
    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: { emailRedirectTo: redirect.toString(), shouldCreateUser: Boolean(storyInvite), data: storyInvite ? { name: name.trim() || 'Yazar' } : undefined }
    });
    if (error) setNotice('Giriş bağlantısı gönderilemedi: ' + error.message);
    else setNotice(storyInvite ? 'Hikâye davetiyle hesabını doğrulaman için giriş bağlantısı e-posta adresine gönderildi. Bağlantıyı başka bir cihazda açsan da davetin korunur.' : 'Hesabına giriş bağlantısı e-posta adresine gönderildi. Bağlantıyı açtığında aynı hesabın ve hikâyelerin yüklenecek.');
    setBusy(false);
  }

  async function linkCurrentAccount(event) {
    event.preventDefault();
    const normalizedEmail = accountEmail.trim().toLowerCase();
    if (!normalizedEmail || !session?.user?.is_anonymous) return;
    setAccountLinkBusy(true);
    const { error } = await supabase.auth.updateUser({ email: normalizedEmail }, { emailRedirectTo: window.location.origin + window.location.pathname });
    if (error) setNotice('Hesap e-postası bağlanamadı: ' + error.message + '. Supabase Auth ayarlarında manuel kimlik bağlama etkin olmalı; bu e-posta başka bir hesaba bağlıysa mevcut hesabınla giriş yapmalısın.');
    else setNotice('Doğrulama bağlantısı gönderildi. E-postandaki bağlantıyı açınca bu mevcut hesabın kalıcı olacak; hikâye üyeliklerin ve yazıların aynı hesapta kalacak.');
    setAccountLinkBusy(false);
  }
  async function copyLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Davet bağlantısı kopyalandı.');
    } catch {
      setNotice('Bağlantıyı seçip kopyalayabilirsin.');
    }
  }

  function beginNewStory() {
    if (editorDirty && !window.confirm('Kaydedilmemiş değişikliklerin var. Yeni eser oluşturma ekranına geçmek istiyor musun?')) return;
    setEditorDirty(false);
    setActiveStoryId('');
    setNewStoryTitle('');
    setNewStoryDescription('');
    setNewStoryTheme('');
    setNewStoryTargetWords(0);
    setNewStoryWritingMode('collaborative');
    setNewStoryModeChosen(false);
    setView('workspace');
  }

  async function createStory(event) {
    event.preventDefault();
    if (!newStoryTitle.trim() || !book?.id) return;
    setStoryBusy(true);
    const targetWords = Number(newStoryTargetWords);
    if (!Number.isInteger(targetWords) || targetWords < 0 || targetWords > 1000000) {
      setNotice('Hikâye kelime sınırı 0 veya 1.000.000 arasında tam sayı olmalı.');
      setStoryBusy(false);
      return;
    }
    if (newStoryWritingMode === 'word_chain') {
      const perTurn = Number(newStoryWordsPerTurn), duration = Number(newStoryTurnDuration);
      if (!Number.isInteger(perTurn) || perTurn < 1 || perTurn > 500) {
        setNotice('Tur başına kelime sınırı 1–500 arasında olmalı.'); setStoryBusy(false); return;
      }
      if (!Number.isInteger(duration) || duration < 30 || duration > 3600) {
        setNotice('Tur süresi 30–3600 saniye arasında olmalı.'); setStoryBusy(false); return;
      }
      if (newStoryRequiredPhrase.trim().length > 120) {
        setNotice('Zorunlu ifade en fazla 120 karakter olabilir.'); setStoryBusy(false); return;
      }
    }
    const { data, error } = await supabase.rpc('create_story', {
      p_book_id: book.id, p_title: newStoryTitle.trim(),
      p_description: newStoryDescription.trim()
    });
    if (error) setNotice('Hikâye oluşturulamadı: ' + error.message);
    else {
      const { data: configured, error: configError } = await supabase.from('stories').update({
        theme: newStoryTheme.trim(), target_words: targetWords, writing_mode: newStoryWritingMode,
        mode_settings: newStoryWritingMode === 'word_chain' ? {
          words_per_turn: Number(newStoryWordsPerTurn),
          turn_duration_seconds: Number(newStoryTurnDuration),
          required_phrase: newStoryRequiredPhrase.trim()
        } : newStoryWritingMode === 'parallel' ? { reveal_policy: 'after_all_submitted' } : {},
        ...(newStoryWritingMode === 'word_chain' ? {
          words_per_turn: Number(newStoryWordsPerTurn),
          turn_duration_seconds: Number(newStoryTurnDuration),
          required_phrase: newStoryRequiredPhrase.trim()
        } : {})
      }).eq('id', data.id).select().single();
      const createdStory = configError ? data : configured;
      setStories(items => [createdStory, ...items]);
      setActiveStoryId(data.id);
      setNewStoryTitle('');
      setNewStoryDescription('');
      setNewStoryTheme('');
      setNewStoryTargetWords(0);
      setNewStoryWordsPerTurn(50); setNewStoryTurnDuration(300); setNewStoryRequiredPhrase('');
      setNewStoryWritingMode('collaborative');
      setNewStoryModeChosen(false);
      setView('workspace');
      setNotice(configError ? 'Hikâye oluşturuldu ancak tema ve kelime ayarları kaydedilemedi: ' + configError.message : 'Hikâyen oluşturuldu. Tema ve kelime sınırı kaydedildi. İlk bölümünü ekleyebilirsin.');
    }
    setStoryBusy(false);
  }

  function captureSentenceSelection() {
    try {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      if (view === 'reader') setReaderSelectedSentence(null);
      else setSelectedSentence(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const elementFor = node => node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const inReader = view === 'reader';
    const canvas = Array.from(document.querySelectorAll(inReader ? '.reader-prose, .reader-page-prose' : '.writer-rich-canvas'))
      .find(candidate => candidate.contains(range.commonAncestorContainer));
    if (!canvas) {
      if (inReader) setReaderSelectedSentence(null);
      else setSelectedSentence(null);
      return;
    }
    const startParagraph = elementFor(range.startContainer)?.closest('p' + (inReader ? '[data-block-id]' : '[data-block-id]'));
    const endParagraph = elementFor(range.endContainer)?.closest('p' + (inReader ? '[data-block-id]' : '[data-block-id]'));
    if (!startParagraph || startParagraph !== endParagraph) {
      if (inReader) setReaderSelectedSentence(null);
      else setSelectedSentence(null);
      return;
    }
    const blockId = startParagraph.getAttribute('data-block-id');
    if (!blockId) {
      if (inReader) setReaderSelectedSentence(null);
      else {
        setSelectedSentence(null);
        setNotice('Önce bölümü kaydet; ardından bu paragraftaki cümleyi vurgulayabilirsin.');
      }
      return;
    }
    const rawText = range.toString();
    const sentence = rawText.trim();
    if (!sentence || sentence.length > 2000) {
      if (inReader) setReaderSelectedSentence(null);
      else setSelectedSentence(null);
      return;
    }
    const leading = rawText.length - rawText.trimStart().length;
    const prefix = range.cloneRange();
    prefix.selectNodeContents(startParagraph);
    prefix.setEnd(range.startContainer, range.startOffset);
    const blockOffset = inReader ? Number(startParagraph.dataset.blockOffset || 0) : 0;
    const startOffset = blockOffset + prefix.toString().length + leading;
    const payload = {
      chapter_id: inReader ? readerChapter?.id : activeChapterId,
      block_id: blockId,
      sentence_text: sentence,
      start_offset: startOffset,
      end_offset: startOffset + sentence.length
    };
    if (inReader) setReaderSelectedSentence(payload);
    else setSelectedSentence(payload);
    } catch (error) {
      // Mobile Safari may invalidate a live Selection while the virtual keyboard or editable DOM changes.
      console.warn('Cümle seçimi okunamadı:', error);
      if (view === 'reader') setReaderSelectedSentence(null);
      else setSelectedSentence(null);
    }
  }

  async function addSentenceHighlight() {
    if (!selectedSentence || !writingLock?.acquired || selectedSentence.chapter_id !== activeChapterId) return;
    const payload = { ...selectedSentence, author_id: userId };
    const { data, error } = await supabase
      .from('chapter_sentence_highlights')
      .insert(payload)
      .select('id,chapter_id,block_id,author_id,sentence_text,start_offset,end_offset,created_at')
      .single();
    if (error) {
      setNotice(error.code === '23505' ? 'Bu cümleyi zaten vurgulamışsın.' : 'Cümle vurgulanamadı: ' + error.message);
      return;
    }
    setSentenceHighlights(items => [...items, data]);
    setSelectedSentence(null);
    window.getSelection()?.removeAllRanges();
    setNotice('Cümlenin altı çizildi ve yazar profiline eklendi.');
  }

  async function addReaderSentenceHighlight() {
    if (!readerSelectedSentence || !readerChapter?.id || readerSelectedSentence.chapter_id !== readerChapter.id) return;
    const { data, error } = await supabase
      .from('chapter_sentence_highlights')
      .insert({ ...readerSelectedSentence, author_id: userId })
      .select('id,chapter_id,block_id,author_id,sentence_text,start_offset,end_offset,created_at')
      .single();
    if (error) {
      setNotice(error.code === '23505' ? 'Bu cümle zaten altı çizili.' : 'Cümlenin altı çizilemedi: ' + error.message);
      return;
    }
    setSentenceHighlights(items => [...items, data]);
    setReaderSelectedSentence(null);
    window.getSelection()?.removeAllRanges();
    setNotice('Seçtiğin cümlenin altı çizildi.');
  }

  async function openProfile(targetId) {
    // onClick passes a React event when a handler is supplied directly.
    // Never forward that DOM event to Supabase; accept only a user ID.
    const profileUserId = typeof targetId === 'string' && targetId.trim()
      ? targetId.trim()
      : userId;
    if (!profileUserId) {
      setNotice('Profil bilgisi alınamadı. Lütfen yeniden giriş yap.');
      return;
    }
    if (editorDirty && !window.confirm('Kaydedilmemiş bölüm değişikliklerin var. Profil sayfasına geçmek istiyor musun?')) return;
    setProfileBusy(true);
    const [{ data, error }, { data: posts, error: postsError }] = await Promise.all([
      supabase.rpc('get_author_profile', { p_user_id: profileUserId }),
      supabase.rpc('get_author_feed', { p_author_id: profileUserId, p_limit: 40 })
    ]);
    if (error) setNotice('Profil yüklenemedi: ' + error.message);
    else {
      setProfile(data);
      setPublicProfileId(profileUserId);
      setProfileForm({
        display_name: data.display_name || '', bio: data.bio || '',
        avatar_url: data.avatar_url || null, cover_url: data.cover_url || null,
        social_links: data.social_links || {}
      });
      setProfileAvatarFile(null); setProfileCoverFile(null);
      setAuthorPosts(posts || []);
      if (postsError) setNotice('Profil paylaşımları yüklenemedi: ' + postsError.message);
      setPostType('text');
      setView('profile');
    }
    setProfileBusy(false);
  }

  async function loadDiscover(query = authorQuery) {
    const { data, error } = await supabase.rpc('search_author_profiles', { p_query: query, p_limit: 36 });
    if (error) setNotice('Yazarlar yüklenemedi: ' + error.message);
    else setDiscoverAuthors(data || []);
  }

  async function toggleFollow(targetId, currentlyFollowing) {
    if (!targetId || targetId === userId) return;
    const result = currentlyFollowing
      ? await supabase.from('author_follows').delete().eq('follower_id', userId).eq('followed_id', targetId)
      : await supabase.from('author_follows').insert({ follower_id: userId, followed_id: targetId });
    if (result.error) setNotice('Takip işlemi yapılamadı: ' + result.error.message);
    else {
      if (publicProfileId === targetId) await openProfile(targetId);
      await loadDiscover();
    }
  }

  async function loadAuthorPosts(authorId = null) {
    const { data, error } = await supabase.rpc('get_rich_author_feed', { p_author_id: authorId, p_limit: 60 });
    if (error) { setNotice('Akış yüklenemedi: ' + error.message); return []; }
    if (authorId) setAuthorPosts(data || []); else setFeedPosts(data || []);
    return data || [];
  }

  async function loadPersonalBlog() {
    if (!userId) return;
    const [{data: blog, error: blogError},{data: publicPosts,error: publicError}] = await Promise.all([
      supabase.from('author_blogs').select('*').eq('author_id',userId).maybeSingle(),
      supabase.from('author_blog_posts').select('id,blog_id,author_id,title,slug,excerpt,content,published_at,created_at,updated_at,status,author_blogs(title,slug,description)').eq('status','published').order('published_at',{ascending:false}).limit(40)
    ]);
    if (blogError) { setNotice('Blog yüklenemedi: '+blogError.message); return; }
    if (publicError) setNotice('Yayımlanmış yazılar yüklenemedi: '+publicError.message);
    setAuthorBlog(blog || null); setBlogTitle(blog?.title || ''); setBlogSlug(blog?.slug || ''); setBlogDescription(blog?.description || '');
    if (blog) {
      const {data: posts,error} = await supabase.from('author_blog_posts').select('*').eq('blog_id',blog.id).order('updated_at',{ascending:false});
      if (error) setNotice('Blog yazıların yüklenemedi: '+error.message); else setBlogPosts(posts || []);
    } else setBlogPosts([]);
    setPublicBlogPosts(publicPosts || []);
  }

  function makeBlogSlug(value) {
    return String(value || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/ğ/g,'g').replace(/ü/g,'u').replace(/ş/g,'s').replace(/ö/g,'o').replace(/ç/g,'c').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100);
  }

  async function saveAuthorBlog(event) {
    event.preventDefault(); if (!userId || blogBusy) return;
    const slug=makeBlogSlug(blogSlug || blogTitle); if (!slug || !blogTitle.trim()) { setNotice('Blog adı ve geçerli bir adres gerekli.'); return; }
    setBlogBusy(true);
    const payload={author_id:userId,title:blogTitle.trim(),slug,description:blogDescription.trim()};
    const result=authorBlog ? await supabase.from('author_blogs').update(payload).eq('id',authorBlog.id).select().single() : await supabase.from('author_blogs').insert(payload).select().single();
    if (result.error) setNotice('Blog kaydedilemedi: '+result.error.message); else {setAuthorBlog(result.data);setBlogSlug(result.data.slug);setNotice('Kişisel blogun kaydedildi.');}
    setBlogBusy(false);
  }

  async function saveBlogArticle(event) {
    event.preventDefault(); if (!authorBlog || !userId || blogBusy) return;
    const title=blogArticleTitle.trim(),slug=makeBlogSlug(blogArticleSlug || title),content=blogArticleContent.trim();
    if(title.length<2 || !slug || content.length<20){setNotice('Başlık, geçerli adres ve en az 20 karakterlik yazı gerekli.');return;}
    setBlogBusy(true);
    const payload={blog_id:authorBlog.id,author_id:userId,title,slug,excerpt:blogArticleExcerpt.trim(),content,updated_at:new Date().toISOString()};
    const result=editingBlogPostId
      ? await supabase.from('author_blog_posts').update(payload).eq('id',editingBlogPostId).select().single()
      : await supabase.from('author_blog_posts').insert(payload).select().single();
    if(result.error) setNotice('Yazı kaydedilemedi: '+result.error.message);
    else {setNotice('Yazı taslak olarak kaydedildi.');setEditingBlogPostId(null);setBlogArticleTitle('');setBlogArticleSlug('');setBlogArticleExcerpt('');setBlogArticleContent('');await loadPersonalBlog();}
    setBlogBusy(false);
  }

  async function publishBlogArticle(post, publish) {
    const {error}=await supabase.from('author_blog_posts').update({status:publish?'published':'draft',published_at:publish?(post.published_at||new Date().toISOString()):null,updated_at:new Date().toISOString()}).eq('id',post.id);
    if(error)setNotice('Yayın durumu değiştirilemedi: '+error.message);else {setNotice(publish?'Yazı yayımlandı.':'Yazı taslağa alındı.');await loadPersonalBlog();}
  }

  async function deleteBlogArticle(post) {
    if(!window.confirm('“'+post.title+'” yazısını kalıcı olarak silmek istiyor musun?'))return;
    const {error}=await supabase.from('author_blog_posts').delete().eq('id',post.id);
    if(error)setNotice('Yazı silinemedi: '+error.message);else {setNotice('Yazı silindi.');await loadPersonalBlog();}
  }

  async function loadAdminData() {
    if (role !== 'owner') return;
    setAdminLoading(true);
    try {
      const [{ data: userData, error: usersError }, { data: audit, error: auditError }] = await Promise.all([
        supabase.functions.invoke('admin-moderation', { body: { action: 'list_users' } }),
        supabase.from('admin_audit_log').select('*').order('created_at', { ascending: false }).limit(30)
      ]);
      if (usersError || userData?.error) setNotice('Kullanıcı listesi yüklenemedi: ' + (userData?.error || usersError?.message || 'Bilinmeyen hata'));
      else setAdminUsers(userData?.users || []);
      if (auditError) setNotice('Yönetim kayıtları yüklenemedi: ' + auditError.message);
      else setAdminAudit(audit || []);
    } catch (error) {
      setNotice('Yönetim verileri yüklenemedi: ' + (error?.message || 'Bağlantı hatası'));
    } finally {
      setAdminLoading(false);
    }
  }

  async function runAdminAction(action, payload = {}) {
    if (role !== 'owner' || adminBusy) return false;
    setAdminBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-moderation', {
        body: { action, ...payload }
      });
      if (error || data?.error) {
        setNotice('Yönetim işlemi başarısız: ' + (data?.error || error?.message || 'Bilinmeyen hata'));
        return false;
      }
      setNotice(data?.message || 'Yönetim işlemi tamamlandı.');
      await loadAdminData();
      if (view === 'feed') await loadAuthorPosts(null);
      return true;
    } catch (error) {
      setNotice('Yönetim işlemi başarısız: ' + (error?.message || 'Bağlantı hatası'));
      return false;
    } finally {
      setAdminBusy(false);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setProfileBusy(true);
    let avatarUrl = profileForm.avatar_url || null;
    let coverUrl = profileForm.cover_url || null;
    async function uploadImage(file, kind) {
      if (!file) return null;
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('Görseller JPG, PNG veya WebP olmalı ve 5 MB boyutunu aşmamalı.');
      }
      const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = userId + '/' + kind + '-' + Date.now() + '.' + extension;
      const { error: uploadError } = await supabase.storage.from('author-media').upload(path, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;
      return supabase.storage.from('author-media').getPublicUrl(path).data.publicUrl;
    }
    try {
      if (profileAvatarFile) avatarUrl = await uploadImage(profileAvatarFile, 'avatar');
      if (profileCoverFile) coverUrl = await uploadImage(profileCoverFile, 'cover');
      const links = {};
      for (const [key, rawValue] of Object.entries(profileForm.social_links || {})) {
        const value = String(rawValue || '').trim();
        if (!value) continue;
        let normalized = value;
        if (!/^https?:/i.test(value)) {
          const handle = value.replace(/^@/, '');
          const roots = { instagram: 'https://www.instagram.com/', x: 'https://x.com/', tiktok: 'https://www.tiktok.com/@', youtube: 'https://www.youtube.com/@' };
          normalized = key === 'website' ? 'https://' + value : (roots[key] || 'https://') + handle;
        }
        const parsed = new URL(normalized);
        if (!['http:','https:'].includes(parsed.protocol) || !parsed.hostname) throw new Error('Sosyal medya bağlantılarından biri geçerli değil.');
        links[key] = parsed.href;
      }
      const { data, error } = await supabase.rpc('update_author_profile', {
        p_display_name: profileForm.display_name.trim(), p_bio: profileForm.bio,
        p_avatar_url: avatarUrl, p_cover_url: coverUrl, p_social_links: links
      });
      if (error) throw error;
      setProfile(current => ({ ...current, ...data }));
      setProfileForm(current => ({ ...current, avatar_url: data.avatar_url, cover_url: data.cover_url, social_links: data.social_links || {} }));
      setProfileAvatarFile(null); setProfileCoverFile(null);
      setName(data.display_name);
      setNotice('Profilin güncellendi.');
    } catch (error) {
      setNotice('Profil kaydedilemedi: ' + (error?.message || 'Beklenmeyen hata'));
    } finally { setProfileBusy(false); }
  }

  function handlePostMediaChange(event) {
    const selected = Array.from(event.target.files || []);
    if (selected.length > 8) {
      setNotice('Bir paylaşımda en fazla 8 fotoğraf ekleyebilirsin.');
      event.target.value = '';
      return;
    }
    const invalid = selected.find(file => !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024);
    if (invalid) {
      setNotice('Fotoğraflar JPG, PNG veya WebP olmalı ve her biri 8 MB boyutunu aşmamalı.');
      event.target.value = '';
      return;
    }
    setPostMediaFiles(current => {
      current.forEach(item => URL.revokeObjectURL(item.preview));
      return selected.map(file => ({ file, preview: URL.createObjectURL(file) }));
    });
    event.target.value = '';
  }

  function resetPostComposer() {
    postMediaFiles.forEach(item => URL.revokeObjectURL(item.preview));
    setPostContent('');
    setPostType('text');
    setPostMediaFiles([]);
    setPostPollQuestion('');
    setPostPollOptions(['', '']);
    setPostPollMultiple(false);
    setPostPollDuration('7d');
    setPostQuoteTitle('');
    setPostQuoteAuthor('');
  }

  async function createAuthorPost(event) {
    event.preventDefault();
    const body = postContent.trim();
    const options = postPollOptions.map(value => value.trim()).filter(Boolean);
    if (postBusy) return;
    if (postType === 'text' && !body) return;
    if (postType === 'quote' && !body) return;
    if (postType === 'photo' && !postMediaFiles.length) {
      setNotice('Fotoğraf paylaşmak için en az bir görsel ekle.');
      return;
    }
    if (postType === 'poll' && (!postPollQuestion.trim() || options.length < 2 || options.length > 8)) {
      setNotice('Anket için bir soru ve 2–8 geçerli seçenek eklemelisin.');
      return;
    }
    if (body.length > 5000 || postPollQuestion.length > 240 || options.some(option => option.length > 100)) {
      setNotice('Paylaşım metni veya anket seçenekleri izin verilen uzunluğu aşıyor.');
      return;
    }
    setPostBusy(true);
    const uploaded = [];
    let createdPostId = null;
    try {
      if (postType === 'photo') {
        for (let index = 0; index < postMediaFiles.length; index += 1) {
          const file = postMediaFiles[index].file;
          const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-80);
          const path = userId + '/' + Date.now() + '-' + index + '-' + safeName;
          const { error: uploadError } = await supabase.storage.from('post-media').upload(path, file, { upsert: false, contentType: file.type });
          if (uploadError) throw uploadError;
          uploaded.push({
            storage_path: path,
            public_url: supabase.storage.from('post-media').getPublicUrl(path).data.publicUrl,
            sort_order: index
          });
        }
      }
      const { data: post, error: postError } = await supabase.from('author_posts').insert({
        author_id: userId,
        body,
        post_type: postType,
        quote_title: postType === 'quote' ? postQuoteTitle.trim() || null : null,
        quote_author: postType === 'quote' ? postQuoteAuthor.trim() || null : null
      }).select('id').single();
      if (postError) throw postError;
      createdPostId = post.id;
      if (uploaded.length) {
        const { error: mediaError } = await supabase.from('author_post_media').insert(
          uploaded.map(item => ({ ...item, post_id: createdPostId, author_id: userId }))
        );
        if (mediaError) throw mediaError;
      }
      if (postType === 'poll') {
        const durationHours = postPollDuration === '24h' ? 24 : postPollDuration === '3d' ? 72 : postPollDuration === '7d' ? 168 : null;
        const endsAt = durationHours ? new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString() : null;
        const { data: poll, error: pollError } = await supabase.from('author_polls').insert({
          post_id: createdPostId,
          question: postPollQuestion.trim(),
          allow_multiple: postPollMultiple,
          ends_at: endsAt
        }).select('id').single();
        if (pollError) throw pollError;
        const { error: optionsError } = await supabase.from('author_poll_options').insert(
          options.map((label, index) => ({ poll_id: poll.id, label, sort_order: index }))
        );
        if (optionsError) throw optionsError;
      }
      resetPostComposer();
      await loadAuthorPosts(null);
      if (view === 'profile' && publicProfileId) await loadAuthorPosts(publicProfileId);
      setNotice('Paylaşımın akışta yayımlandı.');
    } catch (error) {
      if (createdPostId) await supabase.from('author_posts').delete().eq('id', createdPostId).eq('author_id', userId);
      if (uploaded.length) await supabase.storage.from('post-media').remove(uploaded.map(item => item.storage_path));
      setNotice('Paylaşım yapılamadı: ' + (error?.message || 'Beklenmeyen hata'));
    } finally {
      setPostBusy(false);
    }
  }

  async function submitPollVote(post) {
    const poll = post.poll;
    const selected = pollSelections[post.id] || [];
    if (!poll?.id || !selected.length || pollBusy[post.id] || poll.has_voted || poll.is_closed) return;
    setPollBusy(current => ({ ...current, [post.id]: true }));
    const { error } = await supabase.rpc('set_author_poll_votes', { p_poll_id: poll.id, p_option_ids: selected });
    if (error) setNotice('Oyun kaydedilemedi: ' + error.message);
    else {
      setPollSelections(current => ({ ...current, [post.id]: [] }));
      await loadAuthorPosts(view === 'profile' ? publicProfileId : null);
      setNotice('Oyun kaydedildi.');
    }
    setPollBusy(current => ({ ...current, [post.id]: false }));
  }

  function renderPostContent(post) {
    const media = Array.isArray(post.media) ? post.media : [];
    const poll = post.poll && typeof post.poll === 'object' ? post.poll : null;
    const selected = poll ? (pollSelections[post.id] || poll.my_option_ids || []) : [];
    const showResults = Boolean(poll?.has_voted || poll?.is_closed);
    return <>
      {post.post_type === 'quote' ? <blockquote className="author-post-quote">
        <p>{post.body}</p>
        {(post.quote_title || post.quote_author) && <cite>{[post.quote_title, post.quote_author].filter(Boolean).join(' · ')}</cite>}
      </blockquote> : post.body ? <p className="author-post-body">{post.body}</p> : null}
      {media.length > 0 && <div className={'author-post-gallery gallery-count-' + Math.min(media.length, 4)}>
        {media.map((item, index) => <a key={item.id || item.storage_path || index} href={item.public_url} target="_blank" rel="noreferrer" aria-label={'Fotoğrafı yeni sekmede aç, ' + (index + 1)}>
          <img src={item.public_url} alt={'Paylaşılan fotoğraf ' + (index + 1)} loading="lazy"/>
        </a>)}
      </div>}
      {poll && <section className="author-poll-card" aria-label="Anket">
        <div className="author-poll-heading"><span className="eyebrow">TOPLULUK ANKETİ</span><h3>{poll.question}</h3><p>{poll.total_votes} oy · {poll.is_closed ? 'Anket sona erdi' : poll.ends_at ? 'Bitiş: ' + new Date(poll.ends_at).toLocaleDateString('tr-TR') : 'Süresiz'}</p></div>
        <div className="author-poll-options">
          {(poll.options || []).map(option => {
            const percentage = poll.total_votes ? Math.round((Number(option.votes || 0) / Number(poll.total_votes)) * 100) : 0;
            return <label className={'author-poll-option' + (showResults ? ' has-results' : '')} key={option.id}>
              {!showResults && <input type={poll.allow_multiple ? 'checkbox' : 'radio'} name={'poll-' + post.id} checked={selected.includes(option.id)} onChange={() => setPollSelections(current => {
                const previous = current[post.id] || poll.my_option_ids || [];
                const next = poll.allow_multiple ? (previous.includes(option.id) ? previous.filter(id => id !== option.id) : [...previous, option.id]) : [option.id];
                return { ...current, [post.id]: next };
              })}/>}
              <span className="author-poll-option-label">{option.label}</span>
              {showResults && <span className="author-poll-result"><span style={{width: percentage + '%'}}/><strong>{percentage}%</strong></span>}
            </label>;
          })}
        </div>
        {!showResults && !poll.is_closed && <div className="author-poll-footer"><small>{poll.allow_multiple ? 'Birden fazla seçenek işaretleyebilirsin.' : 'Tek bir seçenek seçebilirsin.'}</small><button type="button" className="button" disabled={!selected.length || Boolean(pollBusy[post.id])} onClick={() => submitPollVote(post)}>{pollBusy[post.id] ? 'Kaydediliyor…' : 'Oyumu gönder'}</button></div>}
        {showResults && <p className="author-poll-footnote">Sonuçlar · {poll.total_votes} katılımcı</p>}
      </section>}
    </>;
  }

  async function togglePostLike(post) {
    const result = post.is_liked
      ? await supabase.from('author_post_likes').delete().eq('post_id', post.id).eq('user_id', userId)
      : await supabase.from('author_post_likes').insert({ post_id: post.id, user_id: userId });
    if (result.error) setNotice('Beğeni kaydedilemedi: ' + result.error.message);
    else {
      if (view === 'feed') await loadAuthorPosts(null);
      if (view === 'profile') await loadAuthorPosts(publicProfileId);
    }
  }
  async function loadPostComments(postId) {
    const { data, error } = await supabase.rpc('get_author_post_comments', { p_post_id: postId });
    if (error) { setNotice('Yorumlar yüklenemedi: ' + error.message); return []; }
    setPostComments(current => ({ ...current, [postId]: data || [] }));
    return data || [];
  }

  async function togglePostComments(postId) {
    const isOpen = Boolean(postCommentsOpen[postId]);
    setPostCommentsOpen(current => ({ ...current, [postId]: !isOpen }));
    if (!isOpen && !Object.prototype.hasOwnProperty.call(postComments, postId)) await loadPostComments(postId);
  }

  async function createPostComment(event, postId) {
    event.preventDefault();
    const body = String(postCommentDrafts[postId] || '').trim();
    if (!body || body.length > 1000) return;
    setPostCommentBusy(current => ({ ...current, [postId]: true }));
    const { error } = await supabase.from('author_post_comments').insert({ post_id: postId, author_id: userId, body });
    if (error) setNotice('Yorum gönderilemedi: ' + error.message);
    else { setPostCommentDrafts(current => ({ ...current, [postId]: '' })); await loadPostComments(postId); }
    setPostCommentBusy(current => ({ ...current, [postId]: false }));
  }

  async function deletePostComment(postId, commentId, commentAuthorId = userId) {
    if (!window.confirm('Bu yorumu silmek istiyor musun?')) return;
    if (commentAuthorId !== userId) {
      if (role !== 'owner') return;
      const ok = await runAdminAction('delete_comment', { content_id: commentId, reason: adminReason });
      if (ok) await loadPostComments(postId);
      return;
    }
    const { error } = await supabase.from('author_post_comments').delete().eq('id', commentId).eq('author_id', userId);
    if (error) setNotice('Yorum silinemedi: ' + error.message); else await loadPostComments(postId);
  }

  async function deleteAuthorPost(postId, postAuthorId = userId) {
    if (!window.confirm('Bu paylaşımı silmek istiyor musun?')) return;
    if (postAuthorId !== userId) {
      if (role !== 'owner') return;
      await runAdminAction('delete_post', { content_id: postId, reason: adminReason });
      return;
    }
    const { data: media, error: mediaLookupError } = await supabase
      .from('author_post_media').select('storage_path').eq('post_id', postId).eq('author_id', userId);
    if (mediaLookupError) { setNotice('Paylaşım görselleri kontrol edilemedi: ' + mediaLookupError.message); return; }
    const paths = (media || []).map(item => item.storage_path).filter(Boolean);
    if (paths.length) {
      const { error: storageError } = await supabase.storage.from('post-media').remove(paths);
      if (storageError) { setNotice('Görseller silinemedi; paylaşım korunuyor: ' + storageError.message); return; }
    }
    const { error } = await supabase.from('author_posts').delete().eq('id', postId).eq('author_id', userId);
    if (error) setNotice('Paylaşım silinemedi: ' + error.message);
    else {
      await loadAuthorPosts(null);
      if (publicProfileId) await loadAuthorPosts(publicProfileId);
    }
  }

  async function deleteStory() {
    if (!activeStory || !isStoryOwner) return;
    if (editorDirty && !window.confirm('Kaydedilmemiş bölüm değişikliklerin var. Yine de hikâyeyi silmek istiyor musun?')) return;
    if (!window.confirm('“' + activeStory.title + '” kalıcı olarak silinecek. Bölümler, sürümler, davetler ve okuma ilerlemeleri de silinir. Bu işlem geri alınamaz. Devam edilsin mi?')) return;
    setStoryBusy(true);
    const { error } = await supabase.rpc('delete_story', { p_story_id: activeStory.id });
    if (error) setNotice('Hikâye silinemedi: ' + error.message);
    else {
      const remaining = stories.filter(item => item.id !== activeStory.id);
      setStories(remaining);
      setActiveStoryId('');
      setChapters([]); setActiveChapterId('');
      setEditorTitle(''); setEditorContent(''); setEditorDirty(false); setFocusMode(false);
      setNotice('Hikâye ve ona bağlı kayıtlar silindi.');
    }
    setStoryBusy(false);
  }

  async function makeStoryInvite(storyId) {
    setStoryBusy(true);
    const { data, error } = await supabase.rpc('create_story_invite', {
      p_story_id: storyId, p_max_uses: null, p_hours_valid: 168
    });
    if (error) setNotice('Hikâye daveti oluşturulamadı: ' + error.message);
    else {
      const url = window.location.origin + window.location.pathname + '?story_invite=' + encodeURIComponent(data);      setStoryInviteLinks(items => ({ ...items, [storyId]: url }));
      await copyLink(url);
      setNotice('7 gün geçerli hikâye daveti oluşturuldu ve kopyalandı.');
    }
    setStoryBusy(false);
  }

  async function createChapter(event) {
    event.preventDefault();
    if (!activeStory || !newChapterTitle.trim()) return;
    setStoryBusy(true);
    const { data, error } = await supabase.from('chapters').insert({
      story_id: activeStory.id, title: newChapterTitle.trim(),
      content: '', status: 'draft', created_by: userId,
      sort_order: chapters.length ? Math.max(...chapters.map(item => item.sort_order || 0)) + 1 : 1
    }).select().single();
    if (error) setNotice('Bölüm oluşturulamadı: ' + error.message);
    else {
      setChapters(items => [...items, data]);
      setActiveChapterId(data.id);
      setNewChapterTitle('');
      setEditorTitle(data.title);
      setEditorBlocks([]);
      setEditorContent('');
      setEditorStatus('draft');
      setEditorDirty(false);
      setShowRevisions(false);
      setWritingLock(null);
      setLoadingChapterContent(true);
      setFocusMode(true);
      setNotice('Yeni bölüm açıldı. Yazma izni alınıyor…');
    }
    setStoryBusy(false);
  }

  function applyWriterParagraphAction(action) {
    if (!writingLock?.acquired) return;
    const canvas = document.querySelector('.writer-rich-canvas');
    const current = canvas ? readWriterCanvasBlocks(canvas, userId, editorBlocks) : editorBlocks;
    const index = selectedWriterBlockIndex;
    const next = [...current];
    if (action === 'add') {
      const insertAt = index >= 0 && index < next.length ? index + 1 : next.length;
      next.splice(insertAt, 0, { id: null, content: '', author_id: userId, updated_by: userId });
      setSelectedWriterBlockIndex(insertAt);
    } else {
      const selected = next[index];
      if (!selected || selected.author_id !== userId) {
        setNotice('Yalnızca kendi yazdığın paragrafı silebilir veya taşıyabilirsin.');
        return;
      }
      if (action === 'delete') {
        next.splice(index, 1);
        setSelectedWriterBlockIndex(Math.min(index, next.length - 1));
      } else {
        const target = index + (action === 'up' ? -1 : 1);
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target], next[index]];
        setSelectedWriterBlockIndex(target);
      }
    }
    const ownership = validateWriterBlockOwnership(next, editorBlocks, userId);
    if (!ownership.valid) { setNotice(ownership.message); return; }
    setEditorBlocks(next);
    setEditorContent(next.map(block => block.content).filter(Boolean).join('\n\n'));
    setEditorDirty(true);
    if (action === 'add') setNotice('Yeni paragraf eklendi. Metnini yazmaya başlayabilirsin.');
    if (action === 'delete') setNotice('Paragraf taslaktan kaldırıldı; kalıcı değişiklik kaydettiğinde uygulanacak.');
  }

  async function saveChapter(event) {
    event.preventDefault();
    if (!activeChapter || !editorTitle.trim()) return;
    if (!writingLock?.acquired) { setNotice('Kaydetmek için yazma oturumunun etkin olması gerekiyor.'); return; }
    if(draftSaveTimerRef.current)window.clearTimeout(draftSaveTimerRef.current);
    setBusy(true);
    const richCanvas = document.querySelector('.writer-rich-canvas');
    let blocksToSave = editorBlocks.map(block => ({ id: block.id || null, content: block.content }));
    if (richCanvas) {
      const canvasBlocks = readWriterCanvasBlocks(richCanvas, userId, editorBlocks);
      const ownership = validateWriterBlockOwnership(canvasBlocks, editorBlocks, userId);
      if (!ownership.valid) {
        setNotice(ownership.message);
        setBusy(false);
        return;
      }
      const usedIds = new Set();
      blocksToSave = canvasBlocks.map(block => {
        const id = block.id && !usedIds.has(block.id) ? block.id : null;
        if (id) usedIds.add(id);
        return { id, content: block.content };
      });
    }
    if (!blocksToSave.length && editorContent.trim()) {
      blocksToSave = editorContent.split(/\n\s*\n/).filter(text => text.trim())
        .map(content => ({ id: null, content: content.trimEnd() }));
    }
    if (!blocksToSave.length && editorBlocks.length) {
      blocksToSave = editorBlocks.filter(block => String(block.content || '').trim())
        .map(block => ({ id: block.id || null, content: block.content }));
    }
    if (!blocksToSave.length) {
      setNotice('Metin alanı boş görünüyor. Yazdığın metni kontrol et; boş içerik kaydedilmedi.');
      setBusy(false);
      return;
    }
    const saveFunction = activeStory?.writing_mode === 'word_chain' ? 'save_word_chain_turn' : 'save_chapter_blocks';
    const { error } = await supabase.rpc(saveFunction, {
      p_chapter_id: activeChapter.id, p_title: editorTitle.trim(), p_status: editorStatus,
      p_blocks: blocksToSave
    });
    const { data } = error ? { data: null } : await supabase.from('chapters').select('*').eq('id', activeChapter.id).single();
    if (error) setNotice('Bölüm kaydedilemedi: ' + error.message);
    else {
      setChapters(items => items.map(item => item.id === data.id ? data : item));
      if (activeStory?.writing_mode === 'word_chain') {
        const { data: chainStatus } = await supabase.rpc('get_word_chain_status', { p_story_id: activeStory.id });
        if (chainStatus) setWordChainStatus(chainStatus);
      }
      window.localStorage.removeItem('ortak_roman_draft:'+userId+':'+activeChapter.id);
      await supabase.from('chapter_drafts').delete().eq('chapter_id',activeChapter.id).eq('user_id',userId);
      await loadChapterBlocks(activeChapter.id);
      setEditorDirty(false);setDraftSaveState('idle');
      const { error: releaseError } = await supabase.rpc('release_chapter_writing_lock', { p_chapter_id: activeChapter.id });
      if (releaseError) setNotice('Bölüm kaydedildi ancak yazma kilidi bırakılamadı: ' + releaseError.message);
      else setNotice('Bölüm kaydedildi ve artık diğer yazarların okumasına açıldı.');
      setFocusMode(false);
      setWritingLock(null);
      setLoadingChapterContent(false);
    }
    setBusy(false);
  }

  async function openChapter(chapter) {
    if (editorDirty && !window.confirm('Kaydedilmemiş değişikliklerin var. Bölüm değiştirmek istiyor musun?')) return;
    setWritingLock(null); setLoadingChapterContent(false);
    setEditorBlocks([]); setEditorContent('');
    setEditorTitle(chapter.title || ''); setEditorStatus(chapter.status || 'draft');
    setActiveChapterId(chapter.id); setEditorDirty(false); setShowRevisions(false); setFocusMode(false);
  }

  async function deleteChapter() {
    if (!activeChapter || !isStoryOwner) return;
    if (!window.confirm('Bu bölümü ve sürüm geçmişini silmek istediğine emin misin?')) return;
    const { error } = await supabase.from('chapters').delete().eq('id', activeChapter.id);
    if (error) setNotice('Bölüm silinemedi: ' + error.message);
    else {
      setChapters(items => items.filter(item => item.id !== activeChapter.id));
      setActiveChapterId('');
      setEditorDirty(false);
      setNotice('Bölüm silindi.');
    }
  }

  async function loadRevisions() {
    if (!activeChapter) return;
    const { data, error } = await supabase.from('chapter_revisions')
      .select('id,title,content,editor_id,created_at')
      .eq('chapter_id', activeChapter.id).order('created_at', { ascending: false }).limit(20);
    if (error) setNotice('Sürüm geçmişi yüklenemedi: ' + error.message);
    else {
      setRevisions(data || []);
      setShowRevisions(true);
    }
  }

  async function restoreRevision(revision) {
    if (!activeChapter || !window.confirm('Bu eski sürümü bölümün güncel içeriği olarak geri yüklemek istiyor musun?')) return;
    setBusy(true);
    const restoredBlocks = revision.content.split(/\n\s*\n/).filter(text => text.trim()).map(content => ({id:null,content}));
    const { error } = await supabase.rpc('save_chapter_blocks', {
      p_chapter_id: activeChapter.id, p_title: revision.title, p_status: activeChapter.status,
      p_blocks: restoredBlocks
    });
    const { data } = error ? { data: null } : await supabase.from('chapters').select('*').eq('id', activeChapter.id).single();
    if (error) setNotice('Sürüm geri yüklenemedi: ' + error.message);
    else {
      setChapters(items => items.map(item => item.id === data.id ? data : item));
      setEditorTitle(data.title);
      setEditorContent(data.content);
      await loadChapterBlocks(activeChapter.id);
      setEditorStatus(data.status);
      setEditorDirty(false);
      setNotice('Önceki sürüm geri yüklendi.');
      await loadRevisions();
    }
    setBusy(false);
  }

  async function saveStoryTitle(event) {
    event.preventDefault();
    if (!activeStory || !isStoryOwner || !storyTitleDraft.trim()) return;
    setStoryTitleBusy(true);
    const { data, error } = await supabase.from('stories').update({ title: storyTitleDraft.trim(), updated_at: new Date().toISOString() }).eq('id', activeStory.id).select().single();
    if (error) setNotice('Hikâye adı güncellenemedi: ' + error.message);
    else { setStories(items => items.map(item => item.id === data.id ? data : item)); setNotice('Hikâye adı güncellendi.'); }
    setStoryTitleBusy(false);
  }

  async function saveStorySettings(event) {
    event.preventDefault();
    if (!activeStory || !isStoryOwner) return;
    const targetWords = Number(storyTargetWordsDraft);
    if (!Number.isInteger(targetWords) || targetWords < 0 || targetWords > 1000000) {
      setNotice('Hikâye kelime sınırı 0 veya 1.000.000 arasında tam sayı olmalı.');
      return;
    }
    if (storyWritingModeDraft === 'word_chain') {
      const perTurn = Number(storyWordsPerTurnDraft), duration = Number(storyTurnDurationDraft);
      if (!Number.isInteger(perTurn) || perTurn < 1 || perTurn > 500) { setNotice('Tur başına kelime sınırı 1–500 arasında olmalı.'); return; }
      if (!Number.isInteger(duration) || duration < 30 || duration > 3600) { setNotice('Tur süresi 30–3600 saniye arasında olmalı.'); return; }
      if (storyRequiredPhraseDraft.trim().length > 120) { setNotice('Zorunlu ifade en fazla 120 karakter olabilir.'); return; }
      if (wordChainOrder.length !== wordChainMembers.length || !wordChainOrder.length) {
        setNotice('Yazar sırası, eserin tüm katılımcılarını içermeli.'); return;
      }
    }
    setStorySettingsBusy(true);
    const { data, error } = await supabase.from('stories').update({
      theme: storyThemeDraft.trim(), description: storyDescriptionDraft.trim(),
      target_words: targetWords, writing_mode: storyWritingModeDraft,
      mode_settings: storyWritingModeDraft === 'word_chain' ? {
        words_per_turn: Number(storyWordsPerTurnDraft),
        turn_duration_seconds: Number(storyTurnDurationDraft),
        required_phrase: storyRequiredPhraseDraft.trim()
      } : storyWritingModeDraft === 'parallel' ? { reveal_policy: 'after_all_submitted' } : {},
      ...(storyWritingModeDraft === 'word_chain' ? {
        words_per_turn: Number(storyWordsPerTurnDraft),
        turn_duration_seconds: Number(storyTurnDurationDraft),
        required_phrase: storyRequiredPhraseDraft.trim()
      } : {}),
      updated_at: new Date().toISOString()
    }).eq('id', activeStory.id).select().single();
    if (error) setNotice('Hikâye ayarları kaydedilemedi: ' + error.message);
    else {
      setStories(items => items.map(item => item.id === data.id ? data : item));
      if (data.writing_mode === 'word_chain') {
        const { error: orderError } = await supabase.rpc('set_word_chain_order', { p_story_id: data.id, p_user_ids: wordChainOrder });
        if (orderError) setNotice('Ayarlar kaydedildi ancak yazar sırası kaydedilemedi: ' + orderError.message);
        else setNotice('Kelime zinciri ayarları ve yazar sırası kaydedildi.');
      } else setNotice('Hikâye ayarları kaydedildi.');
    }
    setStorySettingsBusy(false);
  }

  async function saveBookSettings(event) {
    event.preventDefault();
    if (role !== 'owner' || !book?.id) return;
    const targetWords = Number(settings.target_words);
    const extensionWords = Number(settings.extension_words);
    if (!Number.isInteger(targetWords) || targetWords < 0 || !Number.isInteger(extensionWords) || extensionWords < 0) {
      setNotice('Kelime değerleri sıfır veya pozitif tam sayı olmalı.');
      return;
    }
    setSettingsBusy(true);
    const { data, error } = await supabase.from('books').update({
      title: settings.title.trim() || 'Ortak Roman', subtitle: settings.subtitle.trim(),
      note: settings.note.trim(), target_words: targetWords, extension_words: extensionWords,
      updated_at: new Date().toISOString()
    }).eq('id', book.id).select().single();
    if (error) setNotice('Kitap ayarları kaydedilemedi: ' + error.message);
    else {
      setBook(data);
      setSettingsDirty(false);
      setNotice('Kitap ayarları kaydedildi.');
    }
    setSettingsBusy(false);
  }

  if (session && !authorized) {
    return <div className="setup"><div className="setup-card">
      <small>ORTAK ROMAN · HİKÂYE ERİŞİMİ</small>
      <h1>Hesabın henüz bir hikâyeye bağlı değil</h1>
      <p>{notice || 'Bu alan yalnızca hikâye üyelerine açıktır.'}</p>
      <p>Bir yazarın gönderdiği hikâye davet bağlantısını açıp e-posta girişini yeniden tamamla.</p>
      <button className="button light" onClick={() => supabase.auth.signOut()}>Çıkış yap</button>
    </div></div>;
  }

  const totalWords = chapters.reduce((sum, item) => sum + words(item.content || ''), 0);
  const publishedChapters = chapters.filter(item => item.status === 'published').length;
  const storyWordCount = chapters.reduce((sum,item) => sum + words(item.id === activeChapterId ? editorContent : (item.content || '')),0);
  const storyWordLimit = Number(activeStory?.target_words ?? 0);
  const storyOverLimit = storyWordLimit > 0 && storyWordCount > storyWordLimit;
  const chapterWordLimit = Number(activeChapter?.target_words ?? 0);
  const chapterOverLimit = Boolean(activeChapter && chapterWordLimit > 0 && words(editorContent) > chapterWordLimit);


  function turnBookPage(direction) {
    if (readerTurn || readerTurnTimerRef.current !== null || effectiveReaderLayout === 'scroll' || !readerPages.length) return;
    const nextIndex = readerPageIndex + direction * readerPageStep;
    if (nextIndex < 0 || nextIndex > readerMaxPageIndex) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      setReaderPageIndex(nextIndex);
      return;
    }
    setReaderTurn(direction > 0 ? 'forward' : 'backward');
    readerTurnTimerRef.current = window.setTimeout(() => {
      setReaderPageIndex(nextIndex);
      setReaderTurn(null);
      readerTurnTimerRef.current = null;
    }, 520);
  }

  async function exitWritingStudio() {
    if (editorDirty && !window.confirm('Kaydedilmemiş değişikliklerin var. Yazma alanından çıkmak istiyor musun?')) return;
    // Release the chapter immediately before leaving so the next writer does not
    // have to wait for the lease timeout.
    if (writingLock?.acquired && activeChapterId) {
      const { error } = await supabase.rpc('release_chapter_writing_lock', { p_chapter_id: activeChapterId });
      if (error) {
        setNotice('Yazma kilidi bırakılamadı. Diğer yazarın erişimi kısa süre sonra otomatik açılacak: ' + error.message);
      }
    }
    setFocusMode(false);
    setWritingLock(null);
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Ana içeriğe geç</a>
    <header className="topbar">
      <a className="brand" href={window.location.pathname} aria-label="Ortak Roman ana sayfa" onClick={event=>{event.preventDefault();setView('home');}}><span className="brand-mark" aria-hidden="true">✦</span> ORTAK <b>ROMAN</b></a>
      {session ? <>
        <button type="button" className={'nav-menu-toggle' + (navOpen ? ' is-open' : '')} aria-label={navOpen ? 'Menüyü kapat' : 'Menüyü aç'} aria-expanded={navOpen} aria-controls="app-primary-nav" onClick={() => setNavOpen(value => !value)}>
          <span aria-hidden="true">{navOpen ? '×' : '☰'}</span><small>{navOpen ? 'Kapat' : 'Menü'}</small>
        </button>
        <nav id="app-primary-nav" className={'app-navigation' + (navOpen ? ' is-open' : '')} aria-label="Ana navigasyon">
          <div className="nav-links">
            <button type="button" className={'nav-link' + (view === 'home' ? ' active' : '')} aria-current={view === 'home' ? 'page' : undefined} onClick={() => setView('home')}><span aria-hidden="true">⌂</span> Ana sayfa</button>
            <button type="button" className={'nav-link' + (view === 'workspace' ? ' active' : '')} aria-current={view === 'workspace' ? 'page' : undefined} onClick={() => setView('workspace')}><span aria-hidden="true">▤</span> Çalışma alanı</button>
            <button type="button" className={'nav-link' + (view === 'reader' ? ' active' : '')} aria-current={view === 'reader' ? 'page' : undefined} onClick={() => setView('reader')}><span aria-hidden="true">◫</span> Kitaplığı oku</button>
            <button type="button" className={'nav-link' + (view === 'feed' ? ' active' : '')} aria-current={view === 'feed' ? 'page' : undefined} onClick={() => setView('feed')}><span aria-hidden="true">▤</span> Akış</button>
            <button type="button" className={'nav-link' + (view === 'blogs' ? ' active' : '')} aria-current={view === 'blogs' ? 'page' : undefined} onClick={() => setView('blogs')}><span aria-hidden="true">✎</span> Yazar Blogları</button>
            {role === 'owner' && <button type="button" className={'nav-link' + (view === 'admin' ? ' active' : '')} aria-current={view === 'admin' ? 'page' : undefined} onClick={() => setView('admin')}><span aria-hidden="true">⚙</span> Yönetim</button>}
            <button type="button" className={'nav-link' + (view === 'discover' ? ' active' : '')} aria-current={view === 'discover' ? 'page' : undefined} onClick={() => setView('discover')}><span aria-hidden="true">⌕</span> Yazarları keşfet</button>
          </div>
          <div className="nav-account">
            <button type="button" className={'nav-link nav-profile' + (view === 'profile' ? ' active' : '')} aria-current={view === 'profile' ? 'page' : undefined} disabled={profileBusy} onClick={() => openProfile()}><span aria-hidden="true">◉</span> {profileBusy ? 'Açılıyor…' : 'Profilim'}</button>
            <button type="button" className="nav-signout" onClick={() => supabase.auth.signOut()}><span aria-hidden="true">↗</span> Çıkış yap</button>
            <button type="button" className="nav-theme-toggle" onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Gündüz kâğıdına geç' : 'Gece mürekkebine geç'} title={theme === 'dark' ? 'Gündüz Kâğıdı' : 'Gece Mürekkebi'}><span aria-hidden="true">{theme === 'dark' ? '☼' : '☾'}</span><small>{theme === 'dark' ? 'Gündüz' : 'Gece'}</small></button>
          </div>
        </nav>
      </> : <div className="header-guest-tools"><span className="eyebrow">DAVETLİ YAZARLAR</span><button type="button" className="nav-theme-toggle" onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Gündüz kâğıdına geç' : 'Gece mürekkebine geç'} title={theme === 'dark' ? 'Gündüz Kâğıdı' : 'Gece Mürekkebi'}><span aria-hidden="true">{theme === 'dark' ? '☼' : '☾'}</span><small>{theme === 'dark' ? 'Gündüz' : 'Gece'}</small></button></div>}
    </header>
    <main id="main-content" className={session ? 'content workspace-content' : 'content login-content'}>
      {!session ? <div className="login-layout">
        <section className="login-hero">
          <div className="login-hero-copy">
            <span className="eyebrow">BİRLİKTE YAZILAN BİR HİKÂYE</span>
            <h1>Her hikâye<br/><em>bir sesle</em> başlar.</h1>
            <p>Farklı zihinler, tek bir sayfada buluşur. Sen de davet edildiğin hikâyeye katıl; bir sonraki cümleyi birlikte yazalım.</p>
            <div className="login-signature"><span>✳</span> Bir hikâye, birçok ses</div>
          </div>
          <div className="book-art" aria-hidden="true">
            <div className="book-art-glow"></div><div className="book-sheet sheet-back"></div>
            <div className="book-sheet sheet-front"><span>ORTAK ROMAN</span><i>“</i><strong>Bir hikâye,<br/>birçok ses.</strong><small>İLK SAYFA HENÜZ YAZILMADI</small></div>
            <span className="art-spark spark-one">✳</span><span className="art-spark spark-two">✦</span>
          </div>
        </section>
        <section className="panel login-panel">
          <div className="login-panel-mark">✦</div><span className="eyebrow">DAVETLİ YAZARLAR İÇİN</span>
          <h2>Hikâyeye katıl.</h2>
          <p>{window.localStorage.getItem('ortak_roman_story_invite')
            ? 'Davetini e-posta hesabına bağla. Böylece aynı hesapla farklı cihazlardan da hikâyene erişebilirsin.'
            : 'E-posta adresinle güvenli giriş bağlantısı al. Her cihazda aynı hesabını kullan.'}</p>
          <form onSubmit={signIn} className="login-form">
            {window.localStorage.getItem('ortak_roman_story_invite') && <>
              <label htmlFor="login-name">YAZAR ADIN (İSTEĞE BAĞLI)</label>
              <input id="login-name" type="text" maxLength={24} placeholder="Nasıl görünmek istersin?" value={name} onChange={e => setName(e.target.value)} />
            </>}
            <label htmlFor="login-email">E-POSTA ADRESİN</label>
            <input id="login-email" type="email" autoComplete="email" required placeholder="ornek@eposta.com" value={email} onChange={e => setEmail(e.target.value)} />
            <button className="button" disabled={busy || !email.trim()}>{busy ? 'Gönderiliyor…' : 'E-posta giriş bağlantısı gönder'} <span>→</span></button>
          </form>
          <div className="login-footnote"><span>◈</span> Şifresiz e-posta doğrulaması. Aynı e-posta ile tüm cihazlardan giriş yapabilirsin.</div>
        </section>
      </div> : <>
        {view === 'blogs' ? <section className="blogs-page">
          <header className="blogs-heading"><div><span className="eyebrow">KİŞİSEL YAZAR ALANI</span><h1>Kendi sayfan,<br/><em>kendi sesin.</em></h1><p>Ortak hikâyelerden ve topluluk akışından bağımsız, uzun soluklu yazılarını kendi blogunda oluştur. Taslaklarını sakla, hazır olduğunda yayımla.</p></div><span className="blog-brand-mark" aria-hidden="true">✎</span></header>
          <div className="blogs-layout"><section className="blogs-panel"><h2>Blogunun kimliği</h2><p className="blogs-panel-intro">Kişisel blogun yazar profilinden ayrı bir yayın alanıdır. Başlığını ve adresini istediğin zaman değiştirebilirsin.</p>
            <form className="blog-owner-card" onSubmit={saveAuthorBlog}><label>Blog adı<input required minLength={2} maxLength={100} value={blogTitle} onChange={event=>{setBlogTitle(event.target.value);if(!blogSlug)setBlogSlug(makeBlogSlug(event.target.value));}} placeholder="Örn. Birikmiş Cümleler"/></label><label>Blog adresi<small>ortak-roman /</small><input required maxLength={80} value={blogSlug} onChange={event=>setBlogSlug(makeBlogSlug(event.target.value))} placeholder="birikmis-cumleler"/></label><label>Kısa açıklama<textarea rows={3} maxLength={500} value={blogDescription} onChange={event=>setBlogDescription(event.target.value)} placeholder="Bu blogda neler yazacaksın?"/></label><button className="button" disabled={blogBusy || !blogTitle.trim()}>{blogBusy?'Kaydediliyor…':authorBlog?'Blog bilgilerini güncelle':'Blogumu oluştur'}</button></form>
            <h2>Yazıların</h2><p className="blogs-panel-intro">Taslaklarını düzenle, yayımla veya yeniden taslağa al.</p>
            {blogPosts.length ? <div className="blog-article-list">{blogPosts.map(post=><article className="blog-article-row" key={post.id}><div><h3>{post.title}</h3><p>{post.excerpt || post.content.slice(0,150)}</p><div className="blog-article-meta"><span className="blog-status">{post.status==='published'?'YAYINDA':'TASLAK'}</span><span>{new Date(post.updated_at).toLocaleDateString('tr-TR')}</span></div></div><div className="blog-article-actions"><button type="button" className="text-button" onClick={()=>{setEditingBlogPostId(post.id);setBlogArticleTitle(post.title);setBlogArticleSlug(post.slug);setBlogArticleExcerpt(post.excerpt||'');setBlogArticleContent(post.content);}}>Düzenle</button><button type="button" className="text-button" onClick={()=>publishBlogArticle(post,post.status!=='published')}>{post.status==='published'?'Taslağa al':'Yayımla'}</button><button type="button" className="text-button danger" onClick={()=>deleteBlogArticle(post)}>Sil</button></div></article>)}</div>:<div className="blog-empty">Henüz bir yazı oluşturmadın. İlk yazını sağdaki editörden hazırlayabilirsin.</div>}
          </section><section className="blog-editor-panel"><span className="eyebrow">YAZI ATÖLYESİ</span><h2>{editingBlogPostId?'Yazını düzenle':'Yeni bir yazı başlat'}</h2><p className="blogs-panel-intro">Yazıların ortak roman bölümlerine veya akış gönderilerine dönüşmez; blogunda ayrı saklanır.</p>
            <form onSubmit={saveBlogArticle}><label>Yazı başlığı<input required minLength={2} maxLength={160} value={blogArticleTitle} onChange={event=>{setBlogArticleTitle(event.target.value);if(!blogArticleSlug)setBlogArticleSlug(makeBlogSlug(event.target.value));}} placeholder="Yazının başlığı"/></label><label>Yazı adresi<input maxLength={100} value={blogArticleSlug} onChange={event=>setBlogArticleSlug(makeBlogSlug(event.target.value))} placeholder="yazi-basligi"/></label><label>Kısa giriş<textarea rows={2} maxLength={400} value={blogArticleExcerpt} onChange={event=>setBlogArticleExcerpt(event.target.value)} placeholder="Okura kısa bir ön bilgi…"/></label><label>Yazının tamamı<textarea required rows={14} maxLength={50000} value={blogArticleContent} onChange={event=>setBlogArticleContent(event.target.value)} placeholder="Düşüncelerini özgürce yaz…"/></label><small>{blogArticleContent.length.toLocaleString('tr-TR')} / 50.000 karakter · Önce taslak olarak kaydedilir</small><div className="blog-editor-actions"><button type="submit" className="button" disabled={!authorBlog||blogBusy||!blogArticleTitle.trim()||blogArticleContent.trim().length<20}>{blogBusy?'Kaydediliyor…':'Taslağı kaydet'}</button>{editingBlogPostId&&<button type="button" className="text-button" onClick={()=>{setEditingBlogPostId(null);setBlogArticleTitle('');setBlogArticleSlug('');setBlogArticleExcerpt('');setBlogArticleContent('');}}>Düzenlemeyi iptal et</button>}</div></form>
          </section></div>
          <section className="blogs-panel" style={{marginTop:24}}><h2>Yazarların bloglarından</h2><p className="blogs-panel-intro">Toplulukta yayımlanan kişisel yazılar.</p>{publicBlogPosts.length?<div className="blog-public-list">{publicBlogPosts.map(post=><article className="blog-public-card" key={post.id}><span className="eyebrow">KİŞİSEL BLOG · {post.author_blogs?.title || 'Yazar blogu'}</span><h3>{post.title}</h3><p>{post.excerpt || post.content.slice(0,180)}</p>{selectedBlogPostId===post.id && <div className="blog-article-full">{post.content}</div>}<div className="blog-article-meta"><span>{post.author_id===userId?'Sen':post.author_blogs?.title || 'Yazar blogu'}</span><span>{post.published_at?new Date(post.published_at).toLocaleDateString('tr-TR'):''}</span></div><button type="button" className="text-button" onClick={()=>setSelectedBlogPostId(current=>current===post.id?null:post.id)}>{selectedBlogPostId===post.id?'Yazıyı daralt':'Yazının tamamını oku →'}</button></article>)}</div>:<div className="blog-empty">Henüz yayımlanmış blog yazısı yok. İlk yazıyı sen yayımlayabilirsin.</div>}</section>
        </section> : view === 'admin' && role === 'owner' ? <section className="admin-page">
          <header className="admin-page-heading">
            <div><span className="eyebrow">ORTAK ROMAN · YÖNETİM MERKEZİ</span><h1>Topluluğu yönet.</h1><p>Kullanıcı erişimini, paylaşımları ve moderasyon geçmişini buradan yönetebilirsin.</p></div>
            <button type="button" className="button light" onClick={loadAdminData} disabled={adminLoading}>{adminLoading ? 'Yenileniyor…' : '↻ Yenile'}</button>
          </header>
          <div className="admin-summary-grid">
            <article><span>TOPLAM HESAP</span><strong>{adminUsers.length}</strong><small>Kayıtlı yazar</small></article>
            <article><span>AKTİF KISITLAMA</span><strong>{adminUsers.filter(item => item.is_restricted).length}</strong><small>Yazma ve topluluk erişimi kapalı</small></article>
            <article><span>TOPLAM PAYLAŞIM</span><strong>{adminUsers.reduce((sum,item)=>sum+Number(item.posts_count||0),0)}</strong><small>Yazar akışındaki içerik</small></article>
          </div>
          <section className="admin-panel">
            <div className="admin-panel-heading"><div><span className="eyebrow">HESAP VE ERİŞİM</span><h2>Kullanıcılar</h2></div><span>{adminUsers.length} hesap</span></div>
            <label className="admin-reason-field">Yönetim gerekçesi <input value={adminReason} onChange={event=>setAdminReason(event.target.value)} maxLength={500} placeholder="Kısıtlama veya içerik kaldırma gerekçesi…"/></label>
            {adminLoading ? <p className="admin-empty">Kullanıcılar yükleniyor…</p> : <div className="admin-user-list">
              {adminUsers.map(item=><article className="admin-user-card" key={item.id}>
                <div className="admin-user-identity"><span className="admin-user-avatar">{(item.display_name||'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span><div><strong>{item.display_name}</strong><small>{item.email || (item.is_anonymous ? 'Cihaza bağlı anonim hesap' : 'E-posta belirtilmemiş')}</small><small>Katılım: {new Date(item.created_at).toLocaleDateString('tr-TR')} · {item.stories_count} eser · {item.posts_count} paylaşım</small></div></div>
                <div className="admin-user-status">{item.role === 'owner' ? <span className="admin-status-pill owner">Ana yönetici</span> : item.role === 'moderator' ? <span className="admin-status-pill">Moderatör</span> : item.is_restricted ? <span className="admin-status-pill restricted">Kısıtlı</span> : <span className="admin-status-pill active">Aktif</span>}
                  {item.is_restricted && <small>{item.restriction_expires_at ? 'Bitiş: '+new Date(item.restriction_expires_at).toLocaleString('tr-TR') : 'Süresiz kısıtlama'}{item.restriction_reason ? ' · '+item.restriction_reason : ''}</small>}
                </div>
                {item.role === 'writer' && <div className="admin-user-actions">
                  {item.is_restricted ? <button type="button" className="button light" disabled={adminBusy} onClick={()=>runAdminAction('unrestrict_user',{user_id:item.id,reason:adminReason})}>Kısıtlamayı kaldır</button> : <>
                    <button type="button" className="button light" disabled={adminBusy || !adminReason.trim()} onClick={()=>runAdminAction('restrict_user',{user_id:item.id,duration_hours:24,reason:adminReason})}>24 saat kısıtla</button>
                    <button type="button" className="button light" disabled={adminBusy || !adminReason.trim()} onClick={()=>runAdminAction('restrict_user',{user_id:item.id,duration_hours:168,reason:adminReason})}>7 gün</button>
                    <button type="button" className="button light danger-button" disabled={adminBusy || !adminReason.trim()} onClick={()=>runAdminAction('restrict_user',{user_id:item.id,duration_hours:null,reason:adminReason})}>Süresiz</button>
                  </>}
                  <button type="button" className="text-button danger" disabled={adminBusy} onClick={()=>{if(window.confirm(item.display_name+' hesabı kalıcı olarak silinecek. Kişisel profil, akış paylaşımları ve yorumları kaldırılacak. Ortak hikâye metinleri korunacak ve sahiplik sana devredilecek. Devam edilsin mi?'))runAdminAction('delete_user',{user_id:item.id,reason:adminReason});}}>Hesabı sil</button>
                </div>}
              </article>)}
            </div>}
          </section>
          <section className="admin-panel">
            <div className="admin-panel-heading"><div><span className="eyebrow">DENETİM İZİ</span><h2>Son yönetim işlemleri</h2></div><span>Son 30 kayıt</span></div>
            {adminAudit.length ? <div className="admin-audit-list">{adminAudit.map(item=><article key={item.id}><span className="admin-audit-action">{({restrict_user:'Kullanıcı kısıtlandı',unrestrict_user:'Kısıtlama kaldırıldı',delete_post:'Paylaşım kaldırıldı',delete_comment:'Yorum kaldırıldı',delete_user:'Hesap silindi'})[item.action] || item.action}</span><time>{new Date(item.created_at).toLocaleString('tr-TR')}</time><small>{item.reason || 'Gerekçe belirtilmedi'}{item.target_user_id ? ' · '+item.target_user_id.slice(0,8) : ''}</small></article>)}</div> : <p className="admin-empty">Henüz yönetim işlemi kaydedilmedi.</p>}
          </section>
        </section> : view === 'profile' ? <section className="profile-page">
          <div className="profile-page-heading">
            <button className="text-button" onClick={() => setView('workspace')}>← Çalışma alanına dön</button>
            <span className="eyebrow">ORTAK ROMAN · YAZAR KARTI</span>
            <button className="text-button" onClick={() => setView('discover')}>Topluluğu keşfet →</button>
          </div>

          {!profile && profileBusy ? <div className="profile-loading-card" role="status" aria-live="polite">
            <span className="eyebrow">YAZAR ARŞİVİ</span>
            <h2>Yazar kartı hazırlanıyor…</h2>
            <p>Katkı istatistikleri ve biyografi bilgileri yükleniyor.</p>
          </div> : <>
          <header className="profile-hero-card">
            <div className="profile-cover-art" style={profile?.cover_url ? {backgroundImage: 'linear-gradient(180deg,rgba(28,22,18,.04),rgba(28,22,18,.32)),url("' + profile.cover_url + '")'} : undefined}>
              {!profile?.cover_url && <span>HER YAZARIN BİR DÜNYASI VAR</span>}
            </div>
            <div className="profile-hero-top">
              <div className="profile-avatar-wrap">
                {profile?.avatar_url ? <img className="profile-avatar profile-avatar-image" src={profile.avatar_url} alt={profile?.display_name + ' profil fotoğrafı'} /> : <div className="profile-avatar" aria-hidden="true">{(profile?.display_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</div>}
                <span className="profile-seal" title="Atölye Yazarı">✦</span>
              </div>
              <div className="profile-identity">
                <div className="profile-badges">
                  <span className="eyebrow">{publicProfileId === userId ? 'KİŞİSEL YAZAR KARTIN' : 'ATÖLYE YAZARI'}</span>
                  {publicProfileId === userId && role === 'owner' && <span className="profile-role-pill">Kurucu Editör</span>}
                </div>
                <h1>{profile?.display_name || 'Yazar'}</h1>
                <p className="profile-bio">{profile?.bio || (publicProfileId === userId ? 'Henüz bir yazar biyografisi eklemedin. Aşağıdaki kalem alanından kendini ve edebî dünyanı tanıtabilirsin.' : 'Bu yazar henüz kısa tanıtım metni eklemedi.')}</p>
                <div className="profile-meta-strip">
                  <span>Katılım: <strong>{profile?.member_since ? new Date(profile.member_since).toLocaleDateString('tr-TR',{year:'numeric',month:'long'}) : 'Yeni yazar'}</strong></span>
                  <i aria-hidden="true"/>
                  <span><b>{profile?.followers_count ?? 0}</b> takipçi</span>
                  <i aria-hidden="true"/>
                  <span><b>{profile?.following_count ?? 0}</b> takip</span>
                </div>
                {Object.entries(profile?.social_links || {}).filter(([,url]) => ((url || '').toLowerCase().startsWith('https://') || (url || '').toLowerCase().startsWith('http://'))).length > 0 && <div className="profile-social-links">
                  {Object.entries(profile.social_links).filter(([,url]) => ((url || '').toLowerCase().startsWith('https://') || (url || '').toLowerCase().startsWith('http://'))).map(([key,url]) => <a key={key} href={url} target="_blank" rel="noopener noreferrer">{({instagram:'Instagram',x:'X',tiktok:'TikTok',youtube:'YouTube',website:'Web sitesi'})[key] || key} ↗</a>)}
                </div>}
              </div>
              <div className="profile-hero-actions">
                {publicProfileId !== userId ? (
                  <button className={'button ' + (profile?.is_following ? 'light' : '') + ' profile-follow-button'} onClick={() => toggleFollow(publicProfileId, profile?.is_following)}>
                    {profile?.is_following ? '✓ Takip ediliyor' : '+ Yazarı takip et'}
                  </button>
                ) : (
                  <>
                    <button type="button" className="button" onClick={() => setView('workspace')}>✎ Yazmaya devam et</button>
                    <button type="button" className="button light" onClick={() => document.getElementById('profile-edit-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Profili düzenle</button>
                  </>
                )}
              </div>
            </div>

            <div className="profile-highlight-strip">
              <div>
                <small>NET KELİME KATKISI</small>
                <strong>{Number(profile?.stats?.words_authored_current || 0).toLocaleString('tr-TR')}</strong>
              </div>
              <div>
                <small>YAZILAN PARAGRAF</small>
                <strong>{profile?.stats?.paragraphs_written ?? 0}</strong>
              </div>
              <div>
                <small>BAŞLATILAN &amp; KATILINAN ESER</small>
                <strong>{(profile?.stats?.stories_created ?? 0) + (profile?.stats?.stories_joined ?? 0)}</strong>
              </div>
              <div>
                <small>CÜMLE VURGUSU</small>
                <strong>{profile?.stats?.sentences_highlighted ?? 0}</strong>
              </div>
            </div>
          </header>

          <div className="profile-section-block">
            <div className="profile-block-head">
              <span className="eyebrow">DETAYLI KALEM DÖKÜMÜ</span>
              <h2>Atölye İstatistikleri</h2>
            </div>
            <div className="profile-stats-grid">
              <article><small>ESER KURGUSU</small><strong>{profile?.stats?.stories_created ?? 0}</strong><span>Hikâye başlattı</span></article>
              <article><small>KOLEKTİF KATILIM</small><strong>{profile?.stats?.stories_joined ?? 0}</strong><span>Hikâyeye katıldı</span></article>
              <article><small>BÖLÜM MİMARİSİ</small><strong>{profile?.stats?.chapters_written ?? 0}</strong><span>Bölüm oluşturdu</span></article>
              <article><small>ÖZGÜN METİN</small><strong>{Number(profile?.stats?.words_authored_current || 0).toLocaleString('tr-TR')}</strong><span>Paragraflarındaki kelime</span></article>
              <article><small>PARAGRAF İZİ</small><strong>{profile?.stats?.paragraphs_written ?? 0}</strong><span>Yazdığı paragraf</span></article>
              <article><small>ORTAK DOKUNUŞ</small><strong>{profile?.stats?.paragraphs_last_edited ?? 0}</strong><span>Başkasının paragrafına katkı</span></article>
              <article><small>DAVET ETKİSİ</small><strong>{profile?.stats?.writers_invited ?? 0}</strong><span>Davetle katılan yazar</span></article>
              <article><small>DAVET BAĞLANTISI</small><strong>{profile?.stats?.invite_links_created ?? 0}</strong><span>Davet bağlantısı oluşturdu</span></article>
              <article><small>SÜRÜM GEÇMİŞİ</small><strong>{profile?.stats?.chapter_edits ?? 0}</strong><span>Bölüm düzenlemesi</span></article>
              <article><small>OKUR NOTU</small><strong>{profile?.stats?.sentences_highlighted ?? 0}</strong><span>Altını çizdiği cümle</span></article>
            </div>
            <p className="profile-stat-note">Kelime sayısı, ilk yazarı olduğun paragrafların güncel metninden hesaplanır; paragrafı sonradan düzenleyen kişinin eklediği veya çıkardığı kelimeler ayrı hesaplanmaz. Eski metinlerin yazarı bilinmediği için katkı istatistiklerine dahil edilmez.</p>
          </div>

          {publicProfileId === userId && stories.length > 0 && <div className="profile-section-block">
            <div className="profile-block-head">
              <div><span className="eyebrow">KÜTÜPHANE VİTRİNİ</span><h2>Kaleminin Geçtiği Eserler</h2></div>
              <button type="button" className="text-button" onClick={() => setView('workspace')}>Çalışma alanına git →</button>
            </div>
            <div className="profile-works-grid">
              {stories.slice(0, 6).map(story => (
                <article className="profile-work-card" key={story.id}>
                  <div className="profile-work-meta">
                    <span className="profile-work-role">{story.owner_id === userId ? 'KURUCU YAZAR' : 'ORTAK YAZAR'}</span>
                    <span className={'status-pill ' + story.status}>{story.status === 'published' ? 'Yayında' : story.status === 'archived' ? 'Arşiv' : 'Taslak'}</span>
                  </div>
                  <h3>{story.title}</h3>
                  <p>{story.description || 'Bu eser henüz özet metni eklenmeden geliştiriliyor.'}</p>
                  <div className="profile-work-actions">
                    <button type="button" className="button light" onClick={() => { setActiveStoryId(story.id); setView('workspace'); }}>Stüdyoda aç</button>
                    <button type="button" className="text-button" onClick={() => { setActiveStoryId(story.id); setReadingIndex(0); setReaderPageIndex(0); setView('reader'); }}>Kitabı oku →</button>
                  </div>
                </article>
              ))}
            </div>
          </div>}

          <section className="profile-section-block profile-posts-section">
            <div className="profile-block-head"><span className="eyebrow">YAZARIN NOT DEFTERİ</span><h2>Paylaşımlar</h2><p>Bu yazarın toplulukla paylaştığı düşünceler ve okuma notları.</p></div>
            {publicProfileId === userId && <form className="author-post-composer" onSubmit={createAuthorPost}>
              <label htmlFor="profile-post-content">Aklından geçenleri paylaş</label>
              <textarea id="profile-post-content" rows={3} maxLength={2000} value={postContent} onChange={e=>setPostContent(e.target.value)} placeholder="Bir kitap, bir cümle, bir fikir ya da yazma sürecinden küçük bir not…"/>
              <div><span>{postContent.length}/2000</span><button className="button" disabled={postBusy || !postContent.trim()}>{postBusy ? 'Paylaşılıyor…' : 'Paylaş'}</button></div>
            </form>}
            {authorPosts.length ? <div className="author-post-list">{authorPosts.map(post => <article className="author-post-card" key={post.id}>
              <div className="author-post-head">
                <button type="button" className="author-post-author" onClick={() => openProfile(post.author_id)}>
                  {post.avatar_url ? <img src={post.avatar_url} alt="" /> : <span>{(post.author_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span>}
                  <span><strong>{post.author_name}</strong><small>{new Date(post.created_at).toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'})}</small></span>
                </button>
                {(post.author_id === userId || role === 'owner') && <button type="button" className="author-post-delete" onClick={() => deleteAuthorPost(post.id, post.author_id)} aria-label="Paylaşımı sil">×</button>}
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
                    {(comment.author_id === userId || role === 'owner') && <button type="button" className="author-post-comment-delete" onClick={() => deletePostComment(post.id, comment.id, comment.author_id)} aria-label="Yorumu sil">×</button>}
                  </article>)}
                </div> : <p className="author-post-comments-empty">Henüz yorum yok. İlk yorumu sen yaz.</p>}
                <form className="author-post-comment-form" onSubmit={event => createPostComment(event, post.id)}>
                  <textarea rows={2} maxLength={1000} value={postCommentDrafts[post.id] || ''} onChange={event => setPostCommentDrafts(current => ({ ...current, [post.id]: event.target.value }))} placeholder="Bu paylaşım hakkında ne düşünüyorsun?"/>
                  <div><small>{(postCommentDrafts[post.id] || '').length}/1000</small><button type="submit" className="button" disabled={Boolean(postCommentBusy[post.id]) || !(postCommentDrafts[post.id] || '').trim()}>{postCommentBusy[post.id] ? 'Gönderiliyor…' : 'Yorumu gönder'}</button></div>
                </form>
              </section>}
            </article>)}</div> : <div className="author-post-empty"><span>✧</span><strong>Henüz bir paylaşım yok.</strong><p>{publicProfileId === userId ? 'İstersen ilk notunu burada paylaşabilirsin. Paylaşım yapmak tamamen isteğe bağlı.' : 'Bu yazar henüz toplulukla bir not paylaşmamış.'}</p></div>}
          </section>

          {publicProfileId === userId && <section className="account-link-card" aria-labelledby="account-link-title">
            <div>
              <span className="eyebrow">HESAP GÜVENLİĞİ · CİHAZLAR ARASI ERİŞİM</span>
              <h2 id="account-link-title">Hesabın</h2>
              {session?.user?.is_anonymous ? <>
                <p>Şu an bu cihazda anonim oturum kullanıyorsun. E-postanı doğrulayarak mevcut hesabını kalıcı hâle getir. Hikâye üyeliklerin, yazıların ve profilin aynı kullanıcı kimliğinde korunur.</p>
                <form className="account-link-form" onSubmit={linkCurrentAccount}>
                  <label htmlFor="account-link-email">E-posta adresin</label>
                  <input id="account-link-email" type="email" autoComplete="email" required value={accountEmail} onChange={event => setAccountEmail(event.target.value)} placeholder="ornek@eposta.com"/>
                  <button className="button" disabled={accountLinkBusy || !accountEmail.trim()}>{accountLinkBusy ? 'Gönderiliyor…' : 'Hesabımı e-postaya bağla'}</button>
                </form>
              </> : <>
                <p>Bu hesap kalıcı. Farklı cihazlarda aynı e-posta adresiyle giriş yaptığında aynı yazar profiline ve hikâyelerine erişirsin.</p>
                <div className="account-linked-email">{session?.user?.email || 'E-posta bilgisi bulunamadı'}</div>
              </>}
            </div>
          </section>}
          {publicProfileId === userId && <form id="profile-edit-section" className="profile-edit-card" onSubmit={saveProfile}>
            <div className="profile-edit-head">
              <div><span className="eyebrow">KİŞİSEL ALAN · YAZAR KÜNYEN</span><h2>Profilini düzenle</h2><p>Diğer hikâye üyeleri görünen adını, kalem biyografini ve katkı kartını görebilir.</p></div>
            </div>
            <div className="profile-media-edit-grid">
              <div className="profile-media-control">
                <div className="profile-media-preview">{profileForm.avatar_url && !profileAvatarFile ? <img src={profileForm.avatar_url} alt="Mevcut profil fotoğrafı"/> : <span>{profileAvatarFile ? profileAvatarFile.name : 'Fotoğraf eklenmedi'}</span>}</div>
                <label>Profil fotoğrafı<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setProfileAvatarFile(e.target.files?.[0] || null)}/></label>
                {profileForm.avatar_url && <button type="button" className="text-button" onClick={()=>{setProfileForm(v=>({...v,avatar_url:null}));setProfileAvatarFile(null);}}>Fotoğrafı kaldır</button>}
              </div>
              <div className="profile-media-control">
                <div className="profile-cover-preview">{profileCoverFile ? profileCoverFile.name : profileForm.cover_url ? 'Kapak görseli eklendi' : 'Kapak görseli eklenmedi'}</div>
                <label>Kapak görseli<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setProfileCoverFile(e.target.files?.[0] || null)}/></label>
                {profileForm.cover_url && <button type="button" className="text-button" onClick={()=>{setProfileForm(v=>({...v,cover_url:null}));setProfileCoverFile(null);}}>Kapağı kaldır</button>}
              </div>
              <p className="profile-media-note">Fotoğraf ve kapak tamamen isteğe bağlıdır. JPG, PNG veya WebP · En fazla 5 MB.</p>
            </div>
            <div className="profile-edit-fields">
              <label>Görünen ad (Kalem adın)<input required minLength={2} maxLength={40} value={profileForm.display_name} onChange={e => setProfileForm(v => ({...v,display_name:e.target.value}))} placeholder="Örn. Selin Karahan"/></label>
              <label>Hakkımda &amp; Edebî İlgi Alanların<textarea rows={4} maxLength={500} value={profileForm.bio} onChange={e => setProfileForm(v => ({...v,bio:e.target.value}))} placeholder="Kendinden, sevdiğin anlatı türlerinden ve yazma alışkanlıklarından bahset…"/></label>
            </div>
            <div className="profile-social-edit">
              <div><strong>Sosyal medya ve web</strong><p>Yalnızca eklediğin bağlantılar profilinde görünür.</p></div>
              <div className="profile-social-fields">
                {['instagram','x','tiktok','youtube','website'].map(key=><label key={key}>{({instagram:'Instagram',x:'X',tiktok:'TikTok',youtube:'YouTube',website:'Web sitesi'})[key]}<input type="text" inputMode="url" value={profileForm.social_links?.[key] || ''} onChange={e=>setProfileForm(v=>({...v,social_links:{...(v.social_links||{}),[key]:e.target.value}}))} placeholder="Kullanıcı adı veya bağlantı"/></label>)}
              </div>
            </div>
            <div className="profile-edit-footer">
              <div className="profile-char-meter">
                <span>{profileForm.bio.length} / 500 karakter</span>
                <div className="profile-char-bar"><i style={{width: Math.min(100, (profileForm.bio.length / 500) * 100) + '%'}}/></div>
              </div>
              <button className="button" disabled={profileBusy || !profileForm.display_name.trim()}>{profileBusy ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}</button>
            </div>
          </form>}
          </>}
        </section> : view === 'discover' ? (() => {
          const filteredAuthors = discoverAuthors.filter(author =>
            discoverFilter === 'following' ? Boolean(author.is_following) : true
          );
          return <section className="discover-page">
            <div className="discover-heading">
              <div className="discover-heading-top">
                <div>
                  <span className="eyebrow">ORTAK ROMAN TOPLULUĞU</span>
                  <h1>Yazarları keşfet.</h1>
                  <p>Yeni sesler bul, yazarları takip et ve birlikte yazacağın insanlarla tanış.</p>
                </div>
                <div className="discover-filter-pills" role="tablist" aria-label="Yazar filtresi">
                  <button type="button" role="tab" aria-selected={discoverFilter === 'all'} className={discoverFilter === 'all' ? 'active' : ''} onClick={() => setDiscoverFilter('all')}>Tüm yazarlar ({discoverAuthors.length})</button>
                  <button type="button" role="tab" aria-selected={discoverFilter === 'following'} className={discoverFilter === 'following' ? 'active' : ''} onClick={() => setDiscoverFilter('following')}>Takip ettiklerim ({discoverAuthors.filter(a => a.is_following).length})</button>
                </div>
              </div>
              <div className="discover-search-wrap">
                <input value={authorQuery} onChange={e => {setAuthorQuery(e.target.value);loadDiscover(e.target.value);}} placeholder="Yazar adı veya biyografide ara…" aria-label="Yazar ara"/>
                {authorQuery && <button type="button" className="discover-clear-btn" aria-label="Aramayı temizle" onClick={() => {setAuthorQuery('');loadDiscover('');}}>×</button>}
              </div>
            </div>
            <div className="discover-grid">{filteredAuthors.map(author => <article className="author-card" key={author.id}>
              <button type="button" className="author-card-main" onClick={() => openProfile(author.id)}>
                <div className="author-card-head">
                  <span className="profile-avatar">{(author.display_name || 'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span>
                  {author.is_following && <span className="author-following-badge">✓ Takipte</span>}
                </div>
                <strong>{author.display_name}</strong>
                <p>{author.bio || 'Henüz kendini tanıtmadı.'}</p>
                <small>{author.followers_count} takipçi · {author.following_count} takip</small>
              </button>
              <div className="author-card-actions">
                <button type="button" className="button light" onClick={() => openProfile(author.id)}>Profili gör</button>
                <button type="button" className={'button ' + (author.is_following ? 'light' : '')} onClick={() => toggleFollow(author.id,author.is_following)}>{author.is_following ? 'Takibi bırak' : '+ Takip et'}</button>
              </div>
            </article>)}</div>
            {!filteredAuthors.length && <div className="chapter-empty"><span>✦</span><h2>{discoverFilter === 'following' ? 'Henüz takip ettiğin bir yazar yok.' : 'Henüz eşleşen yazar yok.'}</h2><p>{discoverFilter === 'following' ? 'Tüm yazarlar sekmesinden kalemini beğendiğin kişileri takip edebilirsin.' : 'Başka bir isimle ara veya topluluğa yeni yazarlar davet et.'}</p></div>}
          </section>;
        })() : view === 'reader' ? <section className={'reader-page' + (readerFocusMode ? ' reader-focus-mode' : '')}>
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
        </section> : view === 'feed' ? <section className="community-feed-page">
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
              <input id="feed-poll-question" className="feed-composer-input" maxLength={240} value={postPollQuestion} onChange={event => setPostPollQuestion(event.target.value)} placeholder="Topluluğa ne sormak istiyorsun?"/>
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
              <textarea id="feed-post-content" rows={4} maxLength={5000} value={postContent} onChange={event => setPostContent(event.target.value)} placeholder={postType === 'quote' ? 'Paylaşmak istediğin alıntıyı buraya yaz…' : postType === 'photo' ? 'Bu fotoğrafların hikâyesi…' : 'Bir kitap, bir cümle, bir fikir ya da yazma sürecinden küçük bir not…'}/>
              {postType === 'photo' && <div className="feed-photo-picker"><label htmlFor="feed-photo-files"><span>＋</span> Fotoğraf ekle <small>En fazla 8 fotoğraf · JPG, PNG, WebP · 8 MB / fotoğraf</small></label><input id="feed-photo-files" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handlePostMediaChange}/>{postMediaFiles.length > 0 && <div className="feed-photo-previews">{postMediaFiles.map((item, index) => <div key={item.preview}><img src={item.preview} alt={'Fotoğraf önizlemesi ' + (index + 1)}/><button type="button" onClick={() => { URL.revokeObjectURL(item.preview); setPostMediaFiles(current => current.filter((_, itemIndex) => itemIndex !== index)); }} aria-label="Fotoğrafı kaldır">×</button></div>)}</div>}</div>}
            </>}
            <div className="feed-composer-footer"><span>{postContent.length}/5000</span><button className="button" disabled={postBusy || (postType === 'text' && !postContent.trim()) || (postType === 'quote' && !postContent.trim()) || (postType === 'photo' && !postMediaFiles.length) || (postType === 'poll' && (!postPollQuestion.trim() || postPollOptions.filter(item => item.trim()).length < 2))}>{postBusy ? 'Paylaşılıyor…' : 'Paylaşımı yayımla'}</button></div>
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
        </section> : view === 'home' ? <section className="home-page">
          <div className="home-welcome">
            <div>
              <span className="eyebrow">✧ KOLEKTİF NOVELLA ATÖLYESİ · BİRLİKTE YAZ, BİRLİKTE BÜYÜT</span>
              <h1>Aynı masada buluşan<br/>kalemlerin <em>ortak romanı.</em></h1>
              <p>Her yazar sırası geldiğinde hikâyenin atmosferini devralır, bölüm kurgusunu derinleştirir ve kelime hedefine doğru yeni bir yaprak çevirir. Dilerseniz yazar izlerini takip edin, dilerseniz tek bir roman sayfası gibi okuyun.</p>
              <div className="home-actions">
                <button className="button" onClick={()=>setView('reader')}>▣ Kitabı 3D Ciltte Aç</button>
                <button className="button light" onClick={beginNewStory}>⊕ Yeni Eser Başlat</button>
              </div>
            </div>
            <div className="home-book-object">
              <div className="home-book-cover">
                <small>AKTİF ATÖLYE ESERİ</small>
                <strong>{activeStory?.title || book?.title || 'İlk ortak hikâyen'}</strong>
                <i>{activeStory?.description || 'Birlikte yazılmayı bekleyen yeni bir hikâye. Her yazar bu dünyaya kendi sesini katabilir.'}</i>
                <div className="home-feature-progress">
                  <span>{chapters.length} bölüm</span>
                  <b>{storyWordCount.toLocaleString('tr-TR')} / {storyWordLimit > 0 ? storyWordLimit.toLocaleString('tr-TR') + ' kelime' : 'sınırsız'}</b>
                  <div><i style={{width: storyWordLimit > 0 ? Math.min(100, storyWordCount / storyWordLimit * 100) + '%' : (storyWordCount ? '8%' : '0%')}}/></div>
                </div>
                <button className="text-button" onClick={()=>{if(activeStory)setView('reader');else beginNewStory();}}>{activeStory ? 'Sayfaları çevir ↗' : 'İlk eseri oluştur ↗'}</button>
              </div>
            </div>
          </div>
          <div className="home-metrics">
            <article><span>✎</span><strong>{totalWords.toLocaleString('tr-TR')}</strong><small>Toplam yazılan kelime</small></article>
            <article><span>▤</span><strong>{stories.length}</strong><small>Atölyedeki eserler</small></article>
            <article><span>◉</span><strong>{stories.filter(story=>story.owner_id===userId).length}</strong><small>Sana ait eserler</small></article>
            <article><span>▣</span><strong>{publishedChapters}</strong><small>Yayınlanan bölümler</small></article>
          </div>
          <div className="home-section-head">
            <div><span className="eyebrow">CANLI MÜREKKEP AKIŞI</span><h2>Atölyedeki Eserler</h2><p className="home-library-count">{stories.length} hikâye · {stories.filter(story=>story.owner_id===userId).length} tanesi sana ait</p></div>
            <button className="text-button" onClick={()=>setView('workspace')}>Tüm eserleri gör →</button>
          </div>
          <div className="home-story-grid">
            {stories.slice(0,3).map((story,i)=><button className={'home-story-card cover-tone-'+i} key={story.id} aria-label={story.title+' hikâyesini aç'} onClick={()=>{setActiveStoryId(story.id);setView('workspace');}}>
              <span className="home-story-symbol">✦</span><strong>{story.title}</strong><small>{story.description || 'Birlikte yazılmayı bekleyen bir hikâye'}</small><span className="home-story-owner">{story.owner_id===userId ? 'SENİN ESERİN' : 'KATILDIĞIN ESER'}</span>
            </button>)}
            {!stories.length&&<div className="home-library-empty"><span>✦</span><div><strong>Atölye henüz boş.</strong><p>İlk ortak hikâyeni başlat veya davet bağlantısıyla başka bir esere katıl.</p></div><button className="button" onClick={beginNewStory}>Yeni eser başlat →</button></div>}
          </div>
          <div className="home-community-strip"><div><span className="eyebrow">YAZAR TOPLULUĞU</span><h2>Her ses, hikâyeyi değiştirir.</h2><p>Yazarları keşfet, yeni seslerle tanış ve hikâyene davet et.</p></div><button className="button light" onClick={()=>setView('discover')}>Yazarları keşfet →</button></div>
        </section> : <>
        <section className="workspace-heading">
          <div><span className="eyebrow">YAZAR ÇALIŞMA ALANI</span><h1>{book?.title || 'Ortak Roman'}</h1><p>{book?.subtitle || 'Bir hikâye, birçok ses'}</p></div>
          <div className="workspace-stats"><strong>{stories.length}</strong><span>hikâye</span><i></i><strong>{publishedChapters}</strong><span>yayındaki bölüm</span></div>
        </section>
        <section className="workspace-grid">
          <aside className="workspace-sidebar">
            <div className="sidebar-heading"><div><span className="eyebrow">KÜTÜPHANE</span><h2>Hikâyeler</h2></div><span className="story-count">{stories.length}</span></div>
            <button type="button" className="workspace-new-story-button" onClick={beginNewStory}><span>＋</span> Yeni eser başlat</button>
            <div className="story-nav">
              {stories.map(story => <button key={story.id} className={'story-nav-item' + (story.id === activeStoryId ? ' active' : '')} onClick={() => {
                if (editorDirty && !window.confirm('Kaydedilmemiş değişikliklerin var. Hikâye değiştirmek istiyor musun?')) return;
                setEditorDirty(false); setActiveStoryId(story.id); setShowRevisions(false);
              }}>
                <span className="story-nav-icon">✳</span><span><strong>{story.title}</strong><small>{story.owner_id === userId ? 'Senin hikâyen' : 'Katıldığın hikâye'}</small></span>
              </button>)}
              {!stories.length && <p className="empty-small">Kütüphanen henüz boş. İlk eserini başlatmak için yukarıdaki düğmeyi kullan.</p>}
            </div>
            {activeStory && <div className="sidebar-invite">
              <button className="button light full" disabled={storyBusy} onClick={() => makeStoryInvite(activeStory.id)}>↗ Yazar davet et</button>
              {storyInviteLinks[activeStory.id] && <div className="story-link-copy"><input readOnly value={storyInviteLinks[activeStory.id]} onFocus={e => e.target.select()} /><button className="button light" onClick={() => copyLink(storyInviteLinks[activeStory.id])}>Kopyala</button></div>}
            </div>}
          </aside>

          <section className="workspace-main">
            {activeStory ? <>
              <div className="story-heading">
                <div><span className="eyebrow">SEÇİLİ HİKÂYE</span>{isStoryOwner ? <form className="story-title-edit" onSubmit={saveStoryTitle}><input aria-label="Hikâye adı" maxLength={120} value={storyTitleDraft} onChange={e=>setStoryTitleDraft(e.target.value)} /><button className="button light" disabled={storyTitleBusy || !storyTitleDraft.trim() || storyTitleDraft.trim()===activeStory.title}>{storyTitleBusy?'Kaydediliyor…':'Adı kaydet'}</button></form> : <h2>{activeStory.title}</h2>}<p>{activeStory.description || 'Bu hikâyenin dünyası henüz tanımlanmadı.'}</p>{activeStory.theme && <div className="story-theme-callout"><small>HİKÂYENİN KONUSU / TEMASI</small><p>{activeStory.theme}</p></div>}</div>
                <div className="story-heading-actions"><span className="story-word-meter">{chapters.reduce((n,c)=>n+words(c.content||''),0).toLocaleString('tr-TR')} / {Number(activeStory.target_words ?? 0) > 0 ? Number(activeStory.target_words).toLocaleString('tr-TR') + ' kelime' : 'Sınırsız'}</span><button className="button light" onClick={()=>{setReadingIndex(0);setReaderPageIndex(0);setView('reader');}}>Kitabı oku</button><span className={'status-pill ' + activeStory.status}>{activeStory.status === 'published' ? 'Yayında' : activeStory.status === 'archived' ? 'Arşiv' : 'Taslak'}</span><button className="button light" disabled={storyBusy} onClick={() => makeStoryInvite(activeStory.id)}>Davet bağlantısı</button>{isStoryOwner && <button className="button light danger-button" disabled={storyBusy} onClick={deleteStory}>Hikâyeyi sil</button>}</div>
              </div>

              {activeStory.writing_mode === 'word_chain' && wordChainStatus && <div className="word-chain-live-status">
                <span>CANLI KELİME ZİNCİRİ</span>
                <strong>Sıradaki yazar: {wordChainStatus.current_display_name}</strong>
                <small>Tur {wordChainStatus.turn_number}{wordChainStatus.deadline_at ? ' · Süre sonu ' + new Date(wordChainStatus.deadline_at).toLocaleTimeString('tr-TR', {hour:'2-digit',minute:'2-digit'}) : ''}</small>
              </div>}
              {isStoryOwner && <form className="story-target-control story-settings-form" onSubmit={saveStorySettings}>
                <div className="story-settings-grid"><label>Hikâye konusu / teması<textarea rows={2} maxLength={1200} value={storyThemeDraft} onChange={e=>setStoryThemeDraft(e.target.value)} placeholder="Örn. İstanbul'da geçen psikolojik gerilim; yalnızlık, güven ve sırlar"/></label>
                  <label className="story-mode-field">Yazma biçimi
                    <select value={storyWritingModeDraft} onChange={e=>setStoryWritingModeDraft(e.target.value)}>
                      <option value="collaborative">Ortak hikâye — aynı metin</option>
                      <option value="parallel">Aynı tema, farklı hikâyeler</option>
                      <option value="word_chain">Canlı kelime zinciri</option>
                    </select>
                    <small>{storyWritingModeDraft==='collaborative'?'Yazarlar aynı hikâyenin bölümlerini birlikte geliştirir.':storyWritingModeDraft==='parallel'?'Her yazar kendi metnini hazırlar; tamamlanana kadar diğer katılımcılara açılmaz.':'Katılımcılar sırayla belirlenen kelime sayısı kadar yazar.'}</small>
                  </label><label>Hikâye açıklaması<textarea rows={2} maxLength={600} value={storyDescriptionDraft} onChange={e=>setStoryDescriptionDraft(e.target.value)} placeholder="Okura ve yazarlara kısa açıklama"/></label></div>
                {storyWritingModeDraft === 'word_chain' && <div className="word-chain-config story-chain-settings">
                  <h3>Canlı kelime zinciri</h3>
                  <div className="word-chain-fields">
                    <label>Tur başına kelime sınırı <input type="number" min="1" max="500" value={storyWordsPerTurnDraft} onChange={e=>setStoryWordsPerTurnDraft(e.target.value)}/></label>
                    <label>Tur süresi (saniye) <input type="number" min="30" max="3600" step="30" value={storyTurnDurationDraft} onChange={e=>setStoryTurnDurationDraft(e.target.value)}/></label>
                    <label>Zorunlu ifade <input type="text" maxLength="120" value={storyRequiredPhraseDraft} onChange={e=>setStoryRequiredPhraseDraft(e.target.value)} placeholder="İsteğe bağlı"/></label>
                  </div>
                  <div className="word-chain-order"><strong>Yazar sırası</strong><p>Sıralamayı yukarı/aşağı taşı. Yeni katılımcılar daveti kabul ettikçe listeye eklenir.</p>
                    {wordChainMembers.map(member => <div className="word-chain-order-row" key={member.user_id}>
                      <span>{wordChainOrder.indexOf(member.user_id)+1}. {member.display_name}{member.user_id===userId?' (sen)':''}</span>
                      <div><button type="button" className="text-button" disabled={!isStoryOwner || wordChainOrder.indexOf(member.user_id)<=0} onClick={()=>setWordChainOrder(current=>{const next=[...current];const i=next.indexOf(member.user_id);if(i>0)[next[i-1],next[i]]=[next[i],next[i-1]];return next;})}>Yukarı</button>
                      <button type="button" className="text-button" disabled={!isStoryOwner || wordChainOrder.indexOf(member.user_id)<0 || wordChainOrder.indexOf(member.user_id)>=wordChainOrder.length-1} onClick={()=>setWordChainOrder(current=>{const next=[...current];const i=next.indexOf(member.user_id);if(i>=0&&i<next.length-1)[next[i+1],next[i]]=[next[i],next[i+1]];return next;})}>Aşağı</button></div>
                    </div>)}
                  </div>
                  {wordChainStatus && <p className="word-chain-current">Sıradaki yazar: <strong>{wordChainStatus.current_display_name}</strong> · Tur {wordChainStatus.turn_number}</p>}
                </div>}
                <div className="story-settings-footer"><label>Hikâye kelime sınırı <input type="number" min="0" max="1000000" step="100" value={storyTargetWordsDraft} onChange={e=>setStoryTargetWordsDraft(e.target.value)}/><small>0 = sınırsız · Mevcut: {storyWordCount.toLocaleString('tr-TR')} kelime</small></label><button className="button light" disabled={storySettingsBusy}>{storySettingsBusy ? 'Kaydediliyor…' : 'Hikâye ayarlarını kaydet'}</button></div>
              </form>}
              <div className="chapter-layout">
                <aside className="chapter-sidebar">
                  <div className="chapter-sidebar-title"><h3>Bölümler</h3><span>{chapters.length}</span></div>
                  {chapters.map((chapter,index) => { const presence = activeWritingLocks[chapter.id]; const isOtherWriter = presence && presence.user_id !== userId; return <button key={chapter.id} className={'chapter-nav-item' + (chapter.id === activeChapterId ? ' active' : '') + (presence ? ' is-being-written' : '')} onClick={() => openChapter(chapter)}>
                    <small>{String(index+1).padStart(2,'0')}</small><span><strong>{chapter.title}</strong><em>{isOtherWriter ? '✎ Şu an yazıyor: ' + presence.display_name : (presence?.user_id === userId ? '✎ Şu an sen yazıyorsun' : (chapter.status === 'published' ? 'Yayında' : 'Taslak'))}</em></span>{isOtherWriter && <i className="chapter-live-dot" aria-label="Yazılıyor"/>}
                  </button>; })}
                  {!chapters.length && <p className="empty-small">Bu hikâyede henüz bölüm yok.</p>}
                  <form className="new-chapter-form" onSubmit={createChapter}>
                    <input required maxLength={120} value={newChapterTitle} onChange={e => setNewChapterTitle(e.target.value)} placeholder="Yeni bölüm başlığı" aria-label="Yeni bölüm başlığı"/>
                    <button className="button light full" disabled={storyBusy || !newChapterTitle.trim()}>+ Bölüm ekle</button>
                  </form>
                </aside>

                <div className={'chapter-editor-wrap' + (focusMode ? ' focus-mode focus-width-' + writingWidth : '')}>
                  {activeChapter ? <form className="chapter-editor" onSubmit={saveChapter}>
                    <div className="editor-toolbar">
                      {focusMode ? <div className="writer-studio-brand"><button type="button" className="writer-back-button" onClick={exitWritingStudio} aria-label="Çalışma alanına dön">←</button><div><span className="writer-studio-book">{activeStory?.title || 'Ortak Roman'}</span><strong>{editorTitle || 'Yeni bölüm'}</strong></div></div> : <span className="eyebrow">BÖLÜM DÜZENLEYİCİ</span>}
                      <div className="writer-toolbar-actions">
                        <span className="save-state" role="status" aria-live="polite">{draftSaveState==='pending'?'Otomatik taslak kaydediliyor…':draftSaveState==='saved'?'✓ Kişisel taslağın korundu':draftSaveState==='device-only'?'✓ Cihazda korundu':editorDirty?'● Ortak okumaya henüz aktarılmadı':'✓ Ortak metin kaydedildi'}</span>
                        {focusMode ? <button type="button" className="writer-exit-button" onClick={exitWritingStudio}>Çalışma alanına dön</button> : <button type="button" className="text-button continue-writing-button" disabled={Boolean(activeWritingLocks[activeChapterId] && activeWritingLocks[activeChapterId].user_id !== userId)} onClick={() => {setLoadingChapterContent(true);setFocusMode(true);}}>⛶ Yazmaya devam et</button>}
                        {isStoryOwner && !focusMode && <button type="button" className="text-button danger" onClick={deleteChapter}>Bölümü sil</button>}
                      </div>
                    </div>
                    {focusMode && <div className="focus-width-controls">
                      <div className="writer-format-group">
                        <label>YAZI <select value={writingFont} onChange={e=>setWritingFont(e.target.value)}><option value="serif">Kitap serif</option><option value="sans">Modern</option><option value="typewriter">Daktilo</option></select></label>
                        <label>PUNTO <select value={writingSize} onChange={e=>setWritingSize(e.target.value)}><option value="17">17</option><option value="18">18</option><option value="20">20</option><option value="22">22</option><option value="24">24</option></select></label>
                        <label>SATIR <select value={writingLineHeight} onChange={e=>setWritingLineHeight(e.target.value)}><option value="1.6">Sıkı</option><option value="1.8">Normal</option><option value="1.95">Rahat</option><option value="2.1">Geniş</option></select></label>
                      </div>
                      <div className="writer-layout-group"><button type="button" className={writingWidth === 'notebook' ? 'active' : ''} onClick={() => setWritingWidth('notebook')}>Defter</button><button type="button" className={writingWidth === 'wide' ? 'active' : ''} onClick={() => setWritingWidth('wide')}>Word</button><button type="button" className={writingWidth === 'book' ? 'active' : ''} onClick={() => setWritingWidth('book')}>Kitap</button></div>
                      <div className="sentence-highlight-actions">
                         <button type="button" className="writer-history-button" aria-label="Son yazma işlemini geri al" title="Geri al" onMouseDown={e=>e.preventDefault()} onClick={()=>document.execCommand('undo')}>↶</button>
                         <button type="button" className="writer-history-button" aria-label="Geri alınan işlemi yinele" title="Yinele" onMouseDown={e=>e.preventDefault()} onClick={()=>document.execCommand('redo')}>↷</button>
                        <button type="button" className="sentence-highlight-button" disabled={!selectedSentence || !writingLock?.acquired} onMouseDown={e=>e.preventDefault()} onClick={addSentenceHighlight}>↗ Cümlenin altını çiz</button>
                        <span>{sentenceHighlights.length} cümle vurgusu</span>
                      </div>
                      <span className="focus-word-count">{words(editorContent).toLocaleString('tr-TR')} kelime · {editorContent.split(/\n\s*\n/).filter(item=>item.trim()).length} paragraf</span>
                    </div>}
                    <input className="chapter-title-input" required maxLength={120} disabled={!writingLock?.acquired} value={editorTitle} onChange={e => {setEditorTitle(e.target.value);setEditorDirty(true);}} aria-label="Bölüm başlığı" placeholder="Bölüm başlığı"/>
                    <div className="editor-meta"><span>{words(editorContent).toLocaleString('tr-TR')} / {chapterWordLimit > 0 ? chapterWordLimit.toLocaleString('tr-TR') + ' kelime' : 'Sınır yok'}</span><label>Durum <select disabled={!writingLock?.acquired} value={editorStatus} onChange={e => {setEditorStatus(e.target.value);setEditorDirty(true);}}><option value="draft">Taslak</option><option value="published">Yayında</option></select></label>{isStoryOwner ? <label>Bölüm kelime sınırı (0 = sınırsız) <input className="inline-word-target" type="number" min="0" max="100000" step="100" value={activeChapter.target_words ?? 0} onChange={e=>{const target_words=Number(e.target.value);setChapters(items=>items.map(c=>c.id===activeChapter.id?{...c,target_words}:c));}} onBlur={async e=>{const value=Number(e.target.value);if(!Number.isInteger(value)||value<0||value>100000){setNotice('Bölüm sınırı 0-100.000 arasında olmalı.');return;}const {error}=await supabase.from('chapters').update({target_words:value,updated_at:new Date().toISOString()}).eq('id',activeChapter.id);if(error)setNotice('Bölüm sınırı güncellenemedi: '+error.message);else setNotice(value===0?'Bölüm kelime sınırı kaldırıldı.':'Bölüm kelime sınırı güncellendi.');}}/></label> : <span className="chapter-word-limit-label">Bölüm sınırı: {chapterWordLimit > 0 ? chapterWordLimit.toLocaleString('tr-TR') + ' kelime' : 'Sınırsız'}</span>}</div>
                    {chapterOverLimit && <div className="word-limit-warning">Bölüm kelime sınırını aştın. Kaydedebilmek için {Math.max(0,words(editorContent)-chapterWordLimit)} kelime azalt veya bölüm hedefini yükselt.</div>}{storyOverLimit && <div className="word-limit-warning">Hikâyenin toplam kelime sınırını aştın. Kaydetmek için {Math.max(0,storyWordCount-storyWordLimit)} kelime azalt veya hikâye ayarlarından sınırı yükselt.</div>}
                    {writingLock && <div className={'writing-presence ' + (writingLock.acquired ? 'is-self' : 'is-other')}><span className="writing-pencil">✎</span>{writingLock.acquired ? 'Şu anda bu bölümü sen yazıyorsun. Sıra sende.' : (writingLock.display_name || 'Bir yazar') + ' şu anda yazıyor · Bu bölüm geçici olarak kilitli.'}</div>}
                    <div className={'chapter-blocks-editor' + (focusMode ? ' document-page-canvas' : '')} aria-label="Paragraf yazma alanı">
                      {focusMode && !writingLock ? <div className="private-writing-screen" role="status" aria-live="polite"><span className="eyebrow">YAZMA OTURUMU</span><h3>Yazma izni kontrol ediliyor…</h3><p>Bölümün kilit durumu doğrulanıyor.</p></div> : (focusMode && writingLock && !writingLock.acquired) || (!focusMode && (!writingPresenceReady || (activeWritingLocks[activeChapterId] && activeWritingLocks[activeChapterId].user_id !== userId))) ? <div className="private-writing-screen" role="status" aria-live="polite">
                          <div className="private-writing-animation"><span className="private-writing-pencil">✎</span><span className="private-writing-line line-one"/><span className="private-writing-line line-two"/><span className="private-writing-line line-three"/></div>
                          <span className="eyebrow">ÖZEL YAZIM ALANI</span>
                          <h3>{!writingPresenceReady && !focusMode ? 'Yazma durumu kontrol ediliyor…' : (writingLock?.display_name || activeWritingLocks[activeChapterId]?.display_name || 'Bir yazar') + ' şu anda yazıyor.'}</h3>
                          <p>{writingLock?.error ? 'Yazma izni alınırken bir sorun oluştu: ' + writingLock.error : 'Bu bölümün metni yazım tamamlanıp kaydedilene kadar diğer yazarlara gösterilmez.'}</p>
                          <span className="private-writing-lock">▣ {writingLock?.error ? 'Yazma izni kontrol edilmeli' : 'Bölüm geçici olarak kilitli'}</span>
                        </div> : !focusMode ? <div className="chapter-read-preview"><span className="eyebrow">OKUMA ÖNİZLEMESİ</span>{editorBlocks.length ? editorBlocks.map((block,index)=><p key={block.id || 'preview-'+index}>{block.content}</p>) : editorContent.trim() ? editorContent.split(/\n\s*\n/).filter(text=>text.trim()).map((paragraph,index)=><p key={'preview-fallback-'+index}>{paragraph}</p>) : <p className="chapter-preview-empty">Bu bölümde henüz kaydedilmiş metin yok. Yazmaya başlamak için “Yazmaya devam et” seçeneğini kullan.</p>}</div> : <><div className="writer-paragraph-tools" role="toolbar" aria-label="Paragraf düzenleme">
                        <span>Paragraf işlemleri</span>
                        <button type="button" disabled={!writingLock?.acquired} onMouseDown={e=>e.preventDefault()} onClick={()=>applyWriterParagraphAction('add')}>＋ Paragraf ekle</button>
                        <button type="button" disabled={!writingLock?.acquired || selectedWriterBlockIndex<0 || editorBlocks[selectedWriterBlockIndex]?.author_id!==userId} onMouseDown={e=>e.preventDefault()} onClick={()=>applyWriterParagraphAction('up')} aria-label="Paragrafı yukarı taşı">↑</button>
                        <button type="button" disabled={!writingLock?.acquired || selectedWriterBlockIndex<0 || editorBlocks[selectedWriterBlockIndex]?.author_id!==userId} onMouseDown={e=>e.preventDefault()} onClick={()=>applyWriterParagraphAction('down')} aria-label="Paragrafı aşağı taşı">↓</button>
                        <button type="button" className="writer-paragraph-delete" disabled={!writingLock?.acquired || selectedWriterBlockIndex<0 || editorBlocks[selectedWriterBlockIndex]?.author_id!==userId} onMouseDown={e=>e.preventDefault()} onClick={()=>applyWriterParagraphAction('delete')}>Sil</button>
                        <small>{selectedWriterBlockIndex>=0 && editorBlocks[selectedWriterBlockIndex] ? (editorBlocks[selectedWriterBlockIndex].author_id===userId ? 'Kendi paragrafın seçili' : (editorBlocks[selectedWriterBlockIndex].author_name||'Başka bir yazar')+' · Korunuyor') : 'İşlem yapmak için bir paragraf seç'}</small>
                      </div>
                      <div
                         key={activeChapterId + ':' + editorBlocks.map(block => [block.id || '', block.author_id || '', block.content || ''].join('|')).join('||') + ':' + sentenceHighlights.map(item => item.id).join(',')}
                         className="writer-rich-canvas"
                        contentEditable={Boolean(writingLock?.acquired)}
                        suppressContentEditableWarning
                        role="textbox"
                        aria-label="Hikâye metni"
                        aria-multiline="true"
                        data-placeholder="Hikâyenin ilk cümlesini yaz…"
                        style={{fontFamily:writingFont==='sans'?'Arial, sans-serif':writingFont==='typewriter'?'Courier New, monospace':"var(--font-reading)",fontSize:writingSize+'px',lineHeight:writingLineHeight}}
                        onInput={e=>{const nodes=readWriterCanvasBlocks(e.currentTarget,userId,editorBlocks);setEditorContent(nodes.map(block=>block.content).join('\n\n'));setEditorDirty(true);}}
                        onClick={e=>{const p=e.target.closest('p');if(p&&e.currentTarget.contains(p)){const paragraphs=Array.from(e.currentTarget.querySelectorAll(':scope > p'));setSelectedWriterBlockIndex(paragraphs.indexOf(p));}}}
                         onPaste={e=>{e.preventDefault();const plainText=normalizeWriterPaste(e.clipboardData?.getData('text/plain')||'');if(plainText)document.execCommand('insertText',false,plainText);}}
                        onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();e.currentTarget.closest('form')?.requestSubmit();}}}
                        onMouseUp={captureSentenceSelection}
                        onKeyUp={captureSentenceSelection}
                      >
                        {editorBlocks.map((block,index)=><p key={block.id || 'legacy-'+index} data-block-id={block.id || ''} contentEditable={Boolean(writingLock?.acquired && (!block.id || block.author_id === userId))} suppressContentEditableWarning className={block.id && block.author_id !== userId ? 'writer-protected-block' : ''} title={block.id && block.author_id !== userId ? (block.author_name || 'Başka bir yazar') + ' tarafından yazıldı · Bu paragraf korunuyor' : undefined}>{block.content ? renderHighlightedText(block.content, block.id, sentenceHighlights) : <br/>}</p>)}<p className="writer-new-block" data-new-block="true" contentEditable={Boolean(writingLock?.acquired)} suppressContentEditableWarning data-placeholder="Yeni paragrafını buraya yaz…"><br/></p>
                      </div></>}
                    </div>
                    <p className="editor-save-help"><span className="writer-paste-note">Dışarıdan yapıştırılan metin, kitabın yazı düzenini korumak için biçimsiz eklenir. </span>Otomatik taslak yalnızca senin için saklanır. Diğer yazarların da Kitabı oku alanında görebilmesi için <strong>Kaydet ve okumada göster</strong> düğmesine bas. Taslak durumundaki metin yalnızca hikâye üyelerine görünür.</p><div className="editor-footer"><button type="button" className="button light" onClick={loadRevisions}>Sürüm geçmişi</button><button className="button" disabled={busy || !writingLock?.acquired || chapterOverLimit || storyOverLimit || !editorTitle.trim() || !editorDirty}>{busy ? 'Kaydediliyor…' : 'Kaydet ve okumada göster'}</button></div>
                    {showRevisions && <div className="revision-list"><div className="revision-heading"><strong>Önceki sürümler</strong><button type="button" className="text-button" onClick={() => setShowRevisions(false)}>Kapat</button></div>
                      {revisions.length ? revisions.map(revision => <article key={revision.id}><div><strong>{revision.title}</strong><small>{new Date(revision.created_at).toLocaleString('tr-TR')} · {words(revision.content)} kelime</small></div><button type="button" className="button light" onClick={() => restoreRevision(revision)}>Geri yükle</button></article>) : <p>Henüz önceki bir sürüm yok.</p>}
                    </div>}
                  </form> : <div className="chapter-empty"><span>✳</span><h3>İlk bölümü yazmaya başla.</h3><p>Bu hikâyeye bir bölüm ekle; davet ettiğin yazarlar da birlikte geliştirebilir.</p></div>}
                </div>
              </div>
            </> : newStoryModeChosen ? <div className="workspace-start-panel workspace-create-panel">
              <div className="workspace-start-intro workspace-create-intro">
                <span className="eyebrow">YENİ ESER · 02 / 02</span>
                <h2>Eserinin temelini oluşturalım.</h2>
                <p>Önce temel bilgileri belirle. Daha sonra yazarları davet edip birlikte üretmeye başlayabilirsin.</p>
              </div>
              <div className="workspace-create-selected">
                <div><span>SEÇİLEN YAZMA BİÇİMİ</span><strong>{newStoryWritingMode==='collaborative'?'Ortak hikâye':newStoryWritingMode==='parallel'?'Aynı tema, farklı hikâyeler':'Canlı kelime zinciri'}</strong></div>
                <button type="button" className="text-button" onClick={() => setNewStoryModeChosen(false)}>← Türü değiştir</button>
              </div>
              <form className="workspace-create-form" onSubmit={createStory}>
                <label className="workspace-create-field workspace-create-field-wide">Eserin adı
                  <input required maxLength={120} value={newStoryTitle} onChange={e=>setNewStoryTitle(e.target.value)} placeholder="Eserine bir ad ver" aria-label="Yeni eser adı"/>
                </label>
                <label className="workspace-create-field">Kısa açıklama
                  <textarea rows={3} maxLength={600} value={newStoryDescription} onChange={e=>setNewStoryDescription(e.target.value)} placeholder="Eserini kısaca tanıt (isteğe bağlı)" aria-label="Eser açıklaması"/>
                </label>
                <label className="workspace-create-field">Konu / ortak tema
                  <textarea rows={3} maxLength={1200} value={newStoryTheme} onChange={e=>setNewStoryTheme(e.target.value)} placeholder="Yazarların etrafında buluşacağı konu veya dünya (isteğe bağlı)" aria-label="Eser konusu ve teması"/>
                </label>
                <label className="workspace-create-field workspace-create-field-limit">Toplam kelime sınırı
                  <input type="number" min="0" max="1000000" step="100" value={newStoryTargetWords} onChange={e=>setNewStoryTargetWords(e.target.value)}/>
                  <small>0 = sınırsız</small>
                </label>
                {newStoryWritingMode === 'word_chain' && <div className="word-chain-config workspace-create-chain">
                  <div><span className="eyebrow">TUR AYARLARI</span><h3>Canlı kelime zinciri</h3><p>Yazar sırası, katılımcılar daveti kabul ettikten sonra eser ayarlarından düzenlenebilir.</p></div>
                  <label>Tur başına kelime sınırı
                    <input type="number" min="1" max="500" value={newStoryWordsPerTurn} onChange={e=>setNewStoryWordsPerTurn(e.target.value)}/>
                    <small>Her yazarın bir turda yazabileceği en fazla kelime.</small>
                  </label>
                  <label>Tur süresi (saniye)
                    <input type="number" min="30" max="3600" step="30" value={newStoryTurnDuration} onChange={e=>setNewStoryTurnDuration(e.target.value)}/>
                    <small>30 saniye – 60 dakika.</small>
                  </label>
                  <label>Zorunlu ifade (isteğe bağlı)
                    <input type="text" maxLength="120" value={newStoryRequiredPhrase} onChange={e=>setNewStoryRequiredPhrase(e.target.value)} placeholder="Her turda geçmesi gereken ifade"/>
                  </label>
                </div>}
                <div className="workspace-create-actions">
                  <button className="button" disabled={storyBusy || !newStoryTitle.trim() || !book?.id}>{storyBusy ? 'Oluşturuluyor…' : 'Eseri oluştur →'}</button>
                  <button type="button" className="text-button" onClick={() => setNewStoryModeChosen(false)}>Vazgeç</button>
                </div>
              </form>
            </div> : <div className="workspace-start-panel">
              <div className="workspace-start-intro"><span className="eyebrow">YAZARLIK ATÖLYESİ · 01 / 02</span><h2>Nasıl bir hikâye yazmak istersin?</h2><p>Bir yazma biçimi seç. Her seçeneğin çalışma düzeni farklı; sana uygun olanı seçerek başlayabilirsin.</p></div>
              <div className="workspace-mode-cards">
                <button type="button" className="workspace-mode-card" onClick={() => {setNewStoryWritingMode('collaborative');setNewStoryModeChosen(true);}}>
                  <span className="workspace-mode-card-top"><span>01</span><span>ORTAK ÜRETİM</span></span><span className="workspace-mode-icon">✍</span><strong>Ortak hikâye</strong><p>Herkes aynı hikâyeyi, aynı metin üzerinde birlikte yazar. Bölümler ortak bir eserde birleşir.</p><span className="workspace-mode-cta">Bu türle başla <b>→</b></span>
                </button>
                <button type="button" className="workspace-mode-card" onClick={() => {setNewStoryWritingMode('parallel');setNewStoryModeChosen(true);}}>
                  <span className="workspace-mode-card-top"><span>02</span><span>AYRI SESLER</span></span><span className="workspace-mode-icon">◫</span><strong>Aynı tema, farklı hikâyeler</strong><p>Herkes aynı temadan kendi hikâyesini yazar. Katılımcılar birbirinden bağımsız anlatılar oluşturur.</p><span className="workspace-mode-cta">Bu türle başla <b>→</b></span>
                </button>
                <button type="button" className="workspace-mode-card" onClick={() => {setNewStoryWritingMode('word_chain');setNewStoryModeChosen(true);}}>
                  <span className="workspace-mode-card-top"><span>03</span><span>SIRAYLA YAZIM</span></span><span className="workspace-mode-icon">↝</span><strong>Canlı kelime zinciri</strong><p>Yazarlar belirlenen sırayla, tur başına kelime sınırı ve süre içinde aynı hikâyeyi devam ettirir.</p><span className="workspace-mode-cta">Bu türle başla <b>→</b></span>
                </button>
              </div>
              <div className="workspace-existing-hint"><span>Mevcut eserlerin soldaki kütüphanede.</span><span>Bir eseri açmak için adına tıklaman yeterli.</span></div>
            </div>}
          </section>
        </section>
        {role === 'owner' && <section className="panel settings-panel workspace-settings">
          <span className="eyebrow">ANA YÖNETİCİ · KİTAP AYARLARI</span><h2>Kitap bilgileri</h2>
          <form onSubmit={saveBookSettings}>
            <label>Kitap başlığı<input required maxLength={100} value={settings.title} onChange={e => {setSettings(v => ({...v,title:e.target.value}));setSettingsDirty(true);}}/></label>
            <label>Alt başlık<input maxLength={160} value={settings.subtitle} onChange={e => {setSettings(v => ({...v,subtitle:e.target.value}));setSettingsDirty(true);}}/></label>
            <label>Kitap açıklaması<textarea rows={3} value={settings.note} onChange={e => {setSettings(v => ({...v,note:e.target.value}));setSettingsDirty(true);}}/></label>
            <div className="settings-numbers"><label>Kitap toplam kelime sınırı<input type="number" min="0" step="100" value={settings.target_words} onChange={e => {setSettings(v => ({...v,target_words:e.target.value}));setSettingsDirty(true);}}/><small>0 = kitap genelinde sınır yok</small></label><label>Ek kelime payı<input type="number" min="0" step="100" value={settings.extension_words} onChange={e => {setSettings(v => ({...v,extension_words:e.target.value}));setSettingsDirty(true);}}/><small>Kesin sınır = hedef + ek pay</small></label></div>
            <div className="settings-actions"><span>Kitap sınırı, altındaki tüm hikâyelerin toplamına uygulanır. Hikâye ve bölüm sınırları ayrıca ayarlanır.</span><button className="button" disabled={settingsBusy || !settingsDirty}>{settingsBusy ? 'Kaydediliyor…' : 'Ayarları kaydet'}</button></div>
          </form>
        </section>}
        </>}
      </>}
      {notice && <div className="notice" role="status" aria-live="polite"><span className="notice-mark" aria-hidden="true">✦</span><span className="notice-text">{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Bildirimi kapat">×</button></div>}
    </main>
    <footer className="site-footer">
      <div className="site-footer-inner">
        <span className="site-footer-brand">✦ ORTAK ROMAN</span>
        <span className="site-footer-tagline">Birlikte yazılır, tek bir kitap gibi okunur.</span>
      </div>
    </footer>
  </div>;
}