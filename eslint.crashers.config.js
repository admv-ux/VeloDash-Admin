import globals from 'globals';

/**
 * The one lint rule worth failing a deploy over.
 *
 * React unmounts the entire tree when a render throws, so a single name that
 * does not exist turns the whole admin into a blank white page. That is not
 * a style problem, it is an outage, and it shipped once: a storefront list
 * styled a tier badge with a constant defined in a different file, and the
 * dashboard went white the moment a concierge store was created.
 *
 * The repo has plenty of unused imports and they are not worth blocking a
 * deploy over, so this config carries nothing else.
 */
export default [
  { ignores: ['dist', 'node_modules'] },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'no-undef': 'error',
    },
  },
];
