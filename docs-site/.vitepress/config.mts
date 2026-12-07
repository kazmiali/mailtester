import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitepress'
import llmstxt from 'vitepress-plugin-llms'
import { copyOrDownloadAsMarkdownButtons } from 'vitepress-plugin-llms'

// Version shown in the nav, read from the published package (no manual bump needed)
const corePackage = JSON.parse(
  readFileSync(new URL('../../packages/core/package.json', import.meta.url), 'utf8')
) as { version: string }

export default defineConfig({
  title: 'mailtester',
  titleTemplate: ':title — mailtester | Node.js Email Validation',
  description: 'Fast, lightweight Node.js email validation library. Validates format (RFC 5322), detects typos, blocks 160k+ disposable emails, checks MX records & SMTP. TypeScript-first. Node 20+.',

  base: '/',

  vite: {
    plugins: [
      llmstxt({
        generateLLMsFullTxt: true,
        ignoreFiles: ['changelog.md']
      })
    ]
  },

  markdown: {
    config(md) {
      md.use(copyOrDownloadAsMarkdownButtons)
    }
  },

  sitemap: {
    hostname: 'https://mailtester.alikazmi.dev'
  },

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Space+Mono:wght@400;700&display=swap' }],
    ['meta', { name: 'google-site-verification', content: 'tgwMGsiNBR4Z1ayY2eN4axCmmYTy8_lNgrvk_KX8KFE' }],
    ['meta', { name: 'theme-color', content: '#6366f1' }],
    ['meta', { name: 'keywords', content: 'nodejs email validation, email validator npm, typescript email validation, smtp email verification nodejs, disposable email detection, mx record check, bulk email validation, rfc 5322 email regex' }],
    // Open Graph
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'mailtester' }],
    ['meta', { property: 'og:title', content: 'mailtester — Node.js Email Validation Library' }],
    ['meta', { property: 'og:description', content: 'Fast, lightweight Node.js email validation. Detect typos, block disposable emails, verify MX & SMTP. TypeScript-first. 25KB.' }],
    ['meta', { property: 'og:url', content: 'https://mailtester.alikazmi.dev/' }],
    ['meta', { property: 'og:image', content: 'https://mailtester.alikazmi.dev/og-image.png' }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    // Twitter / X
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:site', content: '@alikazmidev' }],
    ['meta', { name: 'twitter:title', content: 'mailtester — Node.js Email Validation Library' }],
    ['meta', { name: 'twitter:description', content: 'Fast, lightweight Node.js email validation. Detect typos, block disposable emails, verify MX & SMTP. TypeScript-first. 25KB.' }],
    ['meta', { name: 'twitter:image', content: 'https://mailtester.alikazmi.dev/og-image.png' }],
  ],

  themeConfig: {
    logo: '/logo.svg',
    
    nav: [
      { text: 'Home', link: '/' },
      { text: 'Getting Started', link: '/getting-started' },
      { text: 'API', link: '/api' },
      { text: 'Examples', link: '/examples' },
      {
        text: `v${corePackage.version}`,
        items: [
          { text: 'Changelog', link: '/changelog' },
          { text: 'npm', link: 'https://www.npmjs.com/package/@mailtester/core' },
          {
            text: 'detect-disposable-email',
            link: 'https://www.npmjs.com/package/detect-disposable-email'
          }
        ]
      }
    ],

    sidebar: {
      '/': [
        {
          text: 'Introduction',
          items: [
            { text: 'Getting Started', link: '/getting-started' },
            { text: 'Why mailtester?', link: '/why' }
          ]
        },
        {
          text: 'Guide',
          items: [
            { text: 'API Reference', link: '/api' },
            { text: 'Validators', link: '/validators' },
            { text: 'Configuration', link: '/configuration' },
            { text: 'Examples', link: '/examples' },
            { text: 'Security & Operations', link: '/security' }
          ]
        },
        {
          text: 'More',
          items: [
            { text: 'Benchmarks', link: '/benchmarks' },
            { text: 'Changelog', link: '/changelog' }
          ]
        }
      ]
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/kazmiali/mailtester' },
      { icon: 'npm', link: 'https://www.npmjs.com/package/@mailtester/core' },
      { icon: 'linkedin', link: 'https://linkedin.com/in/alikazmidev' },
      {
        icon: {
          svg: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="fill:none;stroke:currentColor"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>'
        },
        link: 'https://alikazmi.dev',
        ariaLabel: 'Portfolio'
      }
    ],

    footer: {
      message: 'Released under the MIT License. · <a href="#" data-cookie-settings>Cookie settings</a>',
      copyright: 'Copyright © 2026 <a href="https://alikazmi.dev" target="_blank" rel="noopener">Muhammad Ali Kazmi</a>'
    },

    search: {
      provider: 'local'
    },

    editLink: {
      pattern: 'https://github.com/kazmiali/mailtester/edit/main/docs-site/:path',
      text: 'Edit this page on GitHub'
    }
  }
})

