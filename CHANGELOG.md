# Changelog

All notable changes to this project are listed here.

## Unreleased

### Security
- A new dashboard key also closes dashboards that are still open on other devices. They have to sign in again with the new key.

### Added
- The overlay celebrates when chat has finished 10, 25, 50 and 100 tasks in a stream: for a few seconds the list makes room for the number, one tick per task and the last people who finished something. Each number comes up once per stream. You can switch it off in the dashboard under Overlay settings. Refresh the browser source in OBS once to see it.
- A closing screen for the end of a stream. `!recap` from you or a mod, or the button in the dashboard, shows how many tasks chat finished and who finished most, then the list comes back. Clearing the list doesn't change the count. Refresh the browser source in OBS once to see it.
- A focus timer. `!timer 25 5` from you or a mod shows a 25 minute countdown above the list, then a 5 minute break, with a notice when each part ends. `!timer stop` ends it early, and the dashboard has the same controls. Refresh the browser source in OBS once to see it.
- The overlay shows a small number next to each viewer's task, the same one `!done 2`, `!undo 2`, `!edit 2` and `!remove 2` use. Refresh the browser source in OBS once to see it; the link stays the same.

### Fixed
- `!undo` without a number reopens the task the viewer finished last, not the lowest finished one on the list.
- "Try a chat command" in the dashboard shows why a command was refused instead of a piece of code.
- The connection to Twitch chat is more stable.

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
