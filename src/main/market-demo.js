'use strict';

const WORKSPACE = 'market-briefing-demo';
const PROGRAM = 'program-market-briefing-demo';
const RUN = 'research-market-briefing-demo';
const VERSION = 4;
const HOUR = 3600000;
const PLATFORMS = ['linkedin', 'x', 'reddit'];
const BRANDS = ['Example Search', 'Query Harbor', 'Field Metrics'];
const ACTOR = { id: 'system', name: 'Sample data' };

const TOPICS = [
  ['AI search referrals', 'Teams are reconciling assistant referrals with direct traffic before changing how they report leads.', 'Measurement',
    ['We tagged links and checked server logs side by side. What would you include in a referral definition for a client dashboard?',
      'Does anyone have a reproducible test for assistant traffic that analytics labels as direct?', 'We are keeping the referral definition in the report itself. It saved a whole round of questions.']],
  ['Automated content audits', 'Editors want audit tools to group warnings by template and explain when a human should step in.', 'Content operations',
    ['Grouping flags by template cut our backlog. I still want a human to review changes to high-traffic pages.',
      'The most useful part of our audit is the worked example that explains why a page was flagged.', 'Which automated warnings still deserve a page-by-page review?']],
  ['Local search reporting changes', 'A fictional listing-report rollout adds an interaction breakdown. Pilot users are checking the new fields against their exports.', 'Local search',
    ['The new listing report hit our pilot account this morning. The calls and direction requests now match the export.',
      'Our pilot got the same columns. We are saving old and new exports side by side before changing client dashboards.', 'Has anyone documented how the new interaction breakdown handles repeat calls?']],
  ['Search Console API reporting', 'Teams are testing whether new property types and dimensions belong in existing Search Console reports.', 'Measurement',
    ['Has anyone tested the new property types against a scheduled export? We are checking the field names before changing our pipeline.',
      'Our Search Console schema checks caught a mismatched property. A short migration checklist would help here.', 'We are comparing row totals across the UI and API before combining datasets.']],
  ['Citation volatility', 'Publishers are comparing repeated prompts to see which citations hold across locations and sessions.', 'AI visibility',
    ['The pages cited in our benchmark changed overnight. Repeated prompts made the difference much clearer than a one-off screenshot.',
      'We reran the same prompts from different locations and got different sources. What sample size are others using?', 'Stable citations are starting to look like a separate metric from citation count.']],
  ['Shopping assistant product feeds', 'Retail teams are finding that product identity and inventory freshness matter more than rewriting descriptions.', 'Commerce',
    ['Our pilot kept picking an out-of-stock variant. Matching variant IDs fixed it faster than changing the copy.',
      'We started measuring minutes between an inventory update and what the assistant could see.', 'What is the simplest feed check to run before testing shopping answers?']],
  ['Crawler access controls', 'Publishers are revisiting crawler rules as they balance citation visibility and licensing.', 'Technical SEO',
    ['We mapped 30 days of crawler logs to our policies. It uncovered two old exceptions in the edge configuration.',
      'Has anyone tested crawler rules against a small set of URLs before rolling them out to the whole site?', 'We split logging and access changes into separate deploys so we can see which change affected coverage.']],
  ['Agency reporting benchmarks', 'Agency teams are comparing how they report visibility gains alongside qualified pipeline.', 'Measurement',
    ['I want to show direction without claiming the visibility chart caused pipeline. What comparison windows are people using?',
      'The cleanest report we built puts the publication dates next to the engagement metrics.', 'We started labeling small samples directly in the deck. Clients ask better questions about the result.']],
  ['Programmatic page quality', 'A thin sample raises questions about scaled location pages and useful local content.', 'Content operations',
    ['We saw one template lose traffic. I would check other sites before calling it a broader shift.', 'Our unaffected pages each had genuinely local information. I am looking for a larger comparison.', 'One chart is useful for a closer look, but I would hold the headline until there is more evidence.']],
  ['Video results in AI search', 'A short-lived conversation about video citations has slowed following the first round of tests.', 'AI visibility',
    ['We saw more video results on how-to queries last week. The latest rerun looks closer to the old baseline.', 'Which video formats are worth testing locally before changing the whole publishing calendar?', 'The keyword mix made a bigger difference than video length.']],
  ['AI search performance', 'Search teams are comparing AI impressions and clicks by page type.', 'Measurement', []],
  ['AI visibility measurement', 'Practitioners are separating branded prompts from visibility benchmarks.', 'AI visibility', []],
];
const LATEST_REASONS = {
  0: 'Teams can use the comparison to check which visits are currently being reported as direct.',
  2: 'Teams that rely on local search reports can check whether the new fields change their client dashboards.',
  3: 'Reporting teams can decide which API fields they need before changing their scheduled exports.',
  5: 'Retail teams testing shopping assistants can validate inventory and product IDs before rewriting copy.',
  10: 'Search teams can compare reporting by page type and choose where to investigate low click-through.',
  11: 'Benchmark owners can check whether their prompt set is overstating brand visibility.',
};
const PUBLIC_POSTS = [
  {
    topic: 10, platform: 'reddit', author: 'u/filipelinsduartee', channel: 'r/AIVisibilityMarketing', at: '2026-12-10',
    url: 'https://www.reddit.com/r/AIVisibilityMarketing/comments/1ygxbcg/pulled_the_new_gsc_generative_ai_data_via_the_api/',
    text: 'the 4 pages with the most AI impressions were all "best tools" style blog posts: 8,919 AI impressions, 0 clicks',
    title: 'Compare AI impressions and clicks by page',
    reason: 'A one-site example invites a second benchmark. Share what you see across comparable page types.',
  },
  {
    topic: 3, platform: 'linkedin', author: 'Google Search Central', at: '2026-12-09T13:48:10.948Z',
    url: 'https://www.linkedin.com/posts/today-were-bringing-generative-ai-performance-share-7536426471960236032-C9dW',
    text: "Today, we're bringing generative AI performance data and platform properties to the Search Console API",
    title: 'Share an API migration checklist',
    reason: 'Teams are discussing how to use the new data and which reporting gaps remain.',
  },
  {
    topic: 11, platform: 'x', author: 'Tim Soulo', channel: '@timsoulo', at: '2026-12-08T19:45:01.518Z',
    url: 'https://x.com/timsoulo/status/2130388196991095153',
    text: 'Keep branded prompts out of your AI visibility score. If your brand is in the prompt, it will also be in the answer.',
    title: 'Show how you separate branded prompts',
    reason: 'Add an example of how branded prompts change the results of a visibility benchmark.',
  },
  {
    topic: 3, platform: 'reddit', author: 'u/WebLinkr', channel: 'r/SEO', at: '2026-12-09',
    url: 'https://www.reddit.com/r/SEO/comments/1ygr8qr/generative_ai_performance_data_and_platform/',
    text: "As in Search Console, average position and query-level breakdowns aren't included",
    title: 'Compare the metrics available through the API',
    reason: 'Share which metrics your team can carry over to existing reports.',
  },
  {
    topic: 3, platform: 'x', author: 'Lily Ray', channel: '@lilyraynyc', at: '2026-12-09T13:58:12.426Z',
    url: 'https://x.com/lilyraynyc/status/2130663305198862683',
    text: 'Nice! Gen AI reporting in GSC is now available via API',
    title: 'Compare early uses of the new API data',
    reason: 'Share one reporting question the new fields can help answer.',
  },
];
const publicPostMetadata = new Map(PUBLIC_POSTS.map(({ url, title, reason, channel }, order) => [url, { title, reason, channel, order }]));
const publicMarketPost = url => publicPostMetadata.get(url);
const DETAILS = [
  'The first comparison used the same device type and location.', 'A second account reproduced the pattern after refreshing its export.',
  'The team isolated the changed fields before updating its report.', 'The before and after exports use the same attribution window.',
  'The editor requested two more examples to confirm the edge case.', 'The next check is to rerun the same cohort on a different weekday.',
];
const AUTHORS = ['Maya Chen', 'Jules Rivera', 'Sam Patel', 'Rowan Blake', 'Avery Moore', 'Nico Ellis', 'Taylor Quinn', 'Jamie Han'];
const link = (platform, number) => ({
  linkedin: `https://www.linkedin.com/feed/update/urn:li:activity:${9100000 + number}/`,
  x: `https://x.com/sample_research/status/${9100000 + number}`,
  reddit: `https://www.reddit.com/r/example/comments/marketdemo${number}/sample_discussion/`,
})[platform];

function demoAssets(at, research, channels) {
  const [latest, prior, , previous] = research;
  const themeOf = (entry, index) => entry.run.themes.find(row => row.id === `theme-market-demo-${index}`);
  const currentOf = index => themeOf(latest, index) ? latest : prior;
  const make = ({ key, index, title, deliverableId, channel, age, published, parent = currentOf(index) }) => {
    const theme = themeOf(parent, index);
    const runId = `content-demo-${key}`;
    const evidence = parent.items.filter(post => theme.evidenceIds.includes(post.id)).slice(0, 3);
    const source = { kind: 'report', id: runId, title: theme.name, text: theme.description, evidence };
    const output = { title, editionId: 'semrush', summary: theme.description,
      sections: [
        { id: 'findings', heading: 'What the discussion shows', body: theme.description, evidenceIds: evidence.map(post => post.id) },
        { id: 'action', heading: 'What to do next', body: `Start with a small comparison for ${theme.name.toLowerCase()}. Save the source and measurement window alongside the result.`,
          items: [{ label: 'Example from the sample', text: evidence[0].text, evidenceIds: [evidence[0].id] }] },
      ], caveats: ['Fictional staging data. Post addresses are placeholders.'], evidenceRegister: evidence };
    const createdAt = at(age);
    const reviewStatus = published ? 'published' : 'draft';
    const asset = { id: `asset-demo-${key}`, workspaceId: WORKSPACE, runId, title, createdAt, kind: 'text',
      deliverableId, channel, format: 'markdown', reviewStatus, ...(published ? { review: {
        status: reviewStatus, link: published.url, publishedAt: at(published.age), at: at(published.age), by: ACTOR,
      } } : {}) };
    const run = { id: runId, workspaceId: WORKSPACE, type: 'content', status: 'succeeded', title, createdAt, updatedAt: createdAt,
      costUsd: 0, researchRunId: parent.run.id, themeId: theme.id, jobs: [{ status: 'succeeded', assetIds: [asset.id], deliverableId }] };
    const channelId = channels.find(folder => folder.deliverableIds?.includes(deliverableId))?.id || '';
    return { asset, run, source, output, channelId, themeTitle: theme.name, published };
  };
  const reports = [0, 2, 3, 4, 6].map(index => {
    const value = make({ key: `brief-${index}`, index, title: `Sample report · ${TOPICS[index][0]}`,
      deliverableId: 'evidence-report', channel: 'Research', age: 0.25 });
    currentOf(index).run.reportRunIds.push({ themeId: value.run.themeId, runId: value.run.id });
    return value;
  });
  const publication = (key, index, title, age, { dayOne, daySeven, platform = 'linkedin', parent = latest } = {}) => make({
    key, index, title, age: age + 5, deliverableId: 'social', channel: 'Social', parent,
    published: { age, url: link(platform, key === 'search-checklist' ? 9 : 29000 + age), observations: [[24, dayOne], [168, daySeven]].filter(([, metrics]) => metrics) },
  });
  const published = [
    publication('search-checklist', 0, 'Sample · AI search referral checklist', 204, { dayOne: { reactions: 48, comments: 13, impressions: 2850 },
      daySeven: { reactions: 164, comments: 38, impressions: 14250 }, parent: previous }),
    publication('api-discussion', 3, 'Sample · Search Console API migration discussion', 53),
    publication('shopping-reply', 5, 'Sample · Product feed troubleshooting thread', 32, {
      platform: 'x', dayOne: { reactions: 31, comments: 7, impressions: 2280 },
    }),
    ...Array.from({ length: 10 }, (_, i) => publication(`social-history-${i}`, [0, 4, 6, 9][i % 4],
      `Sample · ${TOPICS[[0, 4, 6, 9][i % 4]][0]} ${['field notes', 'team checklist', 'worked example'][i % 3]}`,
      230 + 29 * i, { parent: previous,
        dayOne: { reactions: 20 + i * 3, comments: 4 + i % 6, impressions: 1200 + i * 120 },
        daySeven: { reactions: 38 + i * 4, comments: 9 + i % 7, impressions: 4100 + i * 400 },
      })),
  ];
  const drafts = [
    make({ key: 'audit-newsletter', index: 1, title: 'Sample · Which audit flags deserve a human review?', deliverableId: 'newsletter', channel: 'Email', age: 2 }),
    make({ key: 'local-search-blog', index: 2, title: 'Sample · Read the new listing interaction export', deliverableId: 'blogshort', channel: 'Blog', age: 1 }),
    make({ key: 'citation-social', index: 4, title: 'Sample · Test whether your AI citations hold up', deliverableId: 'social', channel: 'Social', age: 3 }),
  ];
  return [...reports, ...drafts, ...published];
}

function marketDemo(now, channels) {
  const at = hours => new Date(now - hours * HOUR).toISOString();
  const themeId = index => `theme-market-demo-${index}`;
  const history = [
    { age: 0.5, ids: [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11], title: 'Sample · Daily market scan' },
    { age: 26, ids: [0, 1, 4, 6, 9], title: 'Sample · Previous daily scan' },
    { age: 75, ids: [0, 4, 6, 9], title: 'Sample · Weekend scan' },
    { age: 520, ids: [0, 4, 6, 9], title: 'Sample · Earlier market baseline' },
  ];
  const research = history.map(({ age, ids, title }, runIndex) => {
    const runId = runIndex ? `${RUN}-${runIndex}` : RUN;
    const items = [];
    const themes = ids.map(index => {
      const [name, description, taxonomyCategory, excerpts] = TOPICS[index];
      // The bulk of an active discussion is replies. Only the parent posts qualify as places to join.
      const postCount = !excerpts.length ? 0 : index === 8 ? 7 : (runIndex ? 18 : 33) + (index * 7) % 19;
      const posts = Array.from({ length: postCount }, (_, i) => {
        const platform = PLATFORMS[(index + i) % PLATFORMS.length];
        const number = 10000 + runIndex * 1000 + index * 70 + i;
        const parent = i < excerpts.length;
        const author = AUTHORS[(index + i * 3) % AUTHORS.length];
        const hours = age + 0.8 + (i % excerpts.length) * 2 + (parent ? index * 1.6 : (i % 17));
        return { id: `market-demo-post-${number}`, externalId: String(number), runId, platform, type: parent ? 'post' : 'comment',
          author, authorName: author, text: parent ? excerpts[i] : `${excerpts[i % excerpts.length]} ${DETAILS[i % DETAILS.length]}`,
          url: link(platform, parent ? number : number - i + (i % excerpts.length)), ...(parent ? {} : { urlBasis: 'parent-post' }),
          publishedAt: at(hours), metrics: { comments: parent ? 5 + (index * 11 + i * 7) % 33 : 0, likes: (index * 17 + i * 3) % 120 } };
      });
      if (!runIndex) {
        for (const [order, post] of PUBLIC_POSTS.entries()) {
          if (post.topic !== index || Date.parse(post.at) > now) continue;
          posts.push({ id: `market-demo-public-${order}`, runId, platform: post.platform, type: 'post',
            author: post.author, text: post.text, url: post.url, publishedAt: new Date(post.at).toISOString() });
        }
      }
      items.push(...posts);
      const evidenceIds = posts.map(post => post.id);
      const disposition = runIndex ? 'surface' : [7, 8].includes(index) ? 'review' : [1, 4, 6].includes(index) ? 'watch' : 'surface';
      return { id: themeId(index), name, description, taxonomyCategory, evidenceIds, evidenceCount: evidenceIds.length,
        matchingKeywords: [name], platforms: PLATFORMS, disposition,
        editorialJudgement: { change: description, ...(!runIndex && LATEST_REASONS[index] ? { reason: LATEST_REASONS[index] } : {}) }, ...(index === 0 && !runIndex ? {
          editorial: { kind: 'development', newInformation: 'Two teams shared reproducible ways to validate assistant referral traffic.' },
        } : {}), ...(index === 2 && !runIndex ? { breakingNews: { key: 'market-demo-headline',
          headline: 'Local search reporting changes reach pilot accounts', development: description, eventAt: at(5),
          detectedAt: at(age), evidenceIds: evidenceIds.slice(0, 3) } } : {}) };
    });
    const approved = themes.filter(theme => theme.disposition === 'surface');
    const review = themes.filter(theme => theme.disposition === 'review');
    const watched = themes.length - approved.length - review.length;
    const platformCounts = Object.fromEntries(PLATFORMS.map(platform => [platform, items.filter(row => row.platform === platform).length]));
    const window = { startDate: at(age + 24).slice(0, 10), endDate: at(age).slice(0, 10), startAt: at(age + 24), endAt: at(age) };
    return { items, run: { id: runId, workspaceId: WORKSPACE, programId: PROGRAM, type: 'research', title,
      status: runIndex ? 'succeeded' : 'awaiting-review', stage: runIndex ? 'complete' : 'theme-review',
      createdAt: at(age), updatedAt: at(age), createdBy: ACTOR, editorialFlow: true, window, analysisWindow: window,
      costUsd: 0, reservedUsd: 0, receipts: [], counts: { retained: items.length }, coverage: { platformCounts },
      themes: [...approved, ...review], discoveredThemes: themes, reportRunIds: [], decisions: Object.fromEntries(approved.map(theme => [theme.id, 'approved'])),
      decisionsBy: Object.fromEntries(approved.map(theme => [theme.id, { ...ACTOR, automatic: true, at: at(age) }])),
      editorialOutcome: { surfaced: approved.length, review: review.length, watched, incomplete: false },
      message: `${items.length} sample posts and replies · ${approved.length} trends surfaced` } };
  });
  const workspace = { id: WORKSPACE, name: 'Market Briefing Demo · Sample data', editionId: 'semrush', knowledge: { name: BRANDS[0] },
    products: [], createdAt: at(0), updatedAt: at(0), marketDemo: true, marketDemoVersion: VERSION };
  const program = { id: PROGRAM, workspaceId: WORKSPACE, name: 'Sample · Search marketing', goal: 'Track search visibility, AI search referrals and reporting changes.',
    schedule: { enabled: false, frequency: 'manual' }, budgets: { collectionUsd: 25, aiUsd: 25 },
    sourceGroups: [], officialSearchUpdates: false, createdAt: at(0), updatedAt: at(0) };
  const tracking = { enabled: true, source: 'import', terms: TOPICS.map(([name]) => name), brands: BRANDS.map(name => ({ name })) };
  // Continuous historical observations give the dashboard an actual comparison period. Fresh opportunities still
  // come only from saved evidence in the research runs above.
  const today = Date.parse(at(0).slice(0, 10));
  const voicePosts = Array.from({ length: 60 }, (_, day) => PLATFORMS.flatMap((platform, network) => TOPICS.flatMap(([topic, description], index) => {
    const repetitions = 1 + (day < 12 ? (index + day + network) % 3 : (index + network) % 2);
    return Array.from({ length: repetitions }, (_, indexInTopic) => {
      const number = 30000 + day * 100 + index * 9 + network * 3 + indexInTopic;
      const choice = (day * 11 + index * 3 + network * 2 + indexInTopic) % 19;
      const brand = choice < 3 + index % 4 ? BRANDS[0] : choice < 11 ? BRANDS[1] : choice < 15 ? BRANDS[2] : '';
      const publishedAt = new Date(today - day * 24 * HOUR + (day ? (network + 1) * HOUR : 0)).toISOString();
      return { id: `${platform}:market-demo-${number}`, platform, publishedAt, author: AUTHORS[number % AUTHORS.length],
        text: `Sample discussion about ${topic}. ${description}${brand ? ` The team compared its findings with ${brand}.` : ''}`, url: link(platform, number) };
    });
  }))).flat();
  return { workspace, program, tracking, research, voicePosts, assets: demoAssets(at, research, channels) };
}

function demoCoverage(start, end, dates, platform) {
  const networks = PLATFORMS.includes(platform) ? [platform] : PLATFORMS;
  const first = Date.parse(start);
  const length = (Date.parse(end) - first) / (24 * HOUR) + 1;
  return Array.from({ length }, (_, index) => {
    const day = new Date(first + index * 24 * HOUR).toISOString().slice(0, 10);
    const observed = day >= dates.firstDate && day <= dates.lastDate;
    return { day, roster: observed ? 1 : null, platforms: Object.fromEntries(networks.map(network => [network, observed ? 'collected' : 'unknown'])) };
  });
}

module.exports = { VERSION, marketDemo, demoCoverage, publicMarketPost };
