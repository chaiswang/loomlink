import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import SnapshotView from "../components/SnapshotView";

export default function HomeScreen() {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    setHtml(null);
    setError(false);
    async function load() {
      try {
        const asset = Asset.fromModule(require("../assets/site.html"));
        await asset.downloadAsync();
        const uri = asset.localUri || asset.uri;
        const content =
          Platform.OS === "web"
            ? await (await fetch(uri)).text()
            : await new File(uri).text();
        if (mounted) setHtml(content);
      } catch {
        if (mounted) setError(true);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [attempt]);
  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      {html ? (
        <SnapshotView html={html} />
      ) : (
        <View style={styles.center}>
          <Text style={styles.brand}>MarketMate</Text>
          {error ? (
            <>
              <Text style={styles.note}>
                เปิดตัวอย่างไม่สำเร็จ กรุณาลองอีกครั้ง
              </Text>
              <Pressable
                style={styles.retry}
                onPress={() => setAttempt(v => v + 1)}
              >
                <Text style={styles.retryText}>ลองอีกครั้ง</Text>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator size="large" color="#F57224" />
              <Text style={styles.note}>กำลังเปิด MarketMate Preview…</Text>
            </>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
  },
  brand: {
    fontSize: 34,
    fontWeight: "700",
    color: "#0F146D",
    marginBottom: 28,
  },
  note: {
    marginTop: 18,
    color: "#777886",
    fontSize: 13,
    textAlign: "center",
    lineHeight: 22,
  },
  retry: {
    marginTop: 22,
    backgroundColor: "#F57224",
    borderRadius: 7,
    paddingVertical: 13,
    paddingHorizontal: 25,
  },
  retryText: { color: "#FFFFFF", fontWeight: "600" },
});
