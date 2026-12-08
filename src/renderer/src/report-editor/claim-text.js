const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

// Match a complete sentence or a whole quote, keeping offsets into the displayed text.
export function claimStarts(text, claim) {
  if (text.trim() === claim) return [text.indexOf(claim)];
  return [...sentences.segment(text)].flatMap(({ segment, index }) => (
    segment.trim() === claim ? [index + segment.indexOf(claim)] : []
  ));
}
