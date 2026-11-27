import React, { useState } from "react";
import { loadNativeMonaco } from '../src/components/nativeMonacoLoader';
import { createRoot } from "react-dom/client";
import { NativeCssCodeEditor } from "../src/components/NativeCssCodeEditor.tsx";

function Fixture() {
  const [value, setValue] = useState(".event {\n  color: #ffffff;\n}\n" + Array.from({ length: 120 }, (_, index) => `/* line ${index} */\n`).join(''));
  const [active, setActive] = useState(true);
  const [mounted, setMounted] = useState(true);
  (window as any).codeEditorFixture = { value: () => value, models: async () => (await loadNativeMonaco()).editor.getModels().map(model => ({ value: model.getValue(), uri: model.uri.toString() })), views: async () => (await loadNativeMonaco()).editor.getEditors().map(editor => ({ top: editor.getScrollTop(), selection: editor.getSelection() })) };
  return <main style={{ width: 720, height: 480, padding: 20, display: "flex", flexDirection: "column" }}>
    <style>{'.native-css-code-shell{flex:1;min-height:0}.native-css-code{height:100%}'}</style>
    <button onClick={() => setActive(current => !current)}>切换可见</button>
    <button onClick={() => setMounted(current => !current)}>切换挂载</button>
    {mounted && <NativeCssCodeEditor active={active} documentKey="custom" label="编辑自定义 CSS" readOnly={false} value={value} onChange={setValue} onSave={() => undefined} />}
  </main>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
