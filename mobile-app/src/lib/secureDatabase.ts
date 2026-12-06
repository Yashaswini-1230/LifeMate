
import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import { auth } from "./firebase";
import { File } from "expo-file-system";

const DATABASE_VERSION = 2;

// Serialize database operations to prevent overlapping
// key generation, database initialization and writes.
let operationQueue: Promise<void> = Promise.resolve();
let sessionGeneration = 0;
let logoutInProgress = false;

function validateOperationSession(
  uid: string,
  generation: number
): void {
  validateSession(uid);

  if (generation !== sessionGeneration) {
    throw new Error("Invalid or expired user session.");
  }
}

function validateSession(uid: string): void {
  if (
    logoutInProgress ||
    !uid ||
    auth.currentUser?.uid !== uid
  ) {
    throw new Error("Invalid or expired user session.");
  }
}

function validatePlatform(): void {
  if (Platform.OS !== "android" && Platform.OS !== "ios") {
    throw new Error(
      "Encrypted storage requires a native development build."
    );
  }
}

async function getStorageIdentifiers(uid: string) {
  const userHash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    uid
  );

  return {
    databaseName: `lifemate_private_${userHash}.db`,
    keyName: `lifemate_private_key_${userHash}`,
  };
}

async function generateEncryptionKey(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(32);

  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyCipher(
  db: SQLite.SQLiteDatabase
): Promise<void> {
  const result = await db.getFirstAsync<{
    cipher_version: string;
  }>("PRAGMA cipher_version;");

  if (!result?.cipher_version) {
    throw new Error("SQLCipher encryption is unavailable.");
  }
}

async function getEncryptionKey(
  keyName: string,
  databaseExists: boolean,
  uid: string
): Promise<string> {
  validateSession(uid);

  const existingKey =
    await SecureStore.getItemAsync(keyName);

  validateSession(uid);

  if (existingKey !== null) {
    if (!/^[a-f0-9]{64}$/.test(existingKey)) {
      throw new Error("Invalid stored encryption key.");
    }

    return existingKey;
  }

  // Never generate a replacement key when
  // an existing database has lost its key.
  if (databaseExists) {
    throw new Error(
      "The database encryption key is unavailable. " +
      "Existing data has been preserved."
    );
  }

  const newKey = await generateEncryptionKey();

  validateSession(uid);

  await SecureStore.setItemAsync(keyName, newKey);

  const savedKey =
    await SecureStore.getItemAsync(keyName);

  if (savedKey !== newKey) {
    throw new Error(
      "Unable to verify encryption key storage."
    );
  }

  validateSession(uid);

  return newKey;
}

  // Never silently replace a missing key for an
  // existing encrypted or populated database.
 

async function initializeSchema(
  db: SQLite.SQLiteDatabase
): Promise<void> {
  const result = await db.getFirstAsync<{
    user_version: number;
  }>("PRAGMA user_version;");

  const currentVersion = result?.user_version;

  if (
    currentVersion === undefined ||
    !Number.isInteger(currentVersion) ||
    currentVersion < 0
  ) {
    throw new Error("Invalid database schema version.");
  }

  if (currentVersion > DATABASE_VERSION) {
    throw new Error(
      "Database version is newer than this application."
    );
  }

  if (currentVersion === DATABASE_VERSION) {
    return;
  }

  await db.withTransactionAsync(async () => {
    // Version 1: Base private storage.
    if (currentVersion < 1) {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS private_metadata (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );

        PRAGMA user_version = 1;
      `);
    }

    // Version 2: Personal Diary.
    if (currentVersion < 2) {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS diary_entries (
          id TEXT PRIMARY KEY NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          content TEXT NOT NULL,
          mood TEXT CHECK (
            mood IS NULL OR mood IN (
              'happy',
              'calm',
              'neutral',
              'sad',
              'stressed'
            )
          ),
          entry_date TEXT NOT NULL,
          template_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_diary_entry_date
        ON diary_entries (
          entry_date DESC,
          created_at DESC
        );

        PRAGMA user_version = 2;
      `);
    }
  });
}

async function openEncryptedDatabase(
  uid: string,
  testNamespace?: string
): Promise<SQLite.SQLiteDatabase> {
  validatePlatform();
  validateSession(uid);

  const available =
    await SecureStore.isAvailableAsync();

  if (!available) {
    throw new Error(
      "Secure key storage is unavailable."
    );
  }

  const identifiers = await getStorageIdentifiers(uid);

if (
  testNamespace !== undefined &&
  (!__DEV__ || !/^missing_key_test_[a-f0-9-]{36}$/.test(testNamespace))
) {
  throw new Error("Invalid test database namespace.");
}

const databaseName = testNamespace
  ? `${testNamespace}.db`
  : identifiers.databaseName;

const keyName = testNamespace
  ? `${testNamespace}_key`
  : identifiers.keyName;
  validateSession(uid);

  // Check database existence before SQLite
  // opens or creates the database file.
 const databaseDirectory = String(
  SQLite.defaultDatabaseDirectory
);

const directoryUri = databaseDirectory.startsWith("file://")
  ? databaseDirectory
  : databaseDirectory.startsWith("/")
    ? `file://${databaseDirectory}`
    : null;

if (!directoryUri) {
  throw new Error("Invalid SQLite database directory.");
}

const databaseFile = new File(
  directoryUri,
  databaseName
);

const databaseExists = databaseFile.exists;

  const key = await getEncryptionKey(
    keyName,
    databaseExists,
    uid
  );

  validateSession(uid);

  const db = await SQLite.openDatabaseAsync(
    databaseName,
    {
      useNewConnection: true,
    }
  );

  try {
    await verifyCipher(db);

    await db.execAsync(
      `PRAGMA key = "x'${key}'";`
    );

    // Verify that the stored key can access
    // the encrypted database.
    await db.getFirstAsync(
      "SELECT COUNT(*) FROM sqlite_master;"
    );

    await db.execAsync(
      "PRAGMA foreign_keys = ON;"
    );

    await initializeSchema(db);

    validateSession(uid);

    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

// All private storage services must access the database
// through this function. Do not retain the connection.
export function withSecureDatabase<T>(
  uid: string,
  operation: (db: SQLite.SQLiteDatabase) => Promise<T>
): Promise<T> {
  validateSession(uid);

  const generation = sessionGeneration;

  const execute = async (): Promise<T> => {
    validateOperationSession(uid, generation);

    const db = await openEncryptedDatabase(uid);

    let result: T;

    try {
      validateOperationSession(uid, generation);

      result = await operation(db);

      validateOperationSession(uid, generation);
    } finally {
      await db.closeAsync();
    }

    validateOperationSession(uid, generation);

    return result;
  };

  const result = operationQueue.then(execute);

  operationQueue = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}

export async function initializeSecureDatabase(
  uid: string
): Promise<void> {
  await withSecureDatabase(uid, async () => {
    // Opening the database verifies encryption
    // and initializes the current schema.
  });
}
export async function verifyMissingKeyProtection(
  uid: string
): Promise<void> {
  if (!__DEV__) {
    throw new Error(
      "Security tests are available only in development."
    );
  }

  validateSession(uid);

  const namespace =
    `missing_key_test_${Crypto.randomUUID()}`;

  const databaseName = `${namespace}.db`;
  const keyName = `${namespace}_key`;

  const testRecordKey = "missing_key_test_record";
  const testRecordValue = "Encrypted test data";

  let originalKey: string | null = null;

  let db: SQLite.SQLiteDatabase | null = null;

  const directory = String(
    SQLite.defaultDatabaseDirectory
  );

  const directoryUri = directory.startsWith("file://")
    ? directory
    : directory.startsWith("/")
      ? `file://${directory}`
      : null;

  if (!directoryUri) {
    throw new Error("Invalid database directory.");
  }

  const databaseFile = new File(
    directoryUri,
    databaseName
  );

  const execute = async (): Promise<void> => {
    try {
      validateSession(uid);

      // Create an isolated encrypted test database.
      db = await openEncryptedDatabase(
        uid,
        namespace
      );

      await db.runAsync(
        "INSERT INTO private_metadata (key, value) VALUES (?, ?)",
        testRecordKey,
        testRecordValue
      );

      await db.closeAsync();
      db = null;

      // Keep the temporary key in memory for restoration.
      originalKey =
        await SecureStore.getItemAsync(keyName);

      if (!originalKey) {
        throw new Error(
          "Temporary encryption key was not created."
        );
      }

      if (!databaseFile.exists) {
        throw new Error(
          "Temporary database file is missing."
        );
      }

      // Remove ONLY the temporary test key.
      await SecureStore.deleteItemAsync(keyName);

      const removedKey =
        await SecureStore.getItemAsync(keyName);

      if (removedKey !== null) {
        throw new Error(
          "Temporary encryption key was not removed."
        );
      }

      // Attempt to open the database without its key.
      let correctlyRejected = false;

      try {
        db = await openEncryptedDatabase(
          uid,
          namespace
        );
      } catch (error) {
        correctlyRejected =
          error instanceof Error &&
          error.message ===
            "The database encryption key is unavailable. " +
            "Existing data has been preserved.";
      }

      if (db) {
        await db.closeAsync();
        db = null;
      }

      if (!correctlyRejected) {
        throw new Error(
          "Missing encryption key was not correctly rejected."
        );
      }

      // Verify that no replacement key was generated.
      const replacementKey =
        await SecureStore.getItemAsync(keyName);

      if (replacementKey !== null) {
        throw new Error(
          "An unexpected replacement key was generated."
        );
      }

      // Verify that the encrypted database still exists.
      if (!databaseFile.exists) {
        throw new Error(
          "Encrypted database was unexpectedly removed."
        );
      }

      // Restore the original temporary encryption key.
      await SecureStore.setItemAsync(
        keyName,
        originalKey
      );

      // Reopen using the original key.
      db = await openEncryptedDatabase(
        uid,
        namespace
      );

      const record = await db.getFirstAsync<{
        value: string;
      }>(
        "SELECT value FROM private_metadata WHERE key = ?",
        testRecordKey
      );

      if (record?.value !== testRecordValue) {
        throw new Error(
          "Original encrypted test data was not preserved."
        );
      }

      await db.closeAsync();
      db = null;

      validateSession(uid);
    } finally {
      // Clean up only the isolated test resources.
      try {
        if (db) {
          await db.closeAsync();
          db = null;
        }
      } finally {
        try {
          if (databaseFile.exists) {
            await SQLite.deleteDatabaseAsync(
              databaseName
            );
          }
        } finally {
          await SecureStore.deleteItemAsync(keyName);
        }
      }

      if (databaseFile.exists) {
        throw new Error(
          "Temporary test database cleanup failed."
        );
      }

      const remainingKey =
        await SecureStore.getItemAsync(keyName);

      if (remainingKey !== null) {
        throw new Error(
          "Temporary test key cleanup failed."
        );
      }
    }
  };

  // Use the existing database operation queue.
  const result = operationQueue.then(execute);

  operationQueue = result.then(
    () => undefined,
    () => undefined
  );

  await result;
}
export async function verifyDatabaseMigration(
  uid: string
): Promise<void> {
  if (!__DEV__) {
    throw new Error(
      "Migration tests are available only in development."
    );
  }

  validatePlatform();
  validateSession(uid);

  const generation = sessionGeneration;

  const databaseName =
    `migration_test_${Crypto.randomUUID()}.db`;

  const recordKey = "migration_test_record";
  const recordValue = "Existing Version 1 user data";

  const diaryId = Crypto.randomUUID();
  const diaryContent = "Diary migration verification";

  const directory = String(
    SQLite.defaultDatabaseDirectory
  );

  const directoryUri = directory.startsWith("file://")
    ? directory
    : directory.startsWith("/")
      ? `file://${directory}`
      : null;

  if (!directoryUri) {
    throw new Error("Invalid database directory.");
  }

  const databaseFile = new File(
    directoryUri,
    databaseName
  );

  const execute = async (): Promise<void> => {
    let db: SQLite.SQLiteDatabase | null = null;

    function assert(
      condition: boolean,
      message: string
    ): void {
      if (!condition) {
        throw new Error(message);
      }
    }

    validateOperationSession(uid, generation);

    // Temporary encryption key kept only in memory.
    const key = await generateEncryptionKey();

    async function openTestDatabase() {
      const connection = await SQLite.openDatabaseAsync(
        databaseName,
        { useNewConnection: true }
      );

      try {
        await verifyCipher(connection);

        await connection.execAsync(
          `PRAGMA key = "x'${key}'";`
        );

        await connection.getFirstAsync(
          "SELECT COUNT(*) FROM sqlite_master;"
        );

        await connection.execAsync(
          "PRAGMA foreign_keys = ON;"
        );

        return connection;
      } catch (error) {
        await connection.closeAsync();
        throw error;
      }
    }

    // Never overwrite an existing database.
    assert(
      !databaseFile.exists,
      "Temporary database already exists."
    );

    try {
      validateOperationSession(uid, generation);

      db = await openTestDatabase();

      // Test 1: Create the original Version 1 schema.
      await db.execAsync(`
        CREATE TABLE private_metadata (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );

        PRAGMA user_version = 1;
      `);

      const versionBefore =
        await db.getFirstAsync<{
          user_version: number;
        }>("PRAGMA user_version;");

      assert(
        versionBefore?.user_version === 1,
        "Version 1 creation failed."
      );

      console.log("PASS 1: Version 1 database created.");

      // Test 2: Insert existing user data.
      await db.runAsync(
        "INSERT INTO private_metadata (key, value) VALUES (?, ?)",
        recordKey,
        recordValue
      );

      const beforeMigration =
        await db.getFirstAsync<{ value: string }>(
          "SELECT value FROM private_metadata WHERE key = ?",
          recordKey
        );

      assert(
        beforeMigration?.value === recordValue,
        "Version 1 data insertion failed."
      );

      console.log("PASS 2: Existing data inserted.");

      await db.closeAsync();
      db = null;

      // Reopen the existing Version 1 database.
      db = await openTestDatabase();

      validateOperationSession(uid, generation);

      // Test 3: Execute the actual production migration.
      await initializeSchema(db);

      const versionAfter =
        await db.getFirstAsync<{
          user_version: number;
        }>("PRAGMA user_version;");

      assert(
        versionAfter?.user_version === 2,
        "Version 1 to Version 2 migration failed."
      );

      console.log("PASS 3: Database migrated to Version 2.");

      // Test 4: Verify original data preservation.
      const preservedRecord =
        await db.getFirstAsync<{ value: string }>(
          "SELECT value FROM private_metadata WHERE key = ?",
          recordKey
        );

      assert(
        preservedRecord?.value === recordValue,
        "Existing user data was not preserved."
      );

      console.log("PASS 4: Original data preserved.");

      // Test 5: Verify Diary table and columns.
      const columns =
        await db.getAllAsync<{ name: string }>(
          "PRAGMA table_info(diary_entries);"
        );

      const requiredColumns = [
        "id",
        "title",
        "content",
        "mood",
        "entry_date",
        "template_id",
        "created_at",
        "updated_at",
      ];

      assert(
        requiredColumns.every((name) =>
          columns.some((column) => column.name === name)
        ),
        "Diary table or required columns are missing."
      );

      console.log("PASS 5: Diary table and columns verified.");

      // Test 6: Verify Diary index.
      const indexes =
        await db.getAllAsync<{ name: string }>(
          "PRAGMA index_list(diary_entries);"
        );

      assert(
        indexes.some(
          (index) => index.name === "idx_diary_entry_date"
        ),
        "Diary date index is missing."
      );

      console.log("PASS 6: Diary index verified.");

      // Test 7: Verify the migrated Diary table accepts data.
      const now = new Date().toISOString();

      await db.runAsync(
        `INSERT INTO diary_entries (
          id,
          title,
          content,
          mood,
          entry_date,
          template_id,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        diaryId,
        "Migration Test",
        diaryContent,
        "calm",
        "2026-01-15",
        null,
        now,
        now
      );

      const diary =
        await db.getFirstAsync<{ content: string }>(
          "SELECT content FROM diary_entries WHERE id = ?",
          diaryId
        );

      assert(
        diary?.content === diaryContent,
        "Migrated Diary table cannot store data."
      );

      console.log("PASS 7: Diary data insertion verified.");

      // Test 8: Repeat initialization.
      await initializeSchema(db);
      await initializeSchema(db);

      const repeatedRecord =
        await db.getFirstAsync<{ value: string }>(
          "SELECT value FROM private_metadata WHERE key = ?",
          recordKey
        );

      const repeatedDiary =
        await db.getFirstAsync<{ content: string }>(
          "SELECT content FROM diary_entries WHERE id = ?",
          diaryId
        );

      assert(
        repeatedRecord?.value === recordValue &&
          repeatedDiary?.content === diaryContent,
        "Repeated initialization caused data loss."
      );

      console.log("PASS 8: Repeated initialization is safe.");

      // Test 9: Close and reopen the encrypted database.
      await db.closeAsync();
      db = null;

      db = await openTestDatabase();
      await initializeSchema(db);

      const reopenedRecord =
        await db.getFirstAsync<{ value: string }>(
          "SELECT value FROM private_metadata WHERE key = ?",
          recordKey
        );

      const reopenedDiary =
        await db.getFirstAsync<{ content: string }>(
          "SELECT content FROM diary_entries WHERE id = ?",
          diaryId
        );

      const reopenedVersion =
        await db.getFirstAsync<{
          user_version: number;
        }>("PRAGMA user_version;");

      assert(
        reopenedRecord?.value === recordValue &&
          reopenedDiary?.content === diaryContent &&
          reopenedVersion?.user_version === 2,
        "Encrypted database reopening failed."
      );

      console.log("PASS 9: Encrypted persistence verified.");

      validateOperationSession(uid, generation);
    } finally {
      // Test 10: Clean up only the temporary database.
      try {
        if (db) {
          await db.closeAsync();
          db = null;
        }
      } finally {
        if (databaseFile.exists) {
          await SQLite.deleteDatabaseAsync(databaseName);
        }
      }

      assert(
        !databaseFile.exists,
        "Temporary migration database cleanup failed."
      );

      console.log("PASS 10: Temporary database cleaned up.");
    }

    validateOperationSession(uid, generation);

    console.log("MIGRATION TEST RESULT: 10/10 PASSED");
  };

  const result = operationQueue.then(execute);

  operationQueue = result.then(
    () => undefined,
    () => undefined
  );

  await result;
}
export async function runSecureLogout(
  logoutAction: () => Promise<void>
): Promise<void> {
  if (logoutInProgress) {
    throw new Error("Logout is already in progress.");
  }

  // Block new private database operations immediately.
  logoutInProgress = true;

  // Invalidate operations belonging to the old session.
  sessionGeneration += 1;

  try {
    // Wait for existing operations and connections
    // to finish safely before signing out.
    await operationQueue;

    await logoutAction();
  } finally {
    logoutInProgress = false;
  }
}