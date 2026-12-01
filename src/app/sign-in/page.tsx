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

export const metadata: Metadata = { title: "Sign in" };

const messages = (loginId: LoginIdLabel): Record<string, string> => ({
  "not-on-roster": `We couldn't find you. Open DALAA from your Canvas course instead, or ask the DALAA team to add your ${loginId.noun}.`,
  "bad-netid": `That doesn't look like a ${loginId.noun}.`,
  password: "That email and password don't match.",
  "bad-email": "That doesn't look like an email address.",
  "not-admin": "This sign-in is for the DALAA team. Teachers and students: open DALAA from your Canvas course.",
  disabled: "Sign-in isn't set up on this site.",
});

/**
 * Teachers and students sign in by opening DALAA from Canvas (D-047). This page
 * is for the DALAA team (admins, email and password) and, locally, the test
 * sign-in with a login ID.
 */
export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await currentActor()) redirect("/");
  const { error } = await searchParams;
  const loginId = loginIdLabel();
  const MESSAGES = messages(loginId);
  const message = typeof error === "string" ? MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4">
      <Link href="/" aria-label="DALAA home" className="self-start">
        <Logo height={32} />
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-[1.75rem] font-normal">Open DALAA from Canvas</h1>
        <p className="text-muted">
          Teachers and students: open your course in Canvas and click <strong>Study Chat</strong> in the course menu, or
          the assignment. Canvas signs you in.
        </p>
      </div>
      {message && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">
          {message}
        </p>
      )}
      {passwordSignInAvailable() && (
        <details className="flex flex-col gap-4" open={error === "password" || error === "bad-email" || error === "not-admin"}>
          <summary className="cursor-pointer text-sm text-muted">DALAA team sign-in</summary>
          <form action={passwordSignIn} className="mt-4 flex flex-col gap-4">
            <label className="flex flex-col gap-2">
              <span className="font-medium">Email</span>
              <input name="email" type="email" required autoComplete="email" spellCheck={false} autoCapitalize="none" className={inputStyles} />
            </label>
            <label className="flex flex-col gap-2">
              <span className="font-medium">Password</span>
              <input name="password" type="password" required autoComplete="current-password" className={inputStyles} />
            </label>
            <Button variant="secondary">Sign in</Button>
          </form>
        </details>
      )}
      {devSignInEnabled() && (
        <details className="flex flex-col gap-4" open={!passwordSignInAvailable()}>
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
