import AppIntents
import Foundation
import MediaPlayer
import Security

// "Save this song" (named "Remember this song" until build 21) (1.5, docs/PLAN-1.5.md section 3): Siri, Shortcuts and
// the Action button save what Apple Music is playing as a moment, without
// opening the app. Copied into the main app target at prebuild by
// plugins/withRememberThisSong.js: App Shortcuts only register from the app
// bundle itself, not from a pod or the widget extension.
//
// The intent runs in the app's process but never touches the JavaScript app
// or its Supabase session. It reads the capture key the app left in the
// keychain (lib/captureKey.ts) and posts the song to the quick-capture edge
// function, which saves the moment for the key's owner. Siri says what it
// saved; nothing else follows (no notification, by decision). It never sends
// the playing position: the part of the song is only ever picked by hand
// (the position isn't accurate enough). The key is never logged.
//
// Build 21: the "Save this song" control (Control Center, Lock Screen, Action
// button) runs the same SaveThisSong.run() below, in this process, through
// targets/widget/_shared/SaveThisSongIntent.swift, which also holds what
// either one says (SaveThisSongOutcome.reply).

// ForegroundContinuableIntent (iOS 16.4, the app's floor) lets a failure
// offer to open the app instead of just failing. Deprecated in iOS 26 in
// favour of supportedModes, still supported there.
@available(iOS 16.4, *)
struct RememberThisSongIntent: ForegroundContinuableIntent {
  static let title: LocalizedStringResource = "Save this song"
  // App Store Connect rejects an intent description containing "Apple"
  // (ITMS-90626, build 18), so it says "the Music app" and Siri's lines
  // avoid the word too.
  static let description: IntentDescription? = IntentDescription(
    "Saves the song playing in the Music app to your Soundtracks journal without opening the app. Add your words whenever you like."
  )
  static let openAppWhenRun = false
  // Works with the phone locked, screen off: it only adds a moment, and the
  // reply names a song that is audibly playing.
  static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

  func perform() async throws -> some IntentResult & ProvidesDialog {
    // The lines are in SaveThisSongOutcome.reply
    // (targets/widget/_shared/SaveThisSongIntent.swift), shared with the
    // control. Siri says one, or offers to open Soundtracks with it.
    switch await SaveThisSong.run().reply {
    case .say(let dialog):
      return .result(dialog: dialog)
    case .openApp(let dialog):
      throw needsToContinueInForegroundError(dialog, continuation: nil)
    }
  }
}

/// Reads what the Music app is playing and saves it with the capture key.
/// The Siri intent above and the control's intent
/// (targets/widget/_shared/SaveThisSongIntent.swift) both run this, in the
/// app's process. The widget extension has a stub of the same name.
enum SaveThisSong {
  static func run() async -> SaveThisSongOutcome {
    let song: PlayingSong
    switch await PlayingSong.read() {
    case .playing(let playing):
      song = playing
    case .nothing:
      return .nothingPlaying
    case .libraryAccessNotAsked:
      return .libraryAccessNotAsked
    case .libraryAccessDenied:
      return .libraryAccessDenied
    }

    let setup: CaptureKeyStore.Setup
    switch CaptureKeyStore.read() {
    case .found(let found):
      setup = found
    case .locked:
      return .locked
    case .missing:
      return .notSetUp
    }

    switch await QuickCaptureClient.save(song, setup: setup) {
    case .saved(let title, let artist):
      return .saved(title: title, artist: artist)
    case .keyRefused:
      // Revoked or unknown: drop it so the app issues a new one when it opens.
      CaptureKeyStore.delete()
      return .setUpAgain
    case .tooMany:
      return .tooMany
    case .failed:
      return .failed
    }
  }
}

@available(iOS 16.4, *)
struct SoundtracksShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: RememberThisSongIntent(),
      // No phrase starts with "Remember": Siri hands that to Reminders even
      // with the app's name in it (tried on build 20); "Save this song to
      // Soundtracks" is the one that reached the app.
      phrases: [
        "Save this song to \(.applicationName)",
        "Save this song in \(.applicationName)",
        "Add this song to \(.applicationName)",
        "\(.applicationName), save this song",
      ],
      shortTitle: "Save this song",
      systemImageName: "music.note"
    )
  }
}

/// What the system Music player has, read on the main thread.
struct PlayingSong {
  let storeId: String?
  let title: String
  let artist: String
  let album: String?

  enum Reading {
    case playing(PlayingSong)
    case nothing
    /// Never asked: the app's own prompt fixes it.
    case libraryAccessNotAsked
    /// Denied or restricted: only Settings can.
    case libraryAccessDenied
  }

  /// MPMusicPlayerController is main-thread only. The system player sees
  /// Apple Music (and the Music app), not Spotify.
  @MainActor
  static func read() -> Reading {
    let player = MPMusicPlayerController.systemMusicPlayer
    guard let item = player.nowPlayingItem else {
      switch MPMediaLibrary.authorizationStatus() {
      case .authorized: return .nothing
      case .notDetermined: return .libraryAccessNotAsked
      default: return .libraryAccessDenied
      }
    }
    // Playing, interrupted or paused, not stopped. Paused has to count: Siri
    // pauses the music while it listens, and systemMusicPlayer's state read
    // from another app is often stale, so requiring .playing could answer
    // "Nothing's playing" over a song that is. The accepted cost: a song
    // paused long ago can still be the one saved.
    switch player.playbackState {
    case .playing, .interrupted, .paused: break
    default: return .nothing
    }
    let title = (item.title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    let artist = (item.artist ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !title.isEmpty, !artist.isEmpty else { return .nothing }

    // "0" or empty for songs that aren't in the Apple Music catalog.
    let storeId = item.playbackStoreID
    let album = (item.albumTitle ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return .playing(PlayingSong(
      storeId: storeId.isEmpty || storeId == "0" ? nil : storeId,
      title: String(title.prefix(300)),
      artist: String(artist.prefix(300)),
      album: album.isEmpty ? nil : String(album.prefix(300))
    ))
  }
}

/// The capture key lib/captureKey.ts writes through expo-secure-store:
/// service "<keychainService>:no-auth", the item name as account and generic
/// attribute, default access group, readable after first unlock. The names
/// are checked against lib/captureKeyPayload.ts by its test.
enum CaptureKeyStore {
  struct Setup: Decodable {
    let key: String
    let url: String
    let anonKey: String
  }

  private static let service = "soundtracks.capture:no-auth"
  private static let item = "capture_key_v1"

  private static func query() -> [String: Any] {
    let account = Data(item.utf8)
    return [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrGeneric as String: account,
      kSecAttrAccount as String: account,
    ]
  }

  enum Lookup {
    case found(Setup)
    /// errSecInteractionNotAllowed: the phone hasn't been unlocked since it
    /// started, so an after-first-unlock item can't be read yet.
    case locked
    /// Not there, or not one this build understands.
    case missing
  }

  static func read() -> Lookup {
    var q = query()
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    q[kSecReturnData as String] = kCFBooleanTrue
    var result: AnyObject?
    let status = SecItemCopyMatching(q as CFDictionary, &result)
    if status == errSecInteractionNotAllowed { return .locked }
    guard status == errSecSuccess,
          let data = result as? Data,
          let setup = try? JSONDecoder().decode(Setup.self, from: data),
          setup.key.hasPrefix("stc_"), setup.key.count == 47,
          setup.url.hasPrefix("https://") else {
      return .missing
    }
    return .found(setup)
  }

  static func delete() {
    SecItemDelete(query() as CFDictionary)
  }
}

/// Posts the song to quick-capture (supabase/functions/quick-capture).
enum QuickCaptureClient {
  enum Outcome {
    case saved(title: String, artist: String)
    case keyRefused
    case tooMany
    case failed
  }

  private struct Saved: Decodable {
    let title: String
    let artist: String
  }

  static func save(_ song: PlayingSong, setup: CaptureKeyStore.Setup) async -> Outcome {
    guard let url = URL(string: "\(setup.url)/functions/v1/quick-capture") else { return .failed }
    let now = Date()
    var body: [String: Any] = [
      "title": song.title,
      "artist": song.artist,
      "capturedAt": ISO8601DateFormatter().string(from: now),
      "utcOffsetMinutes": TimeZone.current.secondsFromGMT(for: now) / 60,
    ]
    if let storeId = song.storeId { body["appleMusicId"] = storeId }
    if let album = song.album { body["album"] = album }
    // The phone's region as a storefront guess, so the server's catalog
    // lookup finds songs that aren't in the US store. Optional.
    if let country = storefrontCountry() { body["country"] = country }

    var request = URLRequest(url: url, timeoutInterval: 10)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("Capture \(setup.key)", forHTTPHeaderField: "Authorization")
    request.setValue(setup.anonKey, forHTTPHeaderField: "apikey")
    guard let payload = try? JSONSerialization.data(withJSONObject: body) else { return .failed }
    request.httpBody = payload

    do {
      let (data, response) = try await URLSession.shared.data(for: request)
      switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
      case 200:
        let saved = try? JSONDecoder().decode(Saved.self, from: data)
        return .saved(title: saved?.title ?? song.title, artist: saved?.artist ?? song.artist)
      case 401:
        return .keyRefused
      case 429:
        return .tooMany
      default:
        return .failed
      }
    } catch {
      return .failed
    }
  }

  /// Two letters, uppercase ("GB"), or nil for a region that isn't a country
  /// ("419", Latin America) or none at all.
  static func storefrontCountry() -> String? {
    guard let region = Locale.current.region?.identifier,
          region.count == 2,
          region.unicodeScalars.allSatisfy({ CharacterSet.letters.contains($0) && $0.isASCII })
    else { return nil }
    return region.uppercased()
  }
}
