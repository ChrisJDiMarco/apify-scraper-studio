// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChannelSettings } from '../src/renderer/src/channel-settings.jsx';
import { ViewerContext } from '../src/renderer/src/viewer.js';
import FIELDS from '../src/shared/channel-knowledge.json';

afterEach(cleanup);
const prompt = (id, name, version, extra = {}) => ({ prompt: { id, name, blocks: [{ id: 'instruction', label: 'Instruction', editable: true }, { id: 'schema', label: 'Output', editable: false }] }, blocks: { instruction: `Write the ${name}.` }, version, history: [{ version, by: { name: 'Riley' }, at: '2026-11-01T10:00:00Z', note: 'Shorter' }, { version: version - 1, by: { name: 'Chris' }, at: '2026-10-20T10:00:00Z' }], lockedForYou: false, ...extra });
function settings(channelId = 'blog') {
  return { channelId, channelName: channelId === 'blog' ? 'Semrush Blog' : 'Semrush Social Team', fields: FIELDS.fields, knowledge: { voice: channelId === 'blog' ? 'Plain.' : '', audience: '' }, updatedAt: '', updatedBy: null,
    prompts: channelId === 'blog' ? [prompt('assets.blogshort', 'Blog short', 3), prompt('assets.bloglong', 'Blog long', 2, { lockedForYou: true })] : [prompt('assets.social', 'Social posts', 2)] };
}
const api = () => ({
  readChannelSettings: vi.fn(async ({ channelId }) => settings(channelId)),
  saveChannelKnowledge: vi.fn(async ({ channelId, knowledge }) => ({ channelId, knowledge })),
  saveChannelInstructions: vi.fn(async () => ({ version: 4 })),
  revertChannelInstructions: vi.fn(async () => ({ version: 4 })),
});
const show = (ui) => render(<ViewerContext.Provider value={{ id: 'm-alex', role: 'channel', base: 'channel', preview: false, allowed: null }}>{ui}</ViewerContext.Provider>);

describe('a channel’s settings', () => {
  it('adds a trend in one click or drop and gives an owner an editable custom section', async () => {
    const trends = [{ id: 'new', title: 'AI citation tracking', summary: 'Recent summary' }, { id: 'old', title: 'Earlier reporting', summary: 'Historical summary' }];
    const calls = { ...api(), creatorPage: vi.fn(async ({ action, query, draft, trendId }) => {
      if (action === 'trends') return { trends: trends.filter(({ title }) => title.toLowerCase().includes(query.toLowerCase())), hasMore: false };
      if (action === 'brief') return { brief: {
        ...trends.find(({ id }) => id === trendId),
        body: trendId === 'new' ? 'Report details for readers' : 'Historical report details',
        context: 'What creators should understand',
        links: [{ label: 'Original post on X', url: 'https://x.com/example/status/2' }],
      } };
      return { rev: action === 'save' ? 1 : 0, published: null, draft: draft || {
        title: 'Blog briefing', intro: '', access: 'anyone', sections: [{ kind: 'brief', title: 'Briefs' }], items: [],
      } };
    }) };
    render(<ViewerContext.Provider value={{ role: 'channel', base: 'channel', creatorPageChannel: 'blog' }}>
      <ChannelSettings api={calls} channelId="blog" />
    </ViewerContext.Provider>);
    fireEvent.click(screen.getByRole('tab', { name: 'Published page' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add AI citation tracking to draft' }));
    const briefs = screen.getByRole('region', { name: 'Briefs' });
    expect(await within(briefs).findByRole('textbox', { name: 'Summary' })).toHaveValue('Report details for readers');
    expect(within(briefs).getByRole('textbox', { name: 'Why it matters' })).toHaveValue('What creators should understand');
    expect(within(briefs).getByRole('textbox', { name: 'URL' })).toHaveValue('https://x.com/example/status/2');
    expect(screen.getByRole('button', { name: 'AI citation tracking, added to draft' })).toBeDisabled();
    expect(calls.creatorPage.mock.calls.some(([input]) => input.action === 'publish')).toBe(false);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search trends' }), { target: { value: 'Earlier' } });
    const earlier = await screen.findByRole('button', { name: 'Add Earlier reporting to draft' });
    const data = new Map();
    const dataTransfer = { setData: (type, value) => data.set(type, value), getData: (type) => data.get(type) };
    fireEvent.dragStart(earlier, { dataTransfer });
    fireEvent.drop(briefs, { dataTransfer });
    await waitFor(() => expect(within(briefs).getByRole('textbox', { name: 'Summary' })).toHaveValue('Historical report details'));
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Custom section title' }), { target: { value: 'Creator checklist' } });
    const section = screen.getByRole('region', { name: 'Creator checklist' });
    fireEvent.click(within(section).getByRole('button', { name: 'Add content' }));
    fireEvent.change(within(section).getByRole('textbox', { name: 'Text' }), { target: { value: 'Check credits before posting.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(calls.creatorPage).toHaveBeenCalledWith(expect.objectContaining({
      action: 'save', channelId: 'blog', draft: expect.objectContaining({
        sections: expect.arrayContaining([expect.objectContaining({ title: 'Creator checklist', kind: 'custom' })]),
        items: expect.arrayContaining([expect.objectContaining({ title: '', body: 'Check credits before posting.', kind: 'note' })]),
      }),
    })));
  });
  it('offers generic starters on Add channel and opens the format editor after saving', async () => {
    const calls = { ...api(), saveCustomChannel: vi.fn(async () => ({ channel: { id: 'c-podcast', name: 'Podcast', formats: [] } })), saveChannelAssetType: vi.fn() };
    render(<ChannelSettings api={calls} formats={[{ id: 'backlinko', label: 'Backlinko video script', channel: 'Backlinko' }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add channel' }));
    const form = screen.getByRole('form', { name: 'Add a channel' });
    expect(within(form).getAllByRole('checkbox').map(box => box.labels[0].textContent)).toEqual(['Article', 'Social caption', 'Newsletter', 'Script']);
    fireEvent.change(within(form).getByRole('textbox', { name: 'Channel name' }), { target: { value: 'Podcast' } });
    fireEvent.click(within(form).getByRole('checkbox', { name: 'Script' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Add channel' }));
    await waitFor(() => expect(calls.saveCustomChannel).toHaveBeenCalledWith({ name: 'Podcast', short: '', starterIds: ['script'] }));
    expect(await screen.findByRole('button', { name: 'Add format' })).toBeInTheDocument();
  });

  it('opens the requested tour tab for an owner and after an editor chooses a channel', async () => {
    const calls = api(); const request = { section: 'instructions' };
    const owner = show(<ChannelSettings api={calls} channelId="blog" tabRequest={request} />);
    expect(await screen.findByRole('textbox', { name: 'Blog short: Instruction' })).toBeInTheDocument();
    owner.unmount();
    render(<ChannelSettings api={calls} channels={[{ id: 'blog', name: 'Semrush Blog' }]} tabRequest={request} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Semrush Blog' }));
    expect(await screen.findByRole('textbox', { name: 'Blog short: Instruction' })).toBeInTheDocument();
  });

  it('shows the media inventory and lets a manager create a reusable written asset type', async () => {
    const saved = [];
    const calls = {
      ...api(),
      readChannelSettings: vi.fn(async () => ({
        ...settings('social'), assetTypes: saved,
        formats: [{ id: 'social', name: 'Social posts', kind: 'text', promptId: 'assets.social' }, { id: 'brand-image', name: 'Hero graphic', kind: 'image' }, { id: 'social-video', name: 'Short social video', kind: 'video' }],
      })),
      saveChannelAssetType: vi.fn(async (draft) => {
        const assetType = { ...draft, id: `format-${saved.length + 1}`, revision: 1 };
        saved.push(assetType);
        return { assetType };
      }),
    };
    render(<ChannelSettings api={calls} channels={[{ id: 'social', name: 'Semrush Social Team' }]} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Semrush Social Team' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Asset types' }));
    fireEvent.click(await screen.findByRole('button', { name: /Hero graphic/ }));
    expect(screen.getByText(/Image generation uses/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Short social video/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add format' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Written' }));
    expect(screen.getByRole('button', { name: 'Draft guidance' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Format name' }), { target: { value: 'Interview summary' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft guidance' }));
    expect(screen.getByRole('textbox', { name: /Writing instructions/ }).value).toContain('“Interview summary”');
    expect(screen.getByRole('textbox', { name: /Output sections/ })).toHaveValue('Opening\nKey points\nNext step');
    expect(within(screen.getByRole('combobox', { name: 'Starter' })).getByRole('option', { name: 'LinkedIn post' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Starter' }), { target: { value: 'Carousel brief' } });
    expect(screen.getByRole('textbox', { name: 'Format name' })).toHaveValue('Carousel brief');
    fireEvent.change(screen.getByRole('textbox', { name: /Output sections/ }), { target: { value: 'Hook\nSlides' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Writing instructions/ }), { target: { value: 'Open with the strongest evidence.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save format' }));
    await waitFor(() => expect(calls.saveChannelAssetType).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'social', name: 'Carousel brief', sections: ['Hook', 'Slides'] })));
    expect(await screen.findByRole('region', { name: 'Carousel brief' })).toHaveTextContent('Open with the strongest evidence.');
    fireEvent.click(screen.getByRole('button', { name: 'Add format' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Image' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Starter' }), { target: { value: 'Instagram feed post' } });
    expect(screen.getByRole('textbox', { name: 'Format name' })).toHaveValue('Instagram feed post');
    expect(screen.getByRole('combobox', { name: 'Image shape' })).toHaveValue('1024x1024');
    expect(screen.queryByRole('textbox', { name: 'Output sections' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Image shape' }), { target: { value: '1024x1536' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save format' }));
    await waitFor(() => expect(calls.saveChannelAssetType).toHaveBeenLastCalledWith(expect.objectContaining({ channelId: 'social', name: 'Instagram feed post', kind: 'image', size: '1024x1536' })));
    const format = await screen.findByRole('region', { name: 'Instagram feed post' });
    expect(format).toHaveTextContent('Portrait');
    expect(within(format).getByRole('button', { name: 'Choose image and save example' })).toBeInTheDocument();
  });
  it('lets a channel owner save examples on one format without changing the other formats', async () => {
    const formatExamples = {};
    const calls = {
      ...api(),
      readChannelSettings: vi.fn(async () => ({ ...settings('blog'), formatExamples: { ...formatExamples } })),
      saveChannelFormatExamples: vi.fn(async ({ formatId, examples, revision }) => (formatExamples[formatId] = { examples, revision: revision + 1 })),
    };
    show(<ChannelSettings api={calls} channelId="blog" />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Asset types' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add example' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Example 1 title' }), { target: { value: 'Product announcement' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Sample or notes' }), { target: { value: 'Lead with the change.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save examples' }));
    expect(await screen.findByText('Product announcement')).toBeInTheDocument();
    expect(calls.saveChannelFormatExamples).toHaveBeenCalledWith({ channelId: 'blog', formatId: 'assets.blogshort', revision: 0, examples: [{ title: 'Product announcement', sample: 'Lead with the change.', url: '' }] });
    fireEvent.click(screen.getByRole('button', { name: /Blog long/ }));
    expect(screen.queryByText('Product announcement')).not.toBeInTheDocument();
  });
  it('requires a description before choosing an image and keeps the saved example on the channel', async () => {
    const reference = { id: 'image-1', name: 'example.png', description: 'Bold headline, simple layout.' };
    const calls = { ...api(), addChannelReference: vi.fn(async () => ({ reference, dataUrl: 'data:image/png;base64,YQ==' })), saveChannelReference: vi.fn(async ({ description }) => ({ reference: { ...reference, description } })), removeChannelReference: vi.fn(async () => ({ removed: 'image-1' })) };
    show(<ChannelSettings api={calls} channelId="blog" />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Image examples' }));
    const choose = screen.getByRole('button', { name: 'Choose image and save example' });
    expect(choose).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Why this example works' }), { target: { value: reference.description } });
    fireEvent.click(choose);
    await waitFor(() => expect(calls.addChannelReference).toHaveBeenCalledWith({ channelId: 'blog', description: reference.description }));
    expect(await screen.findByRole('img', { name: 'Example: example.png' })).toHaveAttribute('src', 'data:image/png;base64,YQ==');
    const edit = screen.getByRole('textbox', { name: 'Description for example.png' });
    fireEvent.change(edit, { target: { value: 'Keep the spacious layout.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save description for example.png' }));
    await waitFor(() => expect(calls.saveChannelReference).toHaveBeenCalledWith({ channelId: 'blog', imageId: 'image-1', description: 'Keep the spacious layout.' }));
    expect(screen.getByRole('button', { name: 'Save description for example.png' })).toBeDisabled();
  });

  it('shows saved examples in previews without allowing uploads or edits', async () => {
    const calls = { ...api(), readChannelSettings: vi.fn(async () => ({ ...settings(), references: [{ id: 'image-1', name: 'saved.png', description: 'Use the simple spacing.' }] })), readChannelReference: vi.fn(async () => ({ dataUrl: 'data:image/png;base64,YQ==' })), addChannelReference: vi.fn() };
    render(<ViewerContext.Provider value={{ role: 'channel', preview: true }}><ChannelSettings api={calls} channelId="blog" /></ViewerContext.Provider>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Image examples' }));
    expect(await screen.findByRole('img', { name: 'Example: saved.png' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Description for saved.png' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Choose image and save example' })).toBeDisabled();
    expect(calls.addChannelReference).not.toHaveBeenCalled();
  });

  it('saves the channel knowledge for a channel owner’s own channel', async () => {
    const calls = api(); const onNotice = vi.fn();
    show(<ChannelSettings api={calls} channelId="blog" onNotice={onNotice} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'My channel' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Channel' })).not.toBeInTheDocument(); // their channel only
    // The save bar comes up once something changed, and goes once it's saved.
    const never = await screen.findByRole('textbox', { name: 'Never do' });
    expect(screen.queryByRole('button', { name: 'Save channel knowledge' })).not.toBeInTheDocument();
    fireEvent.change(never, { target: { value: 'No exclamation marks.' } });
    const bar = screen.getByRole('region', { name: 'Unsaved changes' });
    expect(within(bar).getByText('1 unsaved change')).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole('button', { name: 'Save channel knowledge' }));
    await waitFor(() => expect(calls.saveChannelKnowledge).toHaveBeenCalledWith({ channelId: 'blog', knowledge: expect.objectContaining({ voice: 'Plain.', donts: 'No exclamation marks.' }) }));
    expect(onNotice).toHaveBeenCalledWith(expect.stringContaining('Semrush Blog'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save channel knowledge' })).not.toBeInTheDocument());
  });

  it('edits and restores the asset instructions, and keeps a locked prompt read-only', async () => {
    // The blog writes with three prompts here: Blog short, Blog long (an admin locked it) and Newsletter.
    const calls = { ...api(), readChannelSettings: vi.fn(async ({ channelId }) => ({ ...settings(channelId), prompts: [...settings(channelId).prompts, prompt('assets.newsletter', 'Newsletter', 2)] })) };
    const onNotice = vi.fn();
    show(<ChannelSettings api={calls} channelId="blog" onNotice={onNotice} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Asset types' }));
    const short = await screen.findByRole('region', { name: 'Blog short' });
    expect(within(short).queryByRole('textbox', { name: 'Blog short: Output' })).not.toBeInTheDocument(); // only the editable parts
    // Locked: its text as text, with nothing to change or restore.
    fireEvent.click(screen.getByRole('button', { name: /^Blog long/ }));
    const locked = screen.getByRole('region', { name: 'Blog long' });
    expect(within(locked).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(locked).getByText('Write the Blog long.')).toBeInTheDocument();
    expect(within(locked).getByText(/Locked by an admin/)).toBeInTheDocument();
    expect(within(locked).queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument();
    // One save bar and one note for the history for every instruction on the tab, once something changed.
    expect(screen.queryByRole('button', { name: /^Save instruction/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Note for the history' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Blog short/ }));
    fireEvent.change(within(screen.getByRole('region', { name: 'Blog short' })).getByRole('textbox', { name: 'Blog short: Instruction' }), { target: { value: 'Write it in 300 words.' } });
    expect(within(screen.getByRole('region', { name: 'Unsaved changes' })).getByRole('button', { name: 'Save instruction' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /^Newsletter/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Newsletter: Instruction' }), { target: { value: 'Three stories, one line each.' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note for the history' }), { target: { value: 'Shorter posts' } });
    const bar = screen.getByRole('region', { name: 'Unsaved changes' });
    expect(within(bar).getByText('2 unsaved changes')).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole('button', { name: 'Save instructions' }));
    await waitFor(() => expect(calls.saveChannelInstructions).toHaveBeenCalledTimes(2));
    expect(calls.saveChannelInstructions).toHaveBeenNthCalledWith(1, { channelId: 'blog', promptId: 'assets.blogshort', blocks: { instruction: 'Write it in 300 words.' }, expectedVersion: 3, note: 'Shorter posts' });
    expect(calls.saveChannelInstructions).toHaveBeenNthCalledWith(2, { channelId: 'blog', promptId: 'assets.newsletter', blocks: { instruction: 'Three stories, one line each.' }, expectedVersion: 2, note: 'Shorter posts' });
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith('Saved 2 instructions. New assets use them.'));
    await waitFor(() => expect(calls.readChannelSettings).toHaveBeenCalledTimes(2)); // the saved versions are read again
    fireEvent.click(screen.getByRole('button', { name: /^Blog short/ }));
    const again = await screen.findByRole('region', { name: 'Blog short' });
    fireEvent.click(within(again).getByText('Earlier versions'));
    fireEvent.click(within(again).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(calls.revertChannelInstructions).toHaveBeenCalledWith({ channelId: 'blog', promptId: 'assets.blogshort', toVersion: 2, expectedVersion: 3 }));
  });

  it('lets an admin or editor pick any channel', async () => {
    const calls = api();
    show(<ChannelSettings api={calls} channels={[{ id: 'blog', name: 'Semrush Blog' }, { id: 'social', name: 'Semrush Social Team' }]} />);
    // Channels opens on every channel in one table: how much of each one's knowledge is filled in, at a glance.
    expect(await screen.findByRole('heading', { level: 1, name: 'Channels' })).toBeInTheDocument();
    const blogRow = (await screen.findByRole('rowheader', { name: 'Semrush Blog' })).closest('tr');
    await waitFor(() => expect(blogRow).toHaveTextContent(`1 of ${FIELDS.fields.length} filled in`));
    expect(blogRow).toHaveTextContent('2 asset types');
    const socialRow = screen.getByRole('rowheader', { name: 'Semrush Social Team' }).closest('tr');
    await waitFor(() => expect(socialRow).toHaveTextContent('None yet'));
    expect(screen.getByText('1 of 2 has no channel knowledge yet: their assets are written from the brand knowledge alone.')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Owner' })).not.toBeInTheDocument(); // this role can't read People
    expect(screen.queryByRole('status')).not.toBeInTheDocument(); // so nothing is said about owners
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Channel', 'Channel knowledge', 'Asset types', 'Last saved']);
    // The row opens that channel (there's no Open column); its picker moves to another, and Back returns to the table.
    fireEvent.click(within(blogRow).getByText('2 asset types'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Semrush Blog' })).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Channel settings' })).toHaveClass('people-tabs');
    fireEvent.change(screen.getByRole('combobox', { name: 'Channel' }), { target: { value: 'social' } });
    await waitFor(() => expect(calls.readChannelSettings).toHaveBeenLastCalledWith({ channelId: 'social' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Asset types' }));
    expect(await screen.findByRole('region', { name: 'Social posts' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All channels' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Channels' })).toBeInTheDocument();
  });

  it('names each channel’s owner for a role that can read People, and says which have none', async () => {
    const calls = { ...api(), getTeam: vi.fn(async () => ({ members: [{ id: 'm1', name: 'Alex', base: 'channel', channelId: 'blog' }, { id: 'm2', name: 'Gone', base: 'channel', channelId: 'social', disabled: true }, { id: 'm3', name: 'Riley', base: 'admin' }] })) };
    show(<ChannelSettings api={calls} channels={[{ id: 'blog', name: 'Semrush Blog' }, { id: 'social', name: 'Semrush Social Team' }]} />);
    const blogRow = (await screen.findByRole('rowheader', { name: 'Semrush Blog' })).closest('tr');
    await waitFor(() => expect(blogRow).toHaveTextContent('Alex'));
    expect(screen.getByRole('columnheader', { name: 'Owner' })).toBeInTheDocument();
    // The Owner cell: a disabled owner doesn't count.
    expect(within(screen.getByRole('rowheader', { name: 'Semrush Social Team' }).closest('tr')).getAllByRole('cell')[0]).toHaveTextContent(/^None$/);
    // One notice says what needs doing, with the way to do it.
    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('1 channel has no owner.');
    expect(within(notice).getByRole('link', { name: 'Assign owners' })).toHaveAttribute('href', '#/studio/people');
  });
});
