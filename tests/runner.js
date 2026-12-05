document.querySelector("#rangeTests").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    if (!frame.contentWindow.runRangeTests)
      await new Promise((resolve, reject) => {
        const script = frame.contentDocument.createElement("script");
        script.src = "../tests/range-tests.js";
        script.onload = resolve;
        script.onerror = reject;
        frame.contentDocument.head.append(script);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runRangeTests(),
      null,
      2,
    );
  } catch (error) {
    result.textContent = error.stack;
  }
};
document.querySelector("#i18nTests").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    if (!frame.contentWindow.runI18nTests)
      await new Promise((resolve, reject) => {
        const script = frame.contentDocument.createElement("script");
        script.src = "../tests/i18n-tests.js";
        script.onload = resolve;
        script.onerror = reject;
        frame.contentDocument.head.append(script);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runI18nTests(),
      null,
      2,
    );
  } catch (error) {
    result.textContent = error.stack;
  }
};
document.querySelector("#keyboardTests").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    result.textContent = "鍵盤測試中…";
    if (!frame.contentWindow.runKeyboardTests)
      await new Promise((resolve, reject) => {
        const s = frame.contentDocument.createElement("script");
        s.src = "../tests/keyboard-tests.js";
        s.onload = resolve;
        s.onerror = reject;
        frame.contentDocument.head.append(s);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runKeyboardTests(),
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};
document.querySelector("#run").onclick = async () => {
  const result = document.querySelector("#result");
  try {
    result.textContent = "測試中…";
    result.textContent = JSON.stringify(
      { practice: runPracticeTests(), quality: await runQualityTests() },
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};
document.querySelector("#workflow").onclick = async () => {
  const result = document.querySelector("#result");
  try {
    result.textContent = "測試中…";
    const frame = document.querySelector("#app"),
      doc = frame.contentDocument;
    frame.scrollIntoView({ block: "start" });
    frame.focus();
    if (!frame.contentWindow.runWorkflowTests)
      await new Promise((resolve, reject) => {
        const script = doc.createElement("script");
        script.src = "../tests/workflow-tests.js";
        script.onload = resolve;
        script.onerror = reject;
        doc.head.append(script);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runWorkflowTests(),
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};
document.querySelector("#transcription").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    result.textContent = "MP3 測試中…";
    if (!frame.contentWindow.runTranscriptionTests)
      await new Promise((resolve, reject) => {
        const script = frame.contentDocument.createElement("script");
        script.src = "../tests/transcription-tests.js";
        script.onload = resolve;
        script.onerror = reject;
        frame.contentDocument.head.append(script);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runTranscriptionTests(),
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};
document.querySelector("#scoreTests").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    result.textContent = "MusicXML／MXL 測試中…";
    if (!frame.contentWindow.runScoreImportTests)
      await new Promise((resolve, reject) => {
        const s = frame.contentDocument.createElement("script");
        s.src = "../tests/score-import-tests.js";
        s.onload = resolve;
        s.onerror = reject;
        frame.contentDocument.head.append(s);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runScoreImportTests(),
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};

document.querySelector("#notationTests").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    if (!frame.contentWindow.runNotationTests)
      await new Promise((resolve, reject) => {
        const s = frame.contentDocument.createElement("script");
        s.src = "../tests/notation-tests.js";
        s.onload = resolve;
        s.onerror = reject;
        frame.contentDocument.head.append(s);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runNotationTests(),
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};

document.querySelector("#computerTests").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    if (!frame.contentWindow.runComputerTests)
      await new Promise((resolve, reject) => {
        const script = frame.contentDocument.createElement("script");
        script.src = "../tests/computer-tests.js";
        script.onload = resolve;
        script.onerror = reject;
        frame.contentDocument.head.append(script);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runComputerTests(),
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};
document.querySelector("#transportTests").onclick = async () => {
  const result = document.querySelector("#result"),
    frame = document.querySelector("#app");
  try {
    if (!frame.contentWindow.runTransportTests)
      await new Promise((resolve, reject) => {
        const s = frame.contentDocument.createElement("script");
        s.src = "../tests/transport-tests.js";
        s.onload = resolve;
        s.onerror = reject;
        frame.contentDocument.head.append(s);
      });
    result.textContent = JSON.stringify(
      await frame.contentWindow.runTransportTests(),
      null,
      2,
    );
  } catch (e) {
    result.textContent = e.stack;
  }
};
