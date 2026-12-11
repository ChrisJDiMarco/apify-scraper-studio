import React, { useState } from 'react';
import { isSemrushLinkedInPost, officialAccountFor, publicationAccountKey, publicationLink, publicationReportingDay } from '../../shared/publication-placement.mjs';

function localPublicationStamp(value) {
  if (!value?.includes('T')) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString();
}

function publishedAtFor(day, time, previous) {
  if (!day || !time) return day;
  const stamp = localPublicationStamp(previous);
  if (!Number.isFinite(Date.parse(day + 'T' + time))) return day;
  return day === stamp.slice(0, 10) && time === stamp.slice(11, 16)
    ? previous : new Date(day + 'T' + time).toISOString();
}

export function publicationFields(fields, details = {}) {
  const day = fields.get('publicationDay');
  const time = fields.get('publicationTime');
  const revision = details.metadataRevision || details.publicationRevision;
  return {
    ...(day ? { publishedAt: publishedAtFor(day, time, details.publishedAt) } : {}),
    ...(fields.get('account') ? { account: fields.get('account') } : {}),
    ...(fields.get('distribution') === 'paid' ? { distribution: 'paid' } : details.distribution ? { distribution: 'organic' } : {}),
    ...(revision ? { publicationRevision: revision } : {}),
  };
}

export function PublicationSetup({ link, details = {}, required = false, compact = false, linkedinRefreshAvailable, officialSocialAccounts = null }) {
  const knownAt = details.publishedAt || '';
  const localStamp = localPublicationStamp(knownAt);
  const today = localPublicationStamp(new Date().toISOString()).slice(0, 10);
  const [day, setDay] = useState(localStamp.slice(0, 10) || knownAt || (required && !details.id ? today : ''));
  const [time, setTime] = useState(localStamp.slice(11, 16));
  const [account, setAccount] = useState(details.account || '');
  const [sponsored, setSponsored] = useState(details.distribution === 'paid');
  const raw = link.trim();
  const destination = publicationLink(raw && (/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`));
  const linkedin = destination?.platform === 'linkedin';
  const semrush = publicationAccountKey(account, destination?.platform) === 'semrush';
  const officialProfiles = officialSocialAccounts?.[destination?.platform] || [];
  const confirmedAccount = officialAccountFor(account, destination?.platform, officialProfiles);
  const realLinkedInPost = officialSocialAccounts
    ? linkedin && !sponsored && Boolean(confirmedAccount) && /^\d{15,22}$/.test(destination.providerId)
    : isSemrushLinkedInPost({ ...destination, account, distribution: sponsored ? 'paid' : 'organic' });
  const reportingDay = publicationReportingDay(publishedAtFor(day, time, knownAt));
  const displayDay = reportingDay && new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(reportingDay));
  const field = compact ? 'studio-field' : undefined;
  const hint = compact ? 'studio-hint' : 'results-meta';
  const dateFields = <>
    <label className={field}><span>Publication date</span><input name="publicationDay" type="date" required={required} max={today}
      value={day} onChange={event => setDay(event.target.value)} /></label>
    <label className={field}><span>Local time <small>(optional)</small></span><input name="publicationTime" type="time"
      value={time} onChange={event => setTime(event.target.value)} /></label>
  </>;
  return <>
    {compact ? dateFields : <div className="results-form-grid">{dateFields}</div>}
    {time && displayDay && <p className={hint}>Reporting date · {displayDay} UTC on the Share of Conversation timeline.</p>}
    <label className={field}><span>Publishing account <small>(optional)</small></span><input name="account" type="text" maxLength={160}
      placeholder={linkedin ? 'e.g. Semrush' : 'Account or publication name'} value={account} onChange={event => setAccount(event.target.value)} /></label>
    {officialProfiles.length > 0 && <div className="results-actions">{officialProfiles.map(url =>
      <button key={url} className={compact ? 'studio-quiet small' : 'simple-quiet results-account-choice'} type="button" onClick={() => setAccount(url)}
        aria-pressed={confirmedAccount === url}>Use {url.split('/').at(-1)} account</button>)}</div>}
    {!officialSocialAccounts && linkedin && !semrush && <button className={compact ? 'studio-quiet small' : 'simple-quiet results-account-choice'} type="button" onClick={() => setAccount('Semrush')}>Use Semrush company account</button>}
    <label className={compact ? 'studio-check' : 'results-checkbox'}><input type="checkbox" name="distribution" value="paid" checked={sponsored}
      onChange={event => setSponsored(event.target.checked)} /><span>Sponsored publication</span></label>
    {linkedin && <div className={`publication-measurement-hint ${hint}`}>
      <p>{sponsored ? 'Sponsored posts can use manual measurements.' : !account.trim()
        ? 'Add the publishing account and time to use day-7 benchmarks.'
        : !time ? 'Add the publication time to use day-7 benchmarks.'
          : 'Day-7 benchmarks appear after 10 comparable organic posts from this account.'}</p>
      {realLinkedInPost && linkedinRefreshAvailable !== undefined && <p>{linkedinRefreshAvailable
        ? 'This post qualifies for public LinkedIn count refresh. Golden Thread verifies the author when it checks the post.'
        : 'Public LinkedIn refresh is unavailable in this workspace. You can record counts manually.'}</p>}
      {(confirmedAccount || (!officialSocialAccounts && semrush)) && !realLinkedInPost && !sponsored && linkedin && <p>Paste the direct LinkedIn post link to qualify for public-count refresh.</p>}
    </div>}
  </>;
}
