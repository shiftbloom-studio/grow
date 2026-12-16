# Changelog

All notable changes to this project are listed here.

## 1.1.0 - 2026-12-17

### Security
- Random ids are generated without bias, and translation lookups are validated.

### Added
- Cookieless usage statistics and error tracking with PostHog.
- Masked request logs, and a PostHog privacy section that explains the log export.

### Changed
- Relicensed under the MIT License.
- `robots.txt` allows AI training crawlers.
- Toolchain and dependencies updated to their latest versions; the build now targets ES2025.

### Fixed
- Code quality findings from SonarQube resolved.
