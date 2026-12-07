import { h } from 'vue'
import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import CopyOrDownloadAsMarkdownButtons from 'vitepress-plugin-llms/vitepress-components/CopyOrDownloadAsMarkdownButtons.vue'
import CookieConsent from './components/CookieConsent.vue'
import CookieSettingsLink from './components/CookieSettingsLink.vue'
import './bauhaus.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('CopyOrDownloadAsMarkdownButtons', CopyOrDownloadAsMarkdownButtons)
  },
  Layout() {
    return h(DefaultTheme.Layout, null, {
      'doc-footer-before': () => h(CookieSettingsLink),
      'layout-bottom': () => h(CookieConsent)
    })
  }
} satisfies Theme

