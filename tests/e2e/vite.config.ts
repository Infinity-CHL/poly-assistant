import base from '../../vite.config.ts'
import type { ConfigEnv } from 'vite'

export default async (config: ConfigEnv) => ({
  ...(await base(config)),
  envDir: false,
})
