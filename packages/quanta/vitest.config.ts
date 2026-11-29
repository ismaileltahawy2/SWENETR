import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const pathSeparator = String.fromCharCode(92)
const QUANTA_ICONS_IMPORT = new RegExp(`^@higgsfield-ai${pathSeparator}/icons(${pathSeparator}/.*)?import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

)

const QUANTA_ICONS_SHIM = fileURLToPath(
  new URL('../../src/lib/quanta-icons.ts', import.meta.url),
)

export default defineConfig({
  resolve: {
    alias: [{ find: QUANTA_ICONS_IMPORT, replacement: QUANTA_ICONS_SHIM }],
  },
  test: {
    projects: [
      {
        test: {
          name: 'codegen',
          environment: 'node',
          include: ['scripts/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'runtime',
          environment: 'happy-dom',
          include: ['src/runtime/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'components',
          environment: 'happy-dom',
          include: ['src/components/**/*.test.tsx'],
          setupFiles: ['./src/test/setup-components.ts'],
          alias: {
            'use-sync-external-store/shim/with-selector':
              'use-sync-external-store/shim/with-selector.js',
            'use-sync-external-store/shim': 'use-sync-external-store/shim/index.js',
            'use-sync-external-store/with-selector': 'use-sync-external-store/with-selector.js',
          },
          server: {
            deps: {
              inline: [/use-sync-external-store/, /@base-ui\/react/],
            },
          },
        },
      },
    ],
  },
})
