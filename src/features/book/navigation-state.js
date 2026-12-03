const APP_VIEWS = new Set([
  'home',
  'workspace',
  'reader',
  'discover',
  'profile',
  'feed',
  'feedback',
  'admin',
  'word-game',
  'hangman-game',
]);

/**
 * Read an app route from the URL hash.
 *
 * Hash routing keeps deep links compatible with static hosting (GitHub Pages)
 * and does not consume the query string used by Supabase auth and invite links.
 */
export function parseNavigationHash(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#/')) return null;

  let route;
  try {
    route = new URL(hash.slice(1), 'https://ortak-roman.invalid');
  } catch {
    return null;
  }

  const segments = route.pathname.split('/').filter(Boolean);
  if (segments.length !== 1) return null;

  const view = segments[0];
  if (!APP_VIEWS.has(view)) return null;

  return {
    view,
    storyId: ['workspace', 'reader'].includes(view) ? (route.searchParams.get('story') || '') : '',
    chapterId: ['workspace', 'reader'].includes(view) ? (route.searchParams.get('chapter') || '') : '',
    profileId: view === 'profile' ? (route.searchParams.get('profile') || '') : '',
  };
}

/**
 * Build a stable deep link for an app view.
 * Empty identifiers are omitted so URLs remain short and shareable.
 */
export function buildNavigationHash(view, selection = {}) {
  if (!APP_VIEWS.has(view)) return '';

  const params = new URLSearchParams();
  if (['workspace', 'reader'].includes(view)) {
    if (typeof selection.storyId === 'string' && selection.storyId.trim()) params.set('story', selection.storyId.trim());
    if (typeof selection.chapterId === 'string' && selection.chapterId.trim()) params.set('chapter', selection.chapterId.trim());
  }
  if (view === 'profile' && typeof selection.profileId === 'string' && selection.profileId.trim()) {
    params.set('profile', selection.profileId.trim());
  }

  const query = params.toString();
  return `#/${view}${query ? `?${query}` : ''}`;
}

/**
 * Resolve the first screen without breaking existing invite entry points.
 * Pending game invitations take precedence over a stale saved screen.
 */
export function resolveInitialNavigation({
  hash = '',
  savedView = 'home',
  pendingHangmanInvite = false,
  savedHangmanRoom = false,
  pendingWordInvite = false,
  savedWordRoom = false,
} = {}) {
  if (pendingHangmanInvite || savedHangmanRoom) {
    return { view: 'hangman-game', storyId: '', chapterId: '', profileId: '' };
  }
  if (pendingWordInvite || savedWordRoom) {
    return { view: 'word-game', storyId: '', chapterId: '', profileId: '' };
  }

  const route = parseNavigationHash(hash);
  if (route) return route;

  return {
    view: APP_VIEWS.has(savedView) ? savedView : 'home',
    storyId: '',
    chapterId: '',
    profileId: '',
  };
}
