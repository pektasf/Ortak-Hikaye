function isValidDraft(draft) {
  if (!draft || typeof draft !== 'object' || !Array.isArray(draft.blocks)) return false;
  const updatedAt = Date.parse(draft.updated_at || '');
  if (!Number.isFinite(updatedAt)) return false;
  return draft.blocks.every(block => block
    && typeof block === 'object'
    && typeof block.content === 'string');
}

export function resolveRestorableWriterDraft({
  remoteDraft,
  localDraft,
  chapterUpdatedAt,
} = {}) {
  const chapterTimestamp = chapterUpdatedAt ? Date.parse(chapterUpdatedAt) : 0;
  const savedTimestamp = Number.isFinite(chapterTimestamp) ? chapterTimestamp : 0;
  const newestDraft = [remoteDraft, localDraft]
    .filter(isValidDraft)
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];

  if (!newestDraft || Date.parse(newestDraft.updated_at) <= savedTimestamp) return null;
  return newestDraft;
}
