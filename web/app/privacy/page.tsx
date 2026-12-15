import type { Metadata } from "next";
import { TopBar } from "@/components/Share";
import s from "@/components/share.module.css";

export const metadata: Metadata = {
  title: "Privacy Policy — Soundtracks",
};

export default function PrivacyPolicy() {
  return (
    <main className={s.page}>
      <div className={`${s.column} ${s.wide}`}>
        <TopBar />

        <h1 className={s.headline}>
          Privacy Policy
        </h1>
        <p className={`${s.meta} ${s.legalUpdated}`}>Last updated: December 2026</p>

        <Section>
          <p>
            Soundtracks is a personal music memory journal. You write down what songs mean to you —
            moments, places, feelings. That&apos;s intimate data. We take that seriously, and we want
            to be straightforward about what we collect, why, and how it&apos;s handled.
          </p>
          <p>
            Soundtracks is operated by <strong>Joshua Phelps</strong>. If you have any questions, email us
            at <a href="mailto:founder@soundtracks.app">founder@soundtracks.app</a>.
          </p>
        </Section>

        <H2>What we collect</H2>

        <H3>Account information</H3>
        <Section>
          <ul>
            <li><strong>Email address</strong> — used to log you in and contact you about your account.</li>
            <li><strong>Apple ID</strong> — if you sign in with Apple, we receive a unique identifier and, on first sign-in, your name and email address if you choose to share them.</li>
            <li><strong>Display name and profile photo</strong> — set by you, visible to members of shared albums you create or join.</li>
          </ul>
        </Section>

        <H3>Your moments</H3>
        <Section>
          <p>
            Everything you log in Soundtracks is yours. We store it so you can access it across devices
            and revisit it over time.
          </p>
          <ul>
            <li><strong>Reflection text</strong> — the free-form writing you attach to a moment. This is the most personal data in Soundtracks. It is never read by us, never used for advertising, and never sold.</li>
            <li><strong>Song metadata</strong> — title, artist, album, and Apple Music ID for songs you attach to moments. Sourced from Apple&apos;s catalog.</li>
            <li><strong>Photos</strong> — photos you choose to attach to moments, stored securely.</li>
            <li><strong>Mood tags, people tags, location, and date</strong> — optional fields you fill in to give your moments more context.</li>
          </ul>
        </Section>

        <H3>Music preferences (optional, collected at signup)</H3>
        <Section>
          <p>
            To help surface songs that are likely to hold personal meaning for you, we may ask for:
          </p>
          <ul>
            <li><strong>Birth year</strong> — used to calculate the era when music tends to form the strongest memories (roughly ages 13–25).</li>
            <li><strong>Country</strong> — used to match regional chart data so suggestions are culturally relevant.</li>
            <li><strong>Favorite artists and songs</strong> — used to find songs you&apos;re likely to have emotional connections to.</li>
            <li><strong>Genre preferences</strong> — used to weight suggestions toward music you actually listen to.</li>
          </ul>
          <p>
            This information is optional (except birth year and country, which improve suggestions significantly).
            It is never shared with third parties and is only used to personalize your experience inside Soundtracks.
          </p>
        </Section>

        <H3>Albums</H3>
        <Section>
          <ul>
            <li><strong>Album names and invite codes</strong> — stored to enable shared albums between users.</li>
            <li><strong>Membership</strong> — we track which users have joined which shared albums.</li>
            <li><strong>Contributor attribution</strong> — in shared albums, your display name is shown alongside moments you contribute.</li>
          </ul>
        </Section>

        <H3>Technical data</H3>
        <Section>
          <ul>
            <li><strong>Push notification token</strong> — if you enable notifications, we store a token to send them to your device. No notification content is stored on our servers after delivery.</li>
            <li><strong>Notification preferences</strong> — which notification types you&apos;ve enabled or disabled.</li>
            <li><strong>App usage data</strong> — events like &quot;moment created&quot; or &quot;notification opened&quot; that show how the app is used, collected via PostHog. They are linked to your account (your account ID, email address, display name and username, and your country and birth year if you gave them), and can include the title and artist of a song you pick. They never include what you write, your photos, or the people in your moments.</li>
            <li><strong>Screen recordings</strong>: only if you turn on &quot;Share screen recordings&quot; in Settings → Privacy (it&apos;s off unless you do). Recordings of how you move through the app (which screens you open and where you tap), collected via PostHog to find what&apos;s confusing. All text, every image, maps and videos are hidden before a recording leaves your phone, so your words, photos, songs, places and the names of people never appear in them. Nothing is recorded while the app lock is up, and you can turn it off at any time.</li>
            <li><strong>Crash reports</strong> — technical data when the app crashes or hits an error, collected via Sentry and linked to your account ID and email address so we can fix what went wrong for you.</li>
            <li><strong>Deep link data</strong> — if you arrive at Soundtracks via an invite link, the invite code is temporarily stored in your device clipboard so it can be retrieved after app install. This data never leaves your device.</li>
          </ul>
        </Section>

        <H2>How we use your data</H2>
        <Section>
          <ul>
            <li>To store and sync your moments across your devices.</li>
            <li>To surface relevant resurfacing features — On This Day, A Month Ago, and song-prompted notifications.</li>
            <li>To enable shared albums and contributor attribution.</li>
            <li>To send push notifications you&apos;ve opted into.</li>
            <li>To improve the app using usage analytics, screen recordings (only if you turn them on) with all text and images hidden, and crash reports.</li>
          </ul>
          <p>
            We do not use your reflection text, mood data, or personal memories for advertising.
            We do not sell your data. We do not share your personal data with third parties except
            the infrastructure providers listed below, who process it on our behalf.
          </p>
        </Section>

        <H2>Third-party services</H2>
        <Section>
          <table className={s.legalTable}>
            <thead>
              <tr>
                <th>Service</th>
                <th>Purpose</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Supabase", "Database, authentication, and photo storage"],
                ["Apple (Sign In with Apple, MusicKit, APNs)", "Authentication, song catalog, push notification delivery"],
                ["Expo / Expo Push Notifications", "Push notification infrastructure"],
                ["Clipboard (device)", "Deferred deep links for invite codes (no external service)"],
                ["PostHog", "Usage analytics, and screen recordings with all text and images hidden if you turn them on"],
                ["Sentry", "Crash reporting"],
                ["Vercel", "Web app hosting"],
                ["iTunes Search API", "Song metadata lookup"],
              ].map(([service, purpose]) => (
                <tr key={service}>
                  <td>{service}</td>
                  <td>{purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <H2>Data storage and security</H2>
        <Section>
          <p>
            Your data is stored on Supabase, which runs on AWS infrastructure. Photos are stored in
            Supabase Storage with a public CDN for delivery. All database access is protected by
            row-level security — only you can read your moments.
          </p>
          <p>
            We use HTTPS for all data in transit. We do not have access to your Apple ID credentials.
          </p>
        </Section>

        <H2>Your rights</H2>
        <Section>
          <ul>
            <li><strong>Access</strong> — you can view all your data inside the app at any time.</li>
            <li><strong>Correction</strong> — you can edit or update any moment, your display name, and your profile photo.</li>
            <li><strong>Deletion</strong> — you can delete your account from the Profile screen. This permanently removes your account, all moments, all photos, and all associated data from our systems. This cannot be undone.</li>
            <li><strong>Data portability</strong> — we plan to add an export feature. In the meantime, email us at <a href="mailto:founder@soundtracks.app">founder@soundtracks.app</a> and we can provide a data export.</li>
            <li><strong>Complaints</strong> — EU residents have the right to lodge a complaint with their local data protection supervisory authority.</li>
          </ul>
        </Section>

        <H2>Children</H2>
        <Section>
          <p>
            Soundtracks is not intended for children under 13. We do not knowingly collect personal
            information from anyone under 13. If you believe we have inadvertently collected data
            from a child, please contact us and we will delete it.
          </p>
        </Section>

        <H2>Changes to this policy</H2>
        <Section>
          <p>
            We will update this policy as Soundtracks grows — new features may involve collecting
            additional data. When we make material changes, we will notify you in the app and
            update the &quot;Last updated&quot; date above. Continued use of Soundtracks after a change constitutes
            acceptance of the updated policy.
          </p>
        </Section>

        <H2>Contact</H2>
        <Section>
          <p>
            Questions, concerns, or requests:{" "}
            <a href="mailto:founder@soundtracks.app">founder@soundtracks.app</a>
          </p>
        </Section>

        <footer className={`${s.meta} ${s.legalFooter}`}>
          <span>© {new Date().getFullYear()} Soundtracks</span>
          <a href="/terms">Terms of Use</a>
        </footer>
      </div>
    </main>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className={s.legalH2}>
      {children}
    </h2>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return (
    <h3 className={s.legalH3}>
      {children}
    </h3>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <div className={s.legal}>
      {children}
    </div>
  );
}
