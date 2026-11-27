import { useEffect, useRef, useState } from "react";
import { BackHandler, Linking, StyleSheet } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import * as Clipboard from "expo-clipboard";

const LOCAL_ORIGIN = "https://loomlink.invalid/";
function safeExternal(url: string) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "tel:" ||
      parsed.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}
export default function SnapshotView({ html }: { html: string }) {
  // WebView 14's declaration defaults its generic to undefined; explicitly use object.
  const ref = useRef<WebView<object>>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (canGoBack) {
          ref.current?.goBack();
          return true;
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [canGoBack]);
  function acknowledgeCopy(id: string, ok: boolean) {
    ref.current?.injectJavaScript(
      `window.__loomlinkCopyResult && window.__loomlinkCopyResult(${JSON.stringify(id)}, ${ok ? "true" : "false"}); true;`
    );
  }
  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        text?: string;
        url?: string;
        id?: string;
      };
      if (
        data.type === "copy" &&
        typeof data.id === "string" &&
        data.id.length <= 100
      ) {
        const id = data.id;
        if (typeof data.text !== "string" || data.text.length > 100000) {
          acknowledgeCopy(id, false);
          return;
        }
        void Clipboard.setStringAsync(data.text)
          .then(ok => acknowledgeCopy(id, ok))
          .catch(() => acknowledgeCopy(id, false));
      }
      if (
        data.type === "open" &&
        typeof data.url === "string" &&
        safeExternal(data.url)
      )
        void Linking.openURL(data.url).catch(() => {});
    } catch {
      /* Ignore unknown messages from web content. */
    }
  };
  return (
    <WebView<object>
      ref={ref}
      style={styles.webview}
      source={{ html, baseUrl: LOCAL_ORIGIN }}
      originWhitelist={["https://loomlink.invalid", "about:blank"]}
      javaScriptEnabled
      domStorageEnabled
      mixedContentMode="never"
      allowFileAccess={false}
      setSupportMultipleWindows={false}
      onMessage={handleMessage}
      onNavigationStateChange={state => setCanGoBack(state.canGoBack)}
      onShouldStartLoadWithRequest={request => {
        if (
          request.url.startsWith(LOCAL_ORIGIN) ||
          request.url === "about:blank"
        )
          return true;
        if (safeExternal(request.url))
          void Linking.openURL(request.url).catch(() => {});
        return false;
      }}
    />
  );
}
const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: "#FFFFFF" },
});
