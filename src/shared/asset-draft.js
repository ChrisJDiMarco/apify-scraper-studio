// Presentation only. Saved JSON, human edits, quoted evidence and report layouts stay intact.
const isDraft = id => id && !['evidence-report', 'editorial-toolkit', 'scan-report'].includes(id);
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const editorialLabel = /^\[?(?:editor(?:ial|['’]s)? notes?|notes? (?:to|for) (?:the )?editor|internal notes?|generation notes?)\s*[:—\]-]/i;

// Legacy drafts sometimes explain the production process in the summary or script. Match
// direct production statements, leaving ordinary mentions of CTAs, sources and Google Docs alone.
function isCommentary(text) {
  const line = text.trim().replace(/^(?:[-*+] |\d+\. )/, '').replace(/\*\*/g, '');
  return editorialLabel.test(line)
    || /^no (?:original |linked )?(?:source )?article(?: (?:url|link))? (?:was |has been |is )?(?:provided|supplied|included|available)\b/i.test(line)
    || /^(?:(?:the )?(?:source article|article (?:url|link)) (?:is |was )?(?:missing|unavailable|not (?:provided|supplied|included))|missing source article[:.])/i.test(line)
    || /^(?:the |both )?(?:(?:article|trial|product|closing) )?ctas? (?:is|are|remain|left as) (?:a |as )?placeholders?\b/i.test(line)
    || /^(?:placeholder ctas?[:.]|cta placeholders? (?:used|are used)|\[(?:cta placeholder|placeholder cta)\]|cta: \[placeholder\])/i.test(line)
    || /^(?:conflicting instructions[:.]|instruction conflict[:.]|(?:the )?(?:supplied |provided )?instructions (?:conflict|were conflicting|are conflicting)\b)/i.test(line)
    || /^no google doc(?:ument)? (?:was |has been )?(?:created|generated|saved)\b/i.test(line)
    || /^(?:i|we) (?:did not|didn['’]t|can['’]t|cannot|could not|couldn['’]t) create (?:a |the )?google doc(?:ument)?\b/i.test(line);
}

function separateNotes(value, notes) {
  if (!value || !/editor|notes?|article|cta|instructions?|google doc/i.test(value)) return value;
  const before = notes.length;
  const body = value.split('\n').map(line => {
    if (!line || /^\s*(?:[>“"]|\[(?:HOST|B-ROLL|ON SCREEN TEXT|SCREEN RECORDING)\])/i.test(line)) return line;
    return Array.from(sentences.segment(line), ({ segment }) => {
      if (!isCommentary(segment)) return segment;
      notes.push(segment.trim());
      return '';
    }).join('');
  }).join('\n');
  return before === notes.length ? value : body.trim();
}

function draftForExport(output, evidenceLine) {
  const notes = [];
  const originalSections = Array.isArray(output.sections) ? output.sections : [];
  const originalCaveats = Array.isArray(output.caveats) ? output.caveats : [];
  if (!isDraft(output.deliverableId)) return { summary: output.summary, sections: originalSections, caveats: originalCaveats, notes };
  const summary = separateNotes(output.summary, notes);
  const sections = originalSections.flatMap(section => {
    const sectionStart = notes.length;
    const body = separateNotes(section.body, notes);
    const items = (section.items || []).flatMap(item => {
      const itemStart = notes.length;
      const text = separateNotes(item.text, notes);
      if (!text && notes.length > itemStart) {
        notes[itemStart] = [item.label, notes[itemStart], evidenceLine(item)].filter(Boolean).join(' — ');
        return [];
      }
      return [{ ...item, text }];
    });
    if (!body && !items.length && notes.length > sectionStart) {
      notes[sectionStart] = [section.heading, notes[sectionStart], evidenceLine(section)].filter(Boolean).join(' — ');
      return [];
    }
    return [{ ...section, body, items }];
  });
  // Caveats are addressed to the reviewer already. Keep factual limitations visible in the draft.
  const productionIssue = /(?:^editor:\s|placeholder ctas?\b|cta placeholders?\b|conflicting instructions|instruction conflict|(?:missing|no) source article|no google doc\b)/i;
  const caveats = originalCaveats.filter(note => {
    if (!productionIssue.test(note) && !isCommentary(note)) return true;
    notes.push(note);
    return false;
  });
  return { summary, sections, caveats, notes };
}

// Prefer complete sentences, then a whole word for a long opening sentence. Include the ellipsis
// in the display limit. A partial read may end in the middle of an otherwise short line.
function previewText(lines, partial) {
  const text = lines.slice(0, 2).join(' ');
  if (!text || (text.length <= 320 && lines.length <= 2 && !partial)) return text;
  if (text.length <= 318 && lines.length > 2) return text + ' …';
  let complete = '';
  for (const { segment, index } of sentences.segment(text)) {
    if (index + segment.trimEnd().length > 318) break;
    if (/[.!?。！？]["”’')\]]*$/u.test(segment.trimEnd())) complete = text.slice(0, index + segment.length).trimEnd();
  }
  if (complete) return complete + ' …';
  const words = text.slice(0, 320).replace(/\S+$/, '').trimEnd();
  return words ? words + '…' : '';
}

function assetExcerpt(markdown, asset, partial) {
  const sections = markdown.split(/^##[ \t]+/m);
  const body = [];
  for (const section of sections.slice(1)) {
    const end = section.indexOf('\n');
    if (end < 0 || /^(?:Evidence register|Approved product links|Limitations|Editorial notes)\s*$/i.test(section.slice(0, end))) break;
    body.push(section.slice(end + 1));
  }
  const title = String(asset.title || '').trim().toLowerCase();
  const generated = isDraft(asset.deliverableId) && !asset.edited?.at;
  const linesOf = value => (generated ? separateNotes(value, []) : value).split(/\r?\n/)
    .map(line => line.trim().replace(/^(?:[-*+]\s+|\d+\.\s+)/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, ''))
    .filter(line => /^[\p{L}\p{N}][^|]*$/u.test(line) && !/^Sources?:\s/i.test(line)
      && line.toLowerCase().replace(/(?: summary)?[.!?]*$/, '') !== title);
  const content = linesOf(body.join('\n'));
  const lines = [...new Set(content.length ? content : linesOf(sections[0]))];
  return previewText(lines, partial);
}

module.exports = { isDraft, draftForExport, assetExcerpt };
