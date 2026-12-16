import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const testPassword = process.env.P05B_TEST_PASSWORD;

if (typeof testPassword !== "string" || testPassword.length < 12) {
  throw new Error(
    "Set P05B_TEST_PASSWORD to a temporary synthetic password of at least 12 characters.",
  );
}

for (const name of Object.keys(process.env)) {
  if (name.startsWith("VITE_")) delete process.env[name];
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
process.env.APP_ORIGINS = "http://127.0.0.1:5173";

let mongo;
let mongoose;
let server;
let viteProcess;
let emptyEnvDirectory;
let shutdownPromise;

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

const createSyntheticUser = async (User, { name, email, isAdmin = false }) =>
  User.create({ name, email, password: testPassword, isAdmin });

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
    { default: JournalEntry },
    { default: JournalProfile },
    { tenantService },
    { membershipRepository },
    { entitlementRepository },
    { readLocaleDocuments },
  ] = await Promise.all([
    import("../models/User.js"),
    import("../models/Session.js"),
    import("../models/SiteContent.js"),
    import("../life/core/tenantRepository.js"),
    import("../life/core/membershipRepository.js"),
    import("../life/core/entitlementRepository.js"),
    import("../life/journal/models/journalEntrySchema.js"),
    import("../life/journal/models/journalProfileSchema.js"),
    import("../life/core/tenantService.js"),
    import("../life/core/membershipRepository.js"),
    import("../life/core/entitlementRepository.js"),
    import("./seedSiteContent.js"),
  ]);
  const stores = {
    tenantService,
    membershipRepository,
    entitlementRepository,
  };

  await Promise.all([
    User.init(),
    Session.init(),
    SiteContent.init(),
    Tenant.init(),
    Membership.init(),
    Entitlement.init(),
    JournalEntry.init(),
    JournalProfile.init(),
  ]);

  const financeOwner = await createSyntheticUser(User, {
    name: "Synthetic Finance Owner",
    email: "finance-owner@example.test",
  });
  const financeWorkspace = await createWorkspace(
    financeOwner,
    {
      name: "Finance workspace",
      type: "personal",
      role: "owner",
      modules: ["finance"],
    },
    stores,
  );
  const noFinanceWorkspace = await createWorkspace(
    financeOwner,
    {
      name: "Workspace without Finance",
      role: "owner",
      modules: [],
    },
    stores,
  );
  const alternateFinanceWorkspace = await createWorkspace(
    financeOwner,
    {
      name: "Alternate Finance workspace",
      role: "owner",
      modules: ["finance"],
    },
    stores,
  );

  const financeMember = await createSyntheticUser(User, {
    name: "Synthetic Finance Member",
    email: "finance-member@example.test",
  });
  await createWorkspace(
    financeMember,
    {
      name: "Finance member workspace",
      type: "personal",
      role: "member",
      modules: ["finance"],
    },
    stores,
  );

  const journalOwner = await createSyntheticUser(User, {
    name: "Synthetic Journal Owner",
    email: "journal-owner@example.test",
  });
  const journalWorkspace = await createWorkspace(
    journalOwner,
    {
      name: "Journal workspace",
      type: "personal",
      role: "owner",
      modules: ["journal"],
    },
    stores,
  );
  const noJournalWorkspace = await createWorkspace(
    journalOwner,
    {
      name: "Workspace without Journal",
      role: "owner",
      modules: [],
    },
    stores,
  );
  const journalTimezone = "Europe/Rome";
  const journalDate = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: journalTimezone,
    year: "numeric",
  })
    .formatToParts(new Date())
    .reduce(
      (parts, { type, value }) => ({ ...parts, [type]: value }),
      {},
    );
  const currentJournalDate = `${journalDate.year}-${journalDate.month}-${journalDate.day}`;
  const journalProfile = await JournalProfile.create({
    tenantId: journalWorkspace._id,
    userId: journalOwner._id,
    timezone: journalTimezone,
    version: 1,
    habits: [
      {
        name: "Morning reading",
        frequencyPerWeek: 5,
        status: "active",
        sortOrder: 0,
      },
    ],
  });
  await JournalEntry.create({
    tenantId: journalWorkspace._id,
    userId: journalOwner._id,
    journalDate: currentJournalDate,
    timezone: journalTimezone,
    status: "draft",
    version: 1,
    habitResponses: [
      {
        habitId: String(journalProfile.habits[0]._id),
        labelSnapshot: "Morning reading",
        value: "yes",
      },
    ],
    wellbeing: {
      sleepHours: 7.5,
      waterLiters: 2.25,
      steps: 8000,
      workoutMinutes: 30,
      energy: 7,
    },
    mood: ["focused"],
    notes: "Synthetic P08 browser fixture",
  });

  if (process.env.P09_BROWSER_FIXTURES === "1") {
    const [{ default: ProductivityTask }, { default: ProductivityOccurrence }] =
      await Promise.all([
        import("../life/productivity/models/productivityTask.js"),
        import("../life/productivity/models/productivityOccurrence.js"),
      ]);
    await Promise.all([ProductivityTask.init(), ProductivityOccurrence.init()]);
    const owner = await createSyntheticUser(User, {
      name: "Synthetic Productivity Owner",
      email: "productivity-owner@example.test",
    });
    const member = await createSyntheticUser(User, {
      name: "Synthetic Productivity Member",
      email: "productivity-member@example.test",
    });
    const shared = await createWorkspace(owner, {
      name: "Productivity shared workspace",
      role: "owner",
      modules: ["productivity"],
    }, stores);
    await membershipRepository.create({
      tenantId: shared._id,
      userId: member._id,
      role: "member",
    });
    await createWorkspace(owner, {
      name: "Workspace without Productivity",
      role: "owner",
      modules: [],
    }, stores);
    for (const [name, email] of [
      ["Synthetic Productivity Only", "productivity-only@example.test"],
      ["Synthetic Productivity Other", "productivity-other@example.test"],
    ]) {
      const user = await createSyntheticUser(User, { name, email });
      await createWorkspace(user, {
        name: `${name} workspace`,
        type: "personal",
        role: "owner",
        modules: ["productivity"],
      }, stores);
    }
    console.log("Synthetic P09 accounts: productivity-owner@example.test, productivity-member@example.test, productivity-only@example.test, productivity-other@example.test");
  }

  if (process.env.P10_BROWSER_FIXTURES === "1") {
    const [{ default: HealthProfile }, { default: HealthBodyMeasurement }, { default: HealthGoal }] =
      await Promise.all([
        import("../life/health/models/healthProfile.js"),
        import("../life/health/models/healthBodyMeasurement.js"),
        import("../life/health/models/healthGoal.js"),
      ]);
    await Promise.all([HealthProfile.init(), HealthBodyMeasurement.init(), HealthGoal.init()]);
    const owner = await createSyntheticUser(User, {
      name: "Synthetic Health Owner", email: "health-owner@example.test",
    });
    const member = await createSyntheticUser(User, {
      name: "Synthetic Health Member", email: "health-member@example.test",
    });
    const shared = await createWorkspace(owner, {
      name: "Health shared workspace", role: "owner", modules: ["health", "journal"],
    }, stores);
    await JournalEntry.create({
      tenantId: shared._id,
      userId: owner._id,
      journalDate: currentJournalDate,
      timezone: journalTimezone,
      wellbeing: { sleepHours: 8, waterLiters: 2, steps: 9000, workoutMinutes: 60 },
      reflections: { gratitude: "Synthetic private Health browser reflection" },
    });
    await membershipRepository.create({ tenantId: shared._id, userId: member._id, role: "member" });
    await createWorkspace(owner, {
      name: "Health-only workspace", role: "owner", modules: ["health"],
    }, stores);
    await createWorkspace(owner, {
      name: "Journal-only workspace", role: "owner", modules: ["journal"],
    }, stores);
    await createWorkspace(owner, {
      name: "Workspace without Health", role: "owner", modules: [],
    }, stores);
    console.log("Synthetic P10 accounts: health-owner@example.test, health-member@example.test");
  }

  if (process.env.P11_BROWSER_FIXTURES === "1") {
    const owner = await createSyntheticUser(User, {
      name: "Synthetic Integrated Owner", email: "integrated-owner@example.test",
    });
    const member = await createSyntheticUser(User, {
      name: "Synthetic Integrated Member", email: "integrated-member@example.test",
    });
    const shared = await createWorkspace(owner, {
      name: "Integrated workspace", role: "owner",
      modules: ["finance", "journal", "productivity", "health"],
    }, stores);
    await membershipRepository.create({ tenantId: shared._id, userId: member._id, role: "member" });
    await createWorkspace(owner, {
      name: "Alternate integrated workspace", role: "owner",
      modules: ["finance", "journal", "productivity", "health"],
    }, stores);
    await createWorkspace(owner, {
      name: "Integrated Journal-only workspace", role: "owner", modules: ["journal"],
    }, stores);
    console.log("Synthetic P11 accounts: integrated-owner@example.test, integrated-member@example.test");
  }

  await createSyntheticUser(User, {
    name: "Synthetic Admin Without Membership",
    email: "admin-no-workspace@example.test",
    isAdmin: true,
  });

  const localeDocuments = await readLocaleDocuments();
  await SiteContent.insertMany(
    localeDocuments.map(({ locale, content }) => ({ locale, content })),
  );

  return {
    alternateFinanceWorkspace,
    financeWorkspace,
    journalWorkspace,
    noFinanceWorkspace,
    noJournalWorkspace,
  };
};

const start = async () => {
  emptyEnvDirectory = await mkdtemp(path.join(tmpdir(), "life2-p05b-env-"));
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  mongo = await MongoMemoryReplSet.create({
    binary: { version: "7.0.14" },
    instance: { dbName: "life2_p05b_browser" },
    replSet: { count: 1 },
  });

  process.env.MONGODB_URI = mongo.getUri();
  ({ default: mongoose } = await import("mongoose"));
  await mongoose.connect(process.env.MONGODB_URI);

  const {
    alternateFinanceWorkspace,
    financeWorkspace,
    journalWorkspace,
    noFinanceWorkspace,
    noJournalWorkspace,
  } = await seedSyntheticData();
  const { default: app } = await import("../app.js");

  server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(5001, "127.0.0.1", resolve);
  });

  const childEnvironment = { ...process.env };
  for (const name of [
    "P05B_TEST_PASSWORD",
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
    if (name.startsWith("VITE_")) delete childEnvironment[name];
  }
  childEnvironment.NODE_ENV = "development";
  childEnvironment.VITE_API_URL = "http://127.0.0.1:5001/api";
  childEnvironment.LIFE2_P03_EMPTY_ENV = emptyEnvDirectory;

  viteProcess = spawn(
    process.execPath,
    [
      path.join(projectRoot, "node_modules", "vite", "bin", "vite.js"),
      "--host",
      "127.0.0.1",
      "--port",
      "5173",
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
    console.error("Unable to start the isolated Vite client:", error.message);
    process.exitCode = 1;
    void shutdown();
  });
  viteProcess.once("exit", (code) => {
    if (shutdownPromise) return;
    if (code !== 0) {
      console.error(`The isolated Vite client exited with code ${code}.`);
      process.exitCode = code || 1;
    }
    void shutdown();
  });

  process.env.P05B_TEST_PASSWORD = "";
  console.log("Synthetic Express API: http://127.0.0.1:5001");
  console.log("Life2.0 Finance browser app: http://127.0.0.1:5173");
  console.log(
    "Synthetic accounts use P05B_TEST_PASSWORD. Login: finance-owner@example.test, finance-member@example.test, admin-no-workspace@example.test",
  );
  console.log(
    `Synthetic workspaces seeded: ${financeWorkspace.name}, ${noFinanceWorkspace.name}, ${alternateFinanceWorkspace.name}`,
  );
  console.log(
    `Synthetic Journal workspaces seeded: ${journalWorkspace.name}, ${noJournalWorkspace.name}; login: journal-owner@example.test`,
  );

  await waitForStop(viteProcess);
};

try {
  await start();
} catch (error) {
  console.error("Unable to start the synthetic P05B browser harness:", error);
  process.exitCode = 1;
} finally {
  await shutdown();
}
