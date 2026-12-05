/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Compact score notation editor. All changes apply as one undoable transaction. */
(() => {
  "use strict";
  function mount({ getProject, onApply, onStatus }) {
    const dialog = document.createElement("dialog");
    dialog.id = "notationDialog";
    dialog.setAttribute("aria-labelledby", "notationTitle");
    I18n.html(
      dialog,
      `<div class="dialog-head"><h2 id="notationTitle">調號與反覆</h2><button id="notationClose" aria-label="關閉">×</button></div><div class="notation-config"><div class="setting-row"><strong>調號</strong><div id="keyMode" class="segmented"><button data-mode="major">大調</button><button data-mode="minor">小調</button></div></div><div id="keyChoices" class="key-choices"></div><p class="setting-note">變更記譜調號，保留原本音高。</p><div class="setting-row"><strong>反覆小節</strong><button id="repeatAdd">＋ 區段</button></div><div id="repeatRows"></div><p id="notationError" role="alert"></p><button id="notationApply" class="primary">套用</button></div>`,
    );
    document.body.append(dialog);
    const $ = (id) => dialog.querySelector("#" + id);
    let draft, bar;
    const input = (value, min, max, title) => {
      const el = document.createElement("input");
      el.type = "number";
      el.min = min;
      el.max = max;
      el.step = 1;
      el.value = value;
      I18n.attribute(el, "aria-label", title);
      I18n.attribute(el, "title", title);
      return el;
    };
    function keys() {
      $("keyChoices").replaceChildren();
      for (let fifths = -7; fifths <= 7; fifths++) {
        const b = document.createElement("button"),
          k = { fifths, mode: draft.keySignature.mode };
        I18n.text(b, ScoreNotation.keyName(k).replace(/ [大小]調/, ""));
        I18n.attribute(
          b,
          "title",
          ScoreNotation.keyName(k) +
            " · " +
            (fifths === 0
              ? "無升降號"
              : Math.abs(fifths) + (fifths > 0 ? " 個升號" : " 個降號")),
        );
        b.setAttribute(
          "aria-pressed",
          String(fifths === draft.keySignature.fifths),
        );
        b.dataset.fifths = fifths;
        b.onclick = () => {
          draft.keySignature = k;
          keys();
        };
        $("keyChoices").append(b);
      }
      for (const b of $("keyMode").children)
        b.setAttribute(
          "aria-pressed",
          String(b.dataset.mode === draft.keySignature.mode),
        );
    }
    function rows() {
      $("repeatRows").replaceChildren();
      draft.repeats.forEach((r, i) => {
        const row = document.createElement("div");
        row.className = "repeat-config";
        const start = input(
            r.start / bar + 1,
            1,
            Math.floor(10000 / bar),
            "開始小節",
          ),
          end = input(
            r.end / bar,
            1,
            Math.floor(10000 / bar),
            "結束小節（含）",
          ),
          times = input(r.times, 2, 8, "總演奏次數"),
          del = document.createElement("button");
        I18n.text(del, "×");
        I18n.attribute(del, "title", "刪除反覆區段");
        I18n.attribute(del, "aria-label", "刪除反覆區段 " + (i + 1));
        row.append(
          I18n.t("第 "),
          start,
          I18n.t(" 至 "),
          end,
          I18n.t(" 小節 × "),
          times,
          del,
        );
        start.onchange = () => (r.start = (+start.value - 1) * bar);
        end.onchange = () => (r.end = +end.value * bar);
        times.onchange = () => (r.times = +times.value);
        del.onclick = () => {
          draft.repeats.splice(i, 1);
          rows();
        };
        const details = document.createElement("details"),
          summary = document.createElement("summary");
        I18n.text(summary, "分段結尾");
        details.append(summary);
        const endingBox = document.createElement("div"),
          add = document.createElement("button");
        I18n.text(add, "＋ 結尾");
        I18n.attribute(add, "title", "指定第幾次演奏使用此結尾");
        const endings = () => {
          endingBox.replaceChildren();
          (r.endings || []).forEach((e, j) => {
            const box = document.createElement("div");
            box.className = "ending-config";
            const a = input(
                e.start / bar + 1,
                1,
                Math.floor(10000 / bar),
                "結尾開始小節",
              ),
              b = input(
                e.end / bar,
                1,
                Math.floor(10000 / bar),
                "結尾結束小節（含）",
              ),
              passes = document.createElement("input"),
              remove = document.createElement("button");
            passes.value = e.passes.join(",");
            I18n.attribute(passes, "aria-label", "適用演奏次數，以逗號分隔");
            I18n.attribute(passes, "title", "第幾次演奏，例如 1 或 1,2");
            I18n.text(remove, "×");
            I18n.attribute(remove, "title", "刪除此結尾");
            box.append(
              I18n.t("第 "),
              a,
              I18n.t(" 至 "),
              b,
              I18n.t(" 小節，第 "),
              passes,
              I18n.t(" 次"),
              remove,
            );
            a.onchange = () => (e.start = (+a.value - 1) * bar);
            b.onchange = () => (e.end = +b.value * bar);
            passes.onchange = () =>
              (e.passes = passes.value.split(",").map((s) => +s.trim()));
            remove.onclick = () => {
              r.endings.splice(j, 1);
              endings();
            };
            endingBox.append(box);
          });
        };
        add.onclick = () => {
          r.endings ||= [];
          const last = r.endings.at(-1);
          r.endings.push({
            start: last ? last.end : Math.max(r.start, r.end - bar),
            end: last ? last.end + bar : r.end,
            passes: [Math.min(r.times, r.endings.length + 1)],
          });
          endings();
        };
        endings();
        details.append(endingBox, add);
        row.append(details);
        $("repeatRows").append(row);
      });
    }
    $("notationClose").onclick = () => dialog.close();
    $("keyMode").onclick = (e) => {
      if (e.target.dataset.mode) {
        draft.keySignature.mode = e.target.dataset.mode;
        keys();
      }
    };
    $("repeatAdd").onclick = () => {
      if (draft.repeats.length >= 64) return;
      const last = draft.repeats.at(-1),
        start = last
          ? Math.max(last.end, ...(last.endings || []).map((e) => e.end))
          : 0;
      draft.repeats.push({
        start,
        end: Math.max(
          start + bar,
          Math.ceil(
            Math.max(bar, ...draft.notes.map((n) => n.start + n.duration)) /
              bar,
          ) * bar,
        ),
        times: 2,
      });
      rows();
    };
    $("notationApply").onclick = () => {
      try {
        const p = MusicTheory.validate(draft);
        ScoreNotation.playback(p);
        onApply(p);
        dialog.close();
      } catch (e) {
        I18n.text($("notationError"), e.message);
      }
    };
    document.getElementById("notationSettings").onclick = () => {
      draft = structuredClone(getProject());
      bar = (draft.meter[0] * 4) / draft.meter[1];
      I18n.text($("notationError"), "");
      keys();
      rows();
      dialog.showModal();
    };
  }
  globalThis.NotationUI = { mount };
})();
