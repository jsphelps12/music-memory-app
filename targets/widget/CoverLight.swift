import CoreImage
import SwiftUI
import UIKit
import WidgetKit

// Cover light in the Memory widget (1.5, DESIGN.md "The Cover Light Rule"):
// the medium widget gets the light the app's rows carry
// (components/ArtLight.tsx, rules in lib/artLight.ts). The cover itself,
// small and heavily blurred, strongest beside the cover on the left and
// fading into the paper under the words. It's made from the artwork already
// in the App Group; nothing is downloaded.
//
// Full color only: a tinted Home Screen, StandBy at night and the Lock
// Screen keep only a color's opacity, where the light would turn into a
// smudge, so there it draws nothing. The small widget has none: in full
// color its background already is the cover, and elsewhere it gets no light.

/// A cover's light, prepared once per image by the timeline provider.
struct CoverLightImage {
  /// The cover shrunk and blurred: a few hundred bytes, stretched to fill.
  let image: UIImage
  /// How colorful it is once blurred (lib/artLight.ts glowChroma, 0–255).
  let chroma: Double
}

enum CoverLight {
  /// How much of the light shows. The widget is one moment at rest on its own
  /// card, like the mini player while its song is paused (lib/artLight.ts:
  /// mini 0.45 / 0.8 × PAUSED_SHARE 0.6).
  static let lightStrength = 0.27
  static let darkStrength = 0.48

  /// lib/artLight.ts MUTED_CHROMA and VIVID_CHROMA: on paper a gray cover
  /// gets no light, and a colorful one its full light from 45.
  static let mutedChroma = 22.0
  static let vividChroma = 45.0

  /// The blurred copy's size in pixels, and the blur on it. Like the app's
  /// 100px cover blurred by 40: only the cover's color fields survive.
  private static let side = 32
  private static let sigma = 6.0

  static func strength(isDark: Bool, chroma: Double) -> Double {
    if isDark { return darkStrength }
    return lightStrength * colorShare(chroma)
  }

  /// lib/artLight.ts colorShare.
  static func colorShare(_ chroma: Double) -> Double {
    guard chroma.isFinite, chroma > mutedChroma else { return 0 }
    if chroma >= vividChroma { return 1 }
    return (chroma - mutedChroma) / (vividChroma - mutedChroma)
  }

  /// Nil when there's no artwork or it can't be read.
  static func make(from artwork: UIImage?) -> CoverLightImage? {
    guard let artwork, let chroma = glowChroma(artwork), let image = blurred(artwork) else { return nil }
    return CoverLightImage(image: image, chroma: chroma)
  }

  /// lib/artLight.ts glowChroma on a 16×16 copy (as lib/artColor.ts reads
  /// it): averaged into a 4×4 grid, the mean of the cells' max − min channel.
  static func glowChroma(_ artwork: UIImage) -> Double? {
    let size = 16
    let cells = 4
    guard let cg = artwork.cgImage else { return nil }
    var pixels = [UInt8](repeating: 0, count: size * size * 4)
    let drawn: Bool = pixels.withUnsafeMutableBytes { buffer in
      guard let context = CGContext(
        data: buffer.baseAddress,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: size * 4,
        space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
      ) else { return false }
      context.interpolationQuality = .high
      context.draw(cg, in: CGRect(x: 0, y: 0, width: size, height: size))
      return true
    }
    guard drawn else { return nil }

    let step = size / cells
    var sum = 0.0
    for cy in 0..<cells {
      for cx in 0..<cells {
        var r = 0.0, g = 0.0, b = 0.0
        for y in (cy * step)..<((cy + 1) * step) {
          for x in (cx * step)..<((cx + 1) * step) {
            let i = (y * size + x) * 4
            r += Double(pixels[i])
            g += Double(pixels[i + 1])
            b += Double(pixels[i + 2])
          }
        }
        let n = Double(step * step)
        r /= n; g /= n; b /= n
        sum += max(r, g, b) - min(r, g, b)
      }
    }
    return sum / Double(cells * cells)
  }

  /// The cover at 32×32, blurred with its edges clamped so they don't fade
  /// to clear. Done here, not with SwiftUI's blur, so the widget only draws
  /// a picture.
  private static func blurred(_ artwork: UIImage) -> UIImage? {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    let rect = CGRect(x: 0, y: 0, width: side, height: side)
    let small = UIGraphicsImageRenderer(size: rect.size, format: format).image { _ in
      artwork.draw(in: rect)
    }
    guard let input = CIImage(image: small) else { return nil }
    let output = input
      .clampedToExtent()
      .applyingGaussianBlur(sigma: sigma)
      .cropped(to: input.extent)
    // Software rendering: a widget extension may not get the GPU, and this
    // is 1,024 pixels.
    let context = CIContext(options: [.useSoftwareRenderer: true])
    guard let cg = context.createCGImage(output, from: input.extent) else { return nil }
    return UIImage(cgImage: cg)
  }
}

/// The medium widget's background: paper, with its cover's light in full
/// color. Fades from the cover's side (left) into the paper under the words,
/// as ArtLight does inside a card, so the text always sits on paper's color.
struct CoverLightBackground: View {
  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.widgetRenderingMode) private var renderingMode
  let light: CoverLightImage?

  var body: some View {
    ZStack {
      Color("paper")
      if renderingMode == .fullColor, let light {
        let strength = CoverLight.strength(isDark: colorScheme == .dark, chroma: light.chroma)
        if strength > 0 {
          Color.clear
            .overlay {
              Image(uiImage: light.image)
                .resizable()
                .interpolation(.high)
                .scaledToFill()
            }
            .clipped()
            .opacity(strength)
          LinearGradient(
            stops: [
              .init(color: Color("paper").opacity(0), location: 0.12),
              .init(color: Color("paper"), location: 1),
            ],
            startPoint: .leading,
            endPoint: .trailing
          )
        }
      }
    }
  }
}
