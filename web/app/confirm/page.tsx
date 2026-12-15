import { AppStoreBadge, TopBar } from "@/components/Share";
import s from "@/components/share.module.css";

// Where an emailed link lands when the app didn't open it: on a computer, or
// a phone without Soundtracks (the store app opens /confirm itself, a
// universal link). Sign-up confirmations and, from the store app, password
// resets both come here, and the URL doesn't say which. A sign-up is
// confirmed before Supabase redirects; a reset only works in the app on the
// phone that asked for it, because that phone holds the other half of the
// code. An expired or used link arrives with ?error= and no code.
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; error_code?: string }>;
}) {
  const { error, error_code } = await searchParams;

  if (error || error_code) {
    return (
      <main className={s.page}>
        <div className={`${s.column} ${s.narrow}`}>
          <TopBar />
          <h1 className={s.headline}>This link has expired.</h1>
          <p className={`${s.body} ${s.lede}`}>
            It was already used, or it&apos;s too old. Open Soundtracks on your iPhone to get a new one.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className={s.page}>
      <div className={`${s.column} ${s.narrow}`}>
        <TopBar />
        <h1 className={s.headline}>Email confirmed.</h1>
        <p className={`${s.body} ${s.lede}`}>Open Soundtracks on your iPhone and sign in.</p>
        <p className={`${s.body} ${s.lede}`}>
          Resetting your password? Open the link in the email on the iPhone where you asked for it.
        </p>
        <section className={s.ask}>
          <AppStoreBadge />
        </section>
      </div>
    </main>
  );
}
