const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' });
const SECTION_NAMES = {
  observation: 'What research found',
  inference: 'What it suggests',
  proposal: 'What to do with it',
  limits: 'Evidence limits',
};

// The same pass removes model shorthand and records references in reading order. Links are
// resolved separately against the run's evidence, never against arbitrary model-generated URLs.
const REFERENCE = /https?:\/\/[^\s<>()\]"“”]+|\b(?:evidence-(?!(?:based|backed|driven|led|supported|informed)\b)[\w-]+|[cp]\d+|(?=[\da-f]{7,64}\b)(?=[\da-f]*[a-f])(?=[\da-f]*\d)[\da-f]+)\b/gi;
function evidenceText(value) {
  const refs = new Set();
  const text = String(value || '')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gi, '$1 $2')
    .replace(REFERENCE, match => {
      const url = /^https?:/i.test(match);
      const key = url ? match.replace(/[.,;:!?]+$/, '') : match.toLowerCase();
      refs.add(key);
      return '§§' + match.slice(key.length);
    })
    .replace(/\s*(?:\([^()\n]*\)|\[[^[\]\n]*\])/g, group => {
      const rest = group.replace(/§§|\be\d{1,3}\b/gi, '');
      return group !== rest && !rest.replace(/\b(?:sources?|posts?|evidence|see|also|and|or|X|LinkedIn|Reddit)\b|[\s()[\],;:&/+\-–—]/gi, '') ? ' §§' : group;
    })
    .replace(/§§(?:\s*(?:,|;|&|\/|\band\b|\bor\b)?\s*§§)+/gi, '§§')
    .replace(/(^|[.!?])\s*(?:see(?: also)?|sources?|evidence)\s*:?\s*§§[.!?]?/gi, '$1')
    .replace(/(?:\b(?:see(?: also)?\s*:?|(?:sources?|evidence)\s*:)\s*)?§§/gi, '')
    .replace(/[ \t]+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').replace(/([,;:])\s*\./g, '.')
    .replace(/\(\s+|\s+\)/g, match => match.trim()).trim();
  return { text, refs: [...refs] };
}

export const stripEvidenceReferences = value => evidenceText(value).text;
const capitalize = value => value.replace(/^\p{Ll}/u, letter => letter.toUpperCase());

export function trendNotes(value, withSources = false) {
  const pieces = String(value || '').replace(/\*\*/g, '').trim()
    .split(/(?:^|\s)(?:[-*]\s+)?(Observation|Inference|Proposal|Limits):\s*/gi);
  const sections = [];
  for (let i = 0; i < pieces.length; i += 2) {
    const { text, refs } = evidenceText(pieces[i]);
    if (text) sections.push({ title: i ? SECTION_NAMES[pieces[i - 1].toLowerCase()] : '', text: i ? capitalize(text) : text, ...(withSources ? { refs } : {}) });
  }
  return sections;
}

export function trendPreview(detail, { limit = 210, sentences = 1 } = {}) {
  const first = trendNotes(detail, true)[0];
  if (!first) return { text: '', refs: [] };
  const parts = Array.from(SENTENCES.segment(first.text.replace(/\s+/g, ' ')), ({ segment }) => segment.trim()).slice(0, sentences);
  const summary = parts.reduce((text, part) => text && text.length + part.length + 1 > limit ? text : [text, part].filter(Boolean).join(' '), '');
  const text = summary.length <= limit ? summary : summary.slice(0, limit).replace(/\s+\S*$/, '').trimEnd() + '…';
  return { text: capitalize(text), refs: first.refs };
}

export const trendSummary = (detail, options) => trendPreview(detail, options).text;
