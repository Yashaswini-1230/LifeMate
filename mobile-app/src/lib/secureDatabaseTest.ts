
import * as Crypto from "expo-crypto";
import { auth } from "./firebase";

import {
  initializeSecureDatabase,
  withSecureDatabase,
  verifyMissingKeyProtection,
} from "./secureDatabase";

import type { TestResult } from "./secureStorageTest";

let testing = false;

export async function runSecureDatabaseTests(): Promise<TestResult[]> {
  if (testing) {
    throw new Error("Tests are already running.");
  }

  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error("Please log in before running tests.");
  }

  testing = true;

  const results: TestResult[] = [];
  const testId = `security_test_${Crypto.randomUUID()}`;
  const testValue = "LifeMate encrypted storage verification";

  function assert(
    condition: boolean,
    message: string
  ): void {
    if (!condition) {
      throw new Error(message);
    }
  }

  function pass(name: string, message: string): void {
    results.push({
      name,
      passed: true,
      message,
    });
  }

  function fail(name: string, error: unknown): void {
    results.push({
      name,
      passed: false,
      message:
        error instanceof Error
          ? error.message
          : "Unexpected testing error.",
    });
  }

  let currentTest = "Database Initialization";

  try {
    // Test 1: Initialize the permanent database
    await initializeSecureDatabase(uid);

    pass(
      currentTest,
      "User-specific database initialized successfully."
    );

        // Test 2: Verify database schema
    currentTest = "Schema Validation";

    await withSecureDatabase(uid, async (db) => {
      const version = await db.getFirstAsync<{
        user_version: number;
      }>("PRAGMA user_version;");

      assert(
        version?.user_version === 2,
        "Unexpected database schema version."
      );

      // Verify the existing metadata table.
      const metadataTable = await db.getFirstAsync<{
        name: string;
      }>(
        "SELECT name FROM sqlite_master WHERE type = ? AND name = ?",
        "table",
        "private_metadata"
      );

      assert(
        metadataTable?.name === "private_metadata",
        "Private metadata table is missing."
      );

      // Verify the new diary table.
      const diaryTable = await db.getFirstAsync<{
        name: string;
      }>(
        "SELECT name FROM sqlite_master WHERE type = ? AND name = ?",
        "table",
        "diary_entries"
      );

      assert(
        diaryTable?.name === "diary_entries",
        "Diary entries table is missing."
      );

      // Verify all required diary columns.
      const columns = await db.getAllAsync<{
        name: string;
      }>("PRAGMA table_info(diary_entries);");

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

      for (const column of requiredColumns) {
        assert(
          columns.some((item) => item.name === column),
          `Missing diary column: ${column}`
        );
      }

      // Verify the diary date index.
      const diaryIndex = await db.getFirstAsync<{
        name: string;
      }>(
        "SELECT name FROM sqlite_master WHERE type = ? AND name = ?",
        "index",
        "idx_diary_entry_date"
      );

      assert(
        diaryIndex?.name === "idx_diary_entry_date",
        "Diary date index is missing."
      );
    });

    pass(
      currentTest,
      "Database version 2, metadata table, diary table, columns and index verified."
    );
        // Test 3: Verify SQLCipher
    currentTest = "Permanent Database Encryption";

    await withSecureDatabase(uid, async (db) => {
      const cipher = await db.getFirstAsync<{
        cipher_version: string;
      }>("PRAGMA cipher_version;");

      assert(
        Boolean(cipher?.cipher_version),
        "SQLCipher is unavailable."
      );
    });

    pass(
      currentTest,
      "User-specific database uses SQLCipher."
    );
    // Test 4: Repeat initialization
    currentTest = "Repeated Initialization";

    await initializeSecureDatabase(uid);
    await initializeSecureDatabase(uid);

    pass(
      currentTest,
      "Existing encrypted database reopened successfully."
    );

    // Test 5: Insert temporary data
    currentTest = "Permanent Database Write";

    await withSecureDatabase(uid, async (db) => {
      await db.runAsync(
        "INSERT INTO private_metadata (key, value) VALUES (?, ?)",
        testId,
        testValue
      );
    });

    pass(
      currentTest,
      "Temporary test record saved successfully."
    );

    // Test 6: Reopen and verify persistence
    currentTest = "Data Persistence";

    await withSecureDatabase(uid, async (db) => {
      const record = await db.getFirstAsync<{
        value: string;
      }>(
        "SELECT value FROM private_metadata WHERE key = ?",
        testId
      );

      assert(
        record?.value === testValue,
        "Saved test record could not be retrieved."
      );
    });

    pass(
      currentTest,
      "Data persisted after closing and reopening the database."
    );

    // Test 7: Verify serialized operations
    currentTest = "Concurrent Operations";

    let activeOperations = 0;
    let maximumActiveOperations = 0;

    const executionOrder: number[] = [];

    await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        withSecureDatabase(uid, async (db) => {
          activeOperations++;

          maximumActiveOperations = Math.max(
            maximumActiveOperations,
            activeOperations
          );

          try {
            await db.getFirstAsync(
              "SELECT COUNT(*) FROM private_metadata;"
            );

            executionOrder.push(index);
          } finally {
            activeOperations--;
          }
        })
      )
    );

    assert(
      maximumActiveOperations === 1,
      "Database operations overlapped."
    );

    assert(
      executionOrder.join(",") === "0,1,2,3,4",
      "Unexpected database operation order."
    );

    pass(
      currentTest,
      "Five concurrent requests executed sequentially."
    );

    // Test 8: Reject unauthorized user ID
    currentTest = "Invalid UID Rejection";

    let rejected = false;
    let unauthorizedOperationExecuted = false;

    try {
      await withSecureDatabase(
        `invalid_${Crypto.randomUUID()}`,
        async () => {
          unauthorizedOperationExecuted = true;
        }
      );
    } catch (error) {
      rejected =
        error instanceof Error &&
        error.message === "Invalid or expired user session.";
    }

    assert(
      rejected && !unauthorizedOperationExecuted,
      "Unauthorized operation was not correctly rejected."
    );

    pass(
      currentTest,
      "Database access using another UID was rejected."
    );

    // Test 9: Verify queue recovery
    currentTest = "Operation Queue Recovery";

    let intentionalFailureObserved = false;

    try {
      await withSecureDatabase(uid, async () => {
        throw new Error("Intentional test failure.");
      });
    } catch (error) {
      intentionalFailureObserved =
        error instanceof Error &&
        error.message === "Intentional test failure.";
    }

    assert(
      intentionalFailureObserved,
      "Expected test failure was not observed."
    );

    await withSecureDatabase(uid, async (db) => {
      const record = await db.getFirstAsync<{
        value: string;
      }>(
        "SELECT value FROM private_metadata WHERE key = ?",
        testId
      );

      assert(
        record?.value === testValue,
        "Database queue failed to recover."
      );
    });

    pass(
      currentTest,
      "Database operations recovered after an intentional failure."
    );
    // Test 10: Missing encryption key protection
currentTest = "Missing Encryption Key Protection";

await verifyMissingKeyProtection(uid);

pass(
  currentTest,
  "Missing key access rejected. No replacement key generated. " +
  "Original encrypted data preserved and temporary resources removed."
);
  } catch (error) {
    fail(currentTest, error);
  } finally {
    // Test 11: Remove only the temporary test record
    try {
      await withSecureDatabase(uid, async (db) => {
        await db.runAsync(
          "DELETE FROM private_metadata WHERE key = ?",
          testId
        );

        const remainingRecord = await db.getFirstAsync(
          "SELECT key FROM private_metadata WHERE key = ?",
          testId
        );

        assert(
          remainingRecord === null,
          "Temporary test record was not removed."
        );
      });

      pass(
        "Permanent Test Data Cleanup",
        "Temporary test record removed. User database preserved."
      );
    } catch (error) {
      fail("Permanent Test Data Cleanup", error);
    } finally {
      testing = false;
    }
  }

  return results;
}
