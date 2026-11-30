export function moveTab(event) {
  if (!['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]:not(:disabled)')];
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  const step = event.key === 'ArrowLeft' ? -1 : 1;
  const choice = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(index + step + tabs.length) % tabs.length];
  event.preventDefault();
  choice.focus();
  choice.click();
}
