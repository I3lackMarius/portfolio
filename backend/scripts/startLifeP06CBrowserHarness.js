import { randomBytes, randomUUID, generateKeyPairSync } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const appUrl = "http://127.0.0.1:5174";
const apiUrl = "http://127.0.0.1:5002/api";
const providerApiOrigin = "https://api.enablebanking.com";
const callbackUrl = `${appUrl}/private/modules/finance/banking/callback`;
const syntheticPassword = process.env.P06C_TEST_PASSWORD;
const localFetch = globalThis.fetch;

if (
  typeof syntheticPassword !== "string" ||
  syntheticPassword.length < 12
) {
  throw new Error(
    "Set P06C_TEST_PASSWORD to a synthetic password of at least 12 characters.",
  );
}

for (const name of Object.keys(process.env)) {
  if (name.startsWith("VITE_") || name.startsWith("ENABLE_BANKING_")) {
    delete process.env[name];
  }
}
for (const name of [
  "MONGODB_URI",
  "APP_ORIGINS",
  "LOGIN_RATE_LIMIT_SECRET",
  "EMAIL_USER",
  "EMAIL_PASS",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
]) {
  delete process.env[name];
}

process.env.NODE_ENV = "test";
process.env.APP_ORIGINS = appUrl;
process.env.LOGIN_RATE_LIMIT_SECRET = randomBytes(32).toString("base64url");
process.env.ENABLE_BANKING_ENABLED = "true";
process.env.ENABLE_BANKING_APP_ID = "life2-p06c-synthetic-app";
process.env.ENABLE_BANKING_ENVIRONMENT = "SANDBOX";
process.env.ENABLE_BANKING_REDIRECT_URL = callbackUrl;
process.env.ENABLE_BANKING_DATA_ENCRYPTION_KEYS = JSON.stringify({
  v1: randomBytes(32).toString("base64"),
});
process.env.ENABLE_BANKING_ACTIVE_DATA_KEY_VERSION = "v1";
process.env.ENABLE_BANKING_PRIVATE_KEY = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
}).privateKey;

let mongo;
let mongoose;
let server;
let viteProcess;
let emptyEnvDirectory;
let shutdownPromise;
let today;
let authRequests;
let providerSessions;
let providerCalls;

const eurAccountUid = "7c9eac7c-6e5f-45bf-91c3-0c560e30e6d9";
const usdAccountUid = "8d4a9b5b-1e4d-40bc-a687-2caad42f078e";
const syntheticAspsp = {
  name: "Synthetic AIS Bank",
  country: "IT",
  psu_types: ["personal", "business"],
  auth_methods: [
    {
      name: "REDIRECT",
      psu_type: "personal",
      approach: "REDIRECT",
      hidden_method: false,
    },
    {
      name: "REDIRECT",
      psu_type: "business",
      approach: "REDIRECT",
      hidden_method: false,
    },
  ],
  maximum_consent_validity: 15_552_000,
  beta: false,
};

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const requestJson = (init) => {
  if (!init?.body) return {};
  return JSON.parse(
    typeof init.body === "string" ? init.body : String(init.body),
  );
};

const mockProviderFetch = async (input, init = {}) => {
  const inputUrl =
    input instanceof URL
      ? input.href
      : typeof input === "string"
        ? input
        : input.url;
  const url = new URL(inputUrl);
  if (url.origin !== providerApiOrigin) {
    throw new Error("The P06C harness blocks all non-synthetic outbound requests.");
  }

  const method = init.method || "GET";
  providerCalls.push(`${method} ${url.pathname}`);
  const request = requestJson(init);

  if (method === "GET" && url.pathname === "/application") {
    return jsonResponse({
      environment: "SANDBOX",
      active: true,
      redirect_urls: [callbackUrl],
      services: ["AIS"],
    });
  }

  if (method === "GET" && url.pathname === "/aspsps") {
    const country = url.searchParams.get("country");
    const psuType = url.searchParams.get("psu_type");
    return jsonResponse({
      aspsps:
        (!country || country === syntheticAspsp.country) &&
        (!psuType || syntheticAspsp.psu_types.includes(psuType))
          ? [syntheticAspsp]
          : [],
    });
  }

  if (method === "POST" && url.pathname === "/auth") {
    authRequests.set(request.state, request);
    const authorizationUrl = new URL(
      "https://auth.enablebanking.com/ais/start",
    );
    authorizationUrl.searchParams.set("state", request.state);
    authorizationUrl.searchParams.set("redirect_uri", request.redirect_url);
    return jsonResponse({ url: authorizationUrl.href });
  }

  if (method === "POST" && url.pathname === "/sessions") {
    const state = request.code?.startsWith("synthetic-code-")
      ? request.code.slice("synthetic-code-".length)
      : "";
    const authRequest = authRequests.get(state);
    if (!authRequest) return jsonResponse({ message: "Invalid synthetic code" }, 400);
    const sessionId = randomUUID();
    const session = {
      status: "AUTHORIZED",
      access: { valid_until: authRequest.access.valid_until },
      accounts: [eurAccountUid, usdAccountUid],
    };
    providerSessions.set(sessionId, session);
    return jsonResponse({
      session_id: sessionId,
      accounts: [
        {
          uid: eurAccountUid,
          currency: "EUR",
          identification_hash: "synthetic-eur-account-identity",
          identification_hashes: ["synthetic-eur-account-identity"],
          cash_account_type: "CACC",
        },
        {
          uid: usdAccountUid,
          currency: "USD",
          identification_hash: "synthetic-usd-account-identity",
          identification_hashes: ["synthetic-usd-account-identity"],
          cash_account_type: "SVGS",
        },
      ],
      aspsp: { name: syntheticAspsp.name, country: syntheticAspsp.country },
      psu_type: authRequest.psu_type,
      access: {
        valid_until: authRequest.access.valid_until,
        balances: true,
        transactions: true,
      },
    });
  }

  const sessionMatch = url.pathname.match(/^\/sessions\/([0-9a-f-]+)$/i);
  if (sessionMatch && method === "GET") {
    const session = providerSessions.get(sessionMatch[1]);
    return session
      ? jsonResponse(session)
      : jsonResponse({ message: "Not found" }, 404);
  }
  if (sessionMatch && method === "DELETE") {
    const session = providerSessions.get(sessionMatch[1]);
    if (!session) return jsonResponse({ message: "Not found" }, 404);
    providerSessions.set(sessionMatch[1], { ...session, status: "REVOKED" });
    return jsonResponse({ message: "OK" });
  }

  const accountMatch = url.pathname.match(
    /^\/accounts\/([0-9a-f-]+)\/(balances|transactions)$/i,
  );
  if (accountMatch) {
    const [, accountUid, endpoint] = accountMatch;
    const currency = accountUid === eurAccountUid ? "EUR" : "USD";
    if (![eurAccountUid, usdAccountUid].includes(accountUid)) {
      return jsonResponse({ message: "Not found" }, 404);
    }
    if (method === "GET" && endpoint === "balances") {
      return jsonResponse({
        balances: [
          {
            name: "Closing booked",
            balance_type: "CLBD",
            balance_amount: {
              currency,
              amount: currency === "EUR" ? "512.34" : "0.00",
            },
            reference_date: today,
          },
        ],
      });
    }
    if (method === "GET" && endpoint === "transactions") {
      return jsonResponse({
        transactions:
          currency === "EUR"
            ? [
                {
                  status: "BOOK",
                  transaction_amount: { amount: "12.34", currency: "EUR" },
                  credit_debit_indicator: "CRDT",
                  booking_date: today,
                  entry_reference: "synthetic-bank-payment-entry",
                  transaction_id: "synthetic-temporary-payment-id",
                  remittance_information: ["Synthetic bank payment"],
                },
                {
                  status: "PDNG",
                  transaction_amount: { amount: "5.00", currency: "EUR" },
                  credit_debit_indicator: "DBIT",
                  transaction_date: today,
                  transaction_id: "synthetic-pending-payment-id",
                  remittance_information: ["Synthetic pending purchase"],
                },
              ]
            : [],
        continuation_key: null,
      });
    }
  }

  throw new Error(`Unexpected synthetic provider request: ${method} ${url.pathname}`);
};

globalThis.fetch = mockProviderFetch;

const shutdown = () => {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    if (viteProcess && viteProcess.exitCode === null) {
      viteProcess.kill();
      await new Promise((resolve) => {
        viteProcess.once("exit", resolve);
        setTimeout(resolve, 3000).unref();
      });
    }
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (mongoose?.connection.readyState) await mongoose.disconnect();
    await mongo?.stop();
    if (emptyEnvDirectory) {
      await rm(emptyEnvDirectory, { recursive: true, force: true });
    }
  })();
  return shutdownPromise;
};

const waitForStop = (child) =>
  new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
    child.once("error", resolve);
    child.once("exit", resolve);
  });

const createUser = async (User, { name, email, isAdmin = false }) =>
  User.create({ name, email, password: syntheticPassword, isAdmin });

const createWorkspace = async (
  user,
  { name, type = "shared", role = "member", modules = [] },
  { tenantService, membershipRepository, entitlementRepository },
) => {
  const tenant =
    type === "personal"
      ? await tenantService.createPersonalTenant(user._id, name)
      : await tenantService.createSharedTenant(name);
  await membershipRepository.create({
    userId: user._id,
    tenantId: tenant._id,
    role,
  });
  await Promise.all(
    modules.map((moduleKey) =>
      entitlementRepository.create({ tenantId: tenant._id, moduleKey }),
    ),
  );
  return tenant;
};

const seedSyntheticData = async () => {
  const [
    { default: User },
    { default: Session },
    { default: SiteContent },
    { Tenant },
    { Membership },
    { Entitlement },
    { tenantService },
    { membershipRepository },
    { entitlementRepository },
    { readLocaleDocuments },
    { default: FinanceAccount },
    { default: FinanceTransaction },
  ] = await Promise.all([
    import("../models/User.js"),
    import("../models/Session.js"),
    import("../models/SiteContent.js"),
    import("../life/core/tenantRepository.js"),
    import("../life/core/membershipRepository.js"),
    import("../life/core/entitlementRepository.js"),
    import("../life/core/tenantService.js"),
    import("../life/core/membershipRepository.js"),
    import("../life/core/entitlementRepository.js"),
    import("./seedSiteContent.js"),
    import("../life/finance/models/financeAccountSchema.js"),
    import("../life/finance/models/financeTransactionSchema.js"),
  ]);
  const stores = {
    tenantService,
    membershipRepository,
    entitlementRepository,
  };
  await Promise.all(
    [
      User,
      Session,
      SiteContent,
      Tenant,
      Membership,
      Entitlement,
      FinanceAccount,
      FinanceTransaction,
    ].map((model) => model.init()),
  );

  const owner = await createUser(User, {
    name: "Synthetic Banking Owner",
    email: "banking-owner@example.test",
  });
  const financeWorkspace = await createWorkspace(
    owner,
    {
      name: "Synthetic Finance workspace",
      type: "personal",
      role: "owner",
      modules: ["finance"],
    },
    stores,
  );
  await createWorkspace(
    owner,
    {
      name: "Synthetic workspace without Finance",
      role: "owner",
      modules: [],
    },
    stores,
  );

  const member = await createUser(User, {
    name: "Synthetic Finance Member",
    email: "banking-member@example.test",
  });
  await createWorkspace(
    member,
    {
      name: "Synthetic member Finance workspace",
      type: "personal",
      role: "member",
      modules: ["finance"],
    },
    stores,
  );
  await createUser(User, {
    name: "Synthetic Administrator Without Membership",
    email: "banking-admin-no-membership@example.test",
    isAdmin: true,
  });
  await createUser(User, {
    name: "Synthetic User Without Membership",
    email: "banking-no-membership@example.test",
  });

  const account = await FinanceAccount.create({
    tenantId: financeWorkspace._id,
    name: "Synthetic checking",
    type: "checking",
    currency: "EUR",
    openingBalanceMinor: 50_000,
    openingDate: new Date(Date.now() - 90 * 86_400_000)
      .toISOString()
      .slice(0, 10),
    createdBy: owner._id,
    updatedBy: owner._id,
  });
  const { createEventCandidateFingerprint } = await import(
    "../life/finance/domain/deduplication.js"
  );
  await FinanceTransaction.create({
    tenantId: financeWorkspace._id,
    accountId: account._id,
    amountMinor: 1234,
    currency: "EUR",
    direction: "increase",
    bookingDate: today,
    description: "Synthetic bank payment",
    cashflowKind: "income",
    cashflowMinor: 1234,
    status: "booked",
    origin: "manual",
    eventCandidateFingerprint: createEventCandidateFingerprint({
      tenantId: String(financeWorkspace._id),
      accountId: String(account._id),
      bookingDate: today,
      amountMinor: 1234,
      currency: "EUR",
      description: "Synthetic bank payment",
    }),
    createdBy: owner._id,
    updatedBy: owner._id,
  });

  const localeDocuments = await readLocaleDocuments();
  await SiteContent.insertMany(
    localeDocuments.map(({ locale, content }) => ({ locale, content })),
  );
  return { financeWorkspace };
};

const waitForHarness = async () => {
  const deadline = Date.now() + 120_000;
  let lastError;
  while (Date.now() < deadline) {
    if (viteProcess?.exitCode !== null && viteProcess?.exitCode !== undefined) {
      throw new Error(`Synthetic Vite client exited with ${viteProcess.exitCode}.`);
    }
    try {
      const [frontend, csrf, content] = await Promise.all([
        localFetch(appUrl),
        localFetch(`${apiUrl}/auth/csrf`, {
          headers: { Origin: appUrl },
          signal: AbortSignal.timeout(3000),
        }),
        localFetch(`${apiUrl}/content/gb`, {
          headers: { Origin: appUrl },
          signal: AbortSignal.timeout(3000),
        }),
      ]);
      if (frontend.status === 200 && csrf.status === 200 && content.status === 200) {
        return;
      }
      lastError = new Error(
        `Harness HTTP preflight returned ${frontend.status}/${csrf.status}/${content.status}.`,
      );
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("The synthetic P06C browser harness did not become ready.", {
    cause: lastError,
  });
};

const start = async () => {
  today = new Date().toISOString().slice(0, 10);
  authRequests = new Map();
  providerSessions = new Map();
  providerCalls = [];
  emptyEnvDirectory = await mkdtemp(
    path.join(tmpdir(), "life2-p06c-empty-env-"),
  );
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  mongo = await MongoMemoryReplSet.create({
    binary: { version: "7.0.14" },
    instance: { dbName: "life2_p06c_browser" },
    replSet: { count: 1 },
  });
  process.env.MONGODB_URI = mongo.getUri();
  ({ default: mongoose } = await import("mongoose"));
  await mongoose.connect(process.env.MONGODB_URI);
  const { financeWorkspace } = await seedSyntheticData();
  const { default: app } = await import("../app.js");

  server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(5002, "127.0.0.1", resolve);
  });

  const childEnvironment = { ...process.env };
  for (const name of [
    "P06C_TEST_PASSWORD",
    "MONGODB_URI",
    "APP_ORIGINS",
    "LOGIN_RATE_LIMIT_SECRET",
    "EMAIL_USER",
    "EMAIL_PASS",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
  ]) {
    delete childEnvironment[name];
  }
  for (const name of Object.keys(childEnvironment)) {
    if (name.startsWith("VITE_") || name.startsWith("ENABLE_BANKING_")) {
      delete childEnvironment[name];
    }
  }
  childEnvironment.NODE_ENV = "development";
  childEnvironment.VITE_API_URL = apiUrl;
  childEnvironment.LIFE2_P03_EMPTY_ENV = emptyEnvDirectory;

  viteProcess = spawn(
    process.execPath,
    [
      path.join(projectRoot, "node_modules", "vite", "bin", "vite.js"),
      "--host",
      "127.0.0.1",
      "--port",
      "5174",
      "--strictPort",
      "--config",
      "vite.p03.test.config.js",
    ],
    {
      cwd: projectRoot,
      env: childEnvironment,
      stdio: "inherit",
    },
  );
  viteProcess.once("error", (error) => {
    console.error("Unable to start the isolated P06C Vite client:", error.message);
    process.exitCode = 1;
    void shutdown();
  });
  viteProcess.once("exit", (code) => {
    if (shutdownPromise) return;
    if (code !== 0) {
      console.error(`The isolated P06C Vite client exited with code ${code}.`);
      process.exitCode = code || 1;
    }
    void shutdown();
  });

  await waitForHarness();
  process.env.P06C_TEST_PASSWORD = "";
  console.log("Synthetic Express API: http://127.0.0.1:5002");
  console.log(`Life2.0 Finance browser app: ${appUrl}`);
  console.log("Synthetic logins: banking-owner@example.test, banking-member@example.test");
  console.log("Synthetic bank: Synthetic AIS Bank (IT); outbound provider calls are intercepted.");
  console.log(`Synthetic Finance workspace seeded: ${financeWorkspace.name}`);
  await waitForStop(viteProcess);
};

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    void shutdown();
  });
}

try {
  await start();
} catch (error) {
  console.error("Unable to start the synthetic P06C browser harness:", error);
  process.exitCode = 1;
} finally {
  await shutdown();
}
