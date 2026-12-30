import type { Preview } from '@storybook/nextjs-vite'
import { themes } from 'storybook/theming'
import '../src/app/globals.css'

const preview: Preview = {
  parameters: {
    layout: 'padded',
    a11y: { test: 'error' },
    nextjs: { appDirectory: true },
    backgrounds: { disable: true },
    docs: { theme: themes.dark },
  },
  decorators: [
    (Story) => {
      // Match the app's <html>: dark only.
      document.documentElement.classList.add('dark')
      document.documentElement.lang = 'en'
      return <Story />
    },
  ],
}

export default preview
