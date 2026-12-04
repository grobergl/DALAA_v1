import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentActor } from "@/auth/current";
import { devPasswordRequired, devSignInEnabled } from "@/auth/dev";
import { loginIdLabel, type LoginIdLabel } from "@/auth/login-id";
import { passwordSignInAvailable } from "@/auth/password";
import { Logo } from "@/components/logo";
import { Button, inputStyles } from "@/components/ui";
import { devSignIn, passwordSignIn } from "./actions";

export const metadata: Metadata = { title: "DALAA team sign-in" };

const messages = (loginId: LoginIdLabel): Record<string, string> => ({
  "not-on-roster": `We couldn't find you. Open DALAA from your Canvas course instead, or ask the DALAA team to add your ${loginId.noun}.`,
  "bad-netid": `That doesn't look like a ${loginId.noun}.`,
  password: "That email and password don't match.",
  "bad-email": "That doesn't look like an email address.",
  "not-admin": "This sign-in is for the DALAA team and department admins. Teachers and students: open DALAA from your Canvas course.",
  disabled: "Sign-in isn't set up on this site.",
});

/**
 * The DALAA team's sign-in (D-047, D-051, D-053): founders, developers and
 * department admins, with an email and password, into /admin. Teachers and students never sign in here;
 * Canvas signs them in, and the note says so. Locally, the test sign-in with
 * a login ID stands in for a Canvas launch.
 */
export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await currentActor()) redirect("/");
  const { error } = await searchParams;
  const loginId = loginIdLabel();
  const MESSAGES = messages(loginId);
  const message = typeof error === "string" ? MESSAGES[error] : undefined;
  const passwords = passwordSignInAvailable();

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <Link href="/" aria-label="DALAA home" className="self-start">
        <Logo height={32} />
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-[1.75rem] font-normal">DALAA team sign-in</h1>
        <p className="text-muted">For the DALAA team and department admins.</p>
      </div>
      {message && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
          {message}
        </p>
      )}
      {passwords && (
        <form action={passwordSignIn} className="flex flex-col gap-4">
          <label className="flex flex-col gap-2">
            <span className="font-medium">Email</span>
            <input name="email" type="email" required autoComplete="email" spellCheck={false} autoCapitalize="none" className={inputStyles} />
          </label>
          <label className="flex flex-col gap-2">
            <span className="font-medium">Password</span>
            <input name="password" type="password" required autoComplete="current-password" className={inputStyles} />
          </label>
          <Button>Sign in</Button>
        </form>
      )}
      <p className="rounded-panel border border-border bg-surface px-4 py-3 text-sm text-muted">
        <strong className="font-medium text-text">Teachers and students:</strong> you don&apos;t need to sign in here.
        Open your course in Canvas and click <strong className="font-medium text-text">Study Chat</strong> in the course
        menu, or the assignment. Canvas signs you in.
      </p>
      {devSignInEnabled() && (
        <details className="flex flex-col gap-4" open={!passwords}>
          <summary className="cursor-pointer text-sm text-muted">Test sign-in with a {loginId.noun}</summary>
          <form action={devSignIn} className="mt-4 flex flex-col gap-4">
            <p className="text-sm text-muted">For local development only, where there&apos;s no Canvas launch.</p>
            <label className="flex flex-col gap-2">
              <span className="font-medium">{loginId.title}</span>
              <input name="netId" required autoComplete="username" spellCheck={false} autoCapitalize="none" className={inputStyles} />
            </label>
            <label className="flex flex-col gap-2">
              <span className="font-medium">Your name</span>
              <span className="-mt-1 text-sm text-muted">Only needed the first time.</span>
              <input name="name" autoComplete="name" className={inputStyles} />
            </label>
            {devPasswordRequired() && (
              <label className="flex flex-col gap-2">
                <span className="font-medium">Test-site password</span>
                <input name="password" type="password" required className={inputStyles} />
              </label>
            )}
            <Button variant="secondary">Sign in with {loginId.noun}</Button>
          </form>
        </details>
      )}
    </main>
  );
}
