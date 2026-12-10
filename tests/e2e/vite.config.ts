import { fileURLToPath } from 'node:url'
import base from '../../vite.config.ts'
import type { ConfigEnv } from 'vite'

const packageFile = fileURLToPath(new URL('../../package.json', import.meta.url)).replaceAll('\\', '/')

export default async (config: ConfigEnv) => {
  const settings = await base(config)
  const revision = process.env.QA_BUILD_VERSION
  if (!revision) return { ...settings, envDir: false }
  return { ...settings, envDir: false, plugins: [...(settings.plugins ?? []), {
    name: 'qa-build-version',
    enforce: 'pre' as const,
    transform(source: string, id: string) {
      if (id !== packageFile) return
      return JSON.stringify({ ...JSON.parse(source), version: revision })
    },
  }] }
}
