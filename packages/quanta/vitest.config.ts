import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const QUANTA_ICONS_SHIM = fileURLToPath(
  new URL('../../src/lib/quanta-icons.ts', import.meta.url),
)

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@higgsfield-ai\/icons(\/.*)?$/,
        replacement: QUANTA_ICONS_SHIM,
      },
    ],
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
          alias: [
            {
              find: /^@higgsfield-ai\\/icons(\\/.*)?$/,
              replacement: QUANTA_ICONS_SHIM,
            },
            {
              find: 'use-sync-external-store/shim/with-selector',
              replacement: 'use-sync-external-store/shim/with-selector.js',
            },
            {
              find: 'use-sync-external-store/shim',
              replacement: 'use-sync-external-store/shim/index.js',
            },
            {
              find: 'use-sync-external-store/with-selector',
              replacement: 'use-sync-external-store/with-selector.js',
            },
          ],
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
