import { useRef, useState } from "react";

import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import {
  runDiaryStorageTests,
  DIARY_TEST_COUNT,
  type DiaryTestResult,
} from "../lib/diaryStorageTest";

export default function DiaryStorageTestScreen() {
  const router = useRouter();

  const [running, setRunning] = useState(false);

  const [results, setResults] =
    useState<DiaryTestResult[]>([]);

  const [error, setError] = useState("");

  const busy = useRef(false);

  const passedCount = results.filter(
    (result) => result.passed
  ).length;

  const failedCount = results.filter(
    (result) => !result.passed
  ).length;

  const skippedCount = Math.max(
    0,
    DIARY_TEST_COUNT - results.length
  );

  const allPassed =
    results.length === DIARY_TEST_COUNT &&
    passedCount === DIARY_TEST_COUNT;

  const handleRunTests = async () => {
    if (busy.current || !__DEV__) {
      return;
    }

    busy.current = true;

    setRunning(true);
    setResults([]);
    setError("");

    try {
      const testResults =
        await runDiaryStorageTests();

      setResults(testResults);

      console.log(
        "\n===== DIARY STORAGE TEST ====="
      );

      testResults.forEach((result) => {
        console.log(
          `${result.passed ? "PASS" : "FAIL"}: ` +
          `${result.name} - ${result.message}`
        );
      });

      const passed = testResults.filter(
        (result) => result.passed
      ).length;

      console.log(
        `RESULT: ${passed}/${DIARY_TEST_COUNT} checks passed`
      );

      console.log(
        "==============================\n"
      );
    } catch (testError) {
      const message =
        testError instanceof Error
          ? testError.message
          : "Unable to run diary tests.";

      setError(message);

      console.error(
        "DIARY TEST FAILED:",
        message
      );
    } finally {
      busy.current = false;
      setRunning(false);
    }
  };

  const handleBack = () => {
    if (busy.current) return;

    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/home");
    }
  };

  if (!__DEV__) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.title}>
          Page unavailable
        </Text>

        <Pressable onPress={handleBack}>
          <Text style={styles.backText}>
            Back to Home
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          disabled={running}
        >
          <Text style={styles.backText}>
            {"\u2190"} Back
          </Text>
        </Pressable>

        <Text style={styles.title}>
          Diary Storage Test
        </Text>

        <Text style={styles.subtitle}>
          Verify encrypted diary storage, CRUD operations,
          validation and data cleanup.
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>
            Development Test
          </Text>

          <Text style={styles.infoText}>
            This test creates temporary diary entries
            and removes them after testing. Existing
            diary entries will not be intentionally modified.
          </Text>
        </View>

        <Pressable
          onPress={handleRunTests}
          disabled={running}
          style={[
            styles.runButton,
            running && styles.disabledButton,
          ]}
        >
          {running ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color="#FFFFFF" />

              <Text style={styles.buttonText}>
                Running Diary Tests...
              </Text>
            </View>
          ) : (
            <Text style={styles.buttonText}>
              Run Diary Tests
            </Text>
          )}
        </Pressable>

        {error !== "" && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>
              {error}
            </Text>
          </View>
        )}

        {results.length > 0 && (
          <>
            <View
              style={[
                styles.summaryCard,
                allPassed
                  ? styles.successSummary
                  : styles.warningSummary,
              ]}
            >
              <Text
                style={[
                  styles.summaryNumber,
                  {
                    color: allPassed
                      ? "#15803D"
                      : "#B45309",
                  },
                ]}
              >
                {passedCount}/{DIARY_TEST_COUNT}
              </Text>

              <Text style={styles.summaryLabel}>
                Expected checks passed
              </Text>

              <Text style={styles.summaryDetails}>
                {failedCount} failed · {skippedCount} skipped
              </Text>
            </View>

            {results.map((result, index) => (
              <View
                key={`${result.name}-${index}`}
                style={styles.resultCard}
              >
                <View style={styles.resultHeader}>
                  <Text style={styles.resultTitle}>
                    {result.name}
                  </Text>

                  <View
                    style={[
                      styles.statusBadge,
                      result.passed
                        ? styles.passBadge
                        : styles.failBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        {
                          color: result.passed
                            ? "#15803D"
                            : "#B91C1C",
                        },
                      ]}
                    >
                      {result.passed ? "PASS" : "FAIL"}
                    </Text>
                  </View>
                </View>

                <Text style={styles.resultMessage}>
                  {result.message}
                </Text>
              </View>
            ))}
          </>
        )}

        {!running &&
          results.length === 0 &&
          error === "" && (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                Ready to test
              </Text>

              <Text style={styles.emptyText}>
                Run the test suite to verify all 18
                diary storage checks.
              </Text>
            </View>
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FBF9FF",
  },

  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 10,
  },

  backText: {
    color: "#6F55B8",
    fontSize: 15,
    fontWeight: "600",
  },

  title: {
    color: "#28233A",
    fontSize: 26,
    fontWeight: "800",
  },

  subtitle: {
    color: "#817B91",
    fontSize: 14,
    lineHeight: 21,
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 14,
  },

  infoCard: {
    backgroundColor: "#EEE8FF",
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },

  infoTitle: {
    color: "#6F55B8",
    fontSize: 15,
    fontWeight: "700",
  },

  infoText: {
    color: "#6F55B8",
    fontSize: 13,
    lineHeight: 21,
  },

  runButton: {
    backgroundColor: "#8B70D6",
    padding: 17,
    borderRadius: 14,
    alignItems: "center",
  },

  disabledButton: {
    opacity: 0.65,
  },

  buttonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },

  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  summaryCard: {
    padding: 20,
    borderRadius: 18,
    alignItems: "center",
    gap: 6,
  },

  successSummary: {
    backgroundColor: "#DCFCE7",
  },

  warningSummary: {
    backgroundColor: "#FEF3C7",
  },

  summaryNumber: {
    fontSize: 34,
    fontWeight: "800",
  },

  summaryLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#28233A",
  },

  summaryDetails: {
    fontSize: 13,
    color: "#817B91",
  },

  resultCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#EAE5F2",
    borderRadius: 14,
    padding: 15,
    gap: 9,
  },

  resultHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  resultTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: "#28233A",
  },

  resultMessage: {
    color: "#817B91",
    fontSize: 13,
    lineHeight: 20,
  },

  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },

  passBadge: {
    backgroundColor: "#DCFCE7",
  },

  failBadge: {
    backgroundColor: "#FEE2E2",
  },

  statusText: {
    fontSize: 11,
    fontWeight: "800",
  },

  errorCard: {
    backgroundColor: "#FEE2E2",
    padding: 15,
    borderRadius: 14,
  },

  errorText: {
    color: "#B91C1C",
    fontSize: 14,
  },

  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#EAE5F2",
    padding: 24,
    alignItems: "center",
    gap: 8,
  },

  emptyTitle: {
    color: "#28233A",
    fontSize: 16,
    fontWeight: "700",
  },

  emptyText: {
    color: "#817B91",
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
});