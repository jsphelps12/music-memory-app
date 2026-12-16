import AppIntents
import Foundation

// "Save this song" from a control (build 21): Control Center, the Lock
// Screen's buttons and the Action button save what the Music app is playing
// without opening Soundtracks, like the Siri intent
// (plugins/remember-this-song/RememberThisSong.swift).
//
// Where it runs: the control lives in the widget extension, but the work has
// to happen in the app's process, which is the only one that can read the
// capture key from the keychain (the app's default access group) and the one
// the Siri intent already reads the system Music player from. Conforming to
// LiveActivityIntent is the SDK's documented way to get that from a control
// without opening the app: "When the system performs the intent, the system
// launches your app process without opening the app, performs the intent
// ... people might place a control in Control Center that performs a
// LiveActivityIntent" (AppIntents.swiftdoc, Xcode 27 SDK). On iOS 27 it also
// names the app as its only execution target. It never starts a Live
// Activity.
//
// This file is in _shared, so it's built into the app and the extension
// alike (the control needs the type, the system needs the app to have it).
// SaveThisSong.run() is the real thing in the app (RememberThisSong.swift)
// and a stub in the extension (SaveThisSongInExtension.swift).

/// What a save came to, from the Siri intent or the control.
enum SaveThisSongOutcome {
  case saved(title: String, artist: String)
  /// Nothing in the Music app (Spotify and other apps don't show up there).
  case nothingPlaying
  /// Never asked for music library access: the app's own prompt fixes it.
  case libraryAccessNotAsked
  /// Denied or restricted: only Settings can change it.
  case libraryAccessDenied
  /// Before the first unlock after a restart the keychain stays shut.
  case locked
  /// No capture key on this phone yet.
  case notSetUp
  /// The server refused the key (revoked or unknown); it's been dropped so
  /// the app issues a new one when it opens.
  case setUpAgain
  case tooMany
  case failed
}

extension SaveThisSongOutcome {
  enum Reply {
    /// Said (Siri) or shown (a control, where the system shows anything).
    case say(IntentDialog)
    /// Opening the app is what fixes it: offered, or done, with this line.
    case openApp(IntentDialog)
  }

  /// What either intent answers. No line may contain the word "Apple": App
  /// Store Connect rejects intent metadata that does (ITMS-90626).
  var reply: Reply {
    switch self {
    case .saved(let title, let artist):
      return .say("Saved \(title) by \(artist)")
    case .nothingPlaying:
      return .say("Nothing's playing in the Music app")
    case .libraryAccessNotAsked:
      return .openApp("Soundtracks needs access to your music library for this. Open Soundtracks?")
    case .libraryAccessDenied:
      return .say("Soundtracks can't see your music library. You can turn that on in Settings, under Soundtracks.")
    case .locked:
      return .say("Unlock your iPhone first, then try again.")
    case .notSetUp:
      return .openApp("Open Soundtracks once to set this up.")
    case .setUpAgain:
      return .openApp("Open Soundtracks to set this up again.")
    case .tooMany:
      return .say("That's a lot of songs at once. Try again in a little while.")
    case .failed:
      return .openApp("Couldn't save it just now. Open Soundtracks?")
    }
  }
}

/// The control's action (SaveSongControl in CaptureControls.swift). Hidden
/// from Shortcuts: the Siri intent is the one people pick there.
@available(iOS 18.0, *)
struct SaveThisSongControlIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Save this song"
  static let description: IntentDescription? = IntentDescription(
    "Saves the song playing in the Music app to your Soundtracks journal without opening the app."
  )
  static let isDiscoverable = false
  static let openAppWhenRun = false
  // From the Lock Screen too: it only adds a moment, for a song that's
  // audibly playing, as the Siri intent does.
  static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

  // iOS 26: in the background, but it may come forward when a failure
  // needs the app (below).
  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }

  #if compiler(>=6.4)
  // iOS 27 lets an intent name its process outright (Xcode 27's SDK).
  @available(iOS 27.0, *)
  static var allowedExecutionTargets: IntentExecutionTargets { .main }
  #endif

  func perform() async throws -> some IntentResult & ProvidesDialog {
    switch await SaveThisSong.run().reply {
    case .say(let dialog):
      return .result(dialog: dialog)
    case .openApp(let dialog):
      // ForegroundContinuableIntent, which the Siri intent uses, can't be
      // built into an extension. iOS 26 can open the app from here; before
      // that the line is all there is.
      if #available(iOS 26.0, *) {
        throw needsToContinueInForegroundError(dialog, alwaysConfirm: false)
      }
      return .result(dialog: dialog)
    }
  }
}
