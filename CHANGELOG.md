# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Unit test tier: `tests/unit.js` (25 tests), with assertion helpers in `tests/util.js`. Run via `npm run test` or `npm run test:unit`. It covers the deterministic scoring in `analyser.ts` and the URL guard.
- No test framework and no build step is needed. Node 24 strips TypeScript natively, so the `.ts` sources are imported directly.
- Smoke and integration tiers are deliberately omitted. Build-policy scopes both to projects with a server, and this one is static Cloudflare Pages plus a single Pages Function.
- `src/services/urlGuard.ts` — SSRF/URL validation shared by both fetch proxies.
- Build-policy compliance scaffolding: GitHub Actions CI, Dependabot config, husky pre-commit hook, dependency allowlist (`allowed-packages.json`), `.htmlvalidate.json`, AGENTS.md, and the missing npm scripts (validate, secrets, licenses, deps:check, review, socket:scan, lint:html, sast).
- devDependencies: eslint-plugin-security (wired into eslint.config.js with detect-object-injection off), html-validate, husky, license-checker.
- Upgrade callout links to the Tiong Creative bundle (all 7 paid Mac apps, $149 USD one-time) beneath the Content Checker Pro button.

### Changed

- Upgrade callout now displays current Content Checker Pro pricing ($10 USD one-time) instead of stale "$99 / $49 AUD half-price launch offer — ends July 2026" copy.
- CLAUDE.md corrected: Pro pricing is $10 USD one-time via Gumroad, with correct landing page domain tiongcreative.com.au/content-checker-pro/ (was previously listed as davidtiong.com).
- `security` npm script now runs `npm audit --audit-level=high --omit=dev`, matching the house build-policy standard (the gate covers shipped dependencies; dev-tooling advisories are handled by `policy health`).
- `.node-version` raised from 22 to 24, matching local development and the CI workflow. Type stripping in tests requires Node 22.18+.
- CI: `.node-version` (`24`) replaced by `.nvmrc` pinned to 24.22.1 (the 2026-10-21 Node security release), read via `node-version-file`. actions/checkout v4.3.1 → v7.0.1, actions/setup-node v4.4.0 → v7.0.0 and gitleaks-action v2.3.9 → v3.0.0.
- Upgrade callout now shows the current Content Checker Pro price, $39 USD one-time (was $10 USD), matching the 2026-10-31 catalogue repricing on tiongcreative.com.au; the CLAUDE.md price line is updated to match.
- `.gitignore` now covers `local_data/`, `CLAUDE.local.md`, `AGENTS.md` and `.policy/`.
- Shared build-policy templates synced: CI workflow, husky pre-commit hook (now runs a staged secret scan on machines without the build-policy repo) and AGENTS.md.
- `secrets` script now runs `betterleaks git . --redact` (was `-v`, which could print secret values); new `secrets:staged` script.
- `type-check` now runs `tsc -b --noEmit`; the bare `tsc --noEmit` checked zero files because tsconfig.json is a solution config.
- ESLint ignores `.claude/**` so agent worktrees are not linted.
- `.prettierrc` aligned with the house baseline (`semi`, `tabWidth: 2`, `printWidth: 100`) and the codebase reformatted once.
- Dependencies refreshed within their allowed ranges (18 packages, including React and React DOM 19.3.1, Vite plugin-react 6.1.2, Tailwind Vite plugin 4.3.3, Prettier 3.9.10, ESLint 9.39.5), and `npm audit fix` cleared 9 high-severity advisories in transitive dependencies (brace-expansion, browserslist, fast-uri, js-yaml, nanoid and others).

### Fixed

- The Vite dev fetch proxy performed no SSRF validation at all, despite CLAUDE.md describing it as mirroring the Cloudflare Function. Both proxies now share `urlGuard.ts`, so they cannot drift apart again.
- SSRF blocklist widened to cover cloud metadata (169.254.0.0/16, including the 169.254.169.254 instance-credentials endpoint), IPv6 loopback/unique-local/link-local, and internal-only TLDs (.internal, .local, .localhost). The previous `localhost` pattern also matched any hostname merely containing the substring; it now only matches the real host.
- Images scoring no longer reports an unexplained 10-point gap when a page has no `<img>` tags; unavailable alt-text points now show as a separate row. The 'no images detected' message clarifies that CSS background images and inline SVG are not analyzed, keeping the 5/15 score in sync with Content Checker Pro.
- Raw `&` in the page `<title>` encoded as `&amp;` (caught by html-validate).
- SSRF blocklist could be bypassed with a trailing DNS root dot: `http://localhost./` resolves to the same address as `http://localhost/` but was not matched by the name-based rules. Hostnames are now normalised (trailing dot stripped, lowercased) before matching, with regression tests covering it.
