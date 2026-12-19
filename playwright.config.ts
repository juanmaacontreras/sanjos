import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  timeout: 120_000,
  use: {
    ...devices['Pixel 7'],
    baseURL: process.env.BASE_URL ?? 'https://juanmaacontreras.github.io/sanjos/',
    colorScheme: 'dark',
  },
  reporter: 'list',
})
