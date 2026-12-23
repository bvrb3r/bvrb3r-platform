"use client";

import { useEffect, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { normalizeHandle, handleProblem } from "@/lib/profile/username";

async function requestHandle(
  username: string,
  action: "check" | "claim",
  signal?: AbortSignal,
  previous?: string | null,
) {
  const response = await fetch("/api/auth/username", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, action, previous }),
    signal,
  });
  if (response.status === 409) return false;
  if (!response.ok) throw Error("Username unavailable");
  return action === "claim" || (await response.json()).available === true;
}

const taken = "That username is taken. Try another.";
const offline = "Couldn’t check this username. Try again.";

export function useUsername() {
  const [value, setValue] = useState("");
  const handle = normalizeHandle(value);
  const problem = handleProblem(handle);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (problem || feedback) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const free = await requestHandle(handle, "check", controller.signal);
        if (!controller.signal.aborted) setFeedback(free ? "available" : taken);
      } catch {
        if (!controller.signal.aborted) setFeedback(offline);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [handle, problem, feedback]);

  function change(next: string) {
    setValue(next);
    setFeedback("");
  }
  async function verify() {
    if (problem) return false;
    try {
      const free = await requestHandle(handle, "check");
      setFeedback(free ? "available" : taken);
      return free;
    } catch {
      setFeedback(offline);
      return false;
    }
  }
  return { value, handle, change, verify, feedback, problem };
}

export function UsernameField({
  state,
  busy,
}: {
  state: ReturnType<typeof useUsername>;
  busy: boolean;
}) {
  const id = useId();
  const { value, handle, change, feedback, problem } = state;
  const available = feedback === "available";
  return (
    <div className="grid gap-1 text-sm">
      <label htmlFor={id}>Username</label>
      <Input
        id={id}
        name="username"
        required
        placeholder="@username"
        value={value}
        readOnly={busy}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="username"
        aria-describedby={id + "-hint"}
        aria-invalid={!!value && (!!problem || feedback === taken)}
        onChange={(e) => change(e.target.value)}
      />
      {available && !problem && <span className="handle-preview">
        <b aria-hidden="true">{handle.slice(0, 2).toUpperCase()}</b>
        <span>Your profile<strong className="block">@{handle}</strong></span>
      </span>}
      <span
        id={id + "-hint"}
        aria-live="polite"
        className={available ? "text-xs text-lime-300" : "text-xs text-white/80"}
      >
        {problem || (available ? "@" + handle + " is available" : feedback || "Checking availability…")}
      </span>
    </div>
  );
}

export function ChooseUsername({ current }: { current: string | null }) {
  const state = useUsername();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(current);
  const [editing, setEditing] = useState(false);
  const canSave = !busy && !state.problem && saved !== state.handle && state.feedback === "available";
  if (!editing)
    return (
      <div>
        {saved && <p>@{saved}</p>}
        <button
          onClick={() => {
            state.change("");
            setMessage("");
            setEditing(true);
          }}
        >
          {saved ? "Change username" : "Choose username"}
        </button>
      </div>
    );

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (!canSave) return;
        setBusy(true);
        setMessage("");
        try {
          if (await requestHandle(state.handle, "claim", undefined, saved)) {
            setSaved(state.handle);
            setEditing(false);
          } else {
            await state.verify();
            setMessage("Couldn’t claim this username. Refresh your profile or try another.");
          }
        } catch {
          setMessage("Couldn’t save your username. Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {saved && <p>Changing @{saved} releases it for others to use.</p>}
      <UsernameField state={state} busy={busy} />
      {state.feedback === offline && (
        <button type="button" disabled={busy} onClick={() => state.change(state.value)}>
          Check again
        </button>
      )}
      <button disabled={!canSave}>Save username</button>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          state.change("");
          setEditing(false);
        }}
      >
        Cancel
      </button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
