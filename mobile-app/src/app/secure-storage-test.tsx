
import { useState } from "react";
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

import {
  runSecureStorageTests,
  type TestResult,
} from "../lib/secureStorageTest";
import { runSecureDatabaseTests } from "../lib/secureDatabaseTest";

export default function SecureStorageTestScreen() {
  const router = useRouter();

  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<TestResult[]>([]);

  const handleRunTests = async () => {
    if (running) return;

    setRunning(true);
    setResults([]);

    try {
      const nativeResults = await runSecureStorageTests();

const databaseResults =
  await runSecureDatabaseTests();

setResults([
  ...nativeResults,
  ...databaseResults,
]);
    } catch (error) {
      setResults([
        {
          name: "Unexpected Error",
          passed: false,
          message:
            error instanceof Error
              ? error.message
              : "Testing failed.",
        },
      ]);
    } finally {
      setRunning(false);
    }
  };

  const passedCount = results.filter(
    (result) => result.passed
  ).length;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          disabled={running}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace("/(tabs)/home")
          }
        >
          <Text style={styles.back}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>Secure Storage Test</Text>

        <Text style={styles.subtitle}>
          Verify LifeMate AI's encrypted storage foundation.
        </Text>

        <Pressable
          style={[
            styles.button,
            running && styles.disabled,
          ]}
          disabled={running}
          onPress={handleRunTests}
        >
          {running ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              Run Security Tests
            </Text>
          )}
        </Pressable>

        {results.length > 0 && (
          <Text style={styles.summary}>
            {passedCount}/18 expected checks passed
          </Text>
        )}

        {results.map((result, index) => (
          <View key={index} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.testName}>
                {result.name}
              </Text>

              <Text
                style={[
                  styles.status,
                  {
                    color: result.passed
                      ? "#15803D"
                      : "#DC2626",
                  },
                ]}
              >
                {result.passed ? "PASS" : "FAIL"}
              </Text>
            </View>

            <Text style={styles.message}>
              {result.message}
            </Text>
          </View>
        ))}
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
    padding: 20,
    paddingBottom: 40,
  },
  back: {
    color: "#6F55B8",
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 24,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: "#28233A",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 22,
    color: "#817B91",
    marginTop: 8,
    marginBottom: 24,
  },
  button: {
    backgroundColor: "#8B70D6",
    padding: 16,
    borderRadius: 14,
    alignItems: "center",
    minHeight: 52,
  },
  disabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
  summary: {
    fontSize: 18,
    fontWeight: "700",
    color: "#28233A",
    marginVertical: 20,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#EAE5F2",
    padding: 16,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  testName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    color: "#28233A",
  },
  status: {
    fontSize: 13,
    fontWeight: "700",
  },
  message: {
    fontSize: 13,
    lineHeight: 20,
    color: "#817B91",
    marginTop: 8,
  },
});
