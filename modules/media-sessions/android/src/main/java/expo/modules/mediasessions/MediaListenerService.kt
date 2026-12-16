package expo.modules.mediasessions

import android.service.notification.NotificationListenerService

/**
 * Exists only so the user can grant Notification access, which is what
 * MediaSessionManager.getActiveSessions requires. It doesn't override
 * onNotificationPosted: no notification is read or kept.
 */
class MediaListenerService : NotificationListenerService()
