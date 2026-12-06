import { useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { runSecureSessionTest } from "../lib/secureSessionTest";

export default function SecureSessionTestScreen() {
  const router = useRouter();

  const [running, setRunning] = useState(false);
  const busy = useRef(false);

  const handleTest = async () => {
    if (busy.current || !__DEV__) return;

    busy.current = true;
    setRunning(true);

    try {
      const results = await runSecureSessionTest();

      console.log("\n===== SECURE SESSION TEST =====");

      results.forEach((result) => {
        console.log(result);
      });

      const passed = results.filter((result) =>
        result.startsWith("PASS:")
      ).length;

      console.log(`RESULT: ${passed}/7 checks passed`);

      console.log("==============================\n");
    } catch (error) {
      console.error("SESSION TEST FAILED:", error);
    } finally {
      busy.current = false;
      setRunning(false);
    }
  };

  if (!__DEV__) return null;

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>
        Secure Session Test
      </Text>

      <Text style={styles.description}>
        Verify active and queued database operation
        protection during logout.
      </Text>

      <View style={styles.warning}>
        <Text style={styles.warningText}>
          This test will automatically sign you out.
          Results will appear in the Metro terminal.
          Existing records will not be deleted.
        </Text>
      </View>

      <Pressable
        style={[
          styles.button,
          running && styles.disabledButton,
        ]}
        onPress={handleTest}
        disabled={running}
      >
        {running ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.buttonText}>
            Run Session Test
          </Text>
        )}
      </Pressable>

      <Pressable
        disabled={running}
        onPress={() => router.replace("/(tabs)/home")}
      >
        <Text style={styles.back}>
          Back to Home
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    backgroundColor: "#FBF9FF",
    justifyContent: "center",
    gap: 20,
  },

  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#28233A",
  },

  description: {
    fontSize: 15,
    color: "#817B91",
    lineHeight: 23,
  },

  warning: {
    backgroundColor: "#EEE8FF",
    padding: 18,
    borderRadius: 16,
  },

  warningText: {
    color: "#6F55B8",
    fontSize: 14,
    lineHeight: 22,
  },

  button: {
    backgroundColor: "#8B70D6",
    padding: 17,
    borderRadius: 14,
    alignItems: "center",
  },

  disabledButton: {
    opacity: 0.6,
  },

  buttonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },

  back: {
    color: "#6F55B8",
    textAlign: "center",
    fontWeight: "600",
  },
});