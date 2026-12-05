/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Shared hover/focus help, including dynamically created controls and dialogs.
 * Interaction follows https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/ . */
(() => {
  "use strict";
  const selector =
    'button,summary,a[aria-label],label.button,[role="button"],input:not([type="hidden"]):not([type="file"]),select';
  const help = {
    sourceRepo: "在新分頁查看 Keyano 的 GitHub 原始碼、使用說明與問題回報。",
    record: "按音鍵逐拍編譜；Tab 輸入休止符，Backspace 刪除前一組音。",
    perform: "從目前位置開始，依練習設定預備，再核對音高與拍點。",
    play: "從目前位置播放；位置在曲尾時從曲首開始，並清除演奏評分。",
    stop: "停止錄音、播放或演奏，並放開正在發聲的音。",
    metronome: "提供拍點提示，可獨立使用；音量在練習設定調整。",
    loop: "重複練習設定中的起迄區間；每輪依練習設定的拍數重新預備。",
    tempo: "每分鐘四分音符拍數，範圍 30–240。",
    speed: "調整播放與演奏速度，保留樂譜上的拍數。",
    cursor: "設定錄音覆蓋、播放與練習的起點；也可點音符或樂譜空白處。",
    fromStart: "將編輯、播放與練習起點移至第 0 拍。",
    countInBeats:
      "練習開始前的預備拍數，0–32 拍；0 直接開始。依目前拍號的拍單位計數。",
    pitchPreviewToggle: "獨立預覽目前手動按音的五線譜位置與和弦，不改動樂譜。",
    pianoView: "顯示完整 88 鍵鋼琴。",
    computerView: "依電腦鍵盤排列，黑白依實際對應音高顯示；可直接點按演奏。",
    toEnd: "將錄音位置移到曲尾，接續輸入。",
    meter: "依序切換 4/4、3/4、2/4、6/8 拍號。",
    rest: "輸入目前時值的休止符；錄音中也可按 Tab。",
    triplet: "新輸入時值乘以 ⅔；3 個音佔原本 2 個音的時間。",
    single: "每組同拍音保留最高音，簡化成單指旋律；可復原。",
    hand: "將音符折入所選組別的一個八度內，每次最多三音；可復原。",
    undo: "復原上一步修改；未錄音時 Ctrl／⌘＋Z。",
    redo: "重做已復原的修改；未錄音時 Shift＋Ctrl／⌘＋Z。",
    clear: "清空樂譜與錄音位置；可用復原還原。",
    add: "在目前位置加入音符，再調整音高與時值。",
    demo: "載入可編輯的示範曲；取代目前內容，可復原。",
    import: "載入 MIDI 的音高、節奏與和弦，轉為可編輯樂譜。",
    project: "開啟先前儲存的 Keyano 專案，取代目前樂譜。",
    save: "儲存可再次編輯的專案，保留獨立頻率等設定。",
    export: "匯出演奏資料，供其他音樂軟體開啟。",
    exportScore: "匯出 MusicXML，可交由記譜軟體排版與列印。",
    scoreImport: "匯入 MusicXML／MXL；PDF／圖片由本機 App 辨識後校正。",
    audioImport: "將 MP3 等音訊轉為可編輯音符；辨識結果需校正。",
    placeLeft: "再點白鍵，設定下排按鍵的起點；音域可與上排重疊。",
    placeRight: "再點白鍵，設定上排按鍵的起點；音域可與下排重疊。",
    rangeBack: "使用 Alt＋←／→ 移動選定排別；步幅及排別可在鍵盤設定調整。",
    rangeForward: "使用 Alt＋←／→ 移動選定排別；步幅及排別可在鍵盤設定調整。",
    rangeTarget: "依序選擇下排、上排或上下排；已按住的音保留至放鍵。",
    rangeShortcutsEnabled: "儲存與召回兩排起點；逐鍵自訂音高與頻率保持原值。",
    openKeyboardSettings:
      "選擇黑白鍵使用哪一列、反向排列，或自訂每個按鍵的音。",
    editKeys: "再點琴鍵，調整該琴鍵的 MIDI 音高或獨立 Hz。",
    quickSound: "開啟音色設定，選擇音色並調整聲音。",
    audition: "以目前音色播放一小段試聽。",
    tuning: "調整中央 A4 的參考頻率，範圍 400–480 Hz。",
    brightness: "調整高頻量；降低可讓聲音較柔和。",
    reverb: "調整殘響量，模擬聲音在房間內延續的感覺。",
    attack: "調整起音時間；數值較大，聲音進入較柔和。",
    release: "調整放鍵後的音尾長度。",
    touch: "設定電腦鍵盤與畫面琴鍵的演奏力度。",
    volume: "調整總音量；0 為完全靜音。",
    sustain: "切換延音，放鍵後保留音尾；也可按 Space。",
    reset: "還原畫面琴鍵的逐鍵調音，保留實體鍵盤配置。",
    swapRanges: "交換上下排起點；逐鍵自訂音高保持不變。",
    lowerDirection: "反轉下排音高順序，黑白鍵各自維持分類。",
    upperDirection: "反轉上排音高順序，黑白鍵各自維持分類。",
    capturePhysical: "接著按實體按鍵，選取要設定的鍵；Esc 取消。",
    resetKeyboard: "還原列、方向、起點與實體逐鍵設定，保留作品與琴鍵調音。",
    physicalPitch: "此實體按鍵要演奏的 MIDI 音高，0–127；60 為 C4。",
    physicalHz: "可指定獨立頻率；留白時依音高與中央 A 音準演奏。",
    applyPhysical: "儲存此按鍵的音高、頻率與上／下排組別。",
    pickPhysical: "接著點鋼琴琴鍵，指定此實體按鍵要演奏的音。",
    disablePhysical: "讓此實體按鍵暫時不演奏任何音。",
    resetPhysical: "移除逐鍵指定，恢復目前的列配置。",
    tolerance: "設定起音可接受的提前或延後誤差，單位為毫秒。",
    latency: "補償裝置輸入延遲；正值會把收到的時間往前移。",
    gradeRelease: "選擇演奏評分是否核對放鍵時間。",
    clickVolume: "調整節拍器與演奏預備拍的音量。",
    loopStart: "循環起點，以四分音符拍數計。",
    loopEnd: "循環終點，必須大於起點。",
    showLabels: "選擇是否在圖示按鈕旁顯示文字。",
    showRoll: "選擇是否顯示鋼琴上方的落下音鍵提示。",
    showTargets: "選擇是否標示樂譜目前對應的琴鍵。",
    saveConfig: "匯出音色、鍵盤與快捷鍵等個人設定，作品另存於專案。",
    configFile: "匯入個人設定，更新音色、鍵盤與快捷鍵等偏好。",
    applyShortcuts: "儲存 Ctrl／Shift／Alt 與拍數的對應；每組不得重複。",
    resetShortcuts: "還原預設的拍數修飾鍵對應。",
    audioAnalyze: "在此裝置辨識所選音訊範圍，不上傳音檔。",
    audioApply: "以辨識草稿取代樂譜，再逐音校正；可復原。",
    audioEstimate: "估算建議 BPM；可能為半速或倍速，請聆聽核對。",
    notationSettings: "設定全譜調號、反覆小節與分段結尾；套用可復原。",
    scoreApply: "以匯入結果取代樂譜，保留後續編輯與復原。",
  };
  const titles = new WeakMap();
  const tip = document.createElement("div");
  tip.id = "controlTooltip";
  tip.className = "control-tooltip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(tip);
  let owner = null,
    timer = null,
    closeTimer = null,
    hovered = null,
    focused = null,
    dismissed = null,
    touch = false;
  const control = (node) =>
    node instanceof Element ? node.closest(selector) : null;
  const plainText = (el) => {
    if (!el) return "";
    const copy = el.cloneNode(true);
    copy.querySelectorAll("input,select,output,svg").forEach((n) => n.remove());
    return copy.textContent.replace(/\s+/g, " ").trim();
  };
  function content(el) {
    const id = el.id || el.querySelector('input[type="file"]')?.id;
    const label = el.labels?.[0];
    const row = el.closest(".setting-row");
    let name =
      el.getAttribute("aria-label") ||
      titles.get(el) ||
      plainText(label) ||
      plainText(row?.querySelector("span")) ||
      plainText(el);
    let detail =
      help[id] || (titles.get(el) !== name ? titles.get(el) : "") || "";
    if (el.matches('input[type="range"]') && !detail) detail = "調整 " + name;
    if (id === "scoreZoom")
      detail =
        el.tagName === "INPUT"
          ? "縮放樂譜預覽，保留音符與拍數。"
          : "切換原始琴譜的放大預覽。";
    if (el.dataset.lane)
      detail = "指定此組使用的實體列；選到已使用的列會互換。";
    if (el.dataset.code) detail = "點選後可自訂此按鍵的音高與頻率。";
    if (el.closest("#presets")) detail = "切換至此音色，可按試聽聽效果。";
    if (el.matches(".key")) {
      detail =
        document.querySelector("#placementHint")?.textContent ||
        (document.querySelector('#record[aria-pressed="true"]')
          ? "輸入此音；Ctrl／Shift／Alt 可調整拍數。"
          : "按下演奏；Shift＋點選可調音。");
    }
    if (id === "record" && el.getAttribute("aria-pressed") === "true")
      detail = "結束步進錄音，保留已輸入的樂譜。";
    if (id === "perform" && el.getAttribute("aria-pressed") === "true")
      detail = "停止目前的演奏核對。";
    if (el.matches(":disabled"))
      detail +=
        (detail ? "\n" : "") +
        (document.body.classList.contains("performing")
          ? "演奏中暫時無法變更。"
          : "目前無法使用。");
    return [name, detail].filter(Boolean).join("\n");
  }
  function removeDescription(el) {
    const ids = (el.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== tip.id);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  }
  function takeTitle(el) {
    if (el.hasAttribute("title")) {
      titles.set(el, el.getAttribute("title"));
      el.removeAttribute("title");
    }
  }
  function position() {
    if (!owner || tip.hidden) return;
    const rect = owner.getBoundingClientRect(),
      box = tip.getBoundingClientRect(),
      margin = 8;
    const width = document.documentElement.clientWidth,
      height = window.innerHeight;
    if (
      !owner.isConnected ||
      !owner.getClientRects().length ||
      rect.bottom < 0 ||
      rect.top > height
    )
      return hide();
    tip.style.left =
      Math.max(
        margin,
        Math.min(
          width - box.width - margin,
          rect.left + rect.width / 2 - box.width / 2,
        ),
      ) + "px";
    tip.style.top =
      Math.max(
        margin,
        Math.min(
          height - box.height - margin,
          rect.bottom + margin + box.height <= height
            ? rect.bottom + margin
            : rect.top - box.height - margin,
        ),
      ) + "px";
  }
  const observer = new MutationObserver(() => {
    if (!owner) return;
    takeTitle(owner);
    I18n.text(tip, content(owner));
    position();
  });
  function hide() {
    clearTimeout(timer);
    clearTimeout(closeTimer);
    timer = closeTimer = null;
    observer.disconnect();
    if (owner) {
      removeDescription(owner);
      if (titles.has(owner) && !owner.hasAttribute("title"))
        I18n.attribute(owner, "title", titles.get(owner));
    }
    tip.hidden = true;
    owner = null;
  }
  function show(el, delay = 350) {
    if (!el || el === dismissed || owner === el) return;
    hide();
    owner = el;
    takeTitle(el);
    observer.observe(el, {
      attributes: true,
      attributeFilter: ["aria-label", "aria-pressed", "disabled", "title"],
      childList: true,
      subtree: true,
      characterData: true,
    });
    timer = setTimeout(() => {
      if (!el.isConnected || owner !== el || !el.getClientRects().length)
        return hide();
      // An active modal is in the top layer; keep its tooltip inside that layer.
      (el.closest("dialog[open]") || document.body).append(tip);
      I18n.text(tip, content(el));
      if (!tip.textContent) return hide();
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter(Boolean);
      el.setAttribute(
        "aria-describedby",
        [...new Set([...ids, tip.id])].join(" "),
      );
      tip.hidden = false;
      position();
    }, delay);
  }
  function leave() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (tip.matches(":hover")) return;
      if (hovered) show(hovered);
      else if (focused && focused.matches(":focus-visible")) show(focused, 150);
      else hide();
    }, 140);
  }
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    if (tip.contains(e.target)) {
      clearTimeout(closeTimer);
      return;
    }
    const el = control(e.target);
    if (el === control(e.relatedTarget)) return;
    hovered = el;
    if (el !== dismissed) dismissed = null;
    show(el);
  });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType === "touch") return;
    const from = control(e.target),
      to = control(e.relatedTarget);
    if (from && from === to) return;
    if (tip.contains(e.relatedTarget)) {
      hovered = null;
      clearTimeout(closeTimer);
      return;
    }
    hovered = to;
    if (from || tip.contains(e.target)) leave();
  });
  document.addEventListener("focusin", (e) => {
    focused = control(e.target);
    if (focused !== dismissed) dismissed = null;
    if (!touch && focused?.matches(":focus-visible")) show(focused, 150);
  });
  document.addEventListener("focusout", () => {
    focused = null;
    leave();
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      touch = e.pointerType === "touch";
      hide();
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      touch = false;
      if (e.key === "Escape" && owner && !tip.hidden) {
        dismissed = owner;
        hide();
      } else hide();
    },
    true,
  );
  document.addEventListener("scroll", hide, true);
  document.addEventListener("close", hide, true);
  window.addEventListener("resize", hide);
  window.addEventListener("blur", hide);
  document.addEventListener("keyano:language", hide);
})();
