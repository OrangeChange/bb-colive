import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import "../../src/shadcn.css";
import "../../src/App.css";
mockWindows("main");
mockIPC(async (command) => (command === "list_edge_voices" ? [] : null), {
  shouldMockEvents: true,
});
const { RoomInsightsProvider } =
  await import("../../src/hooks/useRoomInsights.tsx");
const { VoicePanel } = await import("../../src/components/VoicePanel.tsx");
createRoot(document.getElementById("root")!).render(
  <div style={{ height: "100vh", display: "flex" }}>
    <RoomInsightsProvider>
      <VoicePanel />
    </RoomInsightsProvider>
  </div>,
);
