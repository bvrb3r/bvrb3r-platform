// UI hints only. Never use a browser marker to authorize or advance an account.
export const smsWaitSeconds = 60;
type Step = "inbox" | "sms-request" | "sms-wait" | "sms" | "welcome";
const lifetime = {
  inbox: 1800000, "sms-request": smsWaitSeconds * 1000, "sms-wait": smsWaitSeconds * 1000,
  sms: 300000, welcome: 300000
};
const key = (step: Step) => "bvrb3r-signup-" + step;

export function clearStep(step: Step) {
  try { sessionStorage.removeItem(key(step)); } catch { /* storage optional */ }
}

export function rememberStep(step: Step, value: string) {
  try { sessionStorage.setItem(key(step), JSON.stringify({value, at: Date.now()})); }
  catch { /* The live flow also works without storage. */ }
}

export function readStep(step: Step) {
  try {
    const raw = sessionStorage.getItem(key(step));
    if (!raw) return null;
    const item = JSON.parse(raw);
    const elapsed = Date.now() - item.at;
    if (typeof item.value === "string" && item.value && elapsed >= 0 && elapsed < lifetime[step])
      return { value: item.value as string, elapsed };
  } catch { /* Discard unreadable state. */ }
  clearStep(step);
  return null;
}

export function passwordHint(length: number) {
  if (!length) return "Use at least 8 characters.";
  if (length >= 8) return "✓ Minimum length met.";
  return (8 - length) + (length === 7 ? " more character needed." : " more characters needed.");
}
