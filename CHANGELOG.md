# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-15

### Added

- QNAP QVR Pro and QVR Elite cameras in Gladys, locally: one camera device per
  QVR Pro camera with its image (made smaller than the 150 KB Gladys takes),
  whether QVR Pro records it, and a switch for the manual recording.
- Online state of each camera (device badge) and the "QVR Pro: camera offline"
  scene trigger, also fired when QVR Pro stops answering.
- Scene actions "QVR Pro: record for a while" (a manual recording that stops by
  itself, even after a restart) and "QVR Pro: refresh the image".
- The "QVR Pro camera" dashboard widget: image, recording and online states,
  record and new image buttons (each can be hidden).
- Settings: address, port, HTTPS (self-signed certificate accepted), user,
  password, cameras to import by channel, image refresh, language of the
  names; "Check the connection" action. A refused password is never tried
  again on its own (QTS IP access protection).
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-qvr-pro/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-qvr-pro/releases/tag/v1.0.0
