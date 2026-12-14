const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' });
const SECTION_NAMES = {
  observation: 'What research found',
  inference: 'What it suggests',
  proposal: 'What to do with it',
  limits: 'Evidence limits',
};

export function stripEvidenceReferences(value) {
  return String(value || '')
    .replace(/https?:\/\/[^\s)\]]+?(?=[.,;!?]?(?:\s|$|[)\]]))/gi, '')
    .replace(/\s*\b[cp]\d+\b/g, '')
    .replace(/\s+([.,])/g, '$1').replace(/\s*(\([^()\n]*\)|\[[^\[\]\n]*\])/g, (match, reference) => {
    const remainder = reference.slice(1, -1)
      .replace(/\bc\d+\s+p\d+(?:\s*,\s*p\d+)*/gi, '')
      .replace(/\bevidence-[\w-]+\b|\be\d{1,3}\b/gi, '')
      .replace(/\b(?=[\da-f]{7,64}\b)(?=[\da-f]*[a-f])(?=[\da-f]*\d)[\da-f]+\b/gi, '');
    return /^[\s,;]+$|^$/.test(remainder) ? '' : match;
  });
}

const capitalize = value => value.replace(/^\p{Ll}/u, letter => letter.toUpperCase());

export function trendNotes(value, withSources = false) {
  const references = raw => withSources ? { refs: [...new Set(raw.match(/\bc\d+\b/g) || [])] } : {};
  const pieces = String(value || '').replace(/\*\*/g, '').trim()
    .split(/(?:^|\s)(?:[-*]\s+)?(Observation|Inference|Proposal|Limits):\s*/gi);
  const preface = stripEvidenceReferences(pieces[0]).trim();
  const sections = preface ? [{ title: '', text: preface, ...references(pieces[0]) }] : [];
  for (let index = 1; index < pieces.length; index += 2) {
    const text = stripEvidenceReferences(pieces[index + 1]).trim();
    if (text) sections.push({ title: SECTION_NAMES[pieces[index].toLowerCase()], text: capitalize(text), ...references(pieces[index + 1]) });
  }
  return sections;
}

export function trendSummary(detail, { limit = 210, sentences = 1 } = {}) {
  const firstNote = trendNotes(detail)[0]?.text.replace(/\s+/g, ' ');
  if (!firstNote) return '';
  const parts = Array.from(SENTENCES.segment(firstNote), ({ segment }) => segment.trim()).slice(0, sentences);
  const summary = parts.reduce((text, part) => text && text.length + part.length + 1 > limit ? text : [text, part].filter(Boolean).join(' '), '');
  if (summary.length <= limit) return capitalize(summary);
  return `${capitalize(summary.slice(0, limit).replace(/\s+\S*$/, '').trimEnd())}…`;
}
