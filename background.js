importScripts("lib/core.js");

const W = self.WALeads;

async function refreshBadge() {
  try {
    const db = await W.getDb();
    const n = W.countDue(db);
    await chrome.action.setBadgeBackgroundColor({ color: "#25D366" });
    await chrome.action.setBadgeText({ text: n > 0 ? String(n) : "" });
  } catch (e) {
    /* ignora */
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("refresh", { periodInMinutes: 15 });
  refreshBadge();
});

chrome.runtime.onStartup.addListener(refreshBadge);

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "refresh") refreshBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[W.DB_KEY]) refreshBadge();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === "refreshBadge") {
    refreshBadge().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "openWhatsApp") {
    (async () => {
      const tabs = await chrome.tabs.query({
        url: "https://web.whatsapp.com/*",
      });
      let tab = tabs[0];
      if (tab) {
        await chrome.tabs.update(tab.id, { active: true });
        try {
          await chrome.tabs.sendMessage(tab.id, { type: "startRun" });
        } catch (e) {
          await chrome.tabs.reload(tab.id);
        }
      } else {
        tab = await chrome.tabs.create({ url: "https://web.whatsapp.com/" });
      }
      sendResponse({ ok: true, tabId: tab && tab.id });
    })();
    return true;
  }
});
