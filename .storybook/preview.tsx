import type { Preview } from '@storybook/nextjs-vite'
import { themes } from 'storybook/theming'
import '../src/app/globals.css'

const preview: Preview = {
  parameters: {
    layout: 'padded',
    a11y: { test: 'error' },
    nextjs: { appDirectory: true },
    backgrounds: { disable: true },
    viewport: {
      options: {
        narrow: { name: 'Narrow phone (320px)', styles: { width: '320px', height: '640px' } },
        phone: { name: 'Phone (390px)', styles: { width: '390px', height: '844px' } },
        desktop: { name: 'Desktop (1280px)', styles: { width: '1280px', height: '800px' } },
      },
    },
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
