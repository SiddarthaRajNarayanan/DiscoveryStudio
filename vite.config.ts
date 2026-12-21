import { defineConfig } from 'vite'
import { uipathCodedApps } from '@uipath/coded-apps-dev/vite'

export default defineConfig({
  base: './',
  plugins: [uipathCodedApps()],
  optimizeDeps: { include: ['@uipath/uipath-typescript'] },
})
