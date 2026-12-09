import i18next from 'eslint-plugin-i18next';
import tseslint from 'typescript-eslint';

export default tseslint.config({
  files: ['src/app/**/*.{ts,tsx}', 'src/components/**/*.{ts,tsx}'],
  plugins: { i18next },
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
  rules: {
      'i18next/no-literal-string': ['error', {
        mode: 'jsx-text-only',
        'jsx-attributes': {
          exclude: [
            'className', 'style', 'styleName', 'href', 'src', 'id', 'htmlFor', 'data-testid', 'data-test',
            'role', 'type', 'variant', 'size', 'name', 'autoComplete', 'inputMode', 'rel', 'target',
            'method', 'action', 'd', 'viewBox', 'xmlns', 'stroke', 'fill', 'strokeWidth', 'strokeLinecap',
            'opacity', 'key', 'width', 'height', 'data-slot', 'as',
          ],
        },
        words: { exclude: ['[0-9!-/:-@[-`{-~]+', '[A-Z0-9_-]+', '[−—–‹›→←·•…]+'] },
        callees: { exclude: ['t', 'cn', 'require'] },
      }],
    },
});
