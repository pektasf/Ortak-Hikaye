import test from 'node:test';
import assert from 'node:assert/strict';
import { hasUnsavedWriterChanges } from './writer-session.js';

const saved = {
  editorDirty: true,
  editorContent: 'A saved paragraph.',
  chapterContent: 'A saved paragraph.',
  editorTitle: 'Chapter One',
  chapterTitle: 'Chapter One',
  editorStatus: 'draft',
  chapterStatus: 'draft',
};

test('does not report unsaved changes when dirty state has been reverted', () => {
  assert.equal(hasUnsavedWriterChanges(saved), false);
});

test('does not report changes when the editor is clean', () => {
  assert.equal(hasUnsavedWriterChanges({ ...saved, editorDirty: false, editorContent: 'different' }), false);
});

test('detects changed prose', () => {
  assert.equal(hasUnsavedWriterChanges({ ...saved, editorContent: 'A changed paragraph.' }), true);
});

test('detects changed chapter title', () => {
  assert.equal(hasUnsavedWriterChanges({ ...saved, editorTitle: 'A new title' }), true);
});

test('detects changed chapter status', () => {
  assert.equal(hasUnsavedWriterChanges({ ...saved, editorStatus: 'published' }), true);
});

test('ignores whitespace-only differences', () => {
  assert.equal(hasUnsavedWriterChanges({ ...saved, editorContent: '  A saved paragraph.  ' }), false);
});
