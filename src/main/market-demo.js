'use strict';

const WORKSPACE = 'market-briefing-demo';
const PROGRAM = 'program-market-briefing-demo';
const RUN = 'research-market-briefing-demo';
const HOUR = 3600000;
const actor = { id: 'system', name: 'Sample data' };

function marketDemo(now) {
  const at = hours => new Date(now - hours * HOUR).toISOString();
  const topics = [
    { name: 'AI search referrals', summary: 'Teams are comparing ways to separate AI referral visits from direct traffic.', posts: [
      ['linkedin', 'Maya Chen', 'We ran tagged links and server logs side by side. Referral traffic was easier to explain when we documented the sources each analytics tool classifies as direct.', 4, 18],
      ['reddit', 'sample-analytics', 'Has anyone compared search assistant referral logs with what their dashboard shows? I would love a reproducible method.', 12, 11],
      ['x', 'sample_search', 'A useful AI referral report starts with a plain definition of what you count. We published ours alongside the dashboard this week.', 26, 8],
    ] },
    { name: 'Automated content audits', summary: 'Practitioners are asking which audit warnings are worth a human review.', posts: [
      ['x', 'sample_content', 'We cut our audit queue by asking the tool to group issues by template. Which flags still deserve a page-by-page look?', 7, 12],
      ['linkedin', 'Sam Patel', 'The biggest time saver was showing why a page was flagged. Editors kept asking for a worked example and a way to override it.', 17, 6],
    ] },
    { name: 'Local search reporting changes', summary: 'A sample reporting rollout changes how businesses see listing interactions.', breaking: true, posts: [
      ['reddit', 'sample_local', 'The new listing report rolled out to our pilot account. The interaction breakdown now matches the export, so we can show the client what changed.', 3, 13],
      ['linkedin', 'Jules Rivera', 'The listing export changed for our group too. We are documenting what the old and new fields mean before changing client dashboards.', 1, 7],
    ] },
  ];
  const urls = {
    linkedin: i => `https://www.linkedin.com/feed/update/urn:li:activity:${9100000 + i}/`,
    x: i => `https://x.com/sample_research/status/${9100000 + i}`,
    reddit: i => `https://www.reddit.com/r/example/comments/marketdemo${i}/sample_discussion/`,
  };
  const items = [];
  const themes = topics.map((topic, index) => {
    const id = `theme-market-demo-${index}`;
    const posts = topic.posts.map(([platform, author, text, hours, comments], i) => {
      const order = index * 10 + i;
      return { id: `market-demo-post-${order}`, runId: RUN, platform, type: 'post', author, text,
        url: urls[platform](order), publishedAt: at(hours), metrics: { comments } };
    });
    items.push(...posts);
    const evidenceIds = posts.map(post => post.id);
    return { id, name: topic.name, description: topic.summary, evidenceIds, evidenceCount: evidenceIds.length,
      matchingKeywords: [topic.name], platforms: [...new Set(posts.map(post => post.platform))], disposition: 'surface',
      editorialJudgement: { change: topic.summary }, ...(topic.breaking ? { breakingNews: { key: 'market-demo-headline',
        headline: 'Local search reporting changes reach pilot accounts', development: topic.summary, eventAt: at(5), detectedAt: at(0.5), evidenceIds } } : {}) };
  });
  const workspace = { id: WORKSPACE, name: 'Market Briefing Demo · Sample data', editionId: 'semrush', knowledge: { name: 'Example Search' },
    products: [], createdAt: at(0), updatedAt: at(0), marketDemo: true };
  const program = { id: PROGRAM, workspaceId: WORKSPACE, name: 'Sample · Search marketing', goal: 'Search marketing conversations',
    schedule: { enabled: false, frequency: 'manual' }, budgets: { collectionUsd: 25, aiUsd: 25 },
    sourceGroups: [], shareOfVoice: { enabled: true, brands: [{ name: 'Example Search', aliases: ['example-search'] }] }, officialSearchUpdates: false,
    createdAt: at(0), updatedAt: at(0) };
  const run = { id: RUN, workspaceId: WORKSPACE, programId: PROGRAM, type: 'research', title: 'Sample discovery run', status: 'awaiting-review',
    stage: 'theme-review', createdAt: at(0.5), updatedAt: at(0), createdBy: actor, editorialFlow: true,
    costUsd: 0, reservedUsd: 0, receipts: [], counts: { retained: items.length }, coverage: { platformCounts: { linkedin: 3, reddit: 2, x: 2 } },
    themes, discoveredThemes: themes, decisions: Object.fromEntries(themes.map(theme => [theme.id, 'approved'])) };
  return { workspace, program, run, items };
}

function demoVoiceComparison() {
  return {
    topics: [
      { term: 'AI search referrals', posts: 94 }, { term: 'Automated content audits', posts: 57 },
      { term: 'Local search reporting changes', posts: 70 },
    ],
    topicBrandCounts: [[3, 29, 19], [7, 28, 16], [17, 30, 15]],
    settings: { brands: [{ name: 'Example Search' }, { name: 'Demo Rival A' }, { name: 'Demo Rival B' }] },
    comparison: { topicCounts: [48, 49, 29], coverage: 'verified' },
  };
}

module.exports = { marketDemo, demoVoiceComparison };
