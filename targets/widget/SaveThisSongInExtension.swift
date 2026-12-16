import Foundation

// The widget extension's SaveThisSong (outside _shared, so only the extension
// builds it; the app's real one is in RememberThisSong.swift). The control's
// intent runs in the app (_shared/SaveThisSongIntent.swift says why), so
// this should never run: the extension can't read the app's capture key. If
// the system ever performs it here, it offers to open Soundtracks instead of
// failing silently.
enum SaveThisSong {
  static func run() async -> SaveThisSongOutcome {
    .failed
  }
}
