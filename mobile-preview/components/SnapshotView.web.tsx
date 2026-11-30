import { createElement } from "react";

export default function SnapshotView({ html }: { html: string }) {
  return createElement("iframe", {
    title: "MarketMate Preview",
    srcDoc: html,
    style: {
      border: 0,
      width: "100%",
      height: "100%",
      flex: 1,
      background: "#FFFFFF",
    },
    sandbox:
      "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox",
  });
}
