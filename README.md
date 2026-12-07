<div align="center">

# mailtester

**Modern, high-performance email validation for Node.js**

[![npm version](https://img.shields.io/npm/v/@mailtester/core.svg?style=flat-square)](https://www.npmjs.com/package/@mailtester/core)
[![npm downloads](https://img.shields.io/npm/dt/@mailtester/core.svg?style=flat-square)](https://www.npmjs.com/package/@mailtester/core)
[![Build Status](https://img.shields.io/github/actions/workflow/status/kazmiali/mailtester/ci.yml?branch=main&style=flat-square)](https://github.com/kazmiali/mailtester/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3+-blue?style=flat-square)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)

A comprehensive email validation library with RFC 5322 compliance, typo detection, disposable email blocking, MX record verification, and SMTP validation.

</div>

---

## Packages

| Package | Description | Version |
|---------|-------------|---------|
| [@mailtester/core](./packages/core) | Core email validation library | [![npm](https://img.shields.io/npm/v/@mailtester/core.svg?style=flat-square)](https://www.npmjs.com/package/@mailtester/core) |

## Quick Start

```bash
npm install @mailtester/core
```

```typescript
import { validate } from '@mailtester/core';

const result = await validate('user@gmail.com', { preset: 'balanced' });

console.log(result.valid);  // true
console.log(result.score);  // 70 (SMTP is off in "balanced")
```

Without options, `validate()` also runs the SMTP mailbox check (outbound port 25). See the
[core package documentation](./packages/core/README.md) for detailed usage instructions.

**Docs site:** [mailtester.alikazmi.dev](https://mailtester.alikazmi.dev/) ·
[Changelog](https://mailtester.alikazmi.dev/changelog) ·
[package CHANGELOG](./packages/core/CHANGELOG.md)

## Features

- **RFC 5322 Compliant** — Full regex validation with strict and loose modes
- **Typo Detection** — Suggests corrections for common domain typos
- **Disposable Email Blocking** — Detects 160,000+ temporary email services
- **MX Record Validation** — Verifies domain has valid mail servers
- **SMTP Verification** — Checks if mailbox actually exists
- **Bulk Validation** — Process thousands of emails concurrently
- **Rate Limiting** — Built-in protection against API abuse
- **TypeScript First** — Full type safety with strict mode
- **Lightweight** — Core logic stays small; disposable data is a dedicated dependency

## Requirements

- Node.js 20.0.0 or higher (Node.js 22 or 24 recommended; Node.js 20 is end of life)
- TypeScript 5.3+ (for TypeScript users)

## Development

```bash
# Clone the repository
git clone https://github.com/kazmiali/mailtester.git
cd mailtester

# Install dependencies (Yarn 4 via Corepack)
corepack enable
yarn install

# Build all packages
yarn build

# Run tests (hermetic: DNS is faked, no real network)
yarn test

# Lint code
yarn lint

# Docs site (VitePress) and the docs check (snippets type-check against the build)
yarn docs:dev
yarn docs:check
```

Releases are described in [RELEASING.md](./RELEASING.md).

## Project Structure

```
mailtester/
├── packages/
│   └── core/           # Core validation library
│       ├── src/
│       │   ├── validators/   # Individual validators
│       │   ├── bulk/         # Bulk processing
│       │   ├── config/       # Configuration management
│       │   └── ...
│       ├── tests/
│       └── bench/        # Benchmarks (see bench/RESULTS.md)
├── docs-site/          # Documentation site (VitePress)
├── scripts/            # Repository scripts (docs check)
├── RELEASING.md        # Release procedure
└── README.md
```

## Author

<div align="center">

**Muhammad Ali Kazmi**

Full-stack developer passionate about building fast, developer-friendly open-source tools.

[![Portfolio](https://img.shields.io/badge/Portfolio-alikazmi.dev-E63946?style=flat-square&logo=globe&logoColor=white)](https://alikazmi.dev)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-alikazmidev-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://linkedin.com/in/alikazmidev)
[![GitHub](https://img.shields.io/badge/GitHub-kazmiali-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/kazmiali)

</div>

## License

MIT © [Muhammad Ali Kazmi](https://alikazmi.dev)

---

<div align="center">

**[Documentation](./packages/core/README.md)** •
**[Report Bug](https://github.com/kazmiali/mailtester/issues)** •
**[Request Feature](https://github.com/kazmiali/mailtester/issues)**

</div>

