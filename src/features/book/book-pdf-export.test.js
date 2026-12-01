import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBookPrintHtml, escapeBookHtml } from './book-pdf-export.js';

test('escapes untrusted book text before placing it in print HTML', () => {
  assert.equal(escapeBookHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
});

test('builds a complete Turkish book print document with cover, contents and author credits', () => {
  const html = buildBookPrintHtml({
    book: { title: 'Kıyıdaki Işık', subtitle: 'Bir ortak anlatı', note: 'Bir kitap notu' },
    story: { title: 'Sessiz Şehir', created_at: '2026-11-27T12:00:00.000Z' },
    authors: ['Ayşe', 'Deniz'],
    chapters: [
      { title: 'İlk Adım', content: 'Gün doğuyordu.', blocks: [{ id: 'b1', content: 'Gün doğuyordu.', author_id: 'u1', author_name: 'Ayşe' }], highlights: [] },
      { title: 'Sonra', content: 'Yol uzundu.', blocks: [], highlights: [] }
    ],
    exportedAt: '2026-12-01T12:00:00.000Z'
  });
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /Kıyıdaki Işık/);
  assert.match(html, /İçindekiler/);
  assert.match(html, /İlk Adım/);
  assert.match(html, /Sonra/);
  assert.match(html, /YAZAR · Ayşe/);
  assert.match(html, /Deniz/);
});

test('preserves sentence highlights in the printed text', () => {
  const html = buildBookPrintHtml({
    book: { title: 'Test' },
    story: { title: 'Hikâye' },
    chapters: [{
      title: 'Bölüm',
      content: 'Bir cümle. İkinci cümle.',
      blocks: [{ id: 'block-1', content: 'Bir cümle. İkinci cümle.', author_id: 'u1', author_name: 'Yazar' }],
      highlights: [{ block_id: 'block-1', start_offset: 0, end_offset: 10, sentence_text: 'Bir cümle.' }]
    }]
  });
  assert.match(html, /<span class="highlight">Bir cümle\.<\/span>/);
});
