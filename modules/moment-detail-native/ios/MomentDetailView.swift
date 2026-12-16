import ExpoModulesCore
import MapKit
import SDWebImage
import SwiftUI
import UIKit

// The moment page in SwiftUI (trial). Mirrors app/moment/[id].tsx: the same
// hero (cover light, or the moment's photos), the day, the song, the player,
// the writing, the quiet metadata, the photo strip and the map. Sizes and
// type come from the same tokens (constants/theme.ts, DESIGN.md).
struct MomentDetailView: ExpoSwiftUI.View, ExpoSwiftUI.WithHostingView {
  @ObservedObject var props: MomentDetailProps

  init(props: MomentDetailProps) {
    self.props = props
  }

  @State private var scrollOffset: CGFloat = 0
  @State private var closing = false

  private var palette: Palette { Palette(props.colors, dark: props.dark) }
  private var hasPhotos: Bool { !props.photoUrls.isEmpty }
  private var playing: Bool { props.playState == "pause" }

  var body: some View {
    GeometryReader { _ in
      let top = CGFloat(props.topInset)
      let heroHeight = top + (hasPhotos ? 380 : 360)
      ZStack(alignment: .top) {
        palette.background.ignoresSafeArea()

        ScrollView(.vertical, showsIndicators: false) {
          VStack(alignment: .leading, spacing: 0) {
            ScrollOffsetReader()
            hero(top: top, height: heroHeight)
            pageBody
              .padding(.horizontal, 24)
              .padding(.top, 24)
              .padding(.bottom, 80)
          }
        }
        .coordinateSpace(name: ScrollOffsetReader.space)
        .onPreferenceChange(ScrollOffsetKey.self) { value in
          scrollOffset = value
          // Pull down past the top to close, as on the React Native page.
          if value > 110 && !closing {
            closing = true
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            props.onBack()
          }
        }
        .ignoresSafeArea(edges: .top)

        topBar(top: top, heroHeight: heroHeight)
        nav(top: top)
      }
    }
    .ignoresSafeArea()
    .environment(\.colorScheme, props.dark ? .dark : .light)
    .tint(palette.text)
  }

  // MARK: Hero

  @ViewBuilder
  private func hero(top: CGFloat, height: CGFloat) -> some View {
    if hasPhotos {
      PhotoCycle(urls: props.photoUrls, onOpen: { props.onOpenPhoto(["index": $0]) })
        .frame(height: height)
        .frame(maxWidth: .infinity)
        .clipped()
    } else {
      ZStack(alignment: .top) {
        if let art = props.artworkUrl, !art.isEmpty {
          CoverLight(url: art, heroHeight: height, playing: playing, palette: palette)
        }
        VStack {
          Spacer(minLength: top + 56)
          Group {
            if let art = props.artworkUrl, !art.isEmpty {
              RemoteImage(url: art)
            } else {
              palette.fill
            }
          }
          .frame(width: 232, height: 232)
          .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
          .shadow(color: Palette.night.opacity(props.dark ? 0.5 : 0.25), radius: 12, x: 0, y: 18)
          .scaleEffect(playing ? 1 : 0.98)
          .animation(.easeOut(duration: 0.7), value: playing)
          Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity)
        .frame(height: height)
      }
      .frame(height: height, alignment: .top)
    }
  }

  // MARK: Body

  private var pageBody: some View {
    VStack(alignment: .leading, spacing: 0) {
      if !props.whenLine.isEmpty {
        Text(props.whenLine)
          .font(.custom(Fonts.body, size: 14, relativeTo: .subheadline))
          .foregroundStyle(palette.textSecondary)
          .padding(.bottom, 8)
      }

      songBlock

      if props.hasSong {
        PlayerRow(props: props, palette: palette)
          .padding(.top, 18)
      }

      if let from = props.contributor, !from.isEmpty {
        Text("From \(from)")
          .font(.custom(Fonts.bodyMedium, size: 14, relativeTo: .subheadline))
          .foregroundStyle(palette.textSecondary)
          .lineLimit(1)
          .padding(.top, 16)
      }

      if !props.reflection.isEmpty {
        VStack(alignment: .leading, spacing: 16) {
          ForEach(Array(props.reflection.enumerated()), id: \.offset) { _, para in
            Text(para)
              .font(.custom(Fonts.reading, size: 19, relativeTo: .body))
              .lineSpacing(6)
              .foregroundStyle(palette.text)
              .textSelection(.enabled)
              .fixedSize(horizontal: false, vertical: true)
          }
        }
        .padding(.top, 26)
      }

      metaBlock

      if hasPhotos && props.stripUrls.count > 1 {
        photoStrip.padding(.top, 22)
      }

      if let lat = props.lat, let lng = props.lng {
        MiniMap(lat: lat, lng: lng, palette: palette, dark: props.dark) {
          props.onOpenMap()
        }
        .padding(.top, 22)
        .accessibilityLabel("Open \(props.placeLabel ?? "this place") in Maps")
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder
  private var songBlock: some View {
    let titleSize: CGFloat = hasPhotos ? 26 : 34
    let titleView = Button { props.onOpenSong() } label: {
      Text(props.title)
        .font(.custom(Fonts.display, size: titleSize, relativeTo: .largeTitle))
        .tracking(hasPhotos ? 0 : -0.3)
        .foregroundStyle(palette.text)
        .multilineTextAlignment(.leading)
        .lineLimit(2)
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(.isLink)

    let artistLine = artistText
      .font(.custom(Fonts.body, size: 15, relativeTo: .subheadline))
      .foregroundStyle(palette.textSecondary)
      .lineLimit(2)
      .environment(\.openURL, OpenURLAction { url in
        if url.host == "artist" { props.onOpenArtist() }
        if url.host == "album" { props.onOpenAlbum() }
        return .handled
      })

    if hasPhotos {
      HStack(spacing: 14) {
        Group {
          if let art = props.artworkUrl, !art.isEmpty {
            RemoteImage(url: art)
          } else {
            palette.fill
          }
        }
        .frame(width: 64, height: 64)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        VStack(alignment: .leading, spacing: 0) {
          titleView
          artistLine.padding(.top, 6)
        }
      }
      .padding(.top, 4)
    } else {
      VStack(alignment: .leading, spacing: 0) {
        titleView
        artistLine.padding(.top, 6)
      }
    }
  }

  /// "Artist · Album", each a link into its page.
  private var artistText: Text {
    var line = AttributedString(props.artist)
    line.link = URL(string: "moment-detail://artist")
    if let album = props.album, !album.isEmpty {
      var dot = AttributedString(" · ")
      dot.link = nil
      var albumPart = AttributedString(album)
      albumPart.link = URL(string: "moment-detail://album")
      line.append(dot)
      line.append(albumPart)
    }
    line.underlineStyle = nil
    return Text(line)
  }

  @ViewBuilder
  private var metaBlock: some View {
    let people = props.peopleLine ?? ""
    let weather = props.weatherLine ?? ""
    let moods = props.moodLine ?? ""
    if !people.isEmpty || !weather.isEmpty || !moods.isEmpty {
      VStack(alignment: .leading, spacing: 6) {
        if !people.isEmpty {
          Text(people)
            .font(.custom(Fonts.body, size: 14, relativeTo: .subheadline))
            .foregroundStyle(palette.textSecondary)
        }
        if !weather.isEmpty {
          Text(weather)
            .font(.custom(Fonts.body, size: 14, relativeTo: .subheadline))
            .foregroundStyle(palette.textSecondary)
        }
        if !moods.isEmpty {
          Text(moods)
            .font(.custom(Fonts.body, size: 13, relativeTo: .footnote))
            .foregroundStyle(palette.textTertiary)
            .padding(.top, 2)
        }
      }
      .padding(.top, 22)
    }
  }

  private var photoStrip: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        ForEach(Array(props.stripUrls.enumerated()), id: \.offset) { index, url in
          Button { props.onOpenPhoto(["index": index]) } label: {
            RemoteImage(url: url)
              .frame(width: 96, height: 96)
              .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
              .overlay(alignment: .bottomLeading) {
                if index < props.stripVideo.count && props.stripVideo[index] {
                  Image(systemName: "play.fill")
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundStyle(Palette.paper)
                    .padding(5)
                    .background(Palette.inkGlass, in: Capsule())
                    .padding(4)
                }
              }
          }
          .buttonStyle(PressableStyle())
          .accessibilityLabel("Photo \(index + 1) of \(props.stripUrls.count)")
        }
      }
      .padding(.horizontal, 24)
    }
    .padding(.horizontal, -24)
  }

  // MARK: Chrome

  /// Paper behind the status bar and buttons, fading in as the hero leaves.
  private func topBar(top: CGFloat, heroHeight: CGFloat) -> some View {
    let start = heroHeight - (top + 56) - 60
    let progress = min(1, max(0, (-scrollOffset - start) / 60))
    return VStack(spacing: 0) {
      palette.background.frame(height: top + 56)
      palette.divider.frame(height: 1 / UIScreen.main.scale)
    }
    .opacity(progress)
    .ignoresSafeArea(edges: .top)
    .allowsHitTesting(false)
  }

  private func nav(top: CGFloat) -> some View {
    HStack {
      GlassButton(symbol: "chevron.backward", label: "Back") { props.onBack() }
      Spacer()
      HStack(spacing: 8) {
        if props.canShare {
          GlassButton(symbol: "square.and.arrow.up", label: "Share") { props.onShare() }
        }
        if !props.menu.isEmpty {
          Menu {
            ForEach(props.menu, id: \.key) { item in
              Button(role: item.destructive ? .destructive : nil) {
                props.onMenu(["key": item.key])
              } label: {
                if let symbol = item.symbol {
                  Label(item.label, systemImage: symbol)
                } else {
                  Text(item.label)
                }
              }
            }
          } label: {
            GlassDisc(symbol: "ellipsis")
          }
          .accessibilityLabel("More")
        }
      }
    }
    .padding(.horizontal, 12)
    .padding(.top, top + 6)
  }
}

// MARK: - Player

private struct PlayerRow: View {
  @ObservedObject var props: MomentDetailProps
  let palette: Palette
  @State private var dragFraction: CGFloat?

  var body: some View {
    let unavailable = props.playState == "unavailable"
    HStack(spacing: 14) {
      Button {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        props.onPlayToggle()
      } label: {
        Image(systemName: props.playState == "pause" ? "pause.fill" : "play.fill")
          .font(.system(size: 17, weight: .semibold))
          .foregroundStyle(unavailable ? palette.textTertiary : palette.buttonText)
          .modifier(SymbolReplace())
          .frame(width: 44, height: 44)
          .background(unavailable ? palette.fill : palette.buttonBg, in: Circle())
      }
      .buttonStyle(PressableStyle())
      .accessibilityLabel(props.playState == "pause" ? "Pause" : props.playState == "resume" ? "Resume" : unavailable ? "Unavailable" : "Play")

      if props.duration > 0 && props.playState != "play" {
        progress
        Text("\(clock(shownPosition)) / \(clock(props.duration))")
          .font(.custom(Fonts.body, size: 13, relativeTo: .footnote).monospacedDigit())
          .foregroundStyle(palette.textSecondary)
      } else {
        Text(props.playHint)
          .font(.custom(Fonts.bodyMedium, size: 14, relativeTo: .subheadline))
          .foregroundStyle(palette.textSecondary)
        Spacer(minLength: 0)
      }
    }
  }

  private var shownPosition: Double {
    if let f = dragFraction { return Double(f) * props.duration }
    return props.position
  }

  private var progress: some View {
    GeometryReader { geo in
      let fraction = props.duration > 0 ? min(1, max(0, shownPosition / props.duration)) : 0
      ZStack(alignment: .leading) {
        Capsule().fill(palette.divider).frame(height: 3)
        Capsule().fill(palette.text).frame(width: geo.size.width * fraction, height: 3)
        if let part = props.partFraction {
          RoundedRectangle(cornerRadius: 1)
            .fill(palette.text)
            .frame(width: 2, height: 11)
            .offset(x: geo.size.width * part - 1)
        }
      }
      .frame(maxHeight: .infinity)
      .contentShape(Rectangle())
      .gesture(
        DragGesture(minimumDistance: 0)
          .onChanged { value in
            dragFraction = min(1, max(0, value.location.x / max(1, geo.size.width)))
          }
          .onEnded { value in
            let f = min(1, max(0, value.location.x / max(1, geo.size.width)))
            props.onSeek(["seconds": Double(f) * props.duration])
            UISelectionFeedbackGenerator().selectionChanged()
            // Hold the dragged spot until the player reports the new time.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { dragFraction = nil }
          }
      )
    }
    .frame(height: 28)
  }

  private func clock(_ seconds: Double) -> String {
    let s = max(0, Int(seconds.rounded(.down)))
    return "\(s / 60):" + String(format: "%02d", s % 60)
  }
}

// MARK: - Hero pieces

/// The cover's light: the artwork blurred under a veil, reaching 140pt past
/// the hero and fading into the page. It breathes while the song plays.
private struct CoverLight: View {
  let url: String
  let heroHeight: CGFloat
  let playing: Bool
  let palette: Palette

  @State private var drifted = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  private static let tail: CGFloat = 140
  private static let fadeLead: CGFloat = 120

  var body: some View {
    let total = heroHeight + Self.tail
    ZStack(alignment: .top) {
      RemoteImage(url: url)
        .frame(maxWidth: .infinity)
        .frame(height: total)
        .blur(radius: 50, opaque: true)
        .scaleEffect(drifted ? 1.06 : 1)
        .offset(x: drifted ? 6 : 0, y: drifted ? -10 : 0)
      palette.artVeil
        .opacity(playing ? 0.85 : 1)
        .animation(.easeInOut(duration: 1.2), value: playing)
      LinearGradient(
        stops: [
          (0, 0), (40, 0.08), (80, 0.25), (120, 0.52), (144, 0.76), (180, 0.9), (220, 0.97), (260, 1),
        ].map { Gradient.Stop(color: palette.background.opacity($0.1), location: $0.0 / 260) },
        startPoint: .top,
        endPoint: .bottom
      )
      .frame(height: Self.fadeLead + Self.tail)
      .offset(y: heroHeight - Self.fadeLead)
    }
    .frame(height: total, alignment: .top)
    .clipped()
    .frame(height: heroHeight, alignment: .top)
    .allowsHitTesting(false)
    .onAppear { updateDrift() }
    .onChange(of: playing) { _ in updateDrift() }
  }

  private func updateDrift() {
    guard !reduceMotion else { return }
    if playing {
      withAnimation(.easeInOut(duration: 14).repeatForever(autoreverses: true)) { drifted = true }
    } else {
      withAnimation(.easeInOut(duration: 1.2)) { drifted = false }
    }
  }
}

/// The moment's photos, fading slowly from one to the next; tap opens one.
private struct PhotoCycle: View {
  let urls: [String]
  let onOpen: (Int) -> Void
  @State private var index = 0
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    ZStack(alignment: .bottomTrailing) {
      ZStack {
        ForEach(Array(urls.enumerated()), id: \.offset) { i, url in
          RemoteImage(url: url)
            .opacity(i == index ? 1 : 0)
        }
      }
      .contentShape(Rectangle())
      .onTapGesture { onOpen(index) }

      if urls.count > 1 {
        Text("\(index + 1) / \(urls.count)")
          .font(.custom(Fonts.bodySemibold, size: 12, relativeTo: .caption).monospacedDigit())
          .foregroundStyle(Palette.paper)
          .padding(.horizontal, 10)
          .padding(.vertical, 4)
          .background(Palette.inkGlass, in: Capsule())
          .padding(14)
          .allowsHitTesting(false)
      }
    }
    .task(id: urls) {
      guard urls.count > 1, !reduceMotion else { return }
      while !Task.isCancelled {
        try? await Task.sleep(nanoseconds: 4_500_000_000)
        if Task.isCancelled { break }
        withAnimation(.easeInOut(duration: 0.9)) { index = (index + 1) % urls.count }
      }
    }
  }
}

// MARK: - Map

/// A still map of the place (a snapshot, so it costs nothing while scrolling).
private struct MiniMap: View {
  let lat: Double
  let lng: Double
  let palette: Palette
  let dark: Bool
  let onTap: () -> Void
  @State private var image: UIImage?

  var body: some View {
    Button(action: onTap) {
      ZStack(alignment: .bottomTrailing) {
        GeometryReader { geo in
          Group {
            if let image {
              Image(uiImage: image).resizable().scaledToFill()
            } else {
              palette.fill
            }
          }
          .frame(width: geo.size.width, height: geo.size.height)
          .task(id: "\(lat),\(lng),\(dark),\(Int(geo.size.width))") {
            image = await snapshot(size: geo.size)
          }
        }
        HStack(spacing: 4) {
          Image(systemName: "map").font(.system(size: 11, weight: .medium))
          Text("Open in Maps").font(.custom(Fonts.bodyMedium, size: 12, relativeTo: .caption))
        }
        .foregroundStyle(palette.text)
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(palette.elevated, in: Capsule())
        .padding(10)
      }
      .frame(height: 140)
      .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
    .buttonStyle(PressableStyle())
  }

  private func snapshot(size: CGSize) async -> UIImage? {
    guard size.width > 0 else { return nil }
    let options = MKMapSnapshotter.Options()
    let center = CLLocationCoordinate2D(latitude: lat, longitude: lng)
    options.region = MKCoordinateRegion(center: center, span: MKCoordinateSpan(latitudeDelta: 0.01, longitudeDelta: 0.01))
    options.size = size
    options.traitCollection = UITraitCollection(userInterfaceStyle: dark ? .dark : .light)
    guard let shot = try? await MKMapSnapshotter(options: options).start() else { return nil }
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { _ in
      shot.image.draw(at: .zero)
      let pin = MKMarkerAnnotationView(annotation: nil, reuseIdentifier: nil)
      pin.markerTintColor = UIColor(palette.accent)
      pin.bounds = CGRect(x: 0, y: 0, width: 40, height: 40)
      let point = shot.point(for: center)
      pin.drawHierarchy(in: CGRect(x: point.x - 20, y: point.y - 40, width: 40, height: 40), afterScreenUpdates: true)
    }
  }
}

// MARK: - Small pieces

private struct GlassDisc: View {
  let symbol: String

  var body: some View {
    // The whole disc takes the tap, not just the glyph's pixels: without a
    // content shape a tap beside the chevron fell through to the photo under
    // it and opened the photo viewer instead of going back.
    let icon = Image(systemName: symbol)
      .font(.system(size: 17, weight: .semibold))
      .frame(width: 44, height: 44)
      .contentShape(Circle())
    if #available(iOS 26.0, *) {
      icon
        .foregroundStyle(.primary)
        .glassEffect(.regular.interactive(), in: .circle)
    } else {
      icon
        .foregroundStyle(Palette.paper)
        .background(Palette.inkGlass, in: Circle())
    }
  }
}

private struct GlassButton: View {
  let symbol: String
  let label: String
  let action: () -> Void

  var body: some View {
    Button(action: action) { GlassDisc(symbol: symbol) }
      .buttonStyle(.plain)
      .accessibilityLabel(label)
  }
}

/// The play/pause symbol morphs on iOS 17+; it just swaps before that.
private struct SymbolReplace: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 17.0, *) {
      content.contentTransition(.symbolEffect(.replace))
    } else {
      content
    }
  }
}

private struct PressableStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .opacity(configuration.isPressed ? 0.8 : 1)
      .scaleEffect(configuration.isPressed ? 0.97 : 1)
      .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
  }
}

/// An image from a URL through SDWebImage, so it shares expo-image's cache.
struct RemoteImage: View {
  let url: String
  @StateObject private var loader = ImageLoader()

  var body: some View {
    GeometryReader { geo in
      ZStack {
        if let image = loader.image {
          Image(uiImage: image)
            .resizable()
            .scaledToFill()
            .frame(width: geo.size.width, height: geo.size.height)
            .clipped()
            .transition(.opacity)
        }
      }
      .frame(width: geo.size.width, height: geo.size.height)
    }
    .onAppear { loader.load(url) }
    .onChange(of: url) { loader.load($0) }
  }
}

final class ImageLoader: ObservableObject {
  @Published var image: UIImage?
  private var current: String?
  private var operation: SDWebImageCombinedOperation?

  func load(_ url: String) {
    guard url != current else { return }
    current = url
    operation?.cancel()
    guard let u = URL(string: url) else { return }
    if let cached = SDImageCache.shared.imageFromMemoryCache(forKey: SDWebImageManager.shared.cacheKey(for: u)) {
      image = cached
      return
    }
    operation = SDWebImageManager.shared.loadImage(with: u, options: [.retryFailed], progress: nil) { [weak self] img, _, _, _, _, _ in
      guard let self, let img, self.current == url else { return }
      withAnimation(.easeOut(duration: 0.2)) { self.image = img }
    }
  }
}

private struct ScrollOffsetKey: PreferenceKey {
  static var defaultValue: CGFloat = 0
  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

/// Reports how far the page has scrolled (positive when pulled down past the top).
private struct ScrollOffsetReader: View {
  static let space = "momentDetailScroll"
  var body: some View {
    GeometryReader { geo in
      Color.clear.preference(key: ScrollOffsetKey.self, value: geo.frame(in: .named(Self.space)).minY)
    }
    .frame(height: 0)
  }
}

enum Fonts {
  static let display = "DMSerifDisplay-Regular"
  static let body = "DMSans-Regular"
  static let bodyMedium = "DMSans-Medium"
  static let bodySemibold = "DMSans-SemiBold"
  static let reading = "Newsreader-Regular"
}

/// The theme colors JS passes in (constants/theme.ts), parsed once.
struct Palette {
  static let paper = Color(red: 251 / 255, green: 247 / 255, blue: 242 / 255)
  static let inkGlass = Color(red: 35 / 255, green: 34 / 255, blue: 43 / 255).opacity(0.55)
  static let night = Color(red: 14 / 255, green: 11 / 255, blue: 10 / 255)

  let background, text, textSecondary, textTertiary, divider, fill, elevated, buttonBg, buttonText, accent, artVeil: Color

  init(_ c: [String: String], dark: Bool) {
    func pick(_ key: String, _ fallback: Color) -> Color { c[key].flatMap(Color.init(css:)) ?? fallback }
    background = pick("background", dark ? .black : .white)
    text = pick("text", dark ? .white : .black)
    textSecondary = pick("textSecondary", .secondary)
    textTertiary = pick("textTertiary", .secondary)
    divider = pick("divider", .gray.opacity(0.3))
    fill = pick("fill", .gray.opacity(0.15))
    elevated = pick("elevated", dark ? .black : .white)
    buttonBg = pick("buttonBg", text)
    buttonText = pick("buttonText", background)
    accent = pick("accent", .orange)
    artVeil = pick("artVeil", .clear)
  }
}

extension Color {
  /// "#RRGGBB", "#RRGGBBAA" or "rgba(r,g,b,a)".
  init?(css: String) {
    let s = css.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("#") {
      let hex = String(s.dropFirst())
      guard hex.count == 6 || hex.count == 8, let v = UInt64(hex, radix: 16) else { return nil }
      let hasAlpha = hex.count == 8
      let r = Double((v >> (hasAlpha ? 24 : 16)) & 0xFF) / 255
      let g = Double((v >> (hasAlpha ? 16 : 8)) & 0xFF) / 255
      let b = Double((v >> (hasAlpha ? 8 : 0)) & 0xFF) / 255
      let a = hasAlpha ? Double(v & 0xFF) / 255 : 1
      self = Color(.sRGB, red: r, green: g, blue: b, opacity: a)
      return
    }
    if s.hasPrefix("rgb") {
      guard let open = s.firstIndex(of: "("), let close = s.lastIndex(of: ")") else { return nil }
      let parts = s[s.index(after: open)..<close].split(separator: ",").map { Double($0.trimmingCharacters(in: .whitespaces)) ?? 0 }
      guard parts.count >= 3 else { return nil }
      self = Color(.sRGB, red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, opacity: parts.count > 3 ? parts[3] : 1)
      return
    }
    return nil
  }
}
