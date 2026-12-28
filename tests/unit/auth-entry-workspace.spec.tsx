import { ChooseUsername } from "@/components/auth/username-field";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { replaceMock, searchParamsMock, signInWithOAuthMock, signUpMock, createSupabaseBrowserClientMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  searchParamsMock: vi.fn(() => new URLSearchParams()),
  signInWithOAuthMock: vi.fn(),
  signUpMock: vi.fn(),
  createSupabaseBrowserClientMock: vi.fn()
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: replaceMock
  }),
  useSearchParams: () => searchParamsMock()
}));

vi.mock("@/lib/supabase/browser", () => ({
  createSupabaseBrowserClient: createSupabaseBrowserClientMock
}));

import { AuthEntryWorkspace } from "@/components/auth/auth-entry-workspace";

describe("auth entry workspace", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_APPLE_AUTH_ENABLED", "false");
    replaceMock.mockReset();
    searchParamsMock.mockReset();
    searchParamsMock.mockReturnValue(new URLSearchParams());
    signInWithOAuthMock.mockReset();
    signUpMock.mockReset();
    createSupabaseBrowserClientMock.mockReset();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    window.sessionStorage.clear();
    createSupabaseBrowserClientMock.mockReturnValue({
      auth: {
        signInWithOAuth: signInWithOAuthMock,
        getUser: vi.fn().mockResolvedValue({data:{user:null}}),
        onAuthStateChange: vi.fn(() => ({data:{subscription:{unsubscribe:vi.fn()}}})),
        signUp: signUpMock
      }
    });
    signInWithOAuthMock.mockResolvedValue({ error: null });
    signUpMock.mockResolvedValue({ data: { session: null }, error: null });
  });

  it("preserves a safe protected-route redirect in the OAuth callback next parameter", async () => {
    searchParamsMock.mockReturnValue(new URLSearchParams({ redirect: "/dashboard/barber" }));
    render(<AuthEntryWorkspace mode="login" />);

    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(signInWithOAuthMock).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=%2Fdashboard%2Fbarber`,
          queryParams: {
            prompt: "select_account"
          }
        }
      });
    });
  });

  it("drops unsafe external redirect values before starting OAuth", async () => {
    searchParamsMock.mockReturnValue(new URLSearchParams({ redirect: "https://www.bvrb3r.app/dashboard/client" }));
    render(<AuthEntryWorkspace mode="login" />);

    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(signInWithOAuthMock).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: "select_account"
          }
        }
      });
    });
  });

  it("starts Google OAuth with account selection and no stale browser auth state", async () => {
    render(<AuthEntryWorkspace mode="login" />);
    window.localStorage.setItem("sb-project-auth-token", "previous-owner-token");
    window.sessionStorage.setItem("bvrb3r-marketplace-cta:owner", "1");

    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(signInWithOAuthMock).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: "select_account"
          }
        }
      });
    });
    expect(window.localStorage.getItem("sb-project-auth-token")).toBeNull();
    expect(window.sessionStorage.getItem("bvrb3r-marketplace-cta:owner")).toBeNull();
  });

  it("does not clear browser auth storage merely by mounting the login workspace", () => {
    window.localStorage.setItem("sb-project-auth-token-code-verifier", "pkce-verifier");

    render(<AuthEntryWorkspace mode="login" />);

    expect(window.localStorage.getItem("sb-project-auth-token-code-verifier")).toBe("pkce-verifier");
  });

  it("keeps owner-review login available without exposing public signup", () => {
    render(<AuthEntryWorkspace mode="login" signupEnabled={false} />);

    expect(screen.getByText("This production build is limited to approved owner-review accounts.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
  });

  it("shows the forgot password entry point on the login screen", () => {
    render(<AuthEntryWorkspace mode="login" />);

    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
  });

  it("checks only well-formed, non-reserved names and reports collisions", async () => {
    const check = vi.fn().mockResolvedValue({ok:true, json:async()=>({available:false})});
    vi.stubGlobal("fetch", check);
    render(<AuthEntryWorkspace mode="signup" />);
    const input = screen.getByLabelText("Username");
    expect(input).toBeRequired();
    fireEvent.change(input, { target: { value: "@Admin" } });
    expect(screen.getByText(/is reserved/)).toBeVisible();
    fireEvent.change(input, { target: { value: "a b" } });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(check).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "Taken" } });
    expect(await screen.findByText(/is taken/)).toBeVisible();
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it("keeps the previous username after a conflict and saves the next choice", async () => {
    // First the availability check passes. Another user then wins the claim.
    const save = vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({available:true})})
      .mockResolvedValueOnce({status:409,ok:false})
      .mockResolvedValueOnce({ok:true,json:async()=>({available:false})}).mockResolvedValue({ok:true,json:async()=>({available:true})});
    vi.stubGlobal("fetch", save);
    render(<ChooseUsername current="andre" />);
    fireEvent.click(screen.getByText("Change username"));
    fireEvent.change(screen.getByLabelText("Username"), {target:{value:"taken"}});
    await waitFor(() => expect(screen.getByText("Save username")).toBeEnabled());
    fireEvent.click(screen.getByText("Save username"));
    expect(await screen.findByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByText("@andre")).toBeVisible();
    fireEvent.click(screen.getByText("Change username"));
    fireEvent.change(screen.getByLabelText("Username"), {target:{value:"@AndreNew"}});
    await waitFor(() => expect(screen.getByText("Save username")).toBeEnabled());
    fireEvent.click(screen.getByText("Save username"));
    await screen.findByText("Change username");
    expect(screen.getByText("@andrenew")).toBeVisible();
    expect(save).toHaveBeenLastCalledWith("/api/auth/username",expect.objectContaining({
      body:JSON.stringify({username:"andrenew",action:"claim",previous:"andre"})
    }));
  });

  it("starts email signup as client with no role picker", async () => {
    render(<AuthEntryWorkspace mode="signup" />);

    expect(screen.queryByRole("radio")).toBeNull(); expect(screen.getByRole("button", { name: "Continue to email confirmation" })).toBeEnabled();

    const fetchMock = vi.fn(async (url: string) => ({
      ok:true, json:async()=>url==="/api/auth/signup-age" ? {receipt:"test-age-receipt"} : {available:true}
    }));
    vi.stubGlobal("fetch", fetchMock);
    fireEvent.change(screen.getByLabelText(/date of birth/i), {target:{ value:"1990-05-12" }});
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "@Fresh_Barber" } });
    fireEvent.change(screen.getByPlaceholderText("Full name"), { target: { value: "Fresh Barber" } });
    fireEvent.change(screen.getByPlaceholderText("Phone number"), { target: { value: "(813) 555-0199" } });
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "fresh@bvrb3r.app" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "safe-password-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to email confirmation" }));

    await waitFor(() => {
      expect(signUpMock).toHaveBeenCalledWith({
        email: "fresh@bvrb3r.app",
        password: "safe-password-1",
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            full_name: "Fresh Barber",
            signup_username: "fresh_barber",
            signup_age_receipt: "test-age-receipt",
            phone: "(813) 555-0199",
            signup_role_intent: "client",
            primary_onboarding_role: "client"
          }
        }
      });
    });
    expect(await screen.findByRole("heading", {name:"Confirm your email"})).toBeVisible();
  });

  it("blocks provider signup before eligibility is confirmed", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ok:false, status:422});
    vi.stubGlobal("fetch", fetchMock);
    render(<AuthEntryWorkspace mode="signup" />);
    const google = screen.getByRole("button", {name:"Continue with Google"});
    fireEvent.click(google);
    expect(await screen.findByRole("alert")).toHaveTextContent(/date of birth/i);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/date of birth/i), {target:{value:"2020-05-12"}});
    fireEvent.click(google);
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent(/18 or older/i));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/signup-age",expect.anything());
    expect(signInWithOAuthMock).not.toHaveBeenCalled();
  });

  it.each([{}, {receipt: " "}, {receipt: true}])("rejects an unusable age receipt and explains how to retry (%#)", async body => {
    const check = vi.fn().mockResolvedValue({ok:true, json:async()=>body});
    vi.stubGlobal("fetch", check);
    render(<AuthEntryWorkspace mode="signup" />);
    fireEvent.change(screen.getByLabelText(/date of birth/i), {target:{value:"1990-05-12"}});
    const start = screen.getByRole("button", {name:"Continue with Google"});
    fireEvent.click(start);
    await waitFor(() => expect(start).toBeEnabled());
    expect(screen.getByRole("alert")).toHaveTextContent(/try again/i);
    expect(check).toHaveBeenCalledTimes(1);
    expect(signInWithOAuthMock).not.toHaveBeenCalled();
  });

  it("persists signup role intent before starting Google OAuth from signup", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ ok: true, receipt:"provider-test-receipt" })
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<AuthEntryWorkspace mode="signup" />);

    fireEvent.change(screen.getByLabelText(/date of birth/i), {target:{value:"1990-05-12"}});
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(1,"/api/auth/signup-age",expect.anything());
      expect(fetchMock).toHaveBeenNthCalledWith(2,"/api/auth/signup-intent", expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ role: "client" })
      }));
      expect(signInWithOAuthMock).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: "select_account"
          }
        }
      });
    });
  });

  it("offers only configured providers", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH_ENABLED", "false");
    render(<AuthEntryWorkspace mode="signup" />);
    expect(screen.queryByRole("button", { name: /Continue with/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Continue to email confirmation" })).toBeEnabled();
  });

  it("keeps password whitespace and prevents duplicate requests through network failure", async () => {
    const login = vi.fn().mockRejectedValueOnce(new Error("offline"));
    createSupabaseBrowserClientMock.mockReturnValue({ auth: { signInWithPassword: login } });
    render(<AuthEntryWorkspace mode="login" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.invalid" } });
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    fireEvent.change(password, { target: { value: " test value " } });
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    fireEvent.submit(password.form!);
    fireEvent.submit(password.form!);
    expect(login).toHaveBeenCalledTimes(1);
    expect(login).toHaveBeenCalledWith({ email: "test@example.invalid", password: " test value " });
    expect(await screen.findByRole("alert")).toHaveTextContent("connection");
    expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
  });

  it("handles a literal percent in a failure message without rendering external details",()=>{
    searchParamsMock.mockReturnValue(new URLSearchParams({error:"test-provider-detail%",unlock:"true",redirect:"/kiosk/bad%"}));
    render(<AuthEntryWorkspace mode="login" />);
    expect(screen.getByRole("alert")).not.toHaveTextContent("test-provider-detail");
    expect(screen.getByLabelText("Email")).toBeEnabled();
  });

  it("resumes an unconfirmed email without persisting credentials or resending",async()=>{
    const resend=vi.fn();
    createSupabaseBrowserClientMock.mockReturnValue({auth:{
      resend,signInWithPassword:vi.fn().mockResolvedValue({error:{code:"email_not_confirmed"}}),
      getUser:vi.fn().mockResolvedValue({data:{user:null}}),
      onAuthStateChange:vi.fn(()=>({data:{subscription:{unsubscribe:vi.fn()}}}))
    }});
    const screenOne=render(<AuthEntryWorkspace mode="login" />);
    fireEvent.change(screen.getByLabelText("Email"),{target:{value:"resume@example.invalid"}});
    fireEvent.change(screen.getByLabelText("Password"),{target:{value:"test-only-value"}});
    fireEvent.click(screen.getByRole("button",{name:"Log in"}));
    await screen.findByText("Confirm your email");
    expect(JSON.stringify(sessionStorage)).not.toContain("test-only-value");
    screenOne.unmount();
    render(<AuthEntryWorkspace mode="signup" />);
    expect(await screen.findByText("resume@example.invalid")).toBeTruthy();
    expect(resend).not.toHaveBeenCalled();
  });

  it("submits a requested destination for server approval first",async()=>{
    searchParamsMock.mockReturnValue(new URLSearchParams({redirect:"/dashboard/client?view=discover"}));
    createSupabaseBrowserClientMock.mockReturnValue({auth:{signInWithPassword:vi.fn().mockResolvedValue({error:null})}});
    render(<AuthEntryWorkspace mode="login" />);
    fireEvent.change(screen.getByLabelText("Email"),{target:{value:"resume@example.invalid"}});
    fireEvent.change(screen.getByLabelText("Password"),{target:{value:"test-only-value"}});
    fireEvent.click(screen.getByRole("button",{name:"Log in"}));
    await waitFor(()=>expect(replaceMock).toHaveBeenCalledWith("/post-auth?redirect=%2Fdashboard%2Fclient%3Fview%3Ddiscover"));
  });
  it("reserves touch width for the short login link on signup", () => {
    render(<AuthEntryWorkspace mode="signup" />);
    const link = screen.getByRole("link", {name: "Log in"});
    expect(link).toHaveAttribute("href", "/login");
    expect(link).toHaveClass("min-w-12");
  });
});
