/*
 * Content script do WhatsApp Web.
 * Processa a fila de envios em formato de máquina de estados, sobrevivendo
 * aos reloads que acontecem ao navegar para a URL /send de cada número.
 */
(function () {
  "use strict";

  const W = self.WALeads;
  const TAG = "[WA Leads]";

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function randDelay(settings) {
    const min = Math.max(2, Number(settings.minDelaySec) || 8);
    const max = Math.max(min, Number(settings.maxDelaySec) || 20);
    return (min + Math.random() * (max - min)) * 1000;
  }

  function log(...args) {
    console.log(TAG, ...args);
  }

  // Espera uma condição (função que retorna elemento/valor) com polling.
  async function waitFor(fn, { timeout = 25000, interval = 400 } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        const v = fn();
        if (v) return v;
      } catch (e) {
        /* continua */
      }
      await sleep(interval);
    }
    return null;
  }

  function isLoggedIn() {
    return !!document.querySelector(
      '#side, [data-icon="chat"], [data-testid="chat-list"]',
    );
  }

  function findComposeBox() {
    const candidates = document.querySelectorAll('div[contenteditable="true"]');
    for (const el of candidates) {
      const tab = el.getAttribute("data-tab");
      // a caixa de mensagem fica no footer (data-tab 10 nas versões atuais)
      if (el.closest("footer") || tab === "10" || tab === "6") return el;
    }
    return null;
  }

  function findSendButton() {
    const icon = document.querySelector('[data-icon="send"]');
    if (icon) return icon.closest("button") || icon;
    const footer = document.querySelector("footer");
    if (footer) {
      const btns = footer.querySelectorAll("button[aria-label]");
      for (const b of btns) {
        const lbl = (b.getAttribute("aria-label") || "").toLowerCase();
        if (lbl.includes("send") || lbl.includes("enviar")) return b;
      }
    }
    return null;
  }

  // Detecta o popup "o número de telefone compartilhado é inválido".
  function findInvalidDialog() {
    const dialog = document.querySelector(
      'div[role="dialog"], [data-animate-modal-body]',
    );
    if (!dialog) return null;
    const txt = (dialog.textContent || "").toLowerCase();
    if (
      txt.includes("inválido") ||
      txt.includes("invalid") ||
      txt.includes("não é válido") ||
      txt.includes("phone number")
    ) {
      return dialog;
    }
    return null;
  }

  function dismissDialog(dialog) {
    const btn = dialog.querySelector('button, [role="button"]');
    if (btn) btn.click();
  }

  // Envia a mensagem do item atual. O texto já vem pré-preenchido pela URL /send.
  async function sendCurrent(item) {
    // Aguarda app pronto (caixa de mensagem) ou diálogo de número inválido.
    const ready = await waitFor(() => findComposeBox() || findInvalidDialog(), {
      timeout: 35000,
    });

    if (!ready) {
      if (!isLoggedIn()) return { ok: false, reason: "nao_logado" };
      return { ok: false, reason: "timeout" };
    }

    const invalid = findInvalidDialog();
    if (invalid) {
      dismissDialog(invalid);
      await sleep(1200);
      return { ok: false, reason: "numero_invalido" };
    }

    const box = findComposeBox();
    if (!box) return { ok: false, reason: "sem_caixa" };

    // Garante que há texto. Se a URL não preencheu, digita via execCommand.
    box.focus();
    await sleep(500);
    if (!box.textContent || !box.textContent.trim()) {
      document.execCommand("insertText", false, item.text);
      await sleep(600);
    }

    // Aguarda o botão de enviar aparecer (só aparece quando há texto).
    const sendBtn = await waitFor(() => findSendButton(), { timeout: 8000 });
    if (sendBtn) {
      sendBtn.click();
    } else {
      // fallback: Enter
      box.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          code: "Enter",
          keyCode: 13,
          which: 13,
          bubbles: true,
        }),
      );
    }

    // Espera a caixa esvaziar (mensagem saiu) como confirmação leve.
    await waitFor(
      () => {
        const b = findComposeBox();
        return b && (!b.textContent || !b.textContent.trim());
      },
      { timeout: 8000 },
    );

    await sleep(800);
    return { ok: true };
  }

  function sendUrl(phone, text) {
    return (
      "https://web.whatsapp.com/send?phone=" +
      encodeURIComponent(phone) +
      "&text=" +
      encodeURIComponent(text)
    );
  }

  async function recordResult(item, result) {
    const db = await W.getDb();
    if (result.ok) {
      W.markSent(db, item.listId, item.leadId, item.stepId);
      W.addLog(db, {
        level: "ok",
        listName: item.listName,
        phone: item.phone,
        name: item.name,
        msg: "Enviada",
      });
    } else {
      W.addLog(db, {
        level: "erro",
        listName: item.listName,
        phone: item.phone,
        name: item.name,
        msg: "Falhou: " + result.reason,
      });
    }
    await W.setDb(db);
  }

  async function finishRun(run) {
    run.active = false;
    run.phase = "idle";
    await W.setRun(run);
    log("Rodada finalizada. Enviadas:", run.sentCount);
  }

  // Navega para o próximo item (provoca reload, retomado em phase 'sending').
  async function gotoNext(run) {
    if (run.index >= run.queue.length) {
      await finishRun(run);
      return;
    }
    const item = run.queue[run.index];
    run.phase = "sending";
    await W.setRun(run);
    log(
      "Abrindo conversa",
      run.index + 1,
      "/",
      run.queue.length,
      "->",
      item.phone,
    );
    window.location.href = sendUrl(item.phone, item.text);
  }

  async function processSending(run) {
    const db = await W.getDb();
    const item = run.queue[run.index];
    if (!item) {
      await finishRun(run);
      return;
    }
    const result = await sendCurrent(item);
    await recordResult(item, result);

    if (result.reason === "nao_logado") {
      log("Não logado no WhatsApp. Pausando rodada.");
      await finishRun(run);
      return;
    }

    if (result.ok) run.sentCount += 1;
    run.index += 1;
    run.phase = "navigating";
    await W.setRun(run);

    await sleep(randDelay(db.settings));
    await gotoNext(run);
  }

  async function startRun() {
    const existing = await W.getRun();
    if (existing.active) {
      log("Rodada já em andamento.");
      return;
    }
    if (!isLoggedIn()) {
      log("Faça login no WhatsApp Web antes de disparar.");
      return;
    }
    const db = await W.getDb();
    const queue = W.buildQueue(db);
    if (!queue.length) {
      log("Nenhuma mensagem pendente para enviar agora.");
      return;
    }
    const run = W.emptyRun();
    run.active = true;
    run.phase = "navigating";
    run.startedAt = Date.now();
    run.queue = queue;
    await W.setRun(run);
    log("Iniciando rodada com", queue.length, "mensagens.");
    await gotoNext(run);
  }

  async function init() {
    await waitFor(() => isLoggedIn(), { timeout: 40000, interval: 700 });
    const run = await W.getRun();

    if (run.active && run.phase === "sending") {
      await processSending(run);
      return;
    }
    if (run.active && run.phase === "navigating") {
      await gotoNext(run);
      return;
    }

    // Sem rodada ativa: auto-disparo se habilitado e houver pendências.
    const db = await W.getDb();
    if (db.settings.autoSend && W.countDue(db) > 0) {
      log("Pendências detectadas. Auto-disparo em 5s...");
      await sleep(5000);
      await startRun();
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === "startRun") {
      startRun();
      sendResponse({ ok: true });
    }
    return true;
  });

  if (
    document.readyState === "complete" ||
    document.readyState === "interactive"
  ) {
    init();
  } else {
    window.addEventListener("load", init);
  }
})();
