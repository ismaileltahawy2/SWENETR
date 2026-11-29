import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const pathSeparator = String.fromCharCode(92)
const QUANTA_ICONS_IMPORT = new RegExp(
  "^@higgsfield-ai" + pathSeparator + "/icons(" + pathSeparator + "/.*)?$",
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
            '@higgsfield-ai/icons/IconMagnifyingGlass2Outlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconMagnifyingGlassOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconFolder1Outlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconCheckmark2MediumOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconPlusMediumOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconPinFilledThin': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconExclamationTriangleOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconCrossMediumOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconCircleXOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconCircleOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconCircleInfoOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconCircleCheckOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconChevronRightMediumOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconChevronLeftMediumOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconChevronGrabberVerticalOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconChevronDownMediumOutlined': QUANTA_ICONS_SHIM,
            '@higgsfield-ai/icons/IconChevronBottomOutlined': QUANTA_ICONS_SHIM,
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
