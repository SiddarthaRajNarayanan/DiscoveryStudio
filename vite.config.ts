import { defineConfig } from 'vite'
import { uipathCodedApps } from '@uipath/coded-apps-dev/vite'

// `vite build` → production (ILTTrainings), `vite build --mode staging` → staging (ps_india / ProfServ).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [uipathCodedApps({ configPath: mode === 'staging' ? 'uipath.staging.json' : 'uipath.json' })],
  optimizeDeps: { include: ['@uipath/uipath-typescript'] },
  build: { outDir: mode === 'staging' ? 'dist-staging' : 'dist' },
}))
