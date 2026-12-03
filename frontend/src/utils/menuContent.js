// A deliberately small text format: **bold**, *italic*, and indented lists.
// Escape all user text before adding the only supported HTML tags.
const escapeText = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function inline(text) {
  return escapeText(text).replace(/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g,
    (_, bold, italic) => bold !== undefined ? `<strong>${bold}</strong>` : `<em>${italic}</em>`);
}
export function menuToHtml(text) {
  const lines = text.split(/\r?\n/);
  const root = [];
  const stack = [];
  for (const line of lines) {
    // Editing-only notes must never reach the preview or persisted HTML.
    if (line.trimStart().startsWith('//')) continue;
    // One \s, then trim: /\s+(.+)$/ backtracks on long runs of spaces (Sonar S8786).
    const match = /^( *)([-*]|\d+\.)\s(.+)$/.exec(line);
    if (!match) {
      stack.length = 0;
      if (line.trim()) root.push({ text: line, paragraph: true });
      continue;
    }
    const depth = Math.floor(match[1].length / 2);
    const tag = /\d/.test(match[2]) ? 'ol' : 'ul';
    while (stack.length && stack.at(-1).depth > depth) stack.pop();
    let level = stack.at(-1);
    if (!level || level.depth !== depth || level.node.tag !== tag) {
      if (level?.depth === depth) stack.pop();
      level = stack.at(-1);
      const parent = level?.node.items.at(-1)?.children ?? root;
      const node = { tag, items: [] };
      parent.push(node);
      stack.push({ depth, node });
    }
    // A rest made only of spaces keeps its last one, as the old regex did.
    stack.at(-1).node.items.push({ text: match[3].trimStart() || match[3].slice(-1), children: [] });
  }
  function render(nodes) {
    return nodes.map(node => node.paragraph ? `<p>${inline(node.text)}</p>` :
      `<${node.tag}>${node.items.map(item => `<li>${inline(item.text)}${render(item.children)}</li>`).join('')}</${node.tag}>`).join('');
  }
  return render(root);
}

// Convert the supported HTML subset back to the editor's text notation.
export function htmlToMenuText(content) {
  const doc = new DOMParser().parseFromString(content || '', 'text/html');
  const ignored = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template']);
  function inlineNode(node) {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || ignored.has(node.localName)) return '';
    const value = Array.from(node.childNodes, inlineNode).join('');
    if (['b','strong'].includes(node.localName)) return `**${value}**`;
    if (['i','em'].includes(node.localName)) return `*${value}*`;
    return node.localName === 'br' ? '\n' : value;
  }
  function blocks(node, depth = 0) {
    if (node.nodeType !== 1) return node.nodeType === 3 ? node.textContent.trim() : '';
    if (ignored.has(node.localName)) return '';
    if (['ul','ol'].includes(node.localName)) return Array.from(node.children).filter(n => n.localName === 'li').map((li, index) => {
      const children = Array.from(li.childNodes);
      const nested = children.filter(n => ['ul','ol'].includes(n.localName));
      const label = children.filter(n => !nested.includes(n)).map(inlineNode).join('').trim();
      return `${'  '.repeat(depth)}${node.localName === 'ol' ? `${index+1}.` : '-'} ${label}${nested.map(n => '\n'+blocks(n, depth+1)).join('')}`;
    }).join('\n');
    return inlineNode(node);
  }
  return Array.from(doc.body.childNodes, n => blocks(n)).filter(Boolean).join('\n\n');
}
