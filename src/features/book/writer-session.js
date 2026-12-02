export function hasUnsavedWriterChanges({
  editorDirty,
  editorContent,
  chapterContent,
  editorTitle,
  chapterTitle,
  editorStatus,
  chapterStatus,
}) {
  if (!editorDirty) return false;
  return Boolean(
    String(editorContent || '').trim() !== String(chapterContent || '').trim()
    || String(editorTitle || '').trim() !== String(chapterTitle || '').trim()
    || editorStatus !== (chapterStatus || 'draft')
  );
}
