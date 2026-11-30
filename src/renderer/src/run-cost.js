const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const amount = (value) => Number.isFinite(value) && value >= 0 ? value : null;
const money = (value) => usd.format(value);

export function researchRunCost(run = {}) {
  const collectionUsd = amount(run.collectionReceipt?.costUsd) ?? (run.collectionSource === 'saved-datasets' ? 0 : null);
  const aiUsd = amount(run.costUsd);
  const aiHold = Number.isFinite(run.reservedUsd) && aiUsd !== null ? Math.max(0, run.reservedUsd - aiUsd) : 0;
  const aiIncomplete = Boolean(run.aiCostIncomplete ?? (run.ai?.route === 'codex' || run.receipts?.some((row) => row.costUsd == null)));
  const totalUsd = collectionUsd === null || aiUsd === null || aiIncomplete || aiHold > 0.005 ? null : collectionUsd + aiUsd;
  return [
    ['Collection', collectionUsd === null ? 'Cost unavailable' : run.collectionSource === 'saved-datasets' ? 'Saved collections · $0.00' : money(collectionUsd)],
    ['AI', aiUsd === null || (aiIncomplete && !aiUsd) ? 'Cost unavailable' : `${money(aiUsd)}${aiIncomplete ? ' recorded · partial' : ' recorded'}`],
    ...(aiHold > 0.005 ? [['AI budget on hold', money(aiHold)]] : []),
    ...(totalUsd === null ? [] : [['Recorded total', money(totalUsd)]]),
  ];
}
