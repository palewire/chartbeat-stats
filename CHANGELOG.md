# Changelog

All notable changes are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.1]

### Changed

- The ClawHub listing description no longer starts with "OpenClaw plugin and skill:".
- The minimum OpenClaw version is now 2026.12.18, the version the plugin was tested on. The 0.1.0 release asked for 2026.12.19 and would not install on 2026.12.18.
- The skill explains how the geography `limit` works.

### Added

- Each ClawHub release now also creates a GitHub release with the changelog entry and the published archive.

## [0.1.0]

First release.

### Added

- `chartbeat_top_pages`: the pages with the most concurrent visitors right now,
  with traffic sources, platforms and top referrers.
- `chartbeat_referrers`, `chartbeat_geo`, `chartbeat_summary` and
  `chartbeat_quickstats` for the other real-time traffic endpoints.
- A bundled skill that explains which tool to use and how to read the numbers.
- The API key is sent in a header and is kept out of every error.
- Checked against the live API: top pages, filters, referrers, geography, quick stats, summary and error handling.
