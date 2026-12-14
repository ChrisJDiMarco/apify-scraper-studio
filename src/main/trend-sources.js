// Synthesis numbers identify groups. Batch-local post numbers alone are ambiguous.
function sourceGroups(theme, merged, items) {
  const groups = {};
  const cited = new Set(theme.candidateIds);
  const included = new Set(theme.evidenceIds);
  merged.forEach((candidate, i) => {
    if (!cited.has(candidate.id)) return;
    const links = candidate.evidenceIds.flatMap(id => {
      const post = items.get(id);
      if (!included.has(id) || !post || post.urlBasis === 'parent-post' || !/^https?:\/\//i.test(post.url)) return [];
      const { author, platform, publishedAt, url } = post;
      return [{ author, platform, publishedAt, url }];
    });
    if (links.length) groups['c' + (i + 1)] = links;
  });
  return groups;
}
module.exports = { sourceGroups };
