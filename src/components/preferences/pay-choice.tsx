import type { AiAccount } from "@/ai/billing";
import type { OpenRouterModel } from "@/ai/openrouter";
import { Button, inputStyles } from "@/components/ui";
import { ownModelsAction, recheckKeyAction, saveKeyAction, useDalaaAction } from "./actions";

/** Where a form comes back to, and (first-launch step) where to go once chosen. */
export type FormPlace = { returnTo: string; then?: string };

export function PlaceFields({ place }: { place: FormPlace }) {
  return (
    <>
      <input type="hidden" name="returnTo" value={place.returnTo} />
      {place.then && <input type="hidden" name="then" value={place.then} />}
    </>
  );
}

/**
 * How the teacher pays for AI (D-049), in DALAA preferences (a course's Setup,
 * and /settings) and on the first-launch step: DALAA credits, or their own OpenRouter key. The key goes from this
 * form to the server and is never shown again, only its last 4 characters.
 */
export function PayChoice({ place, account, balance }: { place: FormPlace; account: AiAccount; balance: string }) {
  const own = account.billing === "own_key";
  const welcome = place.then !== undefined;
  const hidden = <PlaceFields place={place} />;
  const keyForm = (
    <form action={saveKeyAction} className="flex flex-col gap-2">
      {hidden}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">{own ? "Replace your key" : "Your OpenRouter key"}</span>
        <input name="key" type="password" required autoComplete="off" spellCheck={false} placeholder="sk-or-v1-…" className={inputStyles} />
      </label>
      <p className="text-sm text-muted">
        Make one at{" "}
        <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-accent-text underline">
          openrouter.ai/keys
        </a>
        . DALAA checks it with OpenRouter, keeps it encrypted, and shows only its last 4 characters. OpenRouter then bills you
        for your courses&apos; AI.
      </p>
      <div>
        <Button variant={own ? "secondary" : "primary"}>{own ? "Replace key" : "Check and use this key"}</Button>
      </div>
    </form>
  );

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className={`flex flex-col gap-3 rounded-panel border p-4 ${own ? "border-border" : "border-accent bg-accent-soft/40"}`}>
        <h4 className="font-bold">DALAA credits{!own && !welcome && <span className="ml-2 text-sm font-normal text-muted">(what you use now)</span>}</h4>
        <p className="text-sm">
          The DALAA team adds credit to your account; each AI call takes what it cost, with nothing added on. Your balance: <b>{balance}</b>.
        </p>
        {(own || welcome) && (
          <form action={useDalaaAction}>
            {hidden}
            <Button variant={welcome ? "primary" : "secondary"}>{welcome ? "Use DALAA credits" : "Use DALAA credits instead"}</Button>
          </form>
        )}
      </section>
      <section className={`flex flex-col gap-3 rounded-panel border p-4 ${own ? "border-accent bg-accent-soft/40" : "border-border"}`}>
        <h4 className="font-bold">My own OpenRouter key{own && <span className="ml-2 text-sm font-normal text-muted">(what you use now)</span>}</h4>
        {own && (
          <p className={`text-sm ${account.keyStatus === "failed" ? "font-bold text-danger" : ""}`}>
            Key ending <span translate="no">…{account.keyLast4}</span>:{" "}
            {account.keyStatus === "failed"
              ? `stopped working (${account.keyError}). Until it's fixed, DALAA pays from your DALAA credit so your students aren't stuck.`
              : "working."}
          </p>
        )}
        {own && account.keyStatus === "failed" && (
          <form action={recheckKeyAction}>
            {hidden}
            <Button variant="secondary">I fixed it; check again</Button>
          </form>
        )}
        {keyForm}
      </section>
    </div>
  );
}

const price = (m: OpenRouterModel) =>
  m.inputPerMillion === null || m.outputPerMillion === null ? "" : ` · $${m.inputPerMillion.toFixed(2)} in, $${m.outputPerMillion.toFixed(2)} out`;

/** The models a teacher on their own key picks, from OpenRouter's list with prices. */
export function ModelPicks({
  place,
  account,
  models,
  defaults,
}: {
  place: FormPlace;
  account: AiAccount;
  models: readonly OpenRouterModel[];
  defaults: { chat: string; grader: string };
}) {
  const field = (name: "chat" | "grader", label: string, current: string | null, fallback: string) => (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-bold">{label}</span>
      {models.length > 0 ? (
        <select name={name} defaultValue={current ?? ""} className={inputStyles}>
          <option value="">DALAA&apos;s choice ({fallback})</option>
          {current && !models.some((m) => m.id === current) && <option value={current}>{current}</option>}
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {price(m)}
            </option>
          ))}
        </select>
      ) : (
        <input name={name} defaultValue={current ?? ""} placeholder={fallback} className={inputStyles} />
      )}
    </label>
  );
  return (
    <form action={ownModelsAction} className="flex flex-col gap-3">
      <PlaceFields place={place} />
      <div className="grid gap-3 md:grid-cols-2">
        {field("chat", "Chat model (what students talk to)", account.chatModel, defaults.chat)}
        {field("grader", "Grading and drafting model", account.graderModel, defaults.grader)}
      </div>
      <p className="text-sm text-muted">Prices are OpenRouter&apos;s, per million tokens read (in) and written (out); a token is about three quarters of a word.</p>
      {models.length === 0 && <p className="text-sm text-muted">OpenRouter&apos;s list couldn&apos;t be loaded; type a model id like anthropic/claude-sonnet-4.5.</p>}
      <div>
        <Button variant="secondary">Save models</Button>
      </div>
    </form>
  );
}
