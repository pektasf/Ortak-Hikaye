import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRestorableWriterDraft } from './writer-draft.js';

const chapterUpdatedAt = '2026-12-01T10:00:00.000Z';
const remoteDraft = { title: 'Remote draft', status: 'draft', blocks: [{ content: 'Remote text' }], updated_at: '2026-12-01T10:05:00.000Z' };
const localDraft = { title: 'Local draft', status: 'draft', blocks: [{ content: 'Local text' }], updated_at: '2026-12-01T10:06:00.000Z' };

test('restores the newest valid draft from local storage or the server', () => {
  assert.equal(resolveRestorableWriterDraft({ remoteDraft, localDraft, chapterUpdatedAt }), localDraft);
});

test('uses the server draft when it is newer than the local copy', () => {
  const newerRemote = { ...remoteDraft, updated_at: '2026-12-01T10:07:00.000Z' };
  assert.equal(resolveRestorableWriterDraft({ remoteDraft: newerRemote, localDraft, chapterUpdatedAt }), newerRemote);
});

test('does not restore a draft older than or equal to the saved chapter', () => {
  assert.equal(resolveRestorableWriterDraft({ remoteDraft: { ...remoteDraft, updated_at: chapterUpdatedAt }, chapterUpdatedAt }), null);
});

test('ignores drafts with invalid timestamps', () => {
  assert.equal(resolveRestorableWriterDraft({ remoteDraft: { ...remoteDraft, updated_at: 'not-a-date' }, chapterUpdatedAt }), null);
});

test('ignores drafts whose blocks are not text blocks', () => {
  assert.equal(resolveRestorableWriterDraft({ localDraft: { ...localDraft, blocks: [{ content: 42 }] }, chapterUpdatedAt }), null);
});

test('allows an empty block array when it represents a newer draft', () => {
  const emptyDraft = { ...localDraft, blocks: [], updated_at: '2026-12-01T10:08:00.000Z' };
  assert.equal(resolveRestorableWriterDraft({ localDraft: emptyDraft, chapterUpdatedAt }), emptyDraft);
});

test('ignores missing or malformed drafts without throwing', () => {
  assert.equal(resolveRestorableWriterDraft({ remoteDraft: null, localDraft: 'invalid', chapterUpdatedAt }), null);
});
