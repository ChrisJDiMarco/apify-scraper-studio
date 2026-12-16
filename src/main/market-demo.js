'use strict';

const WORKSPACE = 'market-briefing-demo';
const PROGRAM = 'program-market-briefing-demo';
const RUN = 'research-market-briefing-demo';
const VERSION = 5;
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
  ['AI search performance', 'Search teams are comparing AI impressions and clicks by page type.', 'Measurement',
    ['Our roundups get impressions but almost no clicks. How do your comparison pages perform?',
      'We split tutorials from buying guides before comparing clicks.', 'Two high-volume pages drove the average this week. I added a page-level view.']],
  ['AI visibility measurement', 'Practitioners are separating branded prompts from visibility benchmarks.', 'AI visibility',
    ['We had our brand name in a third of the prompts. That made the visibility number hard to explain.',
      'I keep comparisons with named competitors in their own group.', 'We froze the prompt list for a month so weekly changes are easier to read.']],
];

// The three examples in each brief follow the three sample discussion threads in TOPICS.
// Each pitch is a headline, a subhead and a possible opening line for the editor.
const BRIEFS = {
  0: {
    finding: 'One team compared tagged clicks with server logs. Another asked why a visit from an assistant appeared as direct traffic. A third put the referral rule on the dashboard itself.',
    implication: 'A change in how visits get labeled can look like a new source of leads. A marketing lead needs to know how many sessions the team can actually trace.',
    test: 'Follow one tagged link through an assistant and open the same page directly. Record the landing URL, referrer and analytics channel for each visit.',
    limit: 'The examples cannot tell us what share of direct traffic came from AI search.',
    fields: 'Campaign tags, server request logs and the session source in web analytics',
    request: 'A referral breakdown that keeps unverified visits separate from confirmed assistant clicks.',
    teamActions: ['Agree on a referral rule with sales.', 'Compare the old and new lead totals.'],
    team: 'Give marketing operations and sales the same definition of a confirmed referral. Show the effect of a rule change on last month’s report before rolling it out.',
    solo: 'Open a test page in a fresh browser session. Save the request time and compare it with the source shown for that visit in analytics.',
    notes: [
      ['Conflicting records', 'A tag may survive a redirect even when the referring domain disappears.', 'Trace a tagged visit', 'Draw the path from the assistant link to the final request and flag the first missing field.'],
      ['Unattributed visits', 'Direct traffic can include bookmarks, copied links and visits without a referrer.', 'Run a direct comparison', 'Use a clean browser to create a known direct visit as a control.'],
      ['Changing definitions', 'A revised grouping rule can change historical comparisons.', 'Annotate the dashboard', 'Publish the date of the rule change and keep uncertain visits in a separate row.'],
    ],
    pitches: [
      ['Where did that AI referral go?', 'Follow a click from an assistant to your dashboard.', 'You just clicked an assistant link. Your analytics report says you came directly.'],
      ['A two-visit test for AI search traffic', 'A tagged link and a control visit reveal what your reports capture.', 'Start with two browser windows and one landing page.'],
      ['What counts as an AI referral?', 'Give client teams a definition they can verify.', 'Could a colleague reproduce the referral total using only your dashboard notes?'],
      ['Before you reclassify direct traffic', 'How to separate confirmed clicks from attribution guesses.', 'A spike in direct visits leaves one question open. Where did those readers come from?'],
      ['How to explain a jump in AI leads', 'Check tracking changes before attributing growth to a new channel.', 'The source rule changed on Tuesday. What happened to Monday’s leads?'],
    ],
  },
  1: {
    finding: 'Editors found repeated warnings on pages that shared a template. A worked example helped reviewers decide which fixes could safely apply to the whole group.',
    implication: 'A single template defect can fill an editorial queue. Applying one fix across the queue can also erase deliberate exceptions on valuable pages.',
    test: 'Pick three flagged pages from the same template, including the one with the most visits. Compare the flagged element and record any intentional exceptions.',
    limit: 'A cleaner queue alone says little about the effect on search traffic or reader experience.',
    fields: 'Template IDs, flagged page elements, landing-page visits and review notes',
    request: 'An audit queue grouped by template with a worked example for each warning.',
    teamActions: ['Assign each template to a reviewer.', 'Approve a pilot batch before applying shared fixes.'],
    team: 'Let the template owner approve shared fixes and give editors a way to exempt individual pages. Recheck a sample after each release.',
    solo: 'Start with the most common warning. Save a screenshot of a real error and one of an intentional exception for the next review.',
    notes: [
      ['Repeated alerts', 'One template can produce hundreds of identical warnings.', 'Group by template', 'Compare the number of unique causes with the size of the page queue.'],
      ['Unclear rules', 'A label alone leaves editors guessing which part of the page failed.', 'Show the flagged element', 'Pair the warning with an annotated example and a corrected version.'],
      ['High-impact exceptions', 'A popular landing page may need a deliberate exception.', 'Set a review threshold', 'Route high-traffic pages and unusual layouts to an editor before applying a bulk fix.'],
    ],
    pitches: [
      ['When a hundred warnings point to one template', 'Group recurring issues before assigning page edits.', 'How many fixes are hiding in your audit queue?'],
      ['Which audit flags deserve a human review?', 'Use traffic and page purpose to prioritize exceptions.', 'Your busiest page failed the same check as a dozen archive pages.'],
      ['Make a content warning easy to verify', 'An annotated example can settle a review faster.', 'Could a new editor find the flagged element in ten seconds?'],
      ['A safer way to roll out bulk fixes', 'Test three pages before editing the rest.', 'Start with the page you would least want to break.'],
      ['Build an exception list editors can trust', 'Capture the reason, owner and review date for each decision.', 'The same warning is back. Who remembers why it was allowed?'],
    ],
  },
  2: {
    finding: 'Two pilot users in this fictional rollout saw separate columns for calls and direction requests. One matched them to a saved export. A third asked how repeated calls enter the total.',
    implication: 'A location manager could read a new call total as a jump in demand when the underlying counting rule changed.',
    test: 'Export one location for the same seven days in both formats. Line up calls and direction requests separately, then flag any total you cannot reproduce.',
    limit: 'The pilot is fictional. These examples establish neither a public launch date nor a rule for counting repeat callers.',
    fields: 'Listing exports, location IDs, interaction types, date ranges and time zones',
    request: 'A field guide explaining which calls and direction requests enter each location total.',
    teamActions: ['Compare one store across both exports.', 'Confirm repeat-call handling with the reporting team.'],
    team: 'Ask regional reporting leads to verify the same store and week. Keep the old and new fields side by side until each region has checked its totals.',
    solo: 'Choose a familiar listing and save its current export. Mark which columns carry over unchanged and which require a note for the client.',
    notes: [
      ['Interaction types', 'Calls and direction requests answer different questions about customer intent.', 'Compare each column', 'Show the two counts for the same store and week before presenting a combined total.'],
      ['Historical continuity', 'A new heading can obscure whether the old definition still applies.', 'Save the earlier export', 'Include the reporting period and field definitions in the comparison sheet.'],
      ['Repeat callers', 'Multiple calls can come from the same person.', 'Check the counting rule', 'Label the measure as calls until a source confirms how it handles repeat callers.'],
    ],
    pitches: [
      ['What changed in this sample listing report?', 'A pilot exercise for reading new interaction columns.', 'One location, one week and two exports. Do they agree?'],
      ['Why calls and callers need separate labels', 'A repeat interaction can complicate a client report.', 'If one person calls twice, how many customers do you count?'],
      ['Before you replace a local search chart', 'Keep an overlap period for old and new fields.', 'Save a copy of last week’s report before changing that column.'],
      ['A location manager’s guide to direction requests', 'Explain what a request can reveal about store interest.', 'A request for directions is easy to count. A visit takes more evidence.'],
      ['How to audit a local reporting change', 'One store can reveal a mismatch before a wider rollout.', 'Which field would your regional teams question first?'],
    ],
  },
  3: {
    finding: 'A Search Console announcement describes API access to generative AI performance data and platform properties. Teams in the sample are checking which fields they can use in scheduled reports.',
    implication: 'An export can finish successfully while a missing dimension leaves a dashboard incomplete. Reporting teams need a field-by-field comparison before switching.',
    test: 'Run a small export for one property and date range. Compare supported metrics with the interface and log every field your current dashboard expects.',
    limit: 'The announcement establishes availability. It does not verify every property, dimension or dashboard configuration.',
    fields: 'Search Console API responses, property identifiers and daily export schemas',
    request: 'A migration checklist that flags unsupported dimensions before a scheduled export runs.',
    teamActions: ['Review the field map with data engineering.', 'Agree on a rollback threshold.'],
    team: 'Have data engineering and SEO agree on required fields. Run the new export alongside the existing one and set a rollback rule for unexpected gaps.',
    solo: 'Take one chart you send to a client. List its dimensions and check whether the new data can answer the same question before replacing it.',
    notes: [
      ['Property selection', 'A successful request can still refer to the wrong property.', 'Verify the property ID', 'Print the ID and reporting period beside a small sample of returned rows.'],
      ['Schema changes', 'A missing dimension can break a join or leave an existing chart empty.', 'Map required fields', 'Mark each field as available, unavailable or still to be verified.'],
      ['Different totals', 'A row total can change with the scope and aggregation level.', 'Reconcile the export', 'Compare the same property and dates at a level both reports support.'],
    ],
    pitches: [
      ['A migration checklist for Search Console reports', 'Test one property before updating scheduled exports.', 'Which chart would break if a dimension went missing?'],
      ['What the new API data can answer', 'Start with the questions your dashboard already receives.', 'Your export ran. Can it reproduce last week’s report?'],
      ['How to spot a property mismatch', 'A printed ID can explain an unexpected row count.', 'Two properties can have similar names and very different totals.'],
      ['When the API and interface disagree', 'Check scope, dates and aggregation before investigating traffic.', 'Put the date filters side by side before you compare clicks.'],
      ['Design a fallback for missing dimensions', 'Keep unavailable fields distinct from measured zeros.', 'A blank cell and a zero tell different stories.'],
    ],
  },
  4: {
    finding: 'Publishers reran the same prompts and saw different source pages across sessions and locations. They are asking whether a page keeps its place over repeated tests.',
    implication: 'A single citation can overstate durable visibility. Editors need to know how often a page returns before investing in an update.',
    test: 'Repeat a fixed set of prompts in a single location, then change only the location. Record every cited URL and count how often each returns.',
    limit: 'A short run cannot isolate a ranking change from normal variation between answers.',
    fields: 'Prompt text, session timestamps, locations and canonical source URLs',
    request: 'A repeat-citation rate broken down by location and prompt.',
    teamActions: ['Choose a shared set of prompts.', 'Compare source retention by market.'],
    team: 'Give regional teams a shared prompt list and a schedule. Compare repeat appearances within each market before combining results.',
    solo: 'Ask one question in three fresh sessions. Save the answer links and highlight the pages that appeared more than once.',
    notes: [
      ['One-off mentions', 'A screenshot captures one answer at one moment.', 'Repeat the prompt', 'Log every result, including answers that omit your page.'],
      ['Location effects', 'Testing in different markets can change the source pool.', 'Isolate the location', 'Hold the wording and session setup constant when comparing regions.'],
      ['Unstable totals', 'The same citation count can hide a complete turnover of pages.', 'Calculate repeat appearances', 'Show the share of runs that cite each URL alongside the number of unique URLs.'],
    ],
    pitches: [
      ['Will that citation still be there tomorrow?', 'Measure how often a source survives repeated prompts.', 'A page earned one citation. How often does it come back?'],
      ['Beyond the AI answer screenshot', 'Keep a history of the URLs behind each answer.', 'Try the same question in a fresh session before celebrating.'],
      ['How location changes a citation test', 'Run the same prompts in two markets.', 'Which sources disappear when only the location changes?'],
      ['Track the pages behind a steady citation count', 'Totals can hide a rotating set of sources.', 'Both answers cite three pages. They share no URLs.'],
      ['A simple citation stability worksheet', 'Record prompts, sessions and repeat appearances.', 'Start with one question your readers ask every week.'],
    ],
  },
  5: {
    finding: 'A retail team traced an unavailable recommendation to a variant ID mismatch. Another measured the delay between an inventory change and the shopping answer.',
    implication: 'A shopper can reach the right product page and still find the wrong size or color. A copy edit will leave a stale stock record untouched.',
    test: 'Choose a product with one available variant and one sold-out variant. Match the IDs across the catalog and feed, then repeat the query after the next stock update.',
    limit: 'The sample cannot establish a universal refresh time for shopping assistants.',
    fields: 'Variant IDs, feed timestamps, availability fields and product landing URLs',
    request: 'A feed check that catches mismatched variant IDs and outdated stock records.',
    teamActions: ['Reconcile catalog and feed IDs.', 'Set a stock freshness alert with merchandising.'],
    team: 'Align the catalog and merchandising teams on a shared variant ID. Agree when a stale record should trigger an inventory review.',
    solo: 'Follow a shopping answer through to the selected variant. Compare the size, color and stock status with the feed row you expected.',
    notes: [
      ['Variant mismatch', 'A parent product ID can point to a different size or color.', 'Match the variant IDs', 'Follow one specific SKU from inventory to the landing page.'],
      ['Stock delay', 'The assistant and the store may be showing different inventory snapshots.', 'Time a stock update', 'Save the update, feed and answer timestamps in one time zone.'],
      ['Uncontrolled edits', 'Changing stock fields and descriptions together makes the result hard to interpret.', 'Test one field', 'Keep the product copy fixed while checking identity and availability.'],
    ],
    pitches: [
      ['Why a sold-out size still appears in shopping answers', 'Trace one variant through the product feed.', 'The shoe is available. The size in the answer sold out yesterday.'],
      ['Check your product IDs before rewriting copy', 'A parent SKU can hide a variant mismatch.', 'Do the feed and the product page mean the same item?'],
      ['How fresh is your shopping feed?', 'Compare three timestamps from a single stock change.', 'Start the clock when the last unit sells.'],
      ['A two-variant test for retail search', 'Pair an available option with a sold-out control.', 'Choose two colors with opposite stock states.'],
      ['Follow a shopping answer to checkout', 'Check the option a customer actually lands on.', 'The right product page can still open on the wrong variant.'],
    ],
  },
  6: {
    finding: 'Publishers compared crawler logs with written access policies and found older exceptions. Others described testing a few URLs and separating logging changes from access changes.',
    implication: 'A mismatch between policy and delivered responses can expose licensed pages or prevent discovery of public work.',
    test: 'Choose public and restricted sample URLs. Compare the expected response under the current policy with recorded responses before proposing any rule change.',
    limit: 'A crawler request alone does not establish whether a publisher will receive a citation or a referral.',
    fields: 'Crawler logs, URL paths, response codes, access rules and deployment dates',
    request: 'A policy comparison that flags exceptions on a small set of representative URLs.',
    teamActions: ['Review exceptions with licensing.', 'Schedule a joint policy check with engineering.'],
    team: 'Ask editorial, licensing and engineering leads to agree on expected access by content type. Give each exception an owner and a review date.',
    solo: 'Pick one public article and one restricted page. Write down the intended access for each and check it against the logs with the site owner.',
    notes: [
      ['Old exceptions', 'A historic rule can remain active after the written policy changes.', 'Inventory exceptions', 'Compare each exception with the current owner and rationale.'],
      ['Broad rollouts', 'A sitewide change can affect several types of content at once.', 'Choose test URLs', 'Include at least one representative URL for every distinct access policy.'],
      ['Attribution gaps', 'A logging change can look like a change in crawler activity.', 'Separate deployments', 'Mark measurement changes and policy changes on different dates in the review.'],
    ],
    pitches: [
      ['Does your crawler policy match your logs?', 'Check expected and observed responses for the same URLs.', 'When did anyone last review the oldest exception?'],
      ['A small URL sample for a policy review', 'Include both public articles and restricted pages.', 'A homepage check tells you little about a licensed archive.'],
      ['What a crawler visit can tell an editor', 'Separate access records from downstream citations.', 'A request appears in the logs. Did anyone see a link?'],
      ['Why logging changes deserve their own release', 'Keep measurement changes easy to trace.', 'Traffic jumped the day the log format changed.'],
      ['Give every crawler exception an owner', 'Build a review date into your access inventory.', 'Who can explain why that path is still on the list?'],
    ],
  },
  9: {
    finding: 'A publisher saw more video links in an early set of how-to answers, then fewer on a rerun. A second comparison pointed to the mix of queries as a possible explanation.',
    implication: 'A temporary change in results could steer an editorial team toward a costly production plan that serves only a narrow set of searches.',
    test: 'Repeat a fixed list of how-to and comparison queries. Count answers with video in each group, then compare the same groups a week later.',
    limit: 'The short observation period cannot establish a sustained preference for video or a winning duration.',
    fields: 'Query intent, answer format, linked video URLs, duration and observation dates',
    request: 'A repeatable way to compare video appearances by query type.',
    teamActions: ['Agree on a minimum test period.', 'Review repeat appearances with the video desk.'],
    team: 'Agree on a repeatability threshold with the video desk before assigning new shoots. Use existing footage for the initial comparison.',
    solo: 'Choose one tutorial that already has text and video versions. Record which format appears for a small set of related questions.',
    notes: [
      ['Short-lived spike', 'A single week can make a temporary rise look permanent.', 'Repeat the baseline', 'Recheck the original queries before changing the production calendar.'],
      ['Format costs', 'A new shoot takes more time than a small test with existing material.', 'Use an existing clip', 'Pair a short demonstration with its written instructions.'],
      ['Query mix', 'A list dominated by how-to searches can favor demonstrations.', 'Separate search intents', 'Compare tutorials and buying guides in separate rows.'],
    ],
    pitches: [
      ['Will video links keep showing up in AI answers?', 'Rerun the original queries before planning a series.', 'Last week the answers were full of clips. What changed?'],
      ['Try this test before booking a shoot', 'Use a tutorial you already have in two formats.', 'Look through your archive before you open a creative brief.'],
      ['How query mix changes a video benchmark', 'Compare how-to searches and buying questions separately.', 'Would the result hold if half the queries asked for comparisons?'],
      ['When a video spike fades', 'Check whether the same URLs return over time.', 'The rerun is the interesting part of this chart.'],
      ['A small experiment for the video desk', 'Track the links behind repeated answers.', 'Can one existing clip answer three related questions?'],
    ],
  },
  10: {
    finding: 'A publisher reported substantial AI impressions and zero clicks for four tool roundups. In the sample discussion, analysts broke results down by page and format to check how typical that pattern was.',
    implication: 'A site average can hide a small set of pages that receive most of the exposure. Editors need to see which article types still attract visits.',
    test: 'Group landing pages by purpose. Compare impressions, clicks and click-through rate for roundups and tutorials over the same period, then remove the largest page and rerun the comparison.',
    limit: 'A single publisher’s example cannot establish how often this happens across other sites.',
    fields: 'Page URLs, page types, AI impressions, clicks and reporting windows',
    request: 'A page-level comparison that identifies which formats drive the overall click rate.',
    teamActions: ['Agree on a page taxonomy.', 'Send outliers to the relevant section editors.'],
    team: 'Ask analysts to publish page counts alongside each format’s totals. Give section editors a list of outliers to inspect before assigning rewrites.',
    solo: 'Compare a roundup and a tutorial with similar impression counts. Read the answer each page provides and identify what a reader would still need to click for.',
    notes: [
      ['Exposure without visits', 'A visible result can generate impressions without sending a reader to the page.', 'Show clicks beside impressions', 'Keep both figures visible when presenting a change in reach.'],
      ['Different page purposes', 'A reader looking for instructions may need a different next step from someone comparing products.', 'Label page formats', 'Sort URLs into comparable groups before calculating a rate.'],
      ['Outlier pages', 'One popular page can skew an entire section’s average.', 'Remove the largest page', 'Run the comparison again and note whether the conclusion changes.'],
    ],
    pitches: [
      ['What AI impressions can hide about clicks', 'Separate article formats before reading the site average.', 'Four pages attracted thousands of impressions. The publisher reported zero clicks.'],
      ['Do roundups and tutorials earn different visits?', 'Compare pages that serve similar reader needs.', 'Which page gives a reader a reason to continue?'],
      ['How one URL can change a traffic report', 'Remove the biggest page and recalculate the result.', 'Would your chart tell the same story without its busiest URL?'],
      ['A page-level check for AI search performance', 'Show impressions, clicks and article type together.', 'A useful first chart needs only three columns.'],
      ['Before you rewrite a high-impression page', 'Identify the next step readers still need.', 'Read the answer as if you had never seen your own site.'],
    ],
  },
  11: {
    finding: 'A practitioner questioned whether prompts that name a brand belong in the same visibility score as open questions. Sample teams separated direct mentions, competitor comparisons and category searches.',
    implication: 'Adding more brand names to the test can raise the headline score without changing how often a buyer discovers the brand independently.',
    test: 'Pair one open category question with a version that names your brand. Record whether the brand appears in each answer, then report the two rates separately.',
    limit: 'This comparison describes the prompts tested. It cannot estimate the share of all buyer questions that mention a brand.',
    fields: 'Prompt lists, brand mentions, named competitors, answer dates and prompt versions',
    request: 'Separate visibility scores for prompted mentions and unprompted discovery.',
    teamActions: ['Approve a stable discovery benchmark.', 'Schedule a quarterly prompt review.'],
    team: 'Ask brand and search teams to agree on which questions measure discovery. Version the list and note every change before comparing results across quarters.',
    solo: 'Copy one branded question, remove the name and rerun it in a fresh session. Look at the alternatives the answer introduces.',
    notes: [
      ['Prompt bias', 'Naming a brand gives it an advantage in a mention count.', 'Tag branded prompts', 'Keep questions that supply the brand name in a separate group.'],
      ['Competitor comparisons', 'A named shortlist limits the set of brands an answer is likely to discuss.', 'Separate shortlists', 'Report direct comparisons apart from open category searches.'],
      ['Changing benchmarks', 'Editing the prompt list can move the score even when answers stay consistent.', 'Freeze a reference set', 'Save each prompt version and compare a stable group over time.'],
    ],
    pitches: [
      ['Does your AI visibility score measure discovery?', 'Separate questions that already name your brand.', 'Remove the brand name. Does it still appear in the answer?'],
      ['A two-prompt check for brand bias', 'Compare a named question with an open one.', 'One extra word can change the result of a visibility test.'],
      ['Where competitor prompts belong in a benchmark', 'Give named shortlists a separate comparison group.', 'Who made the shortlist before the assistant answered?'],
      ['How to keep a weekly prompt test consistent', 'Track list changes alongside the results.', 'Your mention rate climbed. Did the questions change too?'],
      ['Give brand and search teams two useful scores', 'Report discovery and named comparisons separately.', 'A buyer asking about your brand already knows it exists.'],
    ],
  },
};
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

function demoDocuments(parent, theme, index) {
  // Exercise the normal report readers and exports without scheduling a model run.
  const { selectThemeEvidence, validateTrendReport, validateToolkit } = require('../shared/research-reports');
  const brief = BRIEFS[index];
  const evidenceIds = new Set(theme.evidenceIds);
  // Placeholder links group the fictional replies on the Opportunities screen. Only
  // the explicitly saved public examples can be followed from the documents.
  const evidence = parent.items.filter(post => evidenceIds.has(post.id)).map(post =>
    publicMarketPost(post.url) ? post : { ...post, url: '' });
  const assignments = evidence.map((post, i) => ({
    itemId: post.id, themeId: theme.id, status: 'accepted',
    painPoint: post.url ? '' : brief.notes[i % brief.notes.length][0],
  }));
  const selection = selectThemeEvidence({ theme, items: evidence, assignments });
  const context = { theme, editionId: 'semrush', metrics: selection.metrics };
  const parents = evidence.filter(post => post.type === 'post');
  const painPoints = brief.notes.map(([label, text]) => ({
    label, text, postCount: selection.signals.painPoints.find(row => row.label === label).count,
  }));
  const opportunities = brief.notes.map(([, , label, text]) => ({ label, text }));
  const caveats = ['Sample discussion and engagement figures for a Semrush editorial exercise. Only linked examples are public posts.', brief.limit];
  const originals = parents.filter(post => post.platform !== 'reddit' && !post.url);
  const strongest = selection.posts.filter(post => originals.some(original => original.id === post.id))
    .sort((a, b) => b.engagementScore - a.engagementScore)[0];
  const report = validateTrendReport({
    executiveSummary: brief.finding, trendSummary: brief.implication,
    quotes: originals.map(post => ({ evidenceId: post.id, text: post.text })),
    evidenceLinks: parents.map((post, i) => ({ evidenceId: post.id, description: publicMarketPost(post.url)?.title || painPoints[i].label })),
    painPoints, opportunities,
    technicalDetails: { tools: brief.fields, companies: 'Sample practitioner discussions with no verified company ranking.', developments: brief.test },
    topPerformingContent: {
      highestEngagementEvidenceId: strongest.id, highestEngagementNote: 'Illustrative engagement among the sample LinkedIn and X posts.',
      mostDiscussedTopic: selection.signals.painPoints[0].label,
      mostRequestedFeature: brief.request,
    },
    keyTakeaways: [brief.team, brief.solo, brief.pitches[0][1]], caveats,
  }, { ...context, selection });
  // The curated sample deliberately includes only three example threads. Production
  // quote/link volume targets don't apply to them.
  report.title = 'Sample report · ' + theme.name;
  report.warnings = report.warnings.filter(note => !note.startsWith('Only '));
  const { output: toolkit } = validateToolkit({
    trendName: theme.name, whatHappened: brief.finding,
    whyMatters: { intro: brief.implication, painPoints },
    howToTalk: { intro: 'Give Semrush readers a check they can reproduce. ' + brief.test, talkingPoints: opportunities },
    enterpriseAngle: { productId: '', capabilities: [], paragraph: brief.team + ' This sample has no approved enterprise product to recommend.' },
    selfServeAngle: { productId: '', keyTools: [], alsoFits: { text: '' }, paragraph: brief.solo + ' No self-serve product is registered in this sample.' },
    headlines: brief.pitches.map(([title]) => title), subheads: brief.pitches.map(([, subhead]) => subhead),
    hooks: brief.pitches.map(([, , hook]) => hook),
    ctas: { enterprise: brief.teamActions, plg: opportunities.map(row => row.label) }, caveats,
  }, { ...context, theme: report.theme });
  toolkit.title = 'Sample editorial toolkit · ' + theme.name;
  return { report, toolkit, evidence, aggregateMetrics: selection.metrics };
}

function demoAssets(at, research, channels) {
  const [latest, prior, , previous] = research;
  const themeOf = (entry, index) => entry.run.themes.find(row => row.id === `theme-market-demo-${index}`);
  const currentOf = index => themeOf(latest, index) ? latest : prior;
  const make = ({ key, index, title, deliverableId, channel, age, published, parent = currentOf(index) }) => {
    const theme = themeOf(parent, index);
    const runId = `content-demo-${key}`;
    const evidence = parent.items.filter(post => theme.evidenceIds.includes(post.id)).slice(0, 3);
    const summary = TOPICS[index][1];
    const source = { kind: 'report', id: runId, title: theme.name, text: summary, evidence };
    const output = { title, editionId: 'semrush', summary,
      sections: [
        { id: 'findings', heading: 'What the discussion shows', body: summary, evidenceIds: evidence.map(post => post.id) },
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
  const reports = Object.keys(BRIEFS).flatMap(index => {
    const parent = currentOf(index);
    const theme = themeOf(parent, index);
    const { report, toolkit, evidence, aggregateMetrics } = demoDocuments(parent, theme, index);
    const createdAt = at(0.25);
    const id = `content-demo-brief-${index}`;
    const run = { id, workspaceId: WORKSPACE, type: 'content', status: 'succeeded', title: report.title, createdAt, updatedAt: createdAt,
      costUsd: 0, receipts: [], researchRunId: parent.run.id, themeId: theme.id, jobs: [] };
    const source = { id, kind: 'report', title: theme.name, text: report.executiveSummary, evidence, aggregateMetrics };
    parent.run.reportRunIds.push({ themeId: theme.id, runId: id });
    return [report, toolkit].map(output => {
      const { title, deliverableId } = output;
      const asset = { id: `asset-demo-${output === report ? 'brief' : 'toolkit'}-${index}`, runId: id, workspaceId: WORKSPACE,
        kind: 'text', format: 'markdown', reviewStatus: 'draft', createdAt, title, deliverableId, channel: output === report ? 'Research' : 'Strategy' };
      run.jobs.push({ id: deliverableId, label: title, kind: 'text', status: 'succeeded', assetId: asset.id });
      return { run, source, asset, output, themeTitle: theme.name };
    });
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
      const [name, summary, taxonomyCategory, excerpts] = TOPICS[index];
      // The bulk of an active discussion is replies. Only the parent posts qualify as places to join.
      const postCount = index === 8 ? 7 : (runIndex ? 18 : 33) + (index * 7) % 19;
      const posts = Array.from({ length: postCount }, (_, i) => {
        const platform = PLATFORMS[(index + i) % PLATFORMS.length];
        const number = 10000 + runIndex * 1000 + index * 70 + i;
        const parent = i < excerpts.length;
        const author = AUTHORS[(index + i * 3) % AUTHORS.length];
        const hours = age + 0.8 + (i % excerpts.length) * 2 + (parent ? index * 1.6 : (i % 17));
        const likes = 6 + (index * 17 + i * 3) % 120;
        const metrics = platform === 'reddit' ? { upvotes: likes, upvoteRatio: 0.8 + i % 10 / 100 }
          : { likes, ...(parent && { views: 800 + likes * 24, shares: 2 + index, ...(platform === 'x' && { quotes: 1 + i, bookmarks: 4 + index }) }) };
        return { id: `market-demo-post-${number}`, externalId: String(number), runId, platform, type: parent ? 'post' : 'comment',
          author: platform === 'x' ? author.toLowerCase().replace(' ', '_') : author, authorName: author,
          text: parent ? excerpts[i] : `${excerpts[i % excerpts.length]} ${DETAILS[i % DETAILS.length]}`,
          url: link(platform, parent ? number : number - i + (i % excerpts.length)), ...(parent ? {} : { urlBasis: 'parent-post' }),
          publishedAt: at(hours), metrics: { ...metrics, comments: parent ? 5 + (index * 11 + i * 7) % 33 : 0 } };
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
      const brief = BRIEFS[index];
      const examples = posts.filter(post => publicMarketPost(post.url)).map(({ author, platform, publishedAt, url }) => ({ author, platform, publishedAt, url }));
      const description = brief && disposition === 'surface'
        ? [summary, 'Observation: ' + brief.finding + (examples.length ? ' [c1]' : ''), 'Inference: ' + brief.implication,
          'Proposal: ' + brief.test, 'Limits: ' + brief.limit].join('\n\n') : summary;
      return { id: themeId(index), name, description, taxonomyCategory, evidenceIds, evidenceCount: evidenceIds.length,
        matchingKeywords: [name], platforms: PLATFORMS, disposition,
        ...(examples.length ? { sourceGroups: { c1: examples } } : {}),
        editorialJudgement: { change: summary + (examples.length ? ' [c1]' : ''), ...(!runIndex && LATEST_REASONS[index] ? { reason: LATEST_REASONS[index] } : {}) }, ...(index === 0 && !runIndex ? {
          editorial: { kind: 'development', newInformation: 'The latest examples trace an assistant click from the original link to the source field in analytics.' },
        } : {}), ...(index === 2 && !runIndex ? { breakingNews: { key: 'market-demo-headline',
          headline: 'Local search reporting changes reach pilot accounts', development: summary, eventAt: at(5),
          detectedAt: at(age), evidenceIds: evidenceIds.slice(0, 3) } } : {}) };
    });
    const approved = themes.filter(theme => theme.disposition === 'surface');
    const watched = themes.length - approved.length;
    const platformCounts = Object.fromEntries(PLATFORMS.map(platform => [platform, items.filter(row => row.platform === platform).length]));
    const window = { startDate: at(age + 24).slice(0, 10), endDate: at(age).slice(0, 10), startAt: at(age + 24), endAt: at(age) };
    return { items, run: { id: runId, workspaceId: WORKSPACE, programId: PROGRAM, type: 'research', title,
      status: 'succeeded', stage: 'discovery-complete',
      createdAt: at(age), updatedAt: at(age), createdBy: ACTOR, editorialFlow: true, window, analysisWindow: window,
      costUsd: 0, reservedUsd: 0, receipts: [], counts: { retained: items.length }, coverage: { platformCounts },
      themes: approved, discoveredThemes: themes.map(theme => theme.disposition === 'review' ? { ...theme, disposition: 'watch' } : theme), reportRunIds: [], decisions: Object.fromEntries(approved.map(theme => [theme.id, 'approved'])),
      decisionsBy: Object.fromEntries(approved.map(theme => [theme.id, { ...ACTOR, automatic: true, at: at(age) }])),
      editorialOutcome: { surfaced: approved.length, watched, incomplete: false },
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
