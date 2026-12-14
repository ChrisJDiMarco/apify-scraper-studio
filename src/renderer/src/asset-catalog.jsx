import React from 'react';
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, TrendingUp } from 'lucide-react';
import { AssetPreviewStatus, assetIcon } from './asset-preview-card.jsx';
import { number } from './ui.jsx';
import { studioRefDragProps } from './ask-slash.js';
import { ASSET_STATUSES } from './asset-editor.jsx';

export const catalogOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const defaultAssetSort = { field: 'made', direction: 'desc' };
const statusOrder = new Map(ASSET_STATUSES.map(([value], index) => [value, index]));
statusOrder.set('reference', ASSET_STATUSES.length);

export function compareAssets(a, b, { field, direction }) {
  const left = field === 'trend' ? a.trend?.title : a[field];
  const right = field === 'trend' ? b.trend?.title : b[field];
  const newest = () => String(b.item.createdAt || '').localeCompare(String(a.item.createdAt || ''));
  if (!left || !right) return Number(!left) - Number(!right) || newest();
  const compared = field === 'status' ? statusOrder.get(left) - statusOrder.get(right) : catalogOrder.compare(left, right);
  return compared * (direction === 'desc' ? -1 : 1) || newest() || catalogOrder.compare(a.item.key, b.item.key);
}

function SortHeading({ field, sort, onSort, children }) {
  const Icon = sort.field === field ? (sort.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowDownUp;
  return <button type="button" className="asset-sort-heading" onClick={() => onSort(field)}>{children}<Icon size={13} aria-hidden="true" /></button>;
}

export function AssetCatalogTable({ groups, label, sort, onSort, selected, onPreview, onTrend, onFolder }) {
  const order = sort.direction === 'asc' ? 'ascending' : 'descending';
  return <div className="asset-catalog-table-wrap" data-spot="assets.files">
    <table className="asset-catalog-table" aria-label={label}>
      <colgroup><col className="asset-title-column" /><col className="asset-format-column" /><col className="asset-status-column" /></colgroup>
      <thead><tr>
        <th scope="col" aria-sort={['title', 'trend'].includes(sort.field) ? order : undefined}><div className="asset-heading-buttons">
          <SortHeading field="title" sort={sort} onSort={onSort}>Asset</SortHeading>
          <SortHeading field="trend" sort={sort} onSort={onSort}>Trend</SortHeading>
        </div></th>
        <th scope="col" className="asset-catalog-format" aria-sort={['format', 'channel'].includes(sort.field) ? order : undefined}><div className="asset-heading-buttons">
          <SortHeading field="format" sort={sort} onSort={onSort}>Format</SortHeading>
          <SortHeading field="channel" sort={sort} onSort={onSort}>Channel</SortHeading>
        </div></th>
        <th scope="col" aria-sort={sort.field === 'status' ? order : undefined}><SortHeading field="status" sort={sort} onSort={onSort}>Status</SortHeading></th>
      </tr></thead>
      {groups.map(({ id, title, node, rows }) => <tbody key={id}>
        {title && <tr className="asset-catalog-group"><td colSpan={3}><div>
          <strong>{title} <small>{number(rows.length)}</small></strong>
          {node && <button type="button" className="simple-link" aria-label={`Open the ${title} folder`} data-spot="assets.folder" data-spot-item={title}
            {...studioRefDragProps({ kind: 'asset-folder', ref: title, id: node.id })} onClick={() => onFolder(node)}>Open folder<ArrowRight size={13} aria-hidden="true" /></button>}
        </div></td></tr>}
        {rows.map(row => {
          const { item, title, trend, format, channel, asset } = row;
          const Icon = assetIcon(item);
          return <tr key={item.key} className={`asset-catalog-row${selected === item.key ? ' is-selected' : ''}`} onClick={event => {
            if (!event.target.closest('button, a')) onPreview(item);
          }}>
            <th scope="row"><div className="asset-catalog-identity">
              <button type="button" className="asset-catalog-preview-button" aria-label={`Preview ${title}`} title={`Preview ${title}`}
                aria-pressed={selected === item.key} onClick={() => onPreview(item)}><Icon size={17} aria-hidden="true" /></button>
              <div className="asset-catalog-name">
                <button type="button" className="asset-catalog-title" data-spot="assets.result" data-spot-item={title} onClick={() => onPreview(item)}>{title}</button>
                {trend && <button type="button" className="asset-catalog-trend" onClick={() => onTrend(trend)}><TrendingUp size={12} aria-hidden="true" />{trend.title}</button>}
                <small className="asset-catalog-mobile-format">{[format, channel].filter(Boolean).join(' · ')}</small>
              </div>
            </div></th>
            <td className="asset-catalog-format"><strong>{format}</strong>{channel && <small>{channel}</small>}</td>
            <td><AssetPreviewStatus item={item} asset={asset} /></td>
          </tr>;
        })}
      </tbody>)}
    </table>
  </div>;
}
