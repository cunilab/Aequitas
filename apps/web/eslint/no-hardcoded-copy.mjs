/** User-visible template literals and toast/confirm string arguments must go through t(). */

const TOAST_CALLEES = new Set(['toast', 'fakeSave', 'fakeAdminSave', 'setError', 'setNotice']);
const CONFIRM_PROPS = new Set(['title', 'description', 'confirmLabel', 'message', 'placeholder', 'aria-label', 'reason', 'value']);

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

function labelWord(text) {
  const value = text.replace(/\s+/g, ' ').trim();
  if (/^[A-Za-z][\w]*(\.[A-Za-z][\w]*)+$/.test(value)) return false;
  return looksLikeCopy(value) || /[a-zà-ÿ]{4,}/.test(value);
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

function isLabelProperty(node) {
  let current = node.parent;
  while (current && current.type === 'ConditionalExpression') current = current.parent;
  if (!current || current.type !== 'Property') return false;
  const name = current.key?.name ?? current.key?.value;
  return name === 'label';
}

function isToastOrConfirmArg(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (parent.type === 'CallExpression' && TOAST_CALLEES.has(calleeName(parent.callee))) return true;
  if (parent.type === 'Property' && parent.value === node && CONFIRM_PROPS.has(String(parent.key.name ?? parent.key.value ?? ''))) return true;
  if (parent.type === 'JSXExpressionContainer' || parent.type === 'ConditionalExpression') return isToastOrConfirmArg(parent);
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
      const label = isLabelProperty(node) && labelWord(text);
      if (!looksLikeCopy(text) && !label) return;
      const visible = node.type === 'TemplateLiteral' || isToastOrConfirmArg(node) || label;
      if (visible) {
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
