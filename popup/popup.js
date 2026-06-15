(function () {
  "use strict";

  const W = self.WALeads;
  const $ = (sel) => document.querySelector(sel);

  let db = null;
  let editing = null; // referência ao objeto list em edição (dentro de db.lists)

  // --- Navegação entre abas/views -------------------------------------------
  function showView(name) {
    document
      .querySelectorAll(".view")
      .forEach((v) => v.classList.remove("active"));
    $("#view-" + name).classList.add("active");
  }

  function setTab(name) {
    document
      .querySelectorAll(".tab")
      .forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    showView(name);
    if (name === "logs") renderLogs();
  }

  document.querySelectorAll(".tab").forEach((t) => {
    t.addEventListener("click", () => setTab(t.dataset.tab));
  });

  // --- Carregamento inicial --------------------------------------------------
  async function load() {
    db = await W.getDb();
    renderLists();
    fillSettings();
    updateDueChip();
  }

  function updateDueChip() {
    const n = W.countDue(db);
    const chip = $("#dueChip");
    chip.textContent = n + (n === 1 ? " pendente" : " pendentes");
    chip.classList.toggle("has", n > 0);
  }

  async function persist() {
    await W.setDb(db);
    updateDueChip();
  }

  // --- LISTAS ----------------------------------------------------------------
  function renderLists() {
    const c = $("#listsContainer");
    c.innerHTML = "";
    if (!db.lists.length) {
      c.innerHTML =
        '<div class="empty">Nenhuma lista ainda.<br/>Crie a primeira para começar.</div>';
      return;
    }
    const now = Date.now();
    for (const list of db.lists) {
      const pend = (list.leads || []).filter(
        (l) => !list.paused && W.leadDueSteps(list, l, now).length,
      ).length;
      const card = document.createElement("div");
      card.className = "card" + (list.paused ? " paused" : "");
      card.innerHTML = `
        <h4>${escapeHtml(list.name || "Sem nome")}</h4>
        <div class="meta">
          <span>${(list.leads || []).length} leads</span>
          <span>${(list.steps || []).length} mensagens</span>
          <span class="pend">${pend} pendentes</span>
          ${list.paused ? '<span style="color:var(--danger)">pausada</span>' : ""}
        </div>
        <div class="row">
          <button class="btn btn-soft" data-act="edit">Editar</button>
          <button class="btn btn-ghost" data-act="toggle">${list.paused ? "Retomar" : "Pausar"}</button>
          <button class="btn btn-danger" data-act="del">Excluir</button>
        </div>`;
      card
        .querySelector('[data-act="edit"]')
        .addEventListener("click", () => openEditor(list.id));
      card
        .querySelector('[data-act="toggle"]')
        .addEventListener("click", async () => {
          list.paused = !list.paused;
          await persist();
          renderLists();
        });
      card
        .querySelector('[data-act="del"]')
        .addEventListener("click", async () => {
          if (!confirm('Excluir a lista "' + (list.name || "") + '"?')) return;
          db.lists = db.lists.filter((l) => l.id !== list.id);
          await persist();
          renderLists();
        });
      c.appendChild(card);
    }
  }

  $("#newListBtn").addEventListener("click", async () => {
    const list = {
      id: W.uuid(),
      name: "Nova lista",
      paused: false,
      createdAt: Date.now(),
      steps: [{ id: W.uuid(), delayDays: 0, message: "Olá {primeiro_nome}! " }],
      leads: [],
    };
    db.lists.push(list);
    await persist();
    openEditor(list.id);
  });

  // --- EDITOR ----------------------------------------------------------------
  function openEditor(listId) {
    editing = db.lists.find((l) => l.id === listId);
    if (!editing) return;
    $("#listName").value = editing.name || "";
    $("#bulkLeads").value = "";
    renderSteps();
    renderLeads();
    setTab("lists");
    showView("editor");
  }

  $("#backBtn").addEventListener("click", () => {
    renderLists();
    showView("lists");
  });

  function renderSteps() {
    const c = $("#stepsContainer");
    c.innerHTML = "";
    (editing.steps || []).forEach((step, i) => {
      const div = document.createElement("div");
      div.className = "step";
      div.innerHTML = `
        <div class="step-head">
          <span>Mensagem ${i + 1} &mdash; enviar após</span>
          <input type="number" min="0" value="${Number(step.delayDays) || 0}" data-k="delay" />
          <span>dias</span>
          <button class="btn btn-danger" data-k="rm" style="margin-left:auto">Remover</button>
        </div>
        <textarea rows="2" data-k="msg" placeholder="Texto da mensagem...">${escapeHtml(step.message || "")}</textarea>`;
      div.querySelector('[data-k="delay"]').addEventListener("input", (e) => {
        step.delayDays = Math.max(0, parseInt(e.target.value, 10) || 0);
      });
      div.querySelector('[data-k="msg"]').addEventListener("input", (e) => {
        step.message = e.target.value;
      });
      div.querySelector('[data-k="rm"]').addEventListener("click", () => {
        editing.steps = editing.steps.filter((s) => s.id !== step.id);
        renderSteps();
      });
      c.appendChild(div);
    });
  }

  $("#addStepBtn").addEventListener("click", () => {
    const last = editing.steps[editing.steps.length - 1];
    const nextDelay = last ? (Number(last.delayDays) || 0) + 3 : 0;
    editing.steps.push({ id: W.uuid(), delayDays: nextDelay, message: "" });
    renderSteps();
  });

  function renderLeads() {
    $("#leadCount").textContent = (editing.leads || []).length;
    const c = $("#leadsContainer");
    c.innerHTML = "";
    if (!editing.leads.length) {
      c.innerHTML = '<div class="empty">Nenhum lead nesta lista.</div>';
      return;
    }
    for (const lead of editing.leads) {
      const status = lead.status === "done" ? "done" : "active";
      const div = document.createElement("div");
      div.className = "lead";
      div.innerHTML = `
        <div class="info">
          <b>${escapeHtml(lead.name || "(sem nome)")}</b>
          <small>${escapeHtml(lead.phone)}</small>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="status ${status}">${status === "done" ? "concluído" : "ativo"}</span>
          <button class="btn btn-danger" data-k="rm">x</button>
        </div>`;
      div.querySelector('[data-k="rm"]').addEventListener("click", () => {
        editing.leads = editing.leads.filter((l) => l.id !== lead.id);
        renderLeads();
      });
      c.appendChild(div);
    }
  }

  $("#addLeadsBtn").addEventListener("click", () => {
    const raw = $("#bulkLeads").value.trim();
    if (!raw) return;
    const now = Date.now();
    let added = 0;
    raw.split(/\n+/).forEach((line) => {
      line = line.trim();
      if (!line) return;
      let name = "";
      let phone = "";
      if (line.includes(",")) {
        const parts = line.split(",");
        // se a primeira parte tem dígitos suficientes, é telefone; senão é nome
        const firstDigits = parts[0].replace(/\D/g, "");
        if (firstDigits.length >= 8 && parts.length === 1) {
          phone = firstDigits;
        } else {
          name = parts[0].trim();
          phone = parts.slice(1).join(",").replace(/\D/g, "");
        }
      } else {
        phone = line.replace(/\D/g, "");
      }
      if (!phone || phone.length < 8) return;
      const exists = editing.leads.some(
        (l) => l.phone.replace(/\D/g, "") === phone,
      );
      if (exists) return;
      editing.leads.push({
        id: W.uuid(),
        name,
        phone,
        enrolledAt: now,
        sent: {},
        status: "active",
      });
      added++;
    });
    $("#bulkLeads").value = "";
    renderLeads();
    if (added) flash($("#addLeadsBtn"), added + " adicionado(s)");
  });

  $("#saveListBtn").addEventListener("click", async () => {
    editing.name = $("#listName").value.trim() || "Sem nome";
    await persist();
    renderLists();
    showView("lists");
  });

  // --- CONFIG ----------------------------------------------------------------
  function fillSettings() {
    const s = db.settings;
    $("#setAutoSend").checked = !!s.autoSend;
    $("#setCountry").value = s.defaultCountryCode || "";
    $("#setMin").value = s.minDelaySec;
    $("#setMax").value = s.maxDelaySec;
    $("#setDaily").value = s.dailyLimit;
  }

  $("#saveSettingsBtn").addEventListener("click", async () => {
    db.settings.autoSend = $("#setAutoSend").checked;
    db.settings.defaultCountryCode = $("#setCountry").value.replace(/\D/g, "");
    db.settings.minDelaySec = Math.max(
      2,
      parseInt($("#setMin").value, 10) || 8,
    );
    db.settings.maxDelaySec = Math.max(
      db.settings.minDelaySec,
      parseInt($("#setMax").value, 10) || 20,
    );
    db.settings.dailyLimit = Math.max(
      0,
      parseInt($("#setDaily").value, 10) || 0,
    );
    await persist();
    flash($("#saveSettingsBtn"), "Salvo!");
  });

  // --- LOGS ------------------------------------------------------------------
  function renderLogs() {
    const c = $("#logsContainer");
    c.innerHTML = "";
    if (!db.logs || !db.logs.length) {
      c.innerHTML = '<div class="empty">Sem registros ainda.</div>';
      return;
    }
    for (const l of db.logs) {
      const div = document.createElement("div");
      div.className = "logline " + (l.level || "");
      const when = new Date(l.ts).toLocaleString("pt-BR");
      div.innerHTML = `<span class="when">${when}</span> &middot; ${escapeHtml(l.listName || "")} &rarr; ${escapeHtml(l.name || l.phone || "")} &mdash; ${escapeHtml(l.msg || "")}`;
      c.appendChild(div);
    }
  }

  $("#clearLogsBtn").addEventListener("click", async () => {
    db.logs = [];
    await persist();
    renderLogs();
  });

  // --- DISPARAR --------------------------------------------------------------
  $("#fireBtn").addEventListener("click", async () => {
    const n = W.countDue(db);
    if (n === 0) {
      flash($("#fireBtn"), "Nada pendente");
      return;
    }
    chrome.runtime.sendMessage({ type: "openWhatsApp" }, () => {});
    flash($("#fireBtn"), "Abrindo...");
    setTimeout(() => window.close(), 600);
  });

  // --- util ------------------------------------------------------------------
  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function flash(btn, text) {
    const old = btn.textContent;
    btn.textContent = text;
    btn.disabled = true;
    setTimeout(() => {
      btn.textContent = old;
      btn.disabled = false;
    }, 1200);
  }

  // recarrega dados se o content script atualizar (ex.: envios feitos)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      area === "local" &&
      changes[W.DB_KEY] &&
      document.getElementById("view-lists")
    ) {
      db = changes[W.DB_KEY].newValue || db;
      if ($("#view-lists").classList.contains("active")) renderLists();
      updateDueChip();
    }
  });

  load();
})();
