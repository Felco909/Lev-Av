import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';

const eslintConfig = defineConfig([
  ...nextVitals,
  {
    // React Compiler-oriented rules introduced with eslint-plugin-react-hooks v7
    // (eslint-config-next 16). Existing code predates them; they flag style/perf
    // patterns, not correctness bugs. Kept visible as warnings, to be fixed
    // gradually when touching the affected files.
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/refs': 'warn',
    },
  },
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    // Project-specific: runtime data, build variants, non-source folders.
    '.next_*/**',
    '.build/**',
    '.runtime/**',
    'storage/**',
    'logs/**',
    'LOCAL_DB_RUNTIME/**',
    'LAN_CLIENT_WORKSTATION/**',
  ]),
]);

export default eslintConfig;
