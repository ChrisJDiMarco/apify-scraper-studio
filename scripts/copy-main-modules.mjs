import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const copies = [
  // Every atomic save renames through durable-write (retried on Windows while a scanner holds the file); imports decode
  // text with text-decode (UTF-16 and Windows ANSI as well as UTF-8).
  ['src/shared/durable-write.js', 'out/shared/durable-write.js'],
  ['src/shared/text-decode.js', 'out/shared/text-decode.js'],
  ['src/main/image-provider.js', 'out/main/image-provider.js'],
  ['src/main/ai-limits.js', 'out/main/ai-limits.js'], // STUDIO_AI_CONCURRENCY and STUDIO_DAILY_AI_BUDGET_USD
  ['src/main/run-recovery.js', 'out/main/run-recovery.js'], // a lost scraper run is picked up, not paid for twice
  ['src/main/local-image-key.js', 'out/main/local-image-key.js'],
  ['src/main/google-delivery.js', 'out/main/google-delivery.js'],
  ['src/main/bridge-delivery.js', 'out/main/bridge-delivery.js'],
  ['src/main/ai-routes.js', 'out/main/ai-routes.js'],
  // AI connections and Model routing: registries, catalog, routing, connections and the runners (Settings → AI).
  ['src/shared/ai-providers.json', 'out/shared/ai-providers.json'],
  ['src/shared/ai-models.json', 'out/shared/ai-models.json'],
  ['src/shared/ai-tasks.json', 'out/shared/ai-tasks.json'],
  ['src/shared/structured-stream.js', 'out/shared/structured-stream.js'], // Ask AI's answer as it is written
  ['src/shared/json-reply.js', 'out/shared/json-reply.js'], // a model's JSON reply read leniently (the text runners)
  ['src/main/ai-diagnostics.js', 'out/main/ai-diagnostics.js'], // content-studio/diagnostics: answers that couldn't be read
  ['src/main/ai-http.js', 'out/main/ai-http.js'],
  ['src/main/ai-catalog.js', 'out/main/ai-catalog.js'],
  ['src/main/ai-routing.js', 'out/main/ai-routing.js'],
  ['src/main/ai-connections.js', 'out/main/ai-connections.js'],
  ['src/main/text-router.js', 'out/main/text-router.js'],
  ['src/main/cli-runners.js', 'out/main/cli-runners.js'],
  ['src/main/openrouter-runner.js', 'out/main/openrouter-runner.js'],
  ['src/main/openai-text-runner.js', 'out/main/openai-text-runner.js'],
  ['src/main/fal-provider.js', 'out/main/fal-provider.js'],
  ['src/main/media-router.js', 'out/main/media-router.js'],
  ['src/main/web-runtime.js', 'out/main/web-runtime.js'], // loaded only under STUDIO_RUNTIME=web
  ['src/main/help-images.js', 'out/main/help-images.js'],
  ['src/main/help-assistant.js', 'out/main/help-assistant.js'],
  ['src/main/ask-store.js', 'out/main/ask-store.js'], // Ask AI conversations and memory
  ['src/main/ask-channel.js', 'out/main/ask-channel.js'], // a channel owner's Ask AI, from their channel view only
  ['src/main/ask-followups.js', 'out/main/ask-followups.js'], // messages a run started from Ask AI posts there
  ['src/main/ask-progress.js', 'out/main/ask-progress.js'], // Ask AI's streamed answers and their steps
  ['src/main/ask-estimate.js', 'out/main/ask-estimate.js'], // the cost line under Ask AI's question box
  ['src/shared/help-spots.json', 'out/shared/help-spots.json'],
  ['src/shared/ask-actions.json', 'out/shared/ask-actions.json'], // Ask AI's buttons, shared with studio-actions.js
  ['docs/app-guide.md', 'out/main/app-guide.md'], // Ask AI answers from this guide
  ['src/shared/setup-bundle.js', 'out/shared/setup-bundle.js'],
  ['src/shared/anthropic-runner.js', 'out/shared/anthropic-runner.js'],
  ['src/shared/xlsx-writer.js', 'out/shared/xlsx-writer.js'],
  ['src/shared/publication-placement.mjs', 'out/shared/publication-placement.mjs'],
  ['src/main/asset-thumbnail.js', 'out/main/asset-thumbnail.js'],
  ['src/main/publication-results.js', 'out/main/publication-results.js'],
  ['src/main/content-workspace.js', 'out/main/content-workspace.js'],
  ['src/main/official-search-updates.js', 'out/main/official-search-updates.js'],
  ['src/main/creator-pages.js', 'out/main/creator-pages.js'],
  ['src/main/program-influencers.js', 'out/main/program-influencers.js'],
  ['src/shared/trend-opportunity.js', 'out/shared/trend-opportunity.js'],
  ['src/main/market-demo.js', 'out/main/market-demo.js'],
  ['src/main/audience-platforms.js', 'out/main/audience-platforms.js'],
  ['src/shared/voice-coverage.js', 'out/shared/voice-coverage.js'],
  ['src/shared/share-of-voice.js', 'out/shared/share-of-voice.js'],
  // One workspace or several (package.json studioWorkspace, STUDIO_WORKSPACE_MODE).
  ['src/main/workspace-policy.js', 'out/main/workspace-policy.js'],
  ['src/main/workspace-legacy.js', 'out/main/workspace-legacy.js'],
  // Prompt Library: saved versions, the API (previews, tests), the template engine, its registry, defaults and samples.
  ['src/main/prompt-store.js', 'out/main/prompt-store.js'],
  ['src/main/prompt-lab.js', 'out/main/prompt-lab.js'],
  ['src/main/prompt-cases.js', 'out/main/prompt-cases.js'],
  ['src/shared/prompt-template.js', 'out/shared/prompt-template.js'],
  ['src/shared/prompt-registry.json', 'out/shared/prompt-registry.json'],
  ['src/shared/prompt-defaults.json', 'out/shared/prompt-defaults.json'],
  ['src/shared/prompt-samples.json', 'out/shared/prompt-samples.json'],
  ['src/shared/data-prompts.js', 'out/shared/data-prompts.js'], // dataset reports, tags, threads and the asset pack
  ['src/main/markdown-html.js', 'out/main/markdown-html.js'], // reports edited in the studio
  // Roles and access: the policy (data + logic), the team store, the gate, the channel owner's view and analytics.
  ['src/shared/roles.json', 'out/shared/roles.json'],
  ['src/main/roles.js', 'out/main/roles.js'],
  ['src/main/program-scope.js', 'out/main/program-scope.js'],
  ['src/main/team-store.js', 'out/main/team-store.js'],
  ['src/main/email.js', 'out/main/email.js'], // invites and first-sign-in notices (browser studio; off unless EMAIL_PROVIDER)
  ['src/main/email-templates.js', 'out/main/email-templates.js'],
  ['src/main/run-alerts.js', 'out/main/run-alerts.js'],
  ['src/main/access.js', 'out/main/access.js'],
  ['src/main/access-log.js', 'out/main/access-log.js'], // People & access → Access log sentences
  ['src/main/trend-sources.js', 'out/main/trend-sources.js'],
  ['src/main/editorial-desk.js', 'out/main/editorial-desk.js'],
  ['src/main/briefing-cache.js', 'out/main/briefing-cache.js'],
  ['src/main/channel-view.js', 'out/main/channel-view.js'],
  ['src/main/channel-references.js', 'out/main/channel-references.js'],
  // The report editor and notes: shared documents (Yjs, from node_modules), versions, presence; notes and Inbox items.
  ['src/main/report-docs.js', 'out/main/report-docs.js'],
  ['src/main/report-notes.js', 'out/main/report-notes.js'],
  ['src/main/team-analytics.js', 'out/main/team-analytics.js'],
  ['src/shared/studio-api-channels.json', 'out/shared/studio-api-channels.json'],
  ['src/main/studio-owner-lock.js', 'out/main/studio-owner-lock.js'],
  ['src/main/studio-host.js', 'out/main/studio-host.js'],
  ['src/main/document-import.js', 'out/main/document-import.js'],
  ['src/main/monday-sync.js', 'out/main/monday-sync.js'],
  // Monday.com two-way sync: the engine, its store, the server-built cards and the shared catalog.
  ['src/main/monday-engine.js', 'out/main/monday-engine.js'],
  ['src/main/monday-store.js', 'out/main/monday-store.js'],
  ['src/main/monday-cards.js', 'out/main/monday-cards.js'],
  ['src/shared/monday.json', 'out/shared/monday.json'],
  // Google Drive folder sync: service-account sign-in and Drive REST, the sync engine and its store (Settings → Google Drive).
  ['src/main/drive-client.js', 'out/main/drive-client.js'],
  ['src/main/drive-sync.js', 'out/main/drive-sync.js'],
  // Workflows and playbooks: the engine, its store, the pure rules and the two catalogs.
  ['src/main/workflow-engine.js', 'out/main/workflow-engine.js'],
  ['src/main/workflow-store.js', 'out/main/workflow-store.js'],
  ['src/shared/workflow-core.js', 'out/shared/workflow-core.js'],
  ['src/shared/workflow-steps.json', 'out/shared/workflow-steps.json'],
  ['src/shared/playbooks.json', 'out/shared/playbooks.json'],
  ['src/main/workbooks.js', 'out/main/workbooks.js'],
  ['src/main/workbook-import.js', 'out/main/workbook-import.js'],
  ['src/shared/research-workbook.js', 'out/shared/research-workbook.js'],
  ['src/shared/content-studio.js', 'out/shared/content-studio.js'],
  ['src/shared/asset-draft.js', 'out/shared/asset-draft.js'],
  ['src/shared/image-format-sizes.json', 'out/shared/image-format-sizes.json'],
  ['src/shared/asset-kit.js', 'out/shared/asset-kit.js'],
  ['src/shared/kit-folders.json', 'out/shared/kit-folders.json'], // asset-kit.js reads its channel folders from it
  ['src/shared/custom-channels.js', 'out/shared/custom-channels.js'], // channels an admin added to a workspace
  ['src/shared/channel-knowledge.json', 'out/shared/channel-knowledge.json'], // content-workspace.js reads the channel knowledge fields
  ['src/shared/channel-starters.json', 'out/shared/channel-starters.json'],
  ['src/shared/brand-images.js', 'out/shared/brand-images.js'],
  ['src/shared/research-program.js', 'out/shared/research-program.js'],
  ['src/shared/research-source-target.mjs', 'out/shared/research-source-target.mjs'],
  ['src/shared/program-setup.js', 'out/shared/program-setup.js'], // guided setup's suggestions (index.js suggestProgramSetup)
  ['src/main/website-setup.js', 'out/main/website-setup.js'],
  ['src/shared/research-quick-scan.js', 'out/shared/research-quick-scan.js'], // quick scans sized from chat
  ['src/shared/research-scan-report.js', 'out/shared/research-scan-report.js'], // a quick scan's short trends report
  ['src/shared/quick-scan.json', 'out/shared/quick-scan.json'],
  ['src/shared/trend-history.js', 'out/shared/trend-history.js'], // trends linked across runs (Trend tracker)
  ['src/shared/research-schedule.js', 'out/shared/research-schedule.js'],
  ['src/shared/recurring-trends.js', 'out/shared/recurring-trends.js'],
  ['src/shared/news-identity.js', 'out/shared/news-identity.js'],
  ['src/shared/research-story-check.js', 'out/shared/research-story-check.js'],
  ['src/shared/research-collection.js', 'out/shared/research-collection.js'],
  ['src/shared/research-intel.js', 'out/shared/research-intel.js'],
  ['src/shared/research-prompts.js', 'out/shared/research-prompts.js'],
  ['src/shared/research-reports.js', 'out/shared/research-reports.js'],

  ['src/main/research-workspace.js', 'out/main/research-workspace.js'],
  ['src/shared/brand-context.js', 'out/shared/brand-context.js'],
  ['src/shared/research-data.js', 'out/shared/research-data.js'],
  ['src/shared/report-review.js', 'out/shared/report-review.js'],
  ['src/shared/claude-runner.js', 'out/shared/claude-runner.js'],
  ['src/shared/source-catalog.js', 'out/shared/source-catalog.js'],
  ['src/shared/source-catalog-data.json', 'out/shared/source-catalog-data.json'],
  ['src/shared/findings-chat.js', 'out/shared/findings-chat.js'],
  ['src/shared/apify-runner.js', 'out/shared/apify-runner.js'],
  ['src/shared/asset-workflow.json', 'out/shared/asset-workflow.json'],
  ['src/shared/codex-runner.js', 'out/shared/codex-runner.js'],
  ['src/shared/google-sheets.js', 'out/shared/google-sheets.js'],
  ['src/shared/intelligence.js', 'out/shared/intelligence.js'],
  ['src/shared/normalize.js', 'out/shared/normalize.js'],
  ['src/shared/recipe.js', 'out/shared/recipe.js'],
  ['src/shared/report-presets.json', 'out/shared/report-presets.json'],
  ['src/shared/validation.js', 'out/shared/validation.js'],
  ['src/shared/v5-core.js', 'out/shared/v5-core.js'],
  ['src/shared/workspace.js', 'out/shared/workspace.js'],
];

for (const [from, to] of copies) {
  mkdirSync(dirname(join(root, to)), { recursive: true });
  copyFileSync(join(root, from), join(root, to));
}
