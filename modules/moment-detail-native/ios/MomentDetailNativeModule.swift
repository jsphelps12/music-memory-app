import ExpoModulesCore
import SwiftUI

// Trial (native/swiftui-trial): the moment page drawn in SwiftUI. JS still
// loads the moment, plays the song and runs every action (sheets, edit,
// delete); this view only draws the page and reports taps. It exists to
// compare against the React Native page on a phone, nothing ships from it.
public class MomentDetailNativeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MomentDetailNative")

    View(MomentDetailView.self)
  }
}

/// One row of the "…" menu, as JS builds it (app/moment/[id].tsx menuItems).
struct MomentMenuRecord: Record {
  @Field var key: String = ""
  @Field var label: String = ""
  /// SF Symbol name (lib/iconSymbols.ts).
  @Field var symbol: String?
  @Field var destructive: Bool = false
}

final class MomentDetailProps: ExpoSwiftUI.ViewProps {
  // Theme (constants/theme.ts), as hex or rgba strings, so dark mode matches.
  @Field var colors: [String: String] = [:]
  @Field var dark: Bool = false
  /// The screen's top inset (JS knows it; the hosted view may not).
  @Field var topInset: Double = 0

  // The moment, already formatted by JS.
  @Field var whenLine: String = ""
  @Field var title: String = ""
  @Field var artist: String = ""
  @Field var album: String?
  @Field var artworkUrl: String?
  @Field var photoUrls: [String] = []
  @Field var stripUrls: [String] = []
  @Field var stripVideo: [Bool] = []
  @Field var reflection: [String] = []
  @Field var contributor: String?
  @Field var peopleLine: String?
  @Field var weatherLine: String?
  @Field var moodLine: String?
  @Field var placeLabel: String?
  @Field var lat: Double?
  @Field var lng: Double?

  // Playback: "play" | "pause" | "resume" | "unavailable"; none without a song.
  @Field var hasSong: Bool = false
  @Field var playState: String = "play"
  @Field var playHint: String = "Play"
  /// Seconds; duration 0 = this song isn't loaded.
  @Field var position: Double = 0
  @Field var duration: Double = 0
  /// The part of the song as a fraction of the bar, when it can be placed.
  @Field var partFraction: Double?

  @Field var canShare: Bool = false
  @Field var menu: [MomentMenuRecord] = []

  var onBack = EventDispatcher()
  var onShare = EventDispatcher()
  var onMenu = EventDispatcher()
  var onPlayToggle = EventDispatcher()
  var onSeek = EventDispatcher()
  var onOpenSong = EventDispatcher()
  var onOpenArtist = EventDispatcher()
  var onOpenAlbum = EventDispatcher()
  var onOpenPhoto = EventDispatcher()
  var onOpenMap = EventDispatcher()
}
