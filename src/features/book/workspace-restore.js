export function resolveActiveStoryId(currentStoryId, stories = [], savedStoryId = '') {
  const availableIds = new Set(stories.map(story => story.id));
  if (currentStoryId && availableIds.has(currentStoryId)) return currentStoryId;
  if (savedStoryId && availableIds.has(savedStoryId)) return savedStoryId;
  return '';
}
