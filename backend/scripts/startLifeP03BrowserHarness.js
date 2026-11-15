import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const testPassword = process.env.P03_TEST_PASSWORD;

if (typeof testPassword !== "string" || testPassword.length < 12) {
  throw new Error(
    "Set P03_TEST_PASSWORD to a temporary synthetic password of at least 12 characters.",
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
  ]);

  const allModulesUser = await createSyntheticUser(User, {
    name: "Synthetic All Modules",
    email: "all-modules@example.test",
  });
  const allModulesWorkspace = await createWorkspace(
    allModulesUser,
    {
      name: "All modules",
      type: "personal",
      role: "owner",
      modules: ["finance", "productivity", "health", "journal"],
    },
    stores,
  );
  const financeWorkspace = await createWorkspace(
    allModulesUser,
    {
      name: "Finance workspace",
      role: "member",
      modules: ["finance"],
    },
    stores,
  );

  const financeOnlyUser = await createSyntheticUser(User, {
    name: "Synthetic Finance Only",
    email: "finance-only@example.test",
  });
  await createWorkspace(
    financeOnlyUser,
    {
      name: "Finance only",
      type: "personal",
      role: "owner",
      modules: ["finance"],
    },
    stores,
  );

  await createSyntheticUser(User, {
    name: "Synthetic Admin Without Membership",
    email: "admin-no-workspace@example.test",
    isAdmin: true,
  });

  const memberUser = await createSyntheticUser(User, {
    name: "Synthetic Workspace Member",
    email: "workspace-member@example.test",
  });
  await createWorkspace(
    memberUser,
    {
      name: "Member workspace",
      role: "member",
      modules: ["finance"],
    },
    stores,
  );

  const localeDocuments = await readLocaleDocuments();
  await SiteContent.insertMany(
    localeDocuments.map(({ locale, content }) => ({ locale, content })),
  );

  return { allModulesWorkspace, financeWorkspace };
};

const start = async () => {
  emptyEnvDirectory = await mkdtemp(path.join(tmpdir(), "life2-p03-env-"));
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  mongo = await MongoMemoryServer.create({
    binary: { version: "7.0.14" },
    instance: { dbName: "life2_p03_browser" },
  });

  process.env.MONGODB_URI = mongo.getUri();
  ({ default: mongoose } = await import("mongoose"));
  await mongoose.connect(process.env.MONGODB_URI);

  const { allModulesWorkspace, financeWorkspace } =
    await seedSyntheticData();
  const { default: app } = await import("../app.js");

  server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(5001, "127.0.0.1", resolve);
  });

  const childEnvironment = { ...process.env };
  delete childEnvironment.P03_TEST_PASSWORD;
  delete childEnvironment.MONGODB_URI;
  delete childEnvironment.APP_ORIGINS;
  delete childEnvironment.LOGIN_RATE_LIMIT_SECRET;
  delete childEnvironment.EMAIL_USER;
  delete childEnvironment.EMAIL_PASS;
  delete childEnvironment.GOOGLE_CLIENT_ID;
  delete childEnvironment.GOOGLE_CLIENT_SECRET;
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

  process.env.P03_TEST_PASSWORD = "";
  console.log("Synthetic Express API: http://127.0.0.1:5001");
  console.log("Life2.0 browser app: http://127.0.0.1:5173");
  console.log("Synthetic accounts all use the P03_TEST_PASSWORD you supplied.");
  console.log(
    "Accounts: all-modules@example.test, finance-only@example.test, admin-no-workspace@example.test, workspace-member@example.test",
  );
  console.log(
    `Synthetic workspaces seeded: ${allModulesWorkspace.name}, ${financeWorkspace.name}`,
  );

  await waitForStop(viteProcess);
};

try {
  await start();
} catch (error) {
  console.error("Unable to start the synthetic P03 browser harness:", error.message);
  process.exitCode = 1;
} finally {
  await shutdown();
}
