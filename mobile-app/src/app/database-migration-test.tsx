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
import { verifyDatabaseMigration } from "../lib/secureDatabase";

export default function DatabaseMigrationTestScreen() {
  const router = useRouter();

  const busy = useRef(false);

  const [running, setRunning] = useState(false);

  const [result, setResult] = useState<
    "idle" | "pass" | "fail"
  >("idle");

  const [message, setMessage] = useState("");

  const tests = [
    "Version 1 database creation",
    "Existing data insertion",
    "Version 1 to Version 2 migration",
    "Original data preservation",
    "Diary table and columns",
    "Diary date index",
    "Diary data insertion",
    "Repeated initialization",
    "Encrypted database reopening",
    "Temporary database cleanup",
  ];

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/home");
    }
  }

  async function runTests() {
    if (busy.current || !__DEV__) {
      return;
    }

    const uid = auth.currentUser?.uid;

    if (!uid) {
      setResult("fail");
      setMessage("Please log in before running tests.");
      return;
    }

    busy.current = true;
    setRunning(true);
    setResult("idle");
    setMessage("");

    try {
      await verifyDatabaseMigration(uid);

      setResult("pass");

      setMessage(
        "All 10 migration checks passed successfully."
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Unknown migration test error.";

      console.error("MIGRATION TEST FAILED:", errorMessage);

      setResult("fail");
      setMessage(errorMessage);
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }

  if (!__DEV__ || !auth.currentUser) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <Text style={styles.title}>
            Testing unavailable
          </Text>

          <Text style={styles.description}>
            This screen requires a signed-in development
            session.
          </Text>

          <Pressable
            style={styles.button}
            onPress={goBack}
          >
            <Text style={styles.buttonText}>Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={goBack}
          disabled={running}
        >
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>

        <Text style={styles.title}>
          Database Migration Test
        </Text>

        <Text style={styles.description}>
          Verify that existing encrypted user data is
          preserved when upgrading the database from
          Version 1 to Version 2.
        </Text>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>
            Safe testing environment
          </Text>

          <Text style={styles.description}>
            This test uses a separate temporary encrypted
            database. Your actual private data and
            encryption keys are not modified.
          </Text>
        </View>

        <View style={styles.testCard}>
          <Text style={styles.sectionTitle}>
            Migration checks
          </Text>

          {tests.map((test, index) => (
            <View key={test} style={styles.testRow}>
              <Text
                style={[
                  styles.testNumber,
                  result === "pass" && styles.passText,
                ]}
              >
                {result === "pass" ? "✓" : index + 1}
              </Text>

              <Text style={styles.testText}>{test}</Text>
            </View>
          ))}
        </View>

        <Pressable
          style={[
            styles.button,
            running && styles.disabledButton,
          ]}
          disabled={running}
          onPress={runTests}
        >
          {running ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              Run Migration Tests
            </Text>
          )}
        </Pressable>

        {result !== "idle" && (
          <View
            style={[
              styles.resultCard,
              result === "pass"
                ? styles.successCard
                : styles.failureCard,
            ]}
          >
            <Text
              style={[
                styles.resultTitle,
                result === "pass"
                  ? styles.passText
                  : styles.failText,
              ]}
            >
              {result === "pass"
                ? "PASS — 10/10"
                : "FAIL"}
            </Text>

            <Text style={styles.description}>
              {message}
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
  content: {
    padding: 20,
    paddingBottom: 40,
    gap: 18,
  },
  back: {
    color: "#6F55B8",
    fontSize: 17,
    fontWeight: "600",
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: "#28233A",
  },
  description: {
    fontSize: 14,
    lineHeight: 22,
    color: "#817B91",
  },
  infoCard: {
    backgroundColor: "#EEE8FF",
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#6F55B8",
  },
  testCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#EAE5F2",
    padding: 16,
    gap: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#28233A",
  },
  testRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  testNumber: {
    width: 28,
    fontSize: 15,
    fontWeight: "700",
    color: "#8B70D6",
  },
  testText: {
    flex: 1,
    fontSize: 14,
    color: "#28233A",
  },
  button: {
    backgroundColor: "#8B70D6",
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
  disabledButton: {
    opacity: 0.6,
  },
  resultCard: {
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  successCard: {
    backgroundColor: "#EAF7EE",
  },
  failureCard: {
    backgroundColor: "#FDECEC",
  },
  resultTitle: {
    fontSize: 22,
    fontWeight: "700",
  },
  passText: {
    color: "#15803D",
  },
  failText: {
    color: "#DC2626",
  },
});