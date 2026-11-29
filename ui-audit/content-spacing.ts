import type { LayoutIssue } from './layout-integrity';

// Evaluated in the browser independently of component implementation.
export function inspectContentSpacing(): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const scope = document.querySelector('dialog[open]') ?? document.body;
  const visible = (el: Element) => el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && el.getBoundingClientRect().width > 1;
  const target = (el: Element) => el.tagName.toLowerCase() + '.' + [...el.classList].join('.');
  const deletionActions = scope.querySelector('.mgmt-account-delete .mgmt-actions');
  if (deletionActions) {
    const buttons = [...deletionActions.querySelectorAll('button')].filter(visible);
    if (buttons.length === 2) {
      const [a, b] = buttons.map(button => button.getBoundingClientRect());
      if (Math.abs(a.top - b.top) > 1 || Math.abs(a.height - b.height) > 1
        || Math.abs(a.width - b.width) > 1 || Math.abs(b.left - a.right - 12) > 1) {
        issues.push({ kind: 'deletion-confirmation-actions-layout', target: target(deletionActions) });
      }
    }
  }
  if (innerWidth < 768 || [...document.querySelectorAll('.mobile-navigation,.ceo-bottom-nav')].some(visible)) {
    const shortcut = scope.querySelector('.dashboard-open');
    const icon = shortcut?.querySelector('.dashboard-open-icon'), action = shortcut?.querySelector('.dashboard-open-action');
    if (icon && action && visible(icon) && visible(action)) {
      const a = icon.getBoundingClientRect(), b = action.getBoundingClientRect();
      if (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < Math.min(a.height, b.height) / 2) issues.push({ kind: 'wrapped-dashboard-shortcut', target: target(shortcut!) });
    }
    const voice = scope.querySelector('.ceo-dashboard-voice'), updates = scope.querySelector('.ceo-dashboard-updates');
    if (voice && updates && visible(voice) && visible(updates) && getComputedStyle(voice).position === 'absolute'
      && updates.getBoundingClientRect().top - voice.getBoundingClientRect().bottom < 16) issues.push({ kind: 'dashboard-shortcut-spacing', target: target(voice) });
    for (const group of scope.querySelectorAll('.dashboard-stats,.mgmt-stats,.admin-status-summary,.ts-counts,.ceo-status-grid')) {
      if (!visible(group)) continue;
      const box = group.getBoundingClientRect();
      const cells = [...group.children].filter(visible);
      const ordinaryCounts = cells.every(cell => /^(?:\d{1,3}|—)$/.test(cell.querySelector('strong')?.textContent?.trim() ?? ''));
      if (cells.length === 3 && ordinaryCounts && parseFloat(getComputedStyle(document.documentElement).fontSize) === 16) {
        const tops = cells.map(cell => cell.getBoundingClientRect().top);
        if (Math.max(...tops) - Math.min(...tops) > 1) issues.push({ kind: 'inconsistent-summary-row', target: target(group) });
      }
      for (const cell of cells) {
        const label = cell.querySelector('div > span,.ceo-status-name,.ts-status');
        if (!label || !visible(label)) continue;
        const badge = label.getBoundingClientRect();
        const range = document.createRange(); range.selectNodeContents(label);
        const lines = new Set([...range.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top)));
        if (lines.size > 1) issues.push({ kind: 'wrapped-summary-label', target: target(label), text: label.textContent?.trim() });
        const painted = getComputedStyle(group).backgroundColor !== 'rgba(0, 0, 0, 0)';
        if (painted && (box.bottom - badge.bottom < 8 || badge.top - box.top < 8)) {
          issues.push({ kind: 'summary-edge-spacing', target: target(group), detail: `bottom=${box.bottom - badge.bottom},top=${badge.top - box.top}` });
        }
        if (badge.left < box.left + 3 || badge.right > box.right - 3) issues.push({ kind: 'summary-inline-spacing', target: target(label) });
        const number = cell.querySelector('strong');
        if (!number || !visible(number)) continue;
        const cellBox = cell.getBoundingClientRect(), value = number.getBoundingClientRect();
        for (const other of cells) {
          if (cell === other) continue;
          const otherBox = other.getBoundingClientRect(), otherNumber = other.querySelector('strong');
          if (!otherNumber || !visible(otherNumber)) continue;
          const overlap = Math.min(cellBox.bottom, otherBox.bottom) - Math.max(cellBox.top, otherBox.top);
          if (overlap > Math.min(cellBox.height, otherBox.height) / 2 && Math.abs(value.top - otherNumber.getBoundingClientRect().top) > 1) {
            issues.push({ kind: 'misaligned-summary-values', target: target(group) });
          }
        }
      }
    }
    for (const email of scope.querySelectorAll('.account-email,.ceo-account-email')) {
      if (!visible(email)) continue;
      const card = email.closest('.account-heading,.ceo-account-identity')!;
      const box = email.getBoundingClientRect(), parent = card.getBoundingClientRect();
      const style = getComputedStyle(card);
      const expected = parent.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (box.width < expected - 2) issues.push({ kind: 'constrained-account-email', target: target(email) });
    }
  }
  const emailPattern = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+\.[a-z]{2,}/gi;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const candidates = new Set<Element>();
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if ((walker.currentNode.textContent ?? '').includes('@') && parent && visible(parent)) candidates.add(parent);
  }
  for (const parent of candidates) {
    const nodes: Text[] = [], children = document.createTreeWalker(parent, NodeFilter.SHOW_TEXT);
    while (children.nextNode()) nodes.push(children.currentNode as Text);
    const text = nodes.map(node => node.data).join('');
    for (const match of text.matchAll(emailPattern)) {
      const lines = new Map<number, string>();
      let offset = 0;
      for (const node of nodes) {
        for (let index = Math.max(0, match.index - offset); index < Math.min(node.length, match.index + match[0].length - offset); index++) {
          const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + 1);
          const rect = range.getBoundingClientRect(), top = Math.round(rect.top);
          lines.set(top, (lines.get(top) ?? '') + node.data[index]);
        }
        offset += node.length;
      }
      // A complete short domain suffix is a meaningful break; a stray letter is not.
      if (lines.size > 1 && [...lines.values()].some(line => line.length < 4 && !/^\.[a-z]{2,}$/i.test(line))) {
        issues.push({ kind: 'orphaned-email-fragment', target: target(parent), detail: [...lines.values()].map(line => line.length).join('/') });
      }
    }
  }
  return [...new Map(issues.map(issue => [JSON.stringify(issue), issue])).values()];
}
