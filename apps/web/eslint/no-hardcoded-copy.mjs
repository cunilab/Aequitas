/** User-visible template literals and toast/confirm string arguments must go through t(). */

const TOAST_CALLEES = new Set(['toast', 'fakeSave', 'fakeAdminSave', 'setError']);
const CONFIRM_PROPS = new Set(['title', 'description', 'confirmLabel', 'message', 'placeholder', 'aria-label']);

function calleeName(node) {
  if (!node) return '';
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') return node.property.name;
  return '';
}

function insideT(node) {
  let current = node.parent;
  while (current) {
    if (current.type === 'CallExpression' && calleeName(current.callee) === 't') return true;
    current = current.parent;
  }
  return false;
}

function staticText(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral') return node.quasis.map((q) => q.value.cooked ?? '').join(' ');
  return '';
}

function looksLikeCopy(text) {
  const value = text.replace(/\s+/g, ' ').trim();
  if (!value || value.includes('<?xml') || value.includes('<TIN>')) return false;
  if (value.startsWith('/') || value.startsWith('http') || value.startsWith('ws')) return false;
  if (!/[A-Za-zÀ-ÿ]{3,}/.test(value)) return false;
  if (!/\s/.test(value)) return false;
  if (/^(rounded|flex|grid|text-|bg-|px-|py-|num |border|size-|font-)/.test(value)) return false;
  return true;
}

function isClassName(node) {
  let current = node.parent;
  while (current) {
    if (current.type === 'JSXAttribute' && current.name?.name === 'className') return true;
    if (current.type === 'CallExpression' && calleeName(current.callee) === 'cn') return true;
    if (current.type !== 'JSXExpressionContainer' && current.type !== 'TemplateLiteral' && current.type !== 'ConditionalExpression') break;
    current = current.parent;
  }
  return false;
}

function isToastOrConfirmArg(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (parent.type === 'CallExpression' && TOAST_CALLEES.has(calleeName(parent.callee))) return true;
  if (parent.type === 'Property' && parent.value === node && CONFIRM_PROPS.has(String(parent.key.name ?? parent.key.value ?? ''))) return true;
  if (parent.type === 'JSXExpressionContainer') return isToastOrConfirmArg(parent);
  if (parent.type === 'JSXAttribute' && CONFIRM_PROPS.has(parent.name?.name)) return true;
  return false;
}

const rule = {
  meta: {
    type: 'problem',
    docs: { description: 'User-visible template literals and toast or confirm strings must use t().' },
    schema: [],
    messages: { copy: 'Move this user-visible text into the message catalog: {{text}}' },
  },
  create(context) {
    function report(node) {
      if (insideT(node) || isClassName(node)) return;
      const text = staticText(node);
      if (!looksLikeCopy(text)) return;
      if (node.type === 'TemplateLiteral' || isToastOrConfirmArg(node)) {
        context.report({ node, messageId: 'copy', data: { text: text.replace(/\s+/g, ' ').trim().slice(0, 120) } });
      }
    }
    return {
      TemplateLiteral: report,
      Literal(node) {
        if (typeof node.value === 'string') report(node);
      },
    };
  },
};

export default rule;
