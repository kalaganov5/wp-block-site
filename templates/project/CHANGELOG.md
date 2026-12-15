# Changelog

All notable changes to the Acme Site website are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html):
patch — fixes, minor — new pages, blocks and features, major — changed page addresses or content structure.
The version in the theme (`style.css`) and the plugin (`acme-core.php`) equals the latest release below;
`npm run release` moves the `[Unreleased]` entries into a new release (docs/adr/0001-site-scaffold.md).

## [Unreleased]

### Added

- Site scaffold from the wp-block-site skill: block theme without a build step, data plugin, one check
  command, CI and SSH deploy with rollback, SEO from day one (ADR-0001).
