/*
 * Núcleo compartilhado entre popup, background e content script.
 * Expõe tudo em self.WALeads. Carregado como script clássico (não módulo).
 */
(function (root) {
  "use strict";

  const DB_KEY = "db";
  const RUN_KEY = "run";

  const DEFAULT_SETTINGS = {
    autoSend: true,
    defaultCountryCode: "55",
    minDelaySec: 12,
    maxDelaySec: 30,
    dailyLimit: 40,
  };

  function emptyDb() {
    return {
      lists: [],
      settings: { ...DEFAULT_SETTINGS },
      stats: {},
      logs: [],
    };
  }

  function emptyRun() {
    return {
      active: false,
      phase: "idle",
      index: 0,
      sentCount: 0,
      startedAt: 0,
      queue: [],
    };
  }

  function uuid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    return (
      "id-" +
      Date.now().toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 8)
    );
  }

  const DAY_MS = 24 * 60 * 60 * 1000;

  function todayKey(d) {
    const date = d ? new Date(d) : new Date();
    return (
      date.getFullYear() +
      "-" +
      String(date.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(date.getDate()).padStart(2, "0")
    );
  }

  // --- Storage ---------------------------------------------------------------
  function getDb() {
    return new Promise((resolve) => {
      chrome.storage.local.get(DB_KEY, (res) => {
        const db = res && res[DB_KEY];
        if (!db) return resolve(emptyDb());
        db.settings = { ...DEFAULT_SETTINGS, ...(db.settings || {}) };
        db.lists = db.lists || [];
        db.stats = db.stats || {};
        db.logs = db.logs || [];
        resolve(db);
      });
    });
  }

  function setDb(db) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [DB_KEY]: db }, () => resolve(db));
    });
  }

  function getRun() {
    return new Promise((resolve) => {
      chrome.storage.local.get(RUN_KEY, (res) => {
        resolve((res && res[RUN_KEY]) || emptyRun());
      });
    });
  }

  function setRun(run) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [RUN_KEY]: run }, () => resolve(run));
    });
  }

  // --- Phone / template ------------------------------------------------------
  function normalizePhone(raw, defaultCountryCode) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    const cc = String(defaultCountryCode || "").replace(/\D/g, "");
    if (cc && !digits.startsWith(cc) && digits.length <= 11) {
      digits = cc + digits;
    }
    return digits;
  }

  function renderTemplate(text, lead) {
    const name = (lead && lead.name) || "";
    const first = name.split(/\s+/)[0] || "";
    return String(text || "")
      .replace(/\{nome\}/gi, name)
      .replace(/\{name\}/gi, name)
      .replace(/\{primeiro_nome\}/gi, first)
      .replace(/\{firstname\}/gi, first);
  }

  // --- Scheduler -------------------------------------------------------------
  // Um passo está "vencido" quando: enrolledAt + delayDays já passou,
  // o passo ainda não foi enviado e o lead está ativo.
  function leadDueSteps(list, lead, now) {
    if (lead.status && lead.status !== "active") return [];
    const sent = lead.sent || {};
    const due = [];
    for (const step of list.steps || []) {
      if (sent[step.id]) continue;
      const dueAt =
        (lead.enrolledAt || 0) + (Number(step.delayDays) || 0) * DAY_MS;
      if (now >= dueAt) due.push({ step, dueAt });
    }
    // ordena pelo passo mais antigo primeiro
    due.sort((a, b) => a.dueAt - b.dueAt);
    return due;
  }

  // Constrói a fila de envios pendentes respeitando o limite diário.
  function buildQueue(db, now) {
    const ts = now || Date.now();
    const sentToday = db.stats[todayKey(ts)] || 0;
    let remaining = Math.max(0, (db.settings.dailyLimit || 0) - sentToday);
    const queue = [];
    for (const list of db.lists) {
      if (list.paused) continue;
      for (const lead of list.leads || []) {
        const due = leadDueSteps(list, lead, ts);
        // envia apenas o passo vencido mais antigo por lead nesta rodada
        if (!due.length) continue;
        const first = due[0];
        const phone = normalizePhone(
          lead.phone,
          db.settings.defaultCountryCode,
        );
        if (!phone) continue;
        queue.push({
          listId: list.id,
          listName: list.name,
          leadId: lead.id,
          stepId: first.step.id,
          phone,
          name: lead.name || "",
          text: renderTemplate(first.step.message, lead),
        });
      }
    }
    if (db.settings.dailyLimit > 0 && queue.length > remaining) {
      return queue.slice(0, remaining);
    }
    return queue;
  }

  function countDue(db, now) {
    const ts = now || Date.now();
    let n = 0;
    for (const list of db.lists) {
      if (list.paused) continue;
      for (const lead of list.leads || []) {
        if (leadDueSteps(list, lead, ts).length) n++;
      }
    }
    return n;
  }

  // Marca um passo como enviado e devolve o db atualizado.
  function markSent(db, listId, leadId, stepId, ts) {
    const when = ts || Date.now();
    const list = db.lists.find((l) => l.id === listId);
    if (!list) return db;
    const lead = (list.leads || []).find((l) => l.id === leadId);
    if (!lead) return db;
    lead.sent = lead.sent || {};
    lead.sent[stepId] = when;
    const allSent = (list.steps || []).every((s) => lead.sent[s.id]);
    if (allSent) lead.status = "done";
    const day = todayKey(when);
    db.stats[day] = (db.stats[day] || 0) + 1;
    return db;
  }

  function addLog(db, entry) {
    db.logs = db.logs || [];
    db.logs.unshift({ ts: Date.now(), ...entry });
    if (db.logs.length > 500) db.logs.length = 500;
    return db;
  }

  root.WALeads = {
    DB_KEY,
    RUN_KEY,
    DAY_MS,
    DEFAULT_SETTINGS,
    emptyDb,
    emptyRun,
    uuid,
    todayKey,
    getDb,
    setDb,
    getRun,
    setRun,
    normalizePhone,
    renderTemplate,
    leadDueSteps,
    buildQueue,
    countDue,
    markSent,
    addLog,
  };
})(typeof self !== "undefined" ? self : this);
