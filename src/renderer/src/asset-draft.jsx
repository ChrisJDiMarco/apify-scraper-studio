import React from 'react';
import { MarkdownContent } from './markdown-content.jsx';

// The editor always loads the whole document. Only separate the explicit, final generated notes
// section for reading and copying. Never hide a later section added by a person.
export function draftParts(markdown) {
  const marker = /^## Editorial notes[ \t]*\r?$/m.exec(markdown);
  if (!marker || /^#{1,2}\s/m.test(markdown.slice(marker.index + marker[0].length))) return { body: markdown, notes: '' };
  const notes = markdown.slice(marker.index + marker[0].length).trim();
  return notes ? { body: markdown.slice(0, marker.index).trimEnd(), notes } : { body: markdown, notes: '' };
}

export function EditorialNotes({ notes }) {
  return notes ? <details className="asset-editorial-notes">
    <summary>Editorial notes</summary>
    <MarkdownContent>{notes}</MarkdownContent>
  </details> : null;
}
