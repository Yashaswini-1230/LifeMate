
import { useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { auth } from "../lib/firebase";
import { withSecureDatabase } from "../lib/secureDatabase";
import {
  createDiaryEntry,
  getDiaryEntryById,
  searchDiaryEntries,
  deleteDiaryEntry,
} from "../lib/diaryStorage";

type AccountLabel = "A" | "B";

type Result = {
  passed: boolean;
  message: string;
};

const TEST_KEYS = {
  A: "lifemate_isolation_test_account_a",
  B: "lifemate_isolation_test_account_b",
};
const DIARY_TEST_MARKERS = {
  A: "lifemate_diary_isolation_test_account_a",
  B: "lifemate_diary_isolation_test_account_b",
};

const DIARY_TEST_DATE = "2026-01-15";

function getDiaryTestContent(account: AccountLabel) {
  return `${DIARY_TEST_MARKERS[account]} Private diary test content.`;
}
export default function AccountIsolationTestScreen() {
  const router = useRouter();

  const user = auth.currentUser;
  const uid = user?.uid;

  const [account, setAccount] =
    useState<AccountLabel>("A");

  const [running, setRunning] = useState(false);

  const [result, setResult] =
    useState<Result | null>(null);

  const busy = useRef(false);

  async function execute(
    operation: () => Promise<string>
  ) {
    if (busy.current) return;

    busy.current = true;
    setRunning(true);
    setResult(null);

    try {
      const message = await operation();

      if (auth.currentUser?.uid !== uid) {
        throw new Error("User session changed.");
      }

      setResult({
        passed: true,
        message,
      });
    } catch (error) {
      setResult({
        passed: false,
        message:
          error instanceof Error
            ? error.message
            : "Testing failed.",
      });
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }

  function requireUser(): string {
    if (!__DEV__) {
      throw new Error(
        "Testing is available only in development mode."
      );
    }

    if (!uid || auth.currentUser?.uid !== uid) {
      throw new Error("Invalid user session.");
    }

    return uid;
  }

  const saveTestData = () =>
    execute(async () => {
      const currentUid = requireUser();

      const ownKey = TEST_KEYS[account];

      const otherKey =
        TEST_KEYS[account === "A" ? "B" : "A"];

      await withSecureDatabase(
        currentUid,
        async (db) => {
          const otherRecord = await db.getFirstAsync(
            "SELECT key FROM private_metadata WHERE key = ?",
            otherKey
          );

          if (otherRecord) {
            throw new Error(
              "Other account test data detected. " +
                "Check the selected account label."
            );
          }

          await db.runAsync(
            `INSERT INTO private_metadata (key, value)
             VALUES (?, ?)
             ON CONFLICT(key)
             DO UPDATE SET value = excluded.value`,
            ownKey,
            `Account ${account} test data`
          );

          const record = await db.getFirstAsync<{
            value: string;
          }>(
            "SELECT value FROM private_metadata WHERE key = ?",
            ownKey
          );

          if (
            record?.value !==
            `Account ${account} test data`
          ) {
            throw new Error(
              "Test record verification failed."
            );
          }
        }
      );

      return `Account ${account} test data saved successfully.`;
    });

  const checkIsolation = () =>
    execute(async () => {
      const currentUid = requireUser();

      const ownKey = TEST_KEYS[account];

      const otherAccount =
        account === "A" ? "B" : "A";

      const otherKey = TEST_KEYS[otherAccount];

      return await withSecureDatabase(
        currentUid,
        async (db) => {
          const ownRecord = await db.getFirstAsync<{
            value: string;
          }>(
            "SELECT value FROM private_metadata WHERE key = ?",
            ownKey
          );

          const otherRecord = await db.getFirstAsync(
            "SELECT key FROM private_metadata WHERE key = ?",
            otherKey
          );

          if (otherRecord !== null) {
            throw new Error(
              `Account ${otherAccount} test data is visible.`
            );
          }

          if (
            ownRecord?.value !==
            `Account ${account} test data`
          ) {
            throw new Error(
              "Own test data is missing. " +
                "Save test data before checking isolation."
            );
          }

          return (
            `Account ${account} data is available. ` +
            `Account ${otherAccount} data is not accessible.`
          );
        }
      );
    });

  const checkOtherDataAbsent = () =>
    execute(async () => {
      const currentUid = requireUser();

      const otherAccount =
        account === "A" ? "B" : "A";

      await withSecureDatabase(
        currentUid,
        async (db) => {
          const record = await db.getFirstAsync(
            "SELECT key FROM private_metadata WHERE key = ?",
            TEST_KEYS[otherAccount]
          );

          if (record !== null) {
            throw new Error(
              "Other account test data is visible."
            );
          }
        }
      );

      return (
        `Account ${otherAccount} test record ` +
        "is absent from the current database."
      );
    });

  const clearTestData = () =>
    execute(async () => {
      const currentUid = requireUser();

      await withSecureDatabase(
        currentUid,
        async (db) => {
          await db.runAsync(
            "DELETE FROM private_metadata WHERE key IN (?, ?)",
            TEST_KEYS.A,
            TEST_KEYS.B
          );

          const remaining = await db.getFirstAsync<{
            count: number;
          }>(
            `SELECT COUNT(*) AS count
             FROM private_metadata
             WHERE key IN (?, ?)`,
            TEST_KEYS.A,
            TEST_KEYS.B
          );

          if (remaining?.count !== 0) {
            throw new Error("Test cleanup failed.");
          }
        }
      );

      return (
        "Temporary isolation test records removed. " +
        "User database preserved."
      );
    });
      // DIARY ISOLATION TESTING

  async function findDiaryTestEntries(
    currentUid: string,
    label: AccountLabel
  ) {
    const entries = await searchDiaryEntries(
      currentUid,
      DIARY_TEST_MARKERS[label],
      100,
      0
    );

    return entries.filter(
      (entry) =>
        entry.title === DIARY_TEST_MARKERS[label] &&
        entry.templateId === DIARY_TEST_MARKERS[label] &&
        entry.content === getDiaryTestContent(label) &&
        entry.entryDate === DIARY_TEST_DATE
    );
  }

  async function verifyOtherDiaryAbsent(
    currentUid: string,
    label: AccountLabel
  ) {
    const otherAccount =
      label === "A" ? "B" : "A";

    const otherEntries = await searchDiaryEntries(
      currentUid,
      DIARY_TEST_MARKERS[otherAccount],
      100,
      0
    );

    if (otherEntries.length !== 0) {
      throw new Error(
        `Account ${otherAccount} diary test data is visible.`
      );
    }
  }

  // Save a temporary diary entry for the current account.
  const saveDiaryTestEntry = () =>
    execute(async () => {
      const currentUid = requireUser();

      await verifyOtherDiaryAbsent(
        currentUid,
        account
      );

      const existingEntries =
        await findDiaryTestEntries(
          currentUid,
          account
        );

      if (existingEntries.length > 1) {
        throw new Error(
          "Duplicate diary test entries detected. " +
          "Clear test data before continuing."
        );
      }

      if (existingEntries.length === 1) {
        return (
          `Account ${account} diary test entry already exists. ` +
          "No duplicate entry was created."
        );
      }

      const entry = await createDiaryEntry(
        currentUid,
        {
          title: DIARY_TEST_MARKERS[account],
          content: getDiaryTestContent(account),
          mood: "calm",
          entryDate: DIARY_TEST_DATE,
          templateId: DIARY_TEST_MARKERS[account],
        }
      );

      const savedEntry = await getDiaryEntryById(
        currentUid,
        entry.id
      );

      if (
        savedEntry?.content !==
        getDiaryTestContent(account)
      ) {
        throw new Error(
          "Diary test entry verification failed."
        );
      }

      return (
        `Account ${account} diary test entry ` +
        "saved successfully."
      );
    });

  // Check that the other account's diary is absent.
  const checkOtherDiaryAbsent = () =>
    execute(async () => {
      const currentUid = requireUser();

      await verifyOtherDiaryAbsent(
        currentUid,
        account
      );

      const otherAccount =
        account === "A" ? "B" : "A";

      return (
        `Account ${otherAccount} diary test data ` +
        "is absent from the current account."
      );
    });

  // Verify own diary persistence and account separation.
  const checkDiaryIsolation = () =>
    execute(async () => {
      const currentUid = requireUser();

      await verifyOtherDiaryAbsent(
        currentUid,
        account
      );

      const ownEntries =
        await findDiaryTestEntries(
          currentUid,
          account
        );

      if (ownEntries.length !== 1) {
        throw new Error(
          "Expected exactly one own diary test entry. " +
          "Check the account label and saved test data."
        );
      }

      const savedEntry = await getDiaryEntryById(
        currentUid,
        ownEntries[0].id
      );

      if (
        savedEntry?.content !==
        getDiaryTestContent(account)
      ) {
        throw new Error(
          "Own diary content was not preserved."
        );
      }

      const otherAccount =
        account === "A" ? "B" : "A";

      return (
        `Account ${account} diary entry is available. ` +
        `Account ${otherAccount} diary test data is absent.`
      );
    });

  // Remove only matching temporary diary test records.
  const clearDiaryTestData = () =>
    execute(async () => {
      const currentUid = requireUser();

      let removedCount = 0;

      for (const label of ["A", "B"] as AccountLabel[]) {
        const entries =
          await findDiaryTestEntries(
            currentUid,
            label
          );

        for (const entry of entries) {
          await deleteDiaryEntry(
            currentUid,
            entry.id
          );

          removedCount++;
        }

        const remaining =
          await findDiaryTestEntries(
            currentUid,
            label
          );

        if (remaining.length !== 0) {
          throw new Error(
            "Diary test data cleanup failed."
          );
        }
      }

      return (
        `${removedCount} temporary diary test entries removed. ` +
        "User database and encryption keys preserved."
      );
    });

  if (!__DEV__ || !user) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.title}>
          Testing unavailable
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
      >
        <Pressable
          disabled={running}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace("/(tabs)/home")
          }
        >
          <Text style={styles.back}>
            ← Back
          </Text>
        </Pressable>

        <Text style={styles.title}>
          Account Isolation Test
        </Text>

        <Text style={styles.subtitle}>
          Verify private data separation between
          different LifeMate AI accounts.
        </Text>

        <View style={styles.accountCard}>
          <Text style={styles.label}>
            Current authenticated account
          </Text>

          <Text style={styles.email}>
            {user.email ?? "Authenticated user"}
          </Text>
        </View>

        <Text style={styles.label}>
          Select the test label for this account
        </Text>

        <View style={styles.selector}>
          {(["A", "B"] as AccountLabel[]).map(
            (label) => (
              <Pressable
                key={label}
                disabled={running}
                onPress={() => {
                  setAccount(label);
                  setResult(null);
                }}
                style={[
                  styles.option,
                  account === label &&
                    styles.selectedOption,
                ]}
              >
                <Text
                  style={[
                    styles.optionText,
                    account === label &&
                      styles.selectedText,
                  ]}
                >
                  Account {label}
                </Text>
              </Pressable>
            )
          )}
        </View>

        <Text style={styles.note}>
          Use the same label for each account
          throughout testing.
        </Text>

        {[
          {
            title: "Save Test Data",
            action: saveTestData,
          },
          {
            title: "Check Other Account Data Is Absent",
            action: checkOtherDataAbsent,
          },
          {
            title: "Check Account Isolation",
            action: checkIsolation,
          },
          {
            title: "Clear My Test Data",
            action: clearTestData,
          },
        ].map((button) => (
          <Pressable
            key={button.title}
            disabled={running}
            onPress={button.action}
            style={[
              styles.button,
              running && styles.disabled,
            ]}
          >
            <Text style={styles.buttonText}>
              {button.title}
            </Text>
          </Pressable>
        ))}
                <View style={styles.accountCard}>
          <Text style={styles.label}>
            Diary Isolation Testing
          </Text>

          <Text style={styles.note}>
            Verify that diary entries remain private
            and separate across user accounts.
          </Text>
        </View>

        {[
          {
            title: "Save Diary Test Entry",
            action: saveDiaryTestEntry,
          },
          {
            title: "Check Other Diary Data Is Absent",
            action: checkOtherDiaryAbsent,
          },
          {
            title: "Check Diary Isolation",
            action: checkDiaryIsolation,
          },
          {
            title: "Clear Diary Test Data",
            action: clearDiaryTestData,
          },
        ].map((button) => (
          <Pressable
            key={button.title}
            disabled={running}
            onPress={button.action}
            style={[
              styles.button,
              running && styles.disabled,
            ]}
          >
            <Text style={styles.buttonText}>
              {button.title}
            </Text>
          </Pressable>
        ))}

        {running && (
          <ActivityIndicator
            size="large"
            color="#8B70D6"
          />
        )}

        {result && (
          <View
            style={[
              styles.resultCard,
              {
                backgroundColor: result.passed
                  ? "#EAF8EF"
                  : "#FDECEC",
              },
            ]}
          >
            <Text
              style={[
                styles.resultTitle,
                {
                  color: result.passed
                    ? "#21844B"
                    : "#C43D3D",
                },
              ]}
            >
              {result.passed ? "PASS" : "FAIL"}
            </Text>

            <Text style={styles.resultMessage}>
              {result.message}
            </Text>
          </View>
        )}

        <Text style={styles.note}>
          Development testing only. No personal
          diary data or encryption keys are deleted.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FBF9FF",
  },
  content: {
    padding: 22,
    gap: 16,
  },
  back: {
    color: "#6F55B8",
    fontSize: 16,
    fontWeight: "700",
  },
  title: {
    fontSize: 27,
    fontWeight: "800",
    color: "#28233A",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 22,
    color: "#817B91",
  },
  accountCard: {
    backgroundColor: "#EEE8FF",
    padding: 18,
    borderRadius: 18,
    gap: 8,
  },
  label: {
    color: "#28233A",
    fontSize: 14,
    fontWeight: "600",
  },
  email: {
    color: "#6F55B8",
    fontSize: 16,
    fontWeight: "700",
  },
  selector: {
    flexDirection: "row",
    gap: 12,
  },
  option: {
    flex: 1,
    padding: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCD0FF",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
  },
  selectedOption: {
    backgroundColor: "#8B70D6",
    borderColor: "#8B70D6",
  },
  optionText: {
    color: "#6F55B8",
    fontWeight: "700",
  },
  selectedText: {
    color: "#FFFFFF",
  },
  button: {
    backgroundColor: "#8B70D6",
    borderRadius: 14,
    padding: 17,
    alignItems: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
    textAlign: "center",
  },
  disabled: {
    opacity: 0.5,
  },
  resultCard: {
    padding: 18,
    borderRadius: 16,
    gap: 8,
  },
  resultTitle: {
    fontSize: 17,
    fontWeight: "800",
  },
  resultMessage: {
    color: "#28233A",
    fontSize: 14,
    lineHeight: 22,
  },
  note: {
    color: "#817B91",
    fontSize: 12,
    lineHeight: 19,
  },
});
