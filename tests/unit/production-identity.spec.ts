import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

type TableState = Record<string, Array<Record<string, unknown>>>;
type Filter =
  | { type: "eq"; field: string; value: unknown }
  | { type: "in"; field: string; values: unknown[] }
  | { type: "is"; field: string; value: unknown };

const { createSupabaseAdminClientMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  createSupabaseAdminClientMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn()
}));

const provider = vi.hoisted(() => ({ enabled: false }));

vi.mock("@/lib/config/runtime", () => ({
  isSupabaseEnabled: () => true,
  hasPhoneVerificationConfig: () => provider.enabled,
  runtimeConfig: {
    twilioAccountSid: "",
    twilioAuthToken: "",
    twilioMessagingServiceSid: "",
    twilioFromNumber: ""
  }
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: createSupabaseAdminClientMock
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock
}));

function cloneRow<T extends Record<string, unknown>>(row: T): T {
  return { ...row };
}

function matchesFilters(row: Record<string, unknown>, filters: Filter[]) {
  return filters.every((filter) => {
    if (filter.type === "eq") {
      return row[filter.field] === filter.value;
    }

    if (filter.type === "in") {
      return filter.values.includes(row[filter.field]);
    }

    return row[filter.field] === filter.value;
  });
}

function applySelect(state: TableState, table: string, filters: Filter[], orderBy?: { field: string; ascending: boolean }, limit?: number) {
  let rows = (state[table] ?? []).filter((row) => matchesFilters(row, filters)).map((row) => cloneRow(row));

  if (orderBy) {
    rows = rows.sort((left, right) => {
      const leftValue = left[orderBy.field];
      const rightValue = right[orderBy.field];
      if (leftValue === rightValue) {
        return 0;
      }
      if (leftValue === undefined || leftValue === null) {
        return orderBy.ascending ? -1 : 1;
      }
      if (rightValue === undefined || rightValue === null) {
        return orderBy.ascending ? 1 : -1;
      }
      return `${leftValue}`.localeCompare(`${rightValue}`) * (orderBy.ascending ? 1 : -1);
    });
  }

  if (typeof limit === "number") {
    rows = rows.slice(0, limit);
  }

  return { data: rows, error: null };
}

type MaybeSingleResult = { data: Record<string, unknown> | null; error: null };

type SupabaseMockOptions = {
  maybeSingle?: (input: {
    table: string;
    filters: Filter[];
    result: MaybeSingleResult;
  }) => MaybeSingleResult;
};

function createSelectBuilder(state: TableState, table: string, options?: SupabaseMockOptions) {
  const filters: Filter[] = [];
  let orderBy: { field: string; ascending: boolean } | undefined;
  let limit: number | undefined;

  const builder = {
    eq(field: string, value: unknown) {
      filters.push({ type: "eq", field, value });
      return builder;
    },
    in(field: string, values: unknown[]) {
      filters.push({ type: "in", field, values });
      return builder;
    },
    is(field: string, value: unknown) {
      filters.push({ type: "is", field, value });
      return builder;
    },
    order(field: string, options?: { ascending?: boolean }) {
      orderBy = { field, ascending: options?.ascending !== false };
      return builder;
    },
    limit(value: number) {
      limit = value;
      return builder;
    },
    maybeSingle() {
      const result = applySelect(state, table, filters, orderBy, limit);
      const maybeSingleResult = {
        data: result.data[0] ?? null,
        error: result.error
      };
      return Promise.resolve(options?.maybeSingle?.({
        table,
        filters,
        result: maybeSingleResult
      }) ?? maybeSingleResult);
    },
    then(onFulfilled?: (value: { data: Array<Record<string, unknown>>; error: null }) => unknown, onRejected?: (reason: unknown) => unknown) {
      return Promise.resolve(applySelect(state, table, filters, orderBy, limit)).then(onFulfilled, onRejected);
    }
  };

  return builder;
}

function createUpdateBuilder(state: TableState, table: string, values: Record<string, unknown>) {
  const filters: Filter[] = [];

  const builder = {
    eq(field: string, value: unknown) {
      filters.push({ type: "eq", field, value });
      return builder;
    },
    then(onFulfilled?: (value: { data: null; error: null }) => unknown, onRejected?: (reason: unknown) => unknown) {
      const rows = state[table] ?? [];
      state[table] = rows.map((row) => (matchesFilters(row, filters) ? { ...row, ...values } : row));
      return Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected);
    }
  };

  return builder;
}

function createDeleteBuilder(state: TableState, table: string) {
  const filters: Filter[] = [];

  const builder = {
    eq(field: string, value: unknown) {
      filters.push({ type: "eq", field, value });
      return builder;
    },
    in(field: string, values: unknown[]) {
      filters.push({ type: "in", field, values });
      return builder;
    },
    then(onFulfilled?: (value: { data: null; error: null }) => unknown, onRejected?: (reason: unknown) => unknown) {
      const rows = state[table] ?? [];
      state[table] = rows.filter((row) => !matchesFilters(row, filters));
      return Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected);
    }
  };

  return builder;
}

function createInsertBuilder(state: TableState, table: string, payload: Record<string, unknown> | Array<Record<string, unknown>>) {
  let insertedRows: Array<Record<string, unknown>> | null = null;
  const write = () => {
    if (insertedRows) {
      return insertedRows;
    }

    const rows = Array.isArray(payload) ? payload : [payload];
    state[table] ??= [];
    insertedRows = rows.map((row) => cloneRow(row));
    for (const row of insertedRows) {
      state[table].push(row);
    }
    return insertedRows;
  };

  const builder = {
    select() {
      return {
        single() {
          const rows = write();
          return Promise.resolve({ data: rows[0] ?? null, error: null });
        }
      };
    },
    then(onFulfilled?: (value: { data: null; error: null }) => unknown, onRejected?: (reason: unknown) => unknown) {
      write();
      return Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected);
    }
  };

  return builder;
}

function upsertRows(state: TableState, table: string, payload: Record<string, unknown> | Array<Record<string, unknown>>, onConflict?: string) {
  const rows = Array.isArray(payload) ? payload : [payload];
  state[table] ??= [];
  const conflictFields = (onConflict ?? "id").split(",").map((field) => field.trim());

  for (const row of rows) {
    const index = state[table].findIndex((candidate) =>
      conflictFields.every((field) => candidate[field] === row[field])
    );

    if (index >= 0) {
      state[table][index] = {
        ...state[table][index],
        ...row
      };
      continue;
    }

    state[table].push(cloneRow(row));
  }
}

function createSupabaseAdminMock(state: TableState, options?: SupabaseMockOptions) {
  return {
    from(table: string) {
      return {
        select() {
          return createSelectBuilder(state, table, options);
        },
        insert(payload: Record<string, unknown> | Array<Record<string, unknown>>) {
          return createInsertBuilder(state, table, payload);
        },
        update(values: Record<string, unknown>) {
          return createUpdateBuilder(state, table, values);
        },
        delete() {
          return createDeleteBuilder(state, table);
        },
        upsert(payload: Record<string, unknown> | Array<Record<string, unknown>>, options?: { onConflict?: string }) {
          upsertRows(state, table, payload, options?.onConflict);
          return Promise.resolve({ data: null, error: null });
        }
      };
    }
  };
}

import {
  resolveSessionIdentity,
  applySignupRoleIntentForAuthUser,
  buildRuntimeUserFromProductionAuth,
  getContactVerificationDebugState,
  getContactVerificationState,
  initializeProductionRoleSelection,
  updateContactVerificationProfile,
  sendPhoneVerificationChallenge,
  verifyPhoneVerificationChallenge
} from "@/lib/auth/production-identity";

describe("production identity provisioning", () => {
  it("rejects phone verification without a configured provider before sending or logging codes", async () => {
    const log = vi.spyOn(console,"info").mockImplementation(()=>{});
    try {
      await expect(sendPhoneVerificationChallenge({id:"qa-unconfigured"}, {phone:"+18135550190"}))
        .rejects.toThrow("SMS verification is unavailable");
      expect(log).not.toHaveBeenCalled();
    } finally { log.mockRestore(); }
  });

  let state: TableState;

  beforeEach(() => {
    state = {
      profiles: [],
      clients: [],
      barbers: [],
      shops: [],
      staff_locations: [],
      locations: [],
      client_profiles: [],
      user_roles: [],
      verification_profiles: []
    };

    createSupabaseAdminClientMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    createSupabaseAdminClientMock.mockReturnValue(createSupabaseAdminMock(state));
    createSupabaseServerClientMock.mockResolvedValue(createSupabaseAdminMock(state));
  });

  it.each(["preview","production"])("limits unchanged profile reuse to isolated staging (%s)", async env => {
    vi.stubEnv("VERCEL_ENV",env);
    vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://xtgothygxfdiifolfxwa.supabase.co");
    try {
      const user = {id:"test-client",email:"qa@example.test",email_confirmed_at:"2026-01-01T00:00:00Z"};
      state.profiles.push({id:user.id,role:"client_user",full_name:"QA Client",email:user.email,
        phone:"+18135550190",phone_verified_at:"2026-01-01T00:00:00Z",primary_onboarding_role:"client",onboarding_state:"active"});
      state.clients.push({id:"client",profile_id:user.id});
      const mock=createSupabaseAdminMock(state);
      const reads=vi.spyOn(mock,"from");
      createSupabaseAdminClientMock.mockReturnValue(mock);
      createSupabaseServerClientMock.mockResolvedValue(mock);
      const result=await applySignupRoleIntentForAuthUser(user,"barber");
      expect(result).toMatchObject({role:"client",provisioned:false,deferredReason:"lane_already_exists"});
      const count=()=>reads.mock.calls.filter(([table])=>table==="profiles").length;
      expect(count()).toBe(env==="preview"?1:5);
      reads.mockClear();
      const resolved=await resolveSessionIdentity(user,"barber");
      expect(resolved.clientId).toBe("client");
      expect(resolved.role).toBe("client_user");
      for(const type of ["barbers","clients","shops"]) {
        const normal=type==="barbers"?4:2;
        expect(reads.mock.calls.filter(([table])=>table===type)).toHaveLength(env==="preview"?1:normal);
      }
      if(env==="preview"){
        Object.assign(state.profiles[0],{
          client_rows:[{id:"client",profile_id:user.id,reference_code:null}],staff_rows:[],shop_rows:[],barber_rows:[]
        });
        reads.mockClear();
        expect((await resolveSessionIdentity(user)).clientId).toBe("client");
        expect(reads.mock.calls.map(([table])=>table)).toEqual(["profiles"]);
        for(const override of [
          {staff_rows:[{location_id:"loc"}]}, {client_rows:[{profile_id:"different",id:"foreign"}]},
          {barber_rows:[{id:"barber"}]}, {shop_rows:undefined}, {client_rows:[]}
        ]) {
          const copy={...state.profiles[0]};
          Object.assign(state.profiles[0],override);
          reads.mockClear();
          expect((await resolveSessionIdentity(user)).clientId).toBe("client");
          expect(reads.mock.calls.map(([table])=>table)).toContain("clients");
          state.profiles[0]=copy;
        }
        delete state.profiles[0].client_rows;
      }
      state.clients[0].id="replacement";
      expect((await resolveSessionIdentity(user)).clientId).toBe("replacement");
      state.profiles[0].full_name="  QA Client  ";
      reads.mockClear();
      await applySignupRoleIntentForAuthUser(user);
      expect(count()).toBeGreaterThan(1);
      expect(state.profiles[0].full_name).toBe("QA Client");
    } finally { vi.unstubAllEnvs(); }
  });

  it("provisions a missing profile row idempotently for an authenticated OAuth user", async () => {
    const authUser = {
      id: "auth-user-1",
      email: "fresh@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-08T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Fresh User"
      }
    };

    const first = await buildRuntimeUserFromProductionAuth(authUser);
    const second = await buildRuntimeUserFromProductionAuth(authUser);

    expect(state.profiles).toHaveLength(1);
    expect(state.profiles[0]).toMatchObject({
      id: "auth-user-1",
      role: "client_user",
      email: "fresh@bvrb3r.app",
      full_name: "Fresh User"
    });
    expect(first.accountStatus).toBe("profile_only");
    expect(first.onboardingState).toBe("awaiting_contact_verification");
    expect(first.canonicalFullName).toBe("Fresh User");
    expect(second.email).toBe("fresh@bvrb3r.app");
  });

  it("ignores professional signup metadata until contact verification completes", async () => {
    const result = await applySignupRoleIntentForAuthUser({
      id: "auth-role-pending",
      email: "pending-barber@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-08T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Pending Barber",
        signup_role_intent: "barber"
      }
    });

    expect(result).toMatchObject({
      role: "client",
      provisioned: false,
      deferredReason: "contact_verification_required"
    });
    expect(state.profiles[0]).toMatchObject({
      id: "auth-role-pending",
      role: "client_user",
      primary_onboarding_role: "client",
      onboarding_state: "awaiting_contact_verification"
    });
    expect(state.barbers).toHaveLength(0);
  });

  it("provisions only a client even with barber signup metadata", async () => {
    const result = await applySignupRoleIntentForAuthUser({
      id: "auth-role-ready",
      email: "ready-barber@bvrb3r.app",
      phone: "+18135550129",
      email_confirmed_at: "2026-04-08T12:00:00.000Z",
      phone_confirmed_at: "2026-04-08T12:00:00.000Z",
      user_metadata: {
        full_name: "Ready Barber",
        phone: "+18135550129",
        signup_role_intent: "barber"
      }
    });

    expect(result).toMatchObject({
      role: "client",
      provisioned: true
    });
    expect(state.profiles[0]).toMatchObject({
      id: "auth-role-ready",
      role: "client_user",
      primary_onboarding_role: "client"
    });
    expect(state.barbers).toHaveLength(0);
    expect(state.clients).toHaveLength(1);
  });

  it("falls back to the authenticated server client when the service role client is unavailable", async () => {
    createSupabaseAdminClientMock.mockReturnValue(null);
    createSupabaseServerClientMock.mockResolvedValue(createSupabaseAdminMock(state));

    const contactState = await getContactVerificationState({
      id: "auth-user-fallback",
      email: "fallback@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-08T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Fallback User"
      }
    });

    expect(state.profiles).toHaveLength(1);
    expect(state.profiles[0]).toMatchObject({
      id: "auth-user-fallback",
      role: "client_user",
      full_name: "Fallback User",
      email: "fallback@bvrb3r.app"
    });
    expect(contactState.fullName).toBe("Fallback User");
    expect(contactState.missingFields).toContain("phone");
  });

  it("creates a clean client lane even when the app-side profile row was deleted previously", async () => {
    const authUser = {
      id: "auth-user-2",
      email: "client@bvrb3r.app",
      phone: "+18135550123",
      email_confirmed_at: "2026-04-08T12:00:00.000Z",
      phone_confirmed_at: "2026-04-08T12:00:00.000Z",
      user_metadata: {
        full_name: "Client Fresh Start",
        phone: "+18135550123"
      }
    };

    const result = await initializeProductionRoleSelection(authUser, { role: "client" });

    expect(state.profiles).toHaveLength(1);
    expect(state.clients).toHaveLength(1);
    expect(state.profiles[0]).toMatchObject({
      id: "auth-user-2",
      role: "client_user",
      primary_onboarding_role: "client"
    });
    expect(result.user.clientId).toBeTruthy();
    expect(result.user.accountStatus).toBe("active");
  });

  it("updates a stale onboarding state after phone verification completes", async () => {
    state.profiles.push({
      id: "auth-user-3",
      role: "client",
      full_name: "Taylor Lane",
      email: "taylor@bvrb3r.app",
      phone: "+18135550124",
      phone_verified_at: "2026-04-08T12:00:00.000Z",
      onboarding_state: "awaiting_contact_verification"
    });

    const runtimeUser = await buildRuntimeUserFromProductionAuth({
      id: "auth-user-3",
      email: "taylor@bvrb3r.app",
      phone: "+18135550124",
      email_confirmed_at: "2026-04-08T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Taylor Lane",
        phone: "+18135550124"
      }
    });

    expect(runtimeUser.onboardingState).toBe("role_selected");
    expect(runtimeUser.canonicalFullName).toBe("Taylor Lane");
    expect(state.profiles[0]?.onboarding_state).toBe("role_selected");
  });

  it("preserves an existing owner lane when contact details are updated", async () => {
    state.profiles.push({
      id: "auth-owner-1",
      role: "owner",
      full_name: "Owner In Progress",
      email: "owner@bvrb3r.app",
      phone: null,
      primary_onboarding_role: "shop_owner",
      onboarding_state: "role_selected",
      phone_verified_at: null
    });

    await updateContactVerificationProfile({
      id: "auth-owner-1",
      email: "owner@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-08T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {}
    }, {
      firstName: "Maya",
      lastName: "Lane",
      phone: "(813) 555-0125",
      email: "owner@bvrb3r.app"
    });

    expect(state.profiles[0]).toMatchObject({
      id: "auth-owner-1",
      role: "shop_owner_user",
      primary_onboarding_role: "shop_owner",
      full_name: "Maya Lane",
      phone: "+18135550125"
    });
  });

  it("treats a production full_name/email/phone row as contact-complete without split name columns", async () => {
    state.profiles.push({
      id: "auth-user-4",
      role: "client",
      full_name: "Phillip Mcgee",
      email: "bvrb3r@gmail.com",
      phone: "+18136250040",
      phone_verified_at: "2026-04-09T12:00:00.000Z",
      onboarding_state: "awaiting_contact_verification",
      primary_onboarding_role: null
    });

    const contactState = await getContactVerificationState({
      id: "auth-user-4",
      email: "bvrb3r@gmail.com",
      phone: null,
      email_confirmed_at: "2026-04-09T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Phillip Mcgee"
      }
    });

    expect(contactState.fullName).toBe("Phillip Mcgee");
    expect(contactState.phone).toBe("+18136250040");
    expect(contactState.phoneVerified).toBe(true);
    expect(contactState.missingFields).toEqual([]);
    expect(contactState.canContinue).toBe(true);
    expect(contactState.requiresRoleSelection).toBe(false);
    expect(contactState.onboardingState).toBe("role_selected");
  });

  it("does not replace a known canonical profile with null when the post-state-update read flakes", async () => {
    state.profiles.push({
      id: "auth-user-read-flake",
      role: "client",
      full_name: "Phillip Mcgee",
      email: "bvrb3r@gmail.com",
      phone: "+18136250040",
      phone_verified_at: "2026-04-09T12:00:00.000Z",
      onboarding_state: "awaiting_contact_verification",
      primary_onboarding_role: null
    });

    let profileReadCount = 0;
    createSupabaseAdminClientMock.mockReturnValue(createSupabaseAdminMock(state, {
      maybeSingle({ table, result }) {
        if (table !== "profiles") {
          return result;
        }

        profileReadCount += 1;
        return profileReadCount >= 3
          ? { data: null, error: null }
          : result;
      }
    }));

    const debugState = await getContactVerificationDebugState({
      id: "auth-user-read-flake",
      email: "bvrb3r@gmail.com",
      phone: null,
      email_confirmed_at: "2026-04-09T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Phillip Mcgee"
      }
    });

    expect(debugState.profile).toMatchObject({
      id: "auth-user-read-flake",
      full_name: "Phillip Mcgee",
      phone: "+18136250040",
      onboarding_state: "awaiting_role_selection"
    });
    expect(debugState.computed.missingFields).toEqual([]);
    expect(debugState.computed.requiresRoleSelection).toBe(true);
  });

  it("requires fresh verification after replacing a verified number", async () => {
    const id = "qa-change-phone";
    const email = "test@example.invalid";
    state.profiles.push({
      id, email, role: "client", full_name: "Test Member",
      phone: "+18135550180", phone_verified_at: "2026-04-09T12:00:00.000Z",
      onboarding_state: "active"
    });
    const result = await updateContactVerificationProfile({
      id, email, phone: null, email_confirmed_at: "2026-04-09T12:00:00.000Z",
      phone_confirmed_at: null, user_metadata: { full_name: "Test Member" }
    }, { firstName: "Test", lastName: "Member", phone: "+18135550181", email });
    expect(state.profiles[0]?.phone_verified_at).toBeNull();
    expect(result.phoneVerified).toBe(false);
  });

  it("persists phone to the canonical profile row before recomputing contact completeness", async () => {
    state.profiles.push({
      id: "auth-user-5",
      role: "client",
      full_name: "Phillip Mcgee",
      email: "bvrb3r@gmail.com",
      phone: null,
      phone_verified_at: null,
      onboarding_state: "awaiting_contact_verification"
    });

    const result = await updateContactVerificationProfile({
      id: "auth-user-5",
      email: "bvrb3r@gmail.com",
      phone: null,
      email_confirmed_at: "2026-04-09T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Phillip Mcgee"
      }
    }, {
      firstName: "Phillip",
      lastName: "Mcgee",
      phone: "(813) 625-0040",
      email: "bvrb3r@gmail.com"
    });

    expect(state.profiles[0]).toMatchObject({
      full_name: "Phillip Mcgee",
      email: "bvrb3r@gmail.com",
      phone: "+18136250040"
    });
    expect(result.missingFields).not.toContain("phone");
    expect(result.phone).toBe("+18136250040");
  });

  it("persists phone verification to the canonical profile row and advances onboarding", async () => {
    const profileId = "auth-user-6";
    const phone = "+18136250040";
    const code = "123456";

    state.profiles.push({
      id: profileId,
      role: "client",
      full_name: "Phillip Mcgee",
      email: "bvrb3r@gmail.com",
      phone,
      phone_verified_at: null,
      onboarding_state: "awaiting_contact_verification",
      primary_onboarding_role: null
    });

    state.phone_verification_challenges = [{
      id: "phone-challenge-1",
      profile_id: profileId,
      phone,
      code_hash: createHash("sha256").update(`${profileId}:${phone}:${code}`).digest("hex"),
      attempt_count: 0,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      consumed_at: null,
      created_at: new Date().toISOString()
    }];

    const result = await verifyPhoneVerificationChallenge({
      id: profileId,
      email: "bvrb3r@gmail.com",
      phone: null,
      email_confirmed_at: "2026-04-09T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Phillip Mcgee"
      }
    }, code, {
      phone
    });

    expect(state.profiles[0]).toMatchObject({
      full_name: "Phillip Mcgee",
      email: "bvrb3r@gmail.com",
      phone: "+18136250040",
      onboarding_state: "awaiting_role_selection"
    });
    expect(state.profiles[0]?.phone_verified_at).toBeTruthy();
    expect(result.phoneVerified).toBe(true);
    expect(result.missingFields).toEqual([]);
    expect(result.canContinue).toBe(true);
    expect(result.requiresRoleSelection).toBe(true);
    expect(result.onboardingState).toBe("awaiting_role_selection");
  });

  it("retains the client record for a client without an onboarding selection", async () => {
    state.profiles.push({
      id: "auth-stale-client",
      role: "client",
      full_name: "Stale Client",
      email: "stale@bvrb3r.app",
      phone: "+18135550130",
      phone_verified_at: "2026-04-10T12:00:00.000Z",
      onboarding_state: "awaiting_role_selection",
      primary_onboarding_role: null
    });
    state.clients.push({
      id: "client-row-stale",
      profile_id: "auth-stale-client",
      reference_code: "client-stale"
    });

    const runtimeUser = await buildRuntimeUserFromProductionAuth({
      id: "auth-stale-client",
      email: "stale@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-10T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Stale Client"
      }
    });

    expect(runtimeUser.primaryOnboardingRole).toBe("client");
    expect(runtimeUser.accountStatus).toBe("active");
    expect(state.clients).toHaveLength(1);
  });

  it("preserves client data on attempted barber role replacement", async () => {
    state.profiles.push({
      id: "auth-new-barber",
      role: "client",
      full_name: "New Barber",
      email: "barber@bvrb3r.app",
      phone: "+18135550131",
      phone_verified_at: "2026-04-10T12:00:00.000Z",
      onboarding_state: "active",
      primary_onboarding_role: null
    });
    state.clients.push({
      id: "client-row-barber-stale",
      profile_id: "auth-new-barber",
      reference_code: "client-barber-stale"
    });
    state.user_roles.push({
      user_email: "barber@bvrb3r.app",
      role: "client",
      client_reference: "client-barber-stale",
      barber_reference: null,
      location_references: []
    });

    await expect(initializeProductionRoleSelection({
      id: "auth-new-barber",
      email: "barber@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-10T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "New Barber"
      }
    }, {
      role: "barber"
    })).rejects.toThrow("ACTIVE_LANE_LOCKED");
    expect(state.clients).toHaveLength(1);
    expect(state.user_roles[0].role).toBe("client");
    expect(state.barbers).toHaveLength(0);
    expect(state.shops).toHaveLength(0);
  });
  it("saves the barber subtype to the canonical barber row after dashboard setup", async () => {
    state.profiles.push({
      id: "auth-dashboard-barber",
      role: "booth_rent_barber",
      full_name: "Dashboard Barber",
      email: "dashboard-barber@bvrb3r.app",
      phone: "+18135550141",
      phone_verified_at: "2026-04-10T12:00:00.000Z",
      onboarding_state: "active",
      primary_onboarding_role: "barber"
    });
    state.barbers.push({
      id: "barber-row-dashboard",
      profile_id: "auth-dashboard-barber",
      reference_code: "barber-dashboard",
      compensation_model: "booth_rent",
      barber_subtype: null,
      app_approval_status: "pending",
      shop_approval_status: "not_required"
    });
    state.verification_profiles.push({
      id: "vprof-dashboard-barber",
      user_id: "auth-dashboard-barber",
      role: "barber",
      overall_status: "not_started",
      identity_status: "not_started",
      license_status: "not_started",
      business_status: "not_started",
      payout_status: "not_started",
      compliance_status: "not_started",
      current_requirements: []
    });

    const result = await initializeProductionRoleSelection({
      id: "auth-dashboard-barber",
      email: "dashboard-barber@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-10T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "Dashboard Barber"
      }
    }, {
      role: "barber",
      barberSubtype: "autobooth_rent"
    });

    expect(state.profiles[0]).toMatchObject({
      id: "auth-dashboard-barber",
      primary_onboarding_role: "barber",
      role: "barber_user",
      onboarding_state: "active"
    });
    expect(state.barbers[0]).toMatchObject({
      profile_id: "auth-dashboard-barber",
      reference_code: "barber-dashboard",
      barber_subtype: "autobooth_rent",
      compensation_model: "autobooth_rent"
    });
    expect(state.verification_profiles).toHaveLength(1);
    expect(state.verification_profiles[0]).toMatchObject({
      id: "vprof-dashboard-barber",
      user_id: "auth-dashboard-barber",
      role: "barber",
      overall_status: "submitted"
    });
    expect(result.user.barberSubtype).toBe("autobooth_rent");
    expect(result.user.role).toBe("barber_user");
    expect(result.user.accountStatus).toBe("active");
  });

  it("preserves client data on attempted owner role replacement", async () => {
    state.profiles.push({
      id: "auth-new-owner",
      role: "client",
      full_name: "New Owner",
      email: "owner-new@bvrb3r.app",
      phone: "+18135550132",
      phone_verified_at: "2026-04-10T12:00:00.000Z",
      onboarding_state: "awaiting_role_selection",
      primary_onboarding_role: null
    });
    state.clients.push({
      id: "client-row-owner-stale",
      profile_id: "auth-new-owner",
      reference_code: "client-owner-stale"
    });
    state.user_roles.push({
      user_email: "owner-new@bvrb3r.app",
      role: "client",
      client_reference: "client-owner-stale",
      barber_reference: null,
      location_references: []
    });

    await expect(initializeProductionRoleSelection({
      id: "auth-new-owner",
      email: "owner-new@bvrb3r.app",
      phone: null,
      email_confirmed_at: "2026-04-10T12:00:00.000Z",
      phone_confirmed_at: null,
      user_metadata: {
        full_name: "New Owner"
      }
    }, {
      role: "shop_owner",
      shopName: "New Owner Shop"
    })).rejects.toThrow("ACTIVE_LANE_LOCKED");
    expect(state.clients).toHaveLength(1);
    expect(state.user_roles[0].role).toBe("client");
    expect(state.barbers).toHaveLength(0);
    expect(state.shops).toHaveLength(0);
  });

  it.each(["approved", "expired", "malformed", "consumed", "mismatch", "wrong", "limited", "changed", "offline"])(
    "protects the staging canonical phone transaction when %s", async (scenario) => {
      vi.stubEnv("VERCEL_ENV", "preview");
      vi.stubEnv("VERCEL_GIT_COMMIT_REF", "staging/client-first-20261221");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://xtgothygxfdiifolfxwa.supabase.co");
      try {
        const id = "qa-phone";
        const phone = "+18135550142";
        const code = "617384";
        const email = "pilot@example.invalid";
        const profile = {
          id, role: "client", email, phone: scenario === "mismatch" ? "+18135550143" : phone,
          full_name: "Test Pilot", phone_verified_at: null as string | null,
          onboarding_state: "awaiting_contact_verification", primary_onboarding_role: null
        };
        state.profiles.push(profile);
        const now = new Date().toISOString();
        state.phone_verification_challenges = [{
          id: "trial", profile_id: id, phone, attempt_count: 0, created_at: now,
          consumed_at: scenario === "consumed" ? now : null,
          expires_at: scenario === "malformed" ? "never" : scenario === "expired" ? now :
            new Date(Date.now() + 60_000).toISOString(),
          code_hash: createHash("sha256").update(`${id}:${phone}:${code}`).digest("hex")
        }];
        const rpc = vi.fn(async (_name: string, payload: {completed_attempt: number}) => {
          if (scenario === "limited") return {data: -1};
          if (scenario === "offline") return {error: {message: "unavailable"}};
          if (payload.completed_attempt) {
            if (scenario === "changed") return {data: 0};
            profile.phone_verified_at = now;
          }
          return {data: 1};
        });
        createSupabaseAdminClientMock.mockReturnValue({...createSupabaseAdminMock(state), rpc});
        const result = verifyPhoneVerificationChallenge({
          id, email, phone: null, email_confirmed_at: now, phone_confirmed_at: null,
          user_metadata: { full_name: profile.full_name }
        }, scenario === "wrong" ? "000000" : code, {phone});
        if (scenario === "approved") {
          await expect(result).resolves.toMatchObject({phoneVerified: true, canContinue: true});
        } else {
          await expect(result).rejects.toThrow();
          expect(profile.phone_verified_at).toBeNull();
        }
        const calls = ["approved", "changed"].includes(scenario) ? 2 :
          ["wrong", "limited", "offline"].includes(scenario) ? 1 : 0;
        expect(rpc).toHaveBeenCalledTimes(calls);
        for (let index = 0; index < calls; index++) {
          expect(rpc).toHaveBeenNthCalledWith(index + 1, "staging_contact_check_v1", {
            subject_id: id, request_id: "trial", destination: phone, completed_attempt: index
          });
        }
      } finally {
        vi.unstubAllEnvs();
      }
    }
  );
  it("keeps contact and account records out of signup diagnostics", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const id = "private-subject";
      const email = "identity-contact@example.invalid";
      const phone = "+18135550144";
      const fullName = "Unique Private Display";
      const now = new Date().toISOString();
      state.profiles.push({id, role: "client", full_name: fullName, email, phone,
        phone_verified_at: now, onboarding_state: "awaiting_role_selection", primary_onboarding_role: null});
      await initializeProductionRoleSelection({
        id, email, phone, email_confirmed_at: now, phone_confirmed_at: now, user_metadata: {full_name: fullName}
      }, {role: "client"});
      expect(info).toHaveBeenCalled();
      for (const value of [email, phone, fullName]) {
        expect(JSON.stringify(info.mock.calls)).not.toContain(value);
      }
    } finally {
      info.mockRestore();
    }
  });
  it.each([
    {title: "resumes registration after each contact checkpoint and provisions exactly one returning account", addedLater: false},
    {title: "adds the first phone after email confirmation and returns as one ordinary client", addedLater: true}
  ])("$title", async ({addedLater}) => {
    state.phone_verification_challenges = [];
    const id = "new-identity";
    const now = new Date().toISOString();
    const phone = "+18135550147";
    const signup = {id, email: "interrupted@example.invalid", phone: null,
      phone_confirmed_at: null, email_confirmed_at: null,
      user_metadata: {full_name: "Test Pilot", ...(addedLater ? {} : {phone})}};
    // Mirror the staging signup trigger. It copies contact fields to a
    // single client profile and leaves the phone unverified.
    state.profiles.push({id, role: "client_user", full_name: "Test Pilot", email: signup.email,
      phone: addedLater ? null : phone, phone_verified_at: null, primary_onboarding_role: addedLater ? null : "client",
      onboarding_state: "awaiting_contact_verification"});
    const confirmed = {...signup, email_confirmed_at: now};
    for (const identity of [signup, confirmed, confirmed]) {
      const pending = await applySignupRoleIntentForAuthUser(identity, addedLater ? undefined : "client");
      expect(pending.provisioned).toBe(false);
      expect(pending.role).toBe("client");
      expect(state.clients).toHaveLength(0);
      expect(state.profiles).toHaveLength(1);
    }
    let delivered = "";
    const sms = vi.fn(async (_url: string, init: RequestInit) => {
      const data = new URLSearchParams(String(init.body));
      if (data.get("To") !== phone) return new Response(null, {status: 400});
      delivered = data.get("Body")?.match(/\b\d{6}\b/)?.[0] ?? "";
      return new Response(null, {status: 201});
    });
    provider.enabled = true;
    vi.stubGlobal("fetch", sms);
    try {
      if (addedLater) {
        const before = await getContactVerificationState(confirmed);
        expect(before).toMatchObject({emailVerified: true, phoneVerified: false, canContinue: false});
        expect(before.phone).toBeFalsy();
        await expect(sendPhoneVerificationChallenge(confirmed, {phone: "invalid"}))
          .rejects.toThrow("A valid phone number is required.");
        expect(sms).not.toHaveBeenCalled();
        expect(state.phone_verification_challenges).toHaveLength(0);
        expect(state.profiles[0]?.phone).toBeFalsy();
      }
      const sent = await sendPhoneVerificationChallenge(confirmed, {phone});
      expect(sent).toMatchObject({phoneVerified: false, canContinue: false});
      expect(sms).toHaveBeenCalledTimes(1);
      expect(delivered.length).toBe(6);
      // Mirror the database defaults the table mock does not generate.
      Object.assign(state.phone_verification_challenges[0], {
        id: "current", attempt_count: 0, created_at: now, consumed_at: null
      });
      await expect(verifyPhoneVerificationChallenge(confirmed, delivered, {phone}))
        .resolves.toMatchObject({canContinue: true, phoneVerified: true, requiresRoleSelection: false});
    } finally {
      provider.enabled = false;
      vi.unstubAllGlobals();
    }
    for (let i = 0; i < 2; i++) {
      const user = await resolveSessionIdentity(confirmed);
      expect(user).toMatchObject({id, role: "client_user", accountStatus: "active", emailVerified: true, phoneVerified: true});
      expect(state.profiles).toHaveLength(1);
      expect(state.clients).toHaveLength(1);
      expect(state.barbers).toHaveLength(0);
      expect(state.shops).toHaveLength(0);
    }
  });
});
