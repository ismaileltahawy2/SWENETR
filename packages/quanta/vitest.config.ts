import { defineConfig } from 'vitest/config'

const optionalIconsPrefix = '\0swenetr-optional-hf-icon:'

/**
 * Quanta's icon package is an optional platform dependency. CI can run without
 * the private icon package, so substitute a small SVG glyph only when Vite
 * cannot resolve the real package. Installed production icons always win.
 */
const optionalHiggsfieldIconFallback = {
  name: 'swenetr-optional-higgsfield-icon-test-fallback',
  enforce: 'pre' as const,
  async resolveId(this: { resolve(source: string, importer?: string, options?: { skipSelf?: boolean }): Promise<{ id: string } | null> }, source: string, importer?: string) {
    if (!source.startsWith('@higgsfield-ai/icons/')) return null

    const installed = await this.resolve(source, importer, { skipSelf: true })
    // Vite may return the original bare specifier when no resolver owns it.
    // Treat only a rewritten/absolute resolved id as a real installed module.
    if (installed && installed.id !== source && !installed.external) return installed

    const exportName = source.slice('@higgsfield-ai/icons/'.length)
    if (!/^Icon[A-Za-z0-9]+$/.test(exportName)) return null
    return optionalIconsPrefix + exportName
  },
  load(id: string) {
    if (!id.startsWith(optionalIconsPrefix)) return null
    const exportName = id.slice(optionalIconsPrefix.length)
    return `
      import * as React from 'react'
      export const ${exportName} = (props) => React.createElement(
        'svg',
        { viewBox: '0 0 24 24', 'data-hf-icon-stub': '${exportName}', ...props },
        React.createElement('path', {
          d: 'M5 12h14',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
        }),
      )
    `
  },
}

export default defineConfig({
  plugins: [optionalHiggsfieldIconFallback],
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
