import { useCallback, useEffect } from 'react';
import { buildNavigationHash, parseNavigationHash } from './navigation-state.js';

/**
 * Connects the app's view state to browser history while keeping GitHub Pages
 * compatible through hash-based URLs.
 */
export function useAppNavigation({
  view,
  setViewState,
  activeStoryId,
  setActiveStoryId,
  activeChapterId,
  setActiveChapterId,
  publicProfileId,
  setPublicProfileId,
}) {
  const setView = useCallback((nextView) => {
    setViewState(nextView);
    const nextHash = buildNavigationHash(nextView, {
      storyId: activeStoryId,
      chapterId: activeChapterId,
      profileId: publicProfileId,
    });
    if (!nextHash || window.location.hash === nextHash) return;

    const nextUrl = window.location.pathname + window.location.search + nextHash;
    window.history.pushState(
      { ...(window.history.state || {}), ortakRomanNavigation: true },
      '',
      nextUrl,
    );
  }, [activeStoryId, activeChapterId, publicProfileId, setViewState]);

  useEffect(() => {
    const syncFromHistory = () => {
      const route = parseNavigationHash(window.location.hash);
      const next = route || { view: 'home', storyId: '', chapterId: '', profileId: '' };
      setViewState(next.view);
      setActiveStoryId(next.storyId);
      setActiveChapterId(next.chapterId);
      setPublicProfileId(next.profileId || null);
    };

    window.addEventListener('popstate', syncFromHistory);
    return () => window.removeEventListener('popstate', syncFromHistory);
  }, [setViewState, setActiveStoryId, setActiveChapterId, setPublicProfileId]);

  useEffect(() => {
    const nextHash = buildNavigationHash(view, {
      storyId: activeStoryId,
      chapterId: activeChapterId,
      profileId: publicProfileId,
    });
    if (!nextHash || window.location.hash === nextHash) return;

    const nextUrl = window.location.pathname + window.location.search + nextHash;
    window.history.replaceState(
      { ...(window.history.state || {}), ortakRomanNavigation: true },
      '',
      nextUrl,
    );
  }, [view, activeStoryId, activeChapterId, publicProfileId]);

  return setView;
}
