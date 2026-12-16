package expo.modules.mediasessions

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANGED_EVENT = "onPlayingTrackChanged"

/**
 * Now playing on Android: what any app (Spotify, YouTube Music, Chrome…) is
 * playing, read from its media session. Needs Notification access for
 * MediaListenerService; without it every call answers "nothing playing".
 * Nothing here is stored or sent anywhere: it answers the JS and forgets.
 */
class MediaSessionsModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var sessionsListener: MediaSessionManager.OnActiveSessionsChangedListener? = null
  private val callbacks = mutableMapOf<MediaController, MediaController.Callback>()
  private var lastKey: String? = null

  override fun definition() = ModuleDefinition {
    Name("MediaSessions")

    Events(CHANGED_EVENT)

    Function("hasAccess") { hasAccess() }

    Function("openAccessSettings") { openAccessSettings() }

    AsyncFunction("getPlayingTrack") { playingTrack() }

    OnStartObserving { handler.post { startWatching() } }

    OnStopObserving { handler.post { stopWatching() } }

    OnDestroy { handler.post { stopWatching() } }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  private val listenerComponent: ComponentName
    get() = ComponentName(context, MediaListenerService::class.java)

  private val sessionManager: MediaSessionManager?
    get() = context.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager

  private fun hasAccess(): Boolean =
    NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

  /** Straight to this app's switch where the system has that page, else the list. */
  private fun openAccessSettings() {
    val activity = appContext.currentActivity
    val starter: Context = activity ?: context
    val flags = if (activity == null) Intent.FLAG_ACTIVITY_NEW_TASK else 0
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      try {
        starter.startActivity(
          Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
            .putExtra(
              Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
              listenerComponent.flattenToString()
            )
            .addFlags(flags)
        )
        return
      } catch (_: ActivityNotFoundException) {
      }
    }
    starter.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(flags))
  }

  private fun controllers(): List<MediaController> =
    try {
      sessionManager?.getActiveSessions(listenerComponent) ?: emptyList()
    } catch (_: SecurityException) {
      // Notification access isn't (or is no longer) granted.
      emptyList()
    }

  /**
   * The first session that is playing and names a title, as a JS object.
   * Soundtracks' own preview player doesn't count (as on iOS, where the
   * system player never sees it).
   */
  private fun playingTrack(): Map<String, Any?>? {
    if (!hasAccess()) return null
    val ownPackage = context.packageName
    val controller = controllers().firstOrNull {
      it.packageName != ownPackage && isPlaying(it) && titleOf(it.metadata) != null
    } ?: return null
    return trackOf(controller)
  }

  private fun isPlaying(controller: MediaController): Boolean {
    val state = controller.playbackState?.state ?: return false
    return state == PlaybackState.STATE_PLAYING || state == PlaybackState.STATE_BUFFERING
  }

  private fun titleOf(metadata: MediaMetadata?): String? =
    (metadata?.getString(MediaMetadata.METADATA_KEY_TITLE)
      ?: metadata?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE))
      ?.trim()
      ?.takeIf { it.isNotEmpty() }

  private fun trackOf(controller: MediaController): Map<String, Any?> {
    val metadata = controller.metadata
    fun text(vararg keys: String): String =
      keys.firstNotNullOfOrNull { key -> metadata?.getString(key)?.trim()?.takeIf { it.isNotEmpty() } } ?: ""
    val duration = metadata?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
    // Artwork only when it's a link: decoding a bitmap here isn't worth it,
    // since the catalog match brings its own cover.
    val artworkUri = text(MediaMetadata.METADATA_KEY_ALBUM_ART_URI, MediaMetadata.METADATA_KEY_ART_URI)
      .takeIf { it.startsWith("https://") }
    val packageName = controller.packageName
    return mapOf(
      "title" to (titleOf(metadata) ?: ""),
      "artist" to text(
        MediaMetadata.METADATA_KEY_ARTIST,
        MediaMetadata.METADATA_KEY_ALBUM_ARTIST,
        MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE
      ),
      "album" to text(MediaMetadata.METADATA_KEY_ALBUM),
      "durationMs" to (if (duration > 0) duration.toDouble() else 0.0),
      "packageName" to packageName,
      "appLabel" to appLabel(packageName),
      "artworkUri" to artworkUri
    )
  }

  /** The player's name as the phone shows it, when this app may see the package. */
  private fun appLabel(packageName: String): String? =
    try {
      val pm = context.packageManager
      pm.getApplicationLabel(pm.getApplicationInfo(packageName, 0)).toString()
    } catch (_: Exception) {
      null
    }

  // Watching: follow the active sessions and each one's metadata and state,
  // and tell JS only when the playing track (or "nothing") changes.

  private fun startWatching() {
    if (sessionsListener != null || !hasAccess()) return
    val manager = sessionManager ?: return
    val listener = MediaSessionManager.OnActiveSessionsChangedListener { list ->
      watchControllers(list ?: emptyList())
      emitIfChanged()
    }
    try {
      manager.addOnActiveSessionsChangedListener(listener, listenerComponent, handler)
    } catch (_: SecurityException) {
      return
    }
    sessionsListener = listener
    lastKey = null
    watchControllers(controllers())
    emitIfChanged()
  }

  private fun stopWatching() {
    sessionsListener?.let { listener ->
      try {
        sessionManager?.removeOnActiveSessionsChangedListener(listener)
      } catch (_: Exception) {
      }
    }
    sessionsListener = null
    watchControllers(emptyList())
    lastKey = null
  }

  private fun watchControllers(list: List<MediaController>) {
    val tokens = list.map { it.sessionToken }.toSet()
    callbacks.keys.filter { it.sessionToken !in tokens }.forEach { gone ->
      callbacks.remove(gone)?.let { gone.unregisterCallback(it) }
    }
    list.filter { controller -> callbacks.keys.none { it.sessionToken == controller.sessionToken } }
      .forEach { controller ->
        val callback = object : MediaController.Callback() {
          override fun onMetadataChanged(metadata: MediaMetadata?) = emitIfChanged()
          override fun onPlaybackStateChanged(state: PlaybackState?) = emitIfChanged()
          override fun onSessionDestroyed() = emitIfChanged()
        }
        controller.registerCallback(callback, handler)
        callbacks[controller] = callback
      }
  }

  private fun emitIfChanged() {
    if (!appContext.hasActiveReactInstance) return
    val track = playingTrack()
    val key = track?.let { "${it["packageName"]}|${it["title"]}|${it["artist"]}" } ?: ""
    if (key == lastKey) return
    lastKey = key
    sendEvent(CHANGED_EVENT, mapOf("track" to track))
  }
}
