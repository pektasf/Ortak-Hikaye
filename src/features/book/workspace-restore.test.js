import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveActiveStoryId } from './workspace-restore.js';

test('keeps the current story during workspace refreshes', () => {
  assert.equal(resolveActiveStoryId('story-b', [{ id: 'story-a' }, { id: 'story-b' }], 'story-a'), 'story-b');
});

test('restores the previously selected story after a page reload', () => {
  assert.equal(resolveActiveStoryId('', [{ id: 'story-a' }, { id: 'story-b' }], 'story-b'), 'story-b');
});

test('does not open an arbitrary story when no prior selection exists', () => {
  assert.equal(resolveActiveStoryId('', [{ id: 'story-a' }], ''), '');
});

test('ignores a saved story that is no longer available to the user', () => {
  assert.equal(resolveActiveStoryId('', [{ id: 'story-a' }], 'removed-story'), '');
});

test('falls back to the saved story if the in-memory selection is stale', () => {
  assert.equal(resolveActiveStoryId('removed-story', [{ id: 'story-a' }], 'story-a'), 'story-a');
});
