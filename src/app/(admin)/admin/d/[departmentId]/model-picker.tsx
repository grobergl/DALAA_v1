"use client";

import { Warning } from "@phosphor-icons/react";
import { useState } from "react";
import { Button, inputStyles } from "@/components/ui";
import { UNDERSTOOD, type PickableModel } from "@/departments/model-warning";
import { setModelsAction } from "./actions";

type Slot = "chat" | "grader";

const price = (v: string | null) => (v === null ? "?" : `$${Number(v).toFixed(2)}`);

const ROWS: { key: Slot; label: string }[] = [
  { key: "chat", label: "Chat (what students talk to)" },
  { key: "grader", label: "Grading and drafting" },
];

/**
 * The department's chat and grading models (D-056, D-057): its admins pick
 * from the models the DALAA team has turned on, or DALAA's default. A pick
 * the team cautions about, or one cheaper than the default, shows why and
 * needs the tick before Save (the server checks the tick too). A pick that's
 * since been turned off is said so; its courses are on the default meanwhile.
 */
export function ModelPicker({
  departmentId,
  picks,
  options,
  defaults,
}: {
  departmentId: string;
  picks: Record<Slot, string | null>;
  options: Record<Slot, PickableModel[]>;
  defaults: Record<Slot, string>;
}) {
  const off = (key: Slot) => picks[key] !== null && !options[key].some((m) => m.model_id === picks[key]);
  const [chosen, setChosen] = useState<Record<Slot, string>>({
    chat: off("chat") ? "" : (picks.chat ?? ""),
    grader: off("grader") ? "" : (picks.grader ?? ""),
  });
  const warning = (key: Slot) => options[key].find((m) => m.model_id === chosen[key])?.warning ?? null;
  const warned = ROWS.some(({ key }) => warning(key) !== null);

  return (
    <form action={setModelsAction} className="flex flex-col gap-3">
      <input type="hidden" name="departmentId" value={departmentId} />
      {ROWS.map(({ key, label }) => {
        const defaultName = options[key].find((m) => m.model_id === defaults[key])?.name ?? defaults[key];
        const why = warning(key);
        return (
          <label key={key} className="flex flex-col gap-1">
            <span className="text-sm font-bold">{label}</span>
            <select
              name={key}
              value={chosen[key]}
              onChange={(e) => setChosen((c) => ({ ...c, [key]: e.target.value }))}
              className={`${inputStyles} max-w-full`}
            >
              <option value="">DALAA&apos;s default ({defaultName})</option>
              {options[key].map((m) => (
                <option key={m.model_id} value={m.model_id}>
                  {m.name} · in {price(m.in_per_m)} · out {price(m.out_per_m)}
                  {m.warning ? " · ⚠" : ""}
                </option>
              ))}
            </select>
            {why && (
              <span className="flex items-start gap-1.5 text-sm text-warn-text">
                <Warning size={16} aria-hidden className="mt-0.5 shrink-0" />
                {why}
              </span>
            )}
            {off(key) && <span className="text-sm text-warn-text">Your pick, {picks[key]}, was turned off by the DALAA team; using DALAA&apos;s default.</span>}
          </label>
        );
      })}
      {warned && (
        <label className="flex items-start gap-2 rounded-control bg-warn-soft px-3 py-2 text-sm text-warn-text">
          <input type="checkbox" name="understood" required className="mt-0.5" />
          {UNDERSTOOD}
        </label>
      )}
      <Button variant="secondary" className="self-start">
        Save models
      </Button>
    </form>
  );
}
