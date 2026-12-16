import AppIntents
import SwiftUI
import WidgetKit

// iOS 18 controls: Control Center, the Lock Screen's bottom buttons and the
// Action button. Capture and Identify open the capture screen through its
// deep link; Save this song (build 21) saves what's playing without opening
// the app.

@available(iOSApplicationExtension 18.0, *)
struct CaptureControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "soundtracks.capture") {
      ControlWidgetButton(action: OpenCaptureIntent()) {
        Label("Capture a song", systemImage: "music.note")
      }
    }
    .displayName("Capture a song")
    .description("Open Soundtracks to capture what's playing.")
  }
}

@available(iOSApplicationExtension 18.0, *)
struct IdentifyControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "soundtracks.identify") {
      ControlWidgetButton(action: OpenIdentifyIntent()) {
        Label("Identify a song", systemImage: "waveform")
      }
    }
    .displayName("Identify a song")
    .description("Open Soundtracks and start listening for the song nearby.")
  }
}

@available(iOSApplicationExtension 18.0, *)
struct SaveSongControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "soundtracks.save-song") {
      ControlWidgetButton(action: SaveThisSongControlIntent()) {
        Label("Save this song", systemImage: "square.and.arrow.down")
      } actionLabel: { isActive in
        // Shown while it saves (the Action button, the Lock Screen).
        if isActive {
          Label("Saving…", systemImage: "square.and.arrow.down")
        } else {
          Label("Save this song", systemImage: "square.and.arrow.down")
        }
      }
    }
    .displayName("Save this song")
    .description("Save the song playing in the Music app without opening Soundtracks.")
  }
}

// The intents themselves are in _shared/ControlIntents.swift and
// _shared/SaveThisSongIntent.swift: they must be
// built into the app too, or tapping a control does nothing.
