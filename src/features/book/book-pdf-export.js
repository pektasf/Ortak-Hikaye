export function escapeBookHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function renderHighlightedParagraph(content, blockId, blockOffset, highlights = []) {
  const text = String(content || '');
  const matches = highlights
    .filter(item => item.block_id === blockId
      && Number.isInteger(item.start_offset)
      && Number.isInteger(item.end_offset)
      && item.start_offset >= blockOffset
      && item.end_offset <= blockOffset + text.length
      && item.end_offset > item.start_offset
      && text.slice(item.start_offset - blockOffset, item.end_offset - blockOffset) === item.sentence_text)
    .map(item => ({ start: item.start_offset - blockOffset, end: item.end_offset - blockOffset }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  let cursor = 0;
  let html = '';
  for (const match of matches) {
    if (match.start < cursor) continue;
    html += escapeBookHtml(text.slice(cursor, match.start));
    html += '<span class="highlight">' + escapeBookHtml(text.slice(match.start, match.end)) + '</span>';
    cursor = match.end;
  }
  return html + escapeBookHtml(text.slice(cursor));
}

function renderChapterBody(chapter, highlights = []) {
  const blocks = Array.isArray(chapter.blocks) ? chapter.blocks : [];
  const usableBlocks = blocks.filter(block => String(block.content || '').trim());
  if (!usableBlocks.length) {
    return String(chapter.content || '').split(/\r?\n+/).map(value => value.trim()).filter(Boolean)
      .map(value => '<p>' + escapeBookHtml(value) + '</p>').join('');
  }
  return usableBlocks.map(block => {
    const content = String(block.content || '');
    const author = block.author_id ? (block.author_name || 'Yazar') : '';
    return content.split(/\r?\n+/).map((paragraph, index, parts) => {
      const trimmed = paragraph.trim();
      if (!trimmed) return '';
      const offset = content.indexOf(paragraph) + (paragraph.length - paragraph.trimStart().length);
      const rendered = renderHighlightedParagraph(trimmed, block.id, Math.max(0, offset), highlights);
      return '<div class="paragraph"><p>' + rendered + '</p>' +
        (author ? '<div class="credit">YAZAR · ' + escapeBookHtml(author) + '</div>' : '') +
        '</div>';
    }).join('');
  }).join('');
}

export function buildBookPrintHtml({ book, story, chapters, authors = [], exportedAt = new Date().toISOString() }) {
  const title = book?.title || 'Ortak Roman';
  const storyTitle = story?.title || '';
  const authorNames = authors.length ? authors : ['Ortak yazarlar'];
  const date = story?.created_at
    ? new Date(story.created_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
    : new Date(exportedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  const chapterList = (chapters || []).filter(chapter => String(chapter.content || '').trim());
  const toc = chapterList.map((chapter, index) =>
    '<li><span>' + String(index + 1).padStart(2, '0') + '</span>' + escapeBookHtml(chapter.title || 'Adsız bölüm') + '</li>'
  ).join('');
  const chapterHtml = chapterList.map((chapter, index) => {
    const highlights = Array.isArray(chapter.highlights) ? chapter.highlights : [];
    return '<section class="chapter"><div class="chapter-kicker">BÖLÜM ' + String(index + 1).padStart(2, '0') + '</div>' +
      '<h1>' + escapeBookHtml(chapter.title || 'Adsız bölüm') + '</h1>' +
      renderChapterBody(chapter, highlights) + '</section>';
  }).join('');
  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeBookHtml(title)} · PDF</title>
<style>
@page{size:A4;margin:22mm 22mm 24mm}
*{box-sizing:border-box}
html{color:#302c26;background:#fff}
body{margin:0;font-family:Georgia,"Times New Roman",serif;font-size:11.5pt;line-height:1.8}
.cover{min-height:245mm;display:flex;flex-direction:column;justify-content:center;padding:22mm 16mm;color:#f8f1e5;background:#35252a;page-break-after:always;break-after:page}
.cover .mark{font-size:24pt;color:#d7b17d;margin-bottom:24mm}
.cover h1{font-size:38pt;line-height:1.05;font-weight:normal;margin:0 0 8mm;max-width:145mm}
.cover .subtitle{font-style:italic;font-size:15pt;color:#e2d2bf}
.cover .rule{width:22mm;border-top:1px solid #c99f6c;margin:14mm 0}
.cover h2{font-size:21pt;font-weight:normal;margin:0 0 8mm}
.cover .note{font-size:11pt;color:#e0d0bd;max-width:125mm}
.cover .authors{margin-top:auto;padding-top:18mm;color:#e4c9a7;font:9pt Arial,sans-serif;letter-spacing:1.4px}
.cover .authors strong{display:block;margin-top:4mm;color:#fff;font:15pt Georgia,serif;letter-spacing:0}
.cover .date{margin-top:8mm;color:#cdb99f;font:8pt Arial,sans-serif;letter-spacing:1px}
.toc{page-break-after:always;break-after:page;padding-top:20mm}
.toc h1{font-size:30pt;font-weight:normal;margin:0 0 14mm}
.toc ol{list-style:none;padding:0;margin:0}
.toc li{display:flex;gap:12mm;padding:7mm 0;border-bottom:1px solid #e6ddd1;font-size:15pt}
.toc li span{color:#ad7957;font:10pt Arial,sans-serif;padding-top:2mm}
.chapter{page-break-before:always;break-before:page}
.chapter:first-of-type{page-break-before:auto;break-before:auto}
.chapter-kicker{font:8pt Arial,sans-serif;letter-spacing:2px;color:#9a7555;border-bottom:1px solid #e6ddd1;padding-bottom:5mm;margin-bottom:12mm}
.chapter h1{font-size:29pt;line-height:1.1;font-weight:normal;margin:0 0 15mm;break-after:avoid}
.paragraph{margin:0 0 5mm;break-inside:avoid}
p{margin:0;text-indent:1.2em;orphans:3;widows:3}
.credit{text-align:right;border-top:1px solid #eee5da;margin-top:2mm;padding-top:1.5mm;color:#806b58;font:8pt Arial,sans-serif;letter-spacing:.3px}
.highlight{text-decoration:underline;text-decoration-color:#b66c4a;text-decoration-thickness:1.2px;text-underline-offset:3px}
.empty{color:#817468;font-style:italic}
@media screen{body{max-width:210mm;margin:20px auto;padding:22mm;box-shadow:0 8px 36px #0002}.cover{min-height:250mm}}
</style></head><body>
<section class="cover"><div class="mark">✦</div><h1>${escapeBookHtml(title)}</h1>
${book?.subtitle ? '<div class="subtitle">' + escapeBookHtml(book.subtitle) + '</div>' : ''}
<div class="rule"></div><h2>${escapeBookHtml(storyTitle)}</h2>
${book?.note ? '<p class="note">' + escapeBookHtml(book.note) + '</p>' : ''}
<div class="authors">YAZARLAR<strong>${authorNames.map(escapeBookHtml).join(' · ')}</strong></div>
<div class="date">YAYIN / OLUŞTURULMA TARİHİ · ${escapeBookHtml(date)}</div></section>
${chapterList.length > 1 ? '<section class="toc"><h1>İçindekiler</h1><ol>' + toc + '</ol></section>' : ''}
${chapterHtml || '<p class="empty">Henüz kayıtlı bölüm bulunmuyor.</p>'}
</body></html>`;
}
