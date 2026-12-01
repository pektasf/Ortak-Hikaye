import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNavigationHash,
  parseNavigationHash,
  resolveInitialNavigation,
} from './navigation-state.js';

test('reader deep links preserve story and chapter identifiers', () => {
  const hash = buildNavigationHash('reader', {
    storyId: 'story-123',
    chapterId: 'chapter-456',
    profileId: '',
  });

  assert.deepEqual(parseNavigationHash(hash), {
    view: 'reader',
    storyId: 'story-123',
    chapterId: 'chapter-456',
  });
});

test('workspace deep links encode identifiers safely', () => {
  const hash = buildNavigationHash('workspace', {
    storyId: 'story with spaces',
    chapterId: 'chapter/with/slashes',
    profileId: '',
  });

  assert.deepEqual(parseNavigationHash(hash), {
    view: 'workspace',
    storyId: 'story with spaces',
    chapterId: 'chapter/with/slashes',
  });
});

test('views without a selected story produce a short route', () => {
  assert.equal(buildNavigationHash('discover'), '#/discover');
  assert.deepEqual(parseNavigationHash('#/discover'), {
    view: 'discover',
    storyId: '',
    chapterId: '',
    profileId: '',
  });
});

test('unknown and malformed routes are rejected', () => {
  assert.equal(parseNavigationHash(''), null);
  assert.equal(parseNavigationHash('#reader'), null);
  assert.equal(parseNavigationHash('#/not-a-view'), null);
  assert.equal(parseNavigationHash('#/reader/chapter/123'), null);
  assert.equal(buildNavigationHash('not-a-view'), '');
});

test('pending Hangman invitation takes priority over a saved or linked screen', () => {
  assert.deepEqual(resolveInitialNavigation({
    hash: '#/reader?story=story-123',
    savedView: 'workspace',
    pendingHangmanInvite: true,
  }), {
    view: 'hangman-game',
    storyId: '',
    chapterId: '',
    profileId: '',
  });
});

test('pending Word Chain room takes priority over a saved screen', () => {
  assert.deepEqual(resolveInitialNavigation({
    savedView: 'reader',
    savedWordRoom: true,
  }), {
    view: 'word-game',
    storyId: '',
    chapterId: '',
  });
});

test('a valid hash route takes priority over the saved view', () => {
  assert.deepEqual(resolveInitialNavigation({
    hash: '#/reader?story=story-123',
    savedView: 'workspace',
  }), {
    view: 'reader',
    storyId: 'story-123',
    chapterId: '',
  });
});

test('invalid hash routes fall back to a valid saved view', () => {
  assert.deepEqual(resolveInitialNavigation({
    hash: '#/invalid',
    savedView: 'feed',
  }), {
    view: 'feed',
    storyId: '',
    chapterId: '',
  });
});

test('invalid saved views fall back to home', () => {
  assert.deepEqual(resolveInitialNavigation({ savedView: 'removed-view' }), {
    view: 'home',
    storyId: '',
    chapterId: '',
  });
});

test('profile deep links preserve the selected author without leaking story selection', () => {
  const hash = buildNavigationHash('profile', {
    profileId: 'author-123',
    storyId: 'should-not-leak',
    chapterId: 'should-not-leak-either',
  });

  assert.equal(hash, '#/profile?profile=author-123');
  assert.deepEqual(parseNavigationHash(hash), {
    view: 'profile',
    storyId: '',
    chapterId: '',
    profileId: 'author-123',
  });
});

test('story and chapter identifiers are ignored outside reader and workspace routes', () => {
  assert.deepEqual(parseNavigationHash('#/discover?story=private-story&chapter=private-chapter'), {
    view: 'discover',
    storyId: '',
    chapterId: '',
    profileId: '',
  });
});

test('blog route is recognized for the pending author-blog feature', () => {
  assert.equal(buildNavigationHash('blogs'), '#/blogs');
  assert.deepEqual(parseNavigationHash('#/blogs'), {
    view: 'blogs',
    storyId: '',
    chapterId: '',
    profileId: '',
  });
});
