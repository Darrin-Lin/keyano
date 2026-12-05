/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Review-first OMR: static web connects only to a paired loopback companion;
 * desktop invokes the same Rust engine directly. Nothing applies automatically. */
(() => {
  "use strict";
  const endpoint = "http://127.0.0.1:8767";
  function client() {
    const invoke =
      globalThis.__TAURI__?.core?.invoke ||
      globalThis.__TAURI_INTERNALS__?.invoke;
    let token = "";
    try {
      token = sessionStorage.getItem("keylight.omr.token") || "";
    } catch {}
    async function request(path, method = "GET", body, headers = {}) {
      const controller = new AbortController(),
        timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(endpoint + path, {
          method,
          headers: { Authorization: "Bearer " + token, ...headers },
          body,
          signal: controller.signal,
          credentials: "omit",
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) throw Error(data.error || "本機辨識連線失敗");
        return data;
      } catch (e) {
        if (e instanceof TypeError || e.name === "AbortError")
          throw Error(
            "無法連接本機 App；請確認 App 已啟用網頁連線、配對碼及瀏覽器的本機網路存取權限",
          );
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }
    return {
      native: !!invoke,
      get token() {
        return token;
      },
      set token(value) {
        token = value.trim();
        try {
          sessionStorage.setItem("keylight.omr.token", token);
        } catch {}
      },
      async health() {
        return invoke
          ? {
              available: await invoke("omr_health"),
              engine: "score-reader 0.1.9",
            }
          : request("/health");
      },
      async start(file, pages) {
        if (invoke)
          return {
            id: await invoke("omr_start", {
              name: file.name,
              data: Array.from(new Uint8Array(await file.arrayBuffer())),
              pages,
            }),
          };
        return request("/jobs", "POST", file, {
          "Content-Type": "application/octet-stream",
          "X-Keylight-Name":
            "score." + file.name.split(".").at(-1).toLowerCase(),
          "X-Keylight-Pages": pages.join(","),
        });
      },
      status: (id) =>
        invoke ? invoke("omr_status", { id }) : request("/jobs/" + id),
      cancel: (id) =>
        invoke
          ? invoke("omr_cancel", { id })
          : request("/jobs/" + id + "/cancel", "POST"),
      bridge: () => invoke("omr_bridge"),
    };
  }
  function mount({ onApply, onOpen, getBpm, onStatus }) {
    const $ = (id) => document.getElementById(id),
      api = client(),
      dialog = $("scoreDialog");
    let source,
      file,
      job,
      sequence = 0,
      paintSequence = 0,
      busy = false,
      rawScores = [],
      xmlText = "",
      part = "all",
      draft;
    const message = (t) => I18n.text($("scoreMessage"), t);
    const locked = (value) => {
      busy = value;
      for (const id of [
        "scoreChoose",
        "scoreFrom",
        "scoreTo",
        "scoreRecognize",
        "scoreFile",
        "scoreEnhance",
      ])
        $(id).disabled = value;
      $("scoreProgressArea").hidden = !value;
      $("scoreApply").disabled = value || !draft;
    };
    async function health() {
      try {
        const h = await api.health();
        I18n.text(
          $("scoreConnectionLabel"),
          h.available ? "本機辨識已連線・" + h.engine : "本機引擎尚未就緒",
        );
        if (h.available) $("scoreConnection").open = false;
        else $("scoreConnection").open = true;
        return h.available;
      } catch (e) {
        I18n.text($("scoreConnectionLabel"), "設定本機辨識連線");
        $("scoreConnection").open = true;
        message(e.message);
        return false;
      }
    }
    $("scoreToken").value = api.token;
    if (api.native) {
      $("scoreEnableBridge").hidden = false;
      $("scoreConnect").hidden = true;
      $("scoreToken").hidden = true;
      I18n.text(
        $("scoreConnectionHelp"),
        "App 可直接辨識。網頁版需要連線時，啟用後將配對碼貼到同一台電腦的網頁。關閉 App 後連線即失效。",
      );
    }
    $("scoreConnect").onclick = () => {
      api.token = $("scoreToken").value;
      health();
    };
    $("scoreEnableBridge").onclick = async () => {
      try {
        const info = await api.bridge();
        $("scoreToken").hidden = false;
        $("scoreToken").readOnly = true;
        $("scoreToken").value = info.token;
        $("scoreCopyToken").hidden = false;
        message("網頁連線已啟用，僅接受此電腦與配對碼。");
      } catch (e) {
        message(e.message);
      }
    };
    $("scoreCopyToken").onclick = async () => {
      try {
        await navigator.clipboard.writeText($("scoreToken").value);
        message("已複製配對碼。");
      } catch {
        $("scoreToken").type = "text";
        $("scoreToken").select();
        message("請複製選取的配對碼。");
      }
    };
    const close = () => {
      if (busy) {
        sequence++;
        if (job) api.cancel(job).catch(() => {});
        job = null;
        locked(false);
        message("已取消，原樂譜未變更。");
      }
      sequence++;
      $("scoreFile").value = "";
      $("scoreDialog").close();
    };
    $("scoreImport").onclick = () => {
      onOpen();
      document
        .querySelectorAll("header details[open]")
        .forEach((e) => (e.open = false));
      if (!dialog.open) dialog.showModal();
      if (api.token) health();
    };
    $("scoreClose").onclick = close;
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      close();
    });
    dialog.addEventListener("keydown", (e) => e.stopPropagation());
    $("scoreCancel").onclick = async () => {
      sequence++;
      const id = job;
      job = null;
      if (id)
        try {
          await api.cancel(id);
        } catch (e) {
          message(e.message);
          locked(false);
          return;
        }
      locked(false);
      message("已取消，原樂譜未變更。");
    };
    $("scoreChoose").onclick = () => $("scoreFile").click();
    async function paint() {
      if (!source || source.kind === "xml") return;
      const seq = ++paintSequence;
      try {
        const number = Math.min(
          source.pages,
          Math.max(1, +$("scorePage").value || 1),
        );
        $("scorePage").value = number;
        const canvas = await source.canvas(number);
        if (seq !== paintSequence) return;
        $("scorePaper").replaceChildren(canvas);
        $("scorePrev").disabled = number <= 1;
        $("scoreNext").disabled = number >= source.pages;
        return true;
      } catch (e) {
        if (seq === paintSequence) message(e.message);
        return false;
      }
    }
    $("scorePage").onchange = paint;
    $("scorePrev").onclick = () => {
      $("scorePage").value = +$("scorePage").value - 1;
      paint();
    };
    $("scoreNext").onclick = () => {
      $("scorePage").value = +$("scorePage").value + 1;
      paint();
    };
    $("scorePreviewZoom").onclick = () => {
      const value =
        $("scorePreviewZoom").getAttribute("aria-pressed") !== "true";
      $("scorePreviewZoom").setAttribute("aria-pressed", value);
      $("scorePaper").classList.toggle("zoomed", value);
    };
    $("scoreEnhance").onclick = () => {
      const active = $("scoreEnhance").getAttribute("aria-pressed") !== "true";
      $("scoreEnhance").setAttribute("aria-pressed", String(active));
      I18n.text($("scoreEnhance"), active ? "自動" : "原圖");
      I18n.text($("scorePreparation"), "");
      draft = null;
      $("scoreApply").disabled = true;
      $("scoreResult").hidden = true;
    };
    function preview(resetBpm = true) {
      draft = null;
      try {
        const parsed = MusicXML.parse(xmlText, part, getBpm());
        draft = parsed.project;
        if (resetBpm) $("scoreBpm").value = draft.bpm;
        const bpm = +$("scoreBpm").value;
        if (!(bpm >= 30 && bpm <= 240)) throw Error("BPM 請輸入 30～240");
        draft.bpm = bpm;
        $("scoreParts").replaceChildren();
        for (const p of [{ id: "all", name: "全部聲部" }, ...parsed.parts]) {
          if (parsed.parts.length === 1 && p.id !== "all") continue;
          const b = document.createElement("button");
          if (p.id === "all") I18n.text(b, p.name);
          else I18n.userText(b, p.name);
          b.setAttribute("aria-pressed", p.id === part);
          b.onclick = () => {
            part = p.id;
            preview(false);
          };
          $("scoreParts").append(b);
        }
        const ns = draft.notes.filter((n) => !n.rest),
          outside = ns.filter(
            (n) => !KeyboardMapping.isPianoPitch(n.pitch),
          ).length;
        I18n.text(
          $("scoreSummary"),
          `${ns.length} 音・${draft.notes.length - ns.length} 休止・${draft.meter.join("/")}${outside ? "・" + outside + " 音超出琴鍵" : ""}`,
        );
        $("scoreWarnings").replaceChildren();
        for (const text of [
          "請對照原譜核對音高、節奏與和弦。",
          ...parsed.warnings,
        ]) {
          const li = document.createElement("li");
          I18n.text(li, text);
          $("scoreWarnings").append(li);
        }
        $("scoreResult").hidden = false;
      } catch (e) {
        draft = null;
        message(e.message);
      }
      $("scoreApply").disabled = !draft || busy;
      return !!draft;
    }
    async function choose(index) {
      try {
        xmlText = await ScoreIO.xml(ScoreIO.bytes(rawScores[index].data));
        part = "all";
        preview();
        for (const [i, b] of [...$("scoreMovements").children].entries())
          b.setAttribute("aria-pressed", i === index);
      } catch (e) {
        draft = null;
        $("scoreApply").disabled = true;
        message(e.message);
      }
    }
    $("scoreFile").onchange = async () => {
      const selected = $("scoreFile").files[0];
      if (!selected) return;
      const seq = ++sequence;
      paintSequence++;
      source?.destroy();
      source = null;
      file = selected;
      draft = null;
      xmlText = "";
      rawScores = [];
      $("scoreResult").hidden = true;
      $("scoreErrorDetails").hidden = true;
      I18n.text($("scorePreparation"), "");
      $("scoreOriginal").hidden = true;
      $("scoreRange").hidden = true;
      $("scoreMovements").replaceChildren();
      $("scoreMovements").hidden = true;
      I18n.userText($("scoreName"), file.name);
      locked(true);
      message("讀取琴譜…");
      try {
        const opened = await ScoreIO.open(file);
        if (seq !== sequence) {
          opened.destroy();
          return;
        }
        source = opened;
        $("scoreEnhanceRow").hidden = source.kind !== "image";
        if (source.kind === "xml") {
          xmlText = source.xml;
          part = "all";
          if (preview()) message("已讀取 MusicXML，請確認聲部。");
        } else {
          $("scoreOriginal").hidden = false;
          $("scoreOriginal").open = true;
          $("scoreRange").hidden = false;
          for (const id of ["scorePage", "scoreFrom", "scoreTo"])
            $(id).max = source.pages;
          $("scorePage").value = 1;
          $("scoreFrom").value = 1;
          $("scoreTo").value = Math.min(20, source.pages);
          I18n.text($("scorePageCount"), "/ " + source.pages);
          if (await paint())
            message(
              source.pages > 20
                ? "共 " + source.pages + " 頁，請分批選取最多 20 頁。"
                : "可預覽與選頁，再辨識琴譜。",
            );
        }
      } catch (e) {
        if (seq === sequence) message(e.message);
      } finally {
        if (seq === sequence) {
          locked(false);
          $("scoreFile").value = "";
        }
      }
    };
    $("scoreRecognize").onclick = async () => {
      if (busy || !source || source.kind === "xml") return;
      const from = +$("scoreFrom").value,
        to = +$("scoreTo").value;
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 1 ||
        to < from ||
        to > source.pages ||
        to - from >= 20
      )
        return message("請選取有效範圍，每次最多 20 頁。");
      const beforeConnection = sequence;
      if (!(await health()) || beforeConnection !== sequence || !dialog.open)
        return;
      const seq = ++sequence;
      locked(true);
      draft = null;
      $("scoreResult").hidden = true;
      $("scoreProgress").value = 0;
      message("準備辨識…");
      try {
        $("scoreErrorDetails").hidden = true;
        I18n.text($("scorePreparation"), "");
        let input = file;
        if (
          source.kind === "image" &&
          $("scoreEnhance").getAttribute("aria-pressed") === "true"
        ) {
          const prepared = await source.prepare();
          if (seq !== sequence) return;
          input = prepared.file;
          I18n.text(
            $("scorePreparation"),
            prepared.scale > 1
              ? `原圖解析度偏低，已放大 ${prepared.scale.toFixed(1)} 倍供辨識；放大不會補回遺失細節，結果仍需校正。`
              : "使用原圖辨識；若線譜仍不清楚，請改用高解析度來源。",
          );
        }
        const result = await api.start(
          input,
          Array.from({ length: to - from + 1 }, (_, i) => from + i),
        );
        if (seq !== sequence) {
          api.cancel(result.id).catch(() => {});
          return;
        }
        job = result.id;
        while (seq === sequence) {
          const status = await api.status(job);
          if (seq !== sequence) return;
          $("scoreProgress").value = status.progress;
          message(status.message);
          if (status.state === "done") {
            rawScores = status.scores;
            $("scoreMovements").replaceChildren();
            $("scoreMovements").hidden = rawScores.length < 2;
            rawScores.forEach((s, i) => {
              const b = document.createElement("button");
              I18n.text(
                b,
                rawScores.length > 1 ? "樂章 " + (i + 1) : "辨識結果",
              );
              b.onclick = () => choose(i);
              $("scoreMovements").append(b);
            });
            await choose(0);
            break;
          }
          if (status.state !== "running") {
            I18n.userText(
              $("scoreDiagnostic"),
              status.diagnostic || status.message,
            );
            $("scoreErrorDetails").hidden = false;
            $("scoreErrorDetails").open = true;
            throw Error(status.message);
          }
          await new Promise((r) => setTimeout(r, 700));
        }
      } catch (e) {
        if (seq === sequence) message(e.message);
      } finally {
        if (seq === sequence) {
          job = null;
          locked(false);
        }
      }
    };
    for (const id of ["scoreFrom", "scoreTo"])
      $(id).oninput = () => {
        draft = null;
        $("scoreResult").hidden = true;
        $("scoreApply").disabled = true;
        message("頁數已變更，請重新辨識。");
      };
    $("scoreBpm").oninput = () => {
      if (preview(false)) message("已讀取 MusicXML，請確認聲部。");
    };
    $("scoreApply").onclick = () => {
      if (!draft || busy) return;
      try {
        onApply(draft);
        close();
        onStatus("已匯入琴譜，可編輯音符；請核對辨識結果");
      } catch (e) {
        message(e.message);
      }
    };
    window.addEventListener("pagehide", () => {
      if (job) api.cancel(job).catch(() => {});
      source?.destroy();
    });
  }
  globalThis.ScoreImport = { client, mount };
})();
