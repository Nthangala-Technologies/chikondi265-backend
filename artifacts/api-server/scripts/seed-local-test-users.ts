import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  assertValidRegistrationPassword,
} from "../src/modules/auth/registration-validation.ts";
import { hashPassword } from "../src/modules/auth/security.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for local test seeding.");
}

const targetUrl = new URL(databaseUrl);
const targetHost = targetUrl.host.toLowerCase();
const targetDatabase = decodeURIComponent(targetUrl.pathname.replace(/^\/+/, ""))
  .split("/")[0]
  .toLowerCase();
const productionUrl = process.env.CHIKONDI_PROD_DATABASE_URL;
const productionHost = productionUrl
  ? new URL(productionUrl).host.toLowerCase()
  : null;
const knownProductionHosts = new Set(["102.202.46.218:9876"]);
const knownProductionDatabases = new Set(["chikondi265", "zachikondi"]);

if (
  process.env.NODE_ENV === "production" ||
  (productionHost && targetHost === productionHost) ||
  knownProductionHosts.has(targetHost) ||
  knownProductionDatabases.has(targetDatabase)
) {
  console.error(
    "Refusing to seed: DATABASE_URL matches a production environment or known production database.",
  );
  process.exit(1);
}

const password =
  process.env.LOCAL_TEST_PASSWORD ?? process.env.QA_TEST_PASSWORD;
if (!password) {
  throw new Error(
    "LOCAL_TEST_PASSWORD or QA_TEST_PASSWORD must be configured for local seeding.",
  );
}
assertValidRegistrationPassword(password);

// This auth model has no email_verified column or email-verification gate.
const seedAccounts = [
  {
    email: "test1@chikondi.local",
    firstName: "Test",
    lastName: "One",
    username: "test1_local",
    gender: "male" as const,
    subscribed: true,
  },
  {
    email: "test2@chikondi.local",
    firstName: "Test",
    lastName: "Two",
    username: "test2_local",
    gender: "female" as const,
    subscribed: false,
  },
];

const passwordHash = await hashPassword(password);
const { db, profilesTable, subscriptionPlansTable, subscriptionsTable, usersTable, pool } =
  await import("@workspace/db");
const summary: string[] = [];

try {
  for (const account of seedAccounts) {
    const result = await db.transaction(async (transaction) => {
      const [existing] = await transaction
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.email, account.email))
        .limit(1);

      if (existing) {
        return `SKIPPED (exists): ${account.email}`;
      }

      const [user] = await transaction
        .insert(usersTable)
        .values({
          authProvider: "password",
          authSubject: randomUUID(),
          email: account.email,
          passwordHash,
          status: "active",
        })
        .returning({ id: usersTable.id });

      await transaction.insert(profilesTable).values({
        userId: user.id,
        username: account.username,
        displayName: `${account.firstName} ${account.lastName}`,
        birthDate: "1995-01-01",
        gender: account.gender,
        city: "Lilongwe",
        countryCode: "MW",
        bio: "Local test account for development only.",
        interests: ["music", "reading"],
        intention: "long-term",
      });

      if (account.subscribed) {
        const [monthlyPlan] = await transaction
          .select({ plan: subscriptionPlansTable.plan })
          .from(subscriptionPlansTable)
          .where(eq(subscriptionPlansTable.plan, "monthly"))
          .limit(1);

        if (!monthlyPlan) {
          throw new Error("The local monthly subscription plan is missing.");
        }

        const startedAt = new Date();
        const expiresAt = new Date(startedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
        await transaction.insert(subscriptionsTable).values({
          userId: user.id,
          plan: "monthly",
          status: "active",
          startedAt,
          expiresAt,
          provider: "local-seed",
        });
      }

      return account.subscribed
        ? `CREATED: ${account.email} (subscribed: monthly)`
        : `CREATED: ${account.email} (no subscription)`;
    });

    summary.push(result);
  }
} finally {
  await pool.end();
}

for (const line of summary) {
  console.log(line);
}
