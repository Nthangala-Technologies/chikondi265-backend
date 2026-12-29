import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import pg from "pg";

const { Client } = pg;
const apiRequire = createRequire(
  new URL("../../../artifacts/api-server/package.json", import.meta.url),
);
const argon2 = apiRequire("argon2");

const databaseUrl = process.env.DATABASE_URL;
const password = process.env.QA_TEST_PASSWORD;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required.");
}
if (!password) {
  throw new Error("QA_TEST_PASSWORD is required.");
}

const target = new URL(databaseUrl);
const targetDatabase = decodeURIComponent(target.pathname.replace(/^\//, ""));
console.log(
  `Seed target: ${target.hostname}:${target.port || "5432"}/${targetDatabase}`,
);

const names = [
  "Chikondi", "Thandiwe", "Mphatso", "Tamandani", "Limbani",
  "Chisomo", "Takondwa", "Dalitso", "Madalitso", "Yamikani",
  "Wezi", "Kondwani", "Tiyamike", "Alinafe", "Pemphero",
  "Tawonga", "Chifundo", "Mavuto", "Zikomo", "Thoko",
];
const surnames = [
  "Phiri", "Banda", "Mbewe", "Chirwa", "Gondwe",
  "Zulu", "Nyirenda", "Kamanga", "Moyo", "Tembo",
  "Nkhoma", "Nthala", "Chiumia", "Manda", "Kachale",
  "Mvula", "Kalulu", "Mkandawire", "Msiska", "Nyasulu",
];
const cities = [
  "Lilongwe", "Blantyre", "Mzuzu", "Zomba", "Kasungu",
  "Mangochi", "Karonga", "Dedza", "Nkhotakota", "Mulanje",
  "Salima", "Ntcheu", "Balaka", "Thyolo", "Mchinji",
  "Nsanje", "Rumphi", "Nkhata Bay", "Dowa", "Chikwawa",
];
const intentions = [
  "long-term", "short-term", "casual",
  "friendship", "marriage", "unsure",
];
const interestPool = [
  "music", "football", "cooking", "church", "travel", "reading",
  "farming", "business", "photography", "dancing", "movies", "hiking",
];
const messageBodies = [
  "Hey! How's your day going?",
  "Not bad, just finished work. How about you?",
  "Same here. What are you up to this weekend?",
  "Probably visiting family. What about you?",
  "That sounds nice. Let me know if you're free Sunday.",
];

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function shuffle(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function stableUuid(value) {
  const bytes = createHash("sha1").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

function birthDateForAge(age, now) {
  const birthYear = now.getUTCFullYear() - age;
  const month = now.getUTCMonth();
  const day = Math.min(now.getUTCDate(), 28);
  return new Date(Date.UTC(birthYear, month, day)).toISOString().slice(0, 10);
}

function demoProfile(index, now, random) {
  const interestCount = 3 + (index % 3);
  const interests = Array.from({ length: interestCount }, (_, offset) => (
    interestPool[(index * 3 + offset * 2) % interestPool.length]
  ));
  const city = cities[index];
  const bio = `I enjoy ${interests.slice(0, 3).join(", ")}, family time, and exploring ${city}. I value honest conversation and hope to meet someone kind.`;
  if (bio.length < 60 || bio.length > 140) {
    throw new Error(`Generated bio length is invalid for demo-${index + 1}.`);
  }

  return {
    number: index + 1,
    email: `demo-${String(index + 1).padStart(2, "0")}@chikondi.test`,
    authSubject: `seed-demo-${String(index + 1).padStart(2, "0")}`,
    displayName: `${names[index]} ${surnames[index]}`,
    birthDate: birthDateForAge(22 + Math.floor(random() * 17), now),
    city,
    bio,
    interests,
    intention: intentions[index % intentions.length],
  };
}

function ageInHours(hours, now) {
  return new Date(now.getTime() - hours * 60 * 60 * 1000);
}

const counts = {
  users: { inserted: 0, skipped: 0 },
  profiles: { inserted: 0, skipped: 0 },
  preferences: { inserted: 0, skipped: 0 },
  photos: { inserted: 0, skipped: 0 },
  swipes: { inserted: 0, skipped: 0 },
  connections: { inserted: 0, skipped: 0 },
  payments: { inserted: 0, skipped: 0 },
  messages: { inserted: 0, skipped: 0 },
  views: { inserted: 0, skipped: 0 },
};

const passwordHash = await argon2.hash(password, {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
});

const client = new Client({ connectionString: databaseUrl });
let profileViewsExisted = false;
client.on("notice", (notice) => {
  if (notice.message?.includes('relation "profile_views" already exists')) {
    profileViewsExisted = true;
  }
});

try {
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query("SET LOCAL statement_timeout = '60s'");

  await client.query(`
    CREATE TABLE IF NOT EXISTS public.profile_views (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      viewer_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      viewed_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await client.query(`
    CREATE INDEX IF NOT EXISTS profile_views_viewed_idx
    ON public.profile_views (viewed_user_id, created_at DESC)
  `);
  await client.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS profile_views_daily_idx
    ON public.profile_views (
      viewer_user_id,
      viewed_user_id,
      ((created_at AT TIME ZONE 'UTC')::date)
    )
  `);

  const now = new Date();
  const profileRandom = makeRandom(0x2652026);
  const demoProfiles = names.map((_, index) => (
    demoProfile(index, now, profileRandom)
  ));
  const userIds = [];

  for (const profile of demoProfiles) {
    const inserted = await client.query(
      `INSERT INTO public.users
         (auth_provider, auth_subject, email, password_hash, status)
       VALUES ('password', $1, $2, $3, 'active')
       ON CONFLICT (auth_provider, auth_subject) DO NOTHING
       RETURNING id`,
      [profile.authSubject, profile.email, passwordHash],
    );

    let userId = inserted.rows[0]?.id;
    if (userId) {
      counts.users.inserted += 1;
    } else {
      const existing = await client.query(
        `SELECT id, auth_provider
         FROM public.users
         WHERE email = $1`,
        [profile.email],
      );
      if (!existing.rows[0] || existing.rows[0].auth_provider !== "password") {
        throw new Error(`Could not safely resolve ${profile.email}.`);
      }
      userId = existing.rows[0].id;
      counts.users.skipped += 1;
    }
    userIds.push(userId);

    const savedProfile = await client.query(
      `INSERT INTO public.profiles
         (user_id, display_name, birth_date, city, country_code, bio,
          interests, intention, visibility_status)
       VALUES ($1, $2, $3, $4, 'MW', $5, $6, $7, 'active')
       ON CONFLICT (user_id) DO NOTHING
       RETURNING user_id`,
      [
        userId,
        profile.displayName,
        profile.birthDate,
        profile.city,
        profile.bio,
        profile.interests,
        profile.intention,
      ],
    );
    counts.profiles[savedProfile.rowCount ? "inserted" : "skipped"] += 1;

    const preferences = await client.query(
      `INSERT INTO public.user_preferences (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING user_id`,
      [userId],
    );
    counts.preferences[preferences.rowCount ? "inserted" : "skipped"] += 1;

    const photo = await client.query(
      `INSERT INTO public.profile_photos
         (user_id, object_key, position, moderation_status)
       VALUES ($1, $2, 0, 'approved')
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [userId, `demo/avatar-${profile.number}.jpg`],
    );
    counts.photos[photo.rowCount ? "inserted" : "skipped"] += 1;
  }

  const swipeRandom = makeRandom(0x51a1e);
  const allPairs = [];
  for (let left = 0; left < userIds.length; left += 1) {
    for (let right = left + 1; right < userIds.length; right += 1) {
      allPairs.push([left, right]);
    }
  }
  const shuffledPairs = shuffle(allPairs, swipeRandom);
  const mutualPairSpecs = shuffledPairs.slice(0, 15);
  const passPairSpecs = shuffledPairs.slice(15, 25);
  const swipeSpecs = [];

  for (const [index, [left, right]] of mutualPairSpecs.entries()) {
    if (index < 5) {
      const superFirst = swipeRandom() < 0.5;
      swipeSpecs.push(
        { actor: superFirst ? left : right, target: superFirst ? right : left, action: "super" },
        { actor: superFirst ? right : left, target: superFirst ? left : right, action: "like" },
      );
    } else {
      swipeSpecs.push(
        { actor: left, target: right, action: "like" },
        { actor: right, target: left, action: "like" },
      );
    }
  }
  for (const [left, right] of passPairSpecs) {
    const forward = swipeRandom() < 0.5;
    swipeSpecs.push({
      actor: forward ? left : right,
      target: forward ? right : left,
      action: "pass",
    });
  }

  const swipeTotals = swipeSpecs.reduce((totals, swipe) => {
    totals[swipe.action] += 1;
    return totals;
  }, { like: 0, pass: 0, super: 0 });
  if (
    swipeSpecs.length !== 40 ||
    swipeTotals.like !== 25 ||
    swipeTotals.pass !== 10 ||
    swipeTotals.super !== 5
  ) {
    throw new Error("Generated swipe totals do not match the requested counts.");
  }

  for (const swipe of swipeSpecs) {
    const result = await client.query(
      `INSERT INTO public.swipes
         (actor_user_id, target_user_id, action)
       VALUES ($1, $2, $3)
       ON CONFLICT (actor_user_id, target_user_id) DO NOTHING
       RETURNING actor_user_id`,
      [userIds[swipe.actor], userIds[swipe.target], swipe.action],
    );
    counts.swipes[result.rowCount ? "inserted" : "skipped"] += 1;
  }

  const mutuals = await client.query(
    `SELECT s.actor_user_id AS user_a, s.target_user_id AS user_b
     FROM public.swipes s
     JOIN public.swipes reciprocal
       ON reciprocal.actor_user_id = s.target_user_id
      AND reciprocal.target_user_id = s.actor_user_id
     WHERE s.actor_user_id = ANY($1::uuid[])
       AND s.target_user_id = ANY($1::uuid[])
       AND s.actor_user_id < s.target_user_id
       AND s.action IN ('like', 'super')
       AND reciprocal.action IN ('like', 'super')
     ORDER BY s.actor_user_id, s.target_user_id
     LIMIT 15`,
    [userIds],
  );
  if (mutuals.rowCount !== 15) {
    throw new Error(
      `Expected 15 mutual-like pairs, found ${mutuals.rowCount}; transaction rolled back.`,
    );
  }

  const connectionRandom = makeRandom(0xc011ec7);
  const connectionRows = [];
  for (const [index, pair] of mutuals.rows.entries()) {
    const matchedAt = ageInHours(
      (1 + Math.floor(connectionRandom() * 14)) * 24,
      now,
    );
    const inserted = await client.query(
      `INSERT INTO public.connections
         (user_low_id, user_high_id, status, matched_at)
       VALUES ($1, $2, 'matched', $3)
       ON CONFLICT (user_low_id, user_high_id) DO NOTHING
       RETURNING id`,
      [pair.user_a, pair.user_b, matchedAt],
    );
    counts.connections[inserted.rowCount ? "inserted" : "skipped"] += 1;

    const existing = await client.query(
      `SELECT id, status, chat_enabled_at
       FROM public.connections
       WHERE user_low_id = $1 AND user_high_id = $2`,
      [pair.user_a, pair.user_b],
    );
    if (!existing.rows[0]) {
      throw new Error("Could not resolve a seeded connection.");
    }
    connectionRows.push(existing.rows[0]);
  }

  const enabledConnections = new Set(
    shuffle(connectionRows, connectionRandom)
      .slice(0, 6)
      .map((connection) => connection.id),
  );
  const enabledRows = [];

  for (const connection of connectionRows) {
    if (enabledConnections.has(connection.id)) {
      const enabledAt = connection.chat_enabled_at
        ? new Date(connection.chat_enabled_at)
        : ageInHours(4 + Math.floor(connectionRandom() * 45), now);
      await client.query(
        `UPDATE public.connections
         SET status = 'chat_enabled',
             chat_enabled_at = COALESCE(chat_enabled_at, $2),
             closed_at = NULL
         WHERE id = $1`,
        [connection.id, enabledAt],
      );
      enabledRows.push({ ...connection, status: "chat_enabled", chat_enabled_at: enabledAt });
    } else {
      await client.query(
        `UPDATE public.connections
         SET status = 'matched', chat_enabled_at = NULL, closed_at = NULL
         WHERE id = $1 AND status <> 'matched'`,
        [connection.id],
      );
    }
  }

  for (const connection of enabledRows) {
    const resolvedConnection = await client.query(
      `SELECT user_low_id, user_high_id, chat_enabled_at
       FROM public.connections
       WHERE id = $1`,
      [connection.id],
    );
    const row = resolvedConnection.rows[0];
    if (!row) throw new Error("Could not resolve a chat-enabled connection.");
    const selectedPayer = connection.id.charCodeAt(0) % 2
      ? row.user_low_id
      : row.user_high_id;
    const stablePaymentId = stableUuid(`demo-payment:${connection.id}`);
    const payment = await client.query(
      `INSERT INTO public.payment_attempts
         (connection_id, payer_user_id, provider, tx_ref, idempotency_key,
          amount_mwk, currency, status, verified_at)
       VALUES ($1, $2, 'paychangu', $3, $4, 5000, 'MWK', 'succeeded', $5)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [
        connection.id,
        selectedPayer,
        `demo_tx_${stablePaymentId}`,
        `demo_idempotency_${stablePaymentId}`,
        row.chat_enabled_at,
      ],
    );
    counts.payments[payment.rowCount ? "inserted" : "skipped"] += 1;

    const senders = [
      row.user_low_id,
      row.user_high_id,
      row.user_low_id,
      row.user_high_id,
      row.user_low_id,
    ];
    const offsetsMinutes = [5, 16, 30, 45, 63];
    for (let index = 0; index < messageBodies.length; index += 1) {
      const createdAt = new Date(
        row.chat_enabled_at.getTime() + offsetsMinutes[index] * 60 * 1000,
      );
      const readAt = index < messageBodies.length - 1
        ? new Date(createdAt.getTime() + 5 * 60 * 1000)
        : null;
      const message = await client.query(
        `INSERT INTO public.messages
           (connection_id, sender_user_id, client_message_id, body, created_at, read_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (sender_user_id, client_message_id) DO NOTHING
         RETURNING id`,
        [
          connection.id,
          senders[index],
          stableUuid(`demo-message:${connection.id}:${index + 1}`),
          messageBodies[index],
          createdAt,
          readAt,
        ],
      );
      counts.messages[message.rowCount ? "inserted" : "skipped"] += 1;
    }
  }

  const viewRandom = makeRandom(0x7a1e5);
  const directedPairs = [];
  for (let viewer = 0; viewer < userIds.length; viewer += 1) {
    for (let viewed = 0; viewed < userIds.length; viewed += 1) {
      if (viewer !== viewed) directedPairs.push([viewer, viewed]);
    }
  }
  const viewPairs = shuffle(directedPairs, viewRandom).slice(0, 12);
  for (const [viewer, viewed] of viewPairs) {
    const createdAt = ageInHours(
      1 + Math.floor(viewRandom() * 168),
      now,
    );
    const view = await client.query(
      `INSERT INTO public.profile_views
         (viewer_user_id, viewed_user_id, created_at)
       SELECT $1, $2, $3
       WHERE NOT EXISTS (
         SELECT 1
         FROM public.profile_views
         WHERE viewer_user_id = $1 AND viewed_user_id = $2
       )
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [userIds[viewer], userIds[viewed], createdAt],
    );
    counts.views[view.rowCount ? "inserted" : "skipped"] += 1;
  }

  await client.query("COMMIT");

  const profileViewsState = profileViewsExisted ? "existed" : "created";
  console.log(`PROFILE_VIEWS: ${profileViewsState}`);
  console.log(`DEMO_USERS: ${counts.users.inserted} inserted / ${counts.users.skipped} skipped`);
  console.log(`PROFILES: ${counts.profiles.inserted} inserted / ${counts.profiles.skipped} skipped`);
  console.log(`PROFILE_PHOTOS: ${counts.photos.inserted} inserted / ${counts.photos.skipped} skipped`);
  console.log(`USER_PREFERENCES: ${counts.preferences.inserted} inserted / ${counts.preferences.skipped} skipped`);
  console.log(`SWIPES: ${counts.swipes.inserted} inserted / ${counts.swipes.skipped} skipped`);
  console.log(`CONNECTIONS: ${counts.connections.inserted} inserted / ${counts.connections.skipped} skipped`);
  console.log(`CHAT_ENABLED: ${enabledConnections.size}`);
  console.log(`PAYMENT_ATTEMPTS: ${counts.payments.inserted} inserted / ${counts.payments.skipped} skipped`);
  console.log(`MESSAGES: ${counts.messages.inserted} inserted / ${counts.messages.skipped} skipped`);
  console.log(`PROFILE_VIEWS_ROWS: ${counts.views.inserted} inserted / ${counts.views.skipped} skipped`);
  console.log("ERRORS: none");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  const safeMessage = String(error?.message ?? "Unknown seed error")
    .replaceAll(databaseUrl, "[DATABASE_URL redacted]");
  console.error(`ERRORS: ${error?.code ?? "unknown"} ${safeMessage}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
