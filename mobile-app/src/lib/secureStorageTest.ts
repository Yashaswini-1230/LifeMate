
import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";

export type TestResult = {
  name: string;
  passed: boolean;
  message: string;
};

export async function runSecureStorageTests(): Promise<TestResult[]> {
  const results: TestResult[] = [];

  const testId = Crypto.randomUUID();
  const databaseName = `lifemate_test_${testId}.db`;
  const storageKey = `lifemate_test_${testId}`;

  let db: SQLite.SQLiteDatabase | null = null;

  try {
    // 1. Generate a secure random encryption key
    const bytes = await Crypto.getRandomBytesAsync(32);

    const key = Array.from(bytes)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    if (key.length !== 64) {
      throw new Error("Invalid encryption key length.");
    }

    results.push({
      name: "Encryption Key Generation",
      passed: true,
      message: "256-bit random key generated.",
    });

    // 2. Test SecureStore
    await SecureStore.setItemAsync(storageKey, key);

    const savedKey = await SecureStore.getItemAsync(storageKey);

    if (savedKey !== key) {
      throw new Error("SecureStore key verification failed.");
    }

    results.push({
      name: "SecureStore",
      passed: true,
      message: "Encryption key stored and retrieved securely.",
    });

    // 3. Open an isolated test database
    db = await SQLite.openDatabaseAsync(databaseName, {
      useNewConnection: true,
    });

    await db.execAsync(`PRAGMA key = "x'${key}'";`);

    // 4. Verify SQLCipher availability
    const cipher = await db.getFirstAsync<{
      cipher_version: string;
    }>("PRAGMA cipher_version;");

    if (!cipher?.cipher_version) {
      throw new Error("SQLCipher is not available.");
    }

    results.push({
      name: "SQLCipher",
      passed: true,
      message: `SQLCipher ${cipher.cipher_version} detected.`,
    });

    // 5. Test database write
    await db.execAsync(`
      CREATE TABLE test_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        content TEXT NOT NULL
      );
    `);

    await db.runAsync(
      "INSERT INTO test_entries (content) VALUES (?)",
      "LifeMate secure storage test"
    );

    results.push({
      name: "Database Write",
      passed: true,
      message: "Test entry saved.",
    });

    await db.closeAsync();
    db = null;

    // 6. Reopen using the correct encryption key
    db = await SQLite.openDatabaseAsync(databaseName, {
      useNewConnection: true,
    });

    await db.execAsync(`PRAGMA key = "x'${key}'";`);

    const entry = await db.getFirstAsync<{
      content: string;
    }>("SELECT content FROM test_entries LIMIT 1;");

    if (entry?.content !== "LifeMate secure storage test") {
      throw new Error("Database read verification failed.");
    }

    results.push({
      name: "Database Read",
      passed: true,
      message: "Data retrieved after reopening the database.",
    });

    await db.closeAsync();
    db = null;

    // 7. Verify that an incorrect key cannot read the database
    db = await SQLite.openDatabaseAsync(databaseName, {
      useNewConnection: true,
    });

    const wrongKey =
      (key[0] === "0" ? "1" : "0") + key.slice(1);

    let wrongKeyRejected = false;

    try {
      await db.execAsync(`PRAGMA key = "x'${wrongKey}'";`);
      await db.getFirstAsync("SELECT * FROM test_entries;");
    } catch {
      wrongKeyRejected = true;
    }

    results.push({
      name: "Incorrect Key Protection",
      passed: wrongKeyRejected,
      message: wrongKeyRejected
        ? "Database rejected the incorrect encryption key."
        : "Security test failed: incorrect key could read data.",
    });
  } catch (error) {
    results.push({
      name: "Test Execution",
      passed: false,
      message:
        error instanceof Error
          ? error.message
          : "Unexpected testing error.",
    });
  } finally {
    // Remove temporary test data
    try {
      if (db) {
        await db.closeAsync();
      }

      await SQLite.deleteDatabaseAsync(databaseName);
      await SecureStore.deleteItemAsync(storageKey);

      const remainingKey =
        await SecureStore.getItemAsync(storageKey);

      if (remainingKey !== null) {
        throw new Error("Temporary key was not removed.");
      }

      results.push({
        name: "Test Data Cleanup",
        passed: true,
        message: "Temporary database and key removed.",
      });
    } catch {
      results.push({
        name: "Test Data Cleanup",
        passed: false,
        message: "Temporary test data cleanup failed.",
      });
    }
  }

  return results;
}
