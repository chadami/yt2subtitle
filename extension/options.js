function t(key, fallback, substitutions) {
  const msg = typeof chrome !== "undefined" ? chrome.i18n?.getMessage?.(key, substitutions) : "";
  return msg || fallback;
}

const PROVIDERS = [
  { id: "deepseek", name: "DeepSeek", icon: "icons/translation-sources/deepseek.svg", defaultModel: "deepseek-chat", defaultBase: "https://api.deepseek.com" },
  { id: "gemini", name: "Gemini", icon: "icons/translation-sources/gemini.svg", defaultModel: "gemini-2.5-flash", defaultBase: "https://generativelanguage.googleapis.com/v1beta" },
  { id: "openai", name: "OpenAI", icon: "icons/translation-sources/openai.svg", defaultModel: "gpt-4.1-mini", defaultBase: "https://api.openai.com/v1" },
  { id: "custom", nameKey: "providerCustom", name: "自定义", icon: "icons/translation-sources/custom.svg", defaultModel: "", defaultBase: "" }
];

const TARGET_LANGUAGES = [
  { id: "zh-Hans", name: "简体中文" },
  { id: "zh-Hant", name: "繁體中文" },
  { id: "en", name: "English" },
  { id: "ja", name: "日本語" },
  { id: "ko", name: "한국어" },
  { id: "es", name: "Español" },
  { id: "fr", name: "Français" },
  { id: "de", name: "Deutsch" },
  { id: "ru", name: "Русский" },
  { id: "pt", name: "Português" },
  { id: "it", name: "Italiano" },
  { id: "ar", name: "العربية" }
];

const DEFAULT_ORIGINS = new Set(
  PROVIDERS.filter((p) => p.defaultBase).map((p) => new URL(p.defaultBase).origin)
);

const nodes = {
  providerGrid: document.getElementById("providerGrid"),
  customProtocolField: document.getElementById("customProtocolField"),
  customProtocol: document.getElementById("customProtocol"),
  targetLang: document.getElementById("targetLang"),
  apiKey: document.getElementById("apiKey"),
  toggleKey: document.getElementById("toggleKey"),
  baseUrl: document.getElementById("baseUrl"),
  model: document.getElementById("model"),
  modelOptions: document.getElementById("modelOptions"),
  fetchModels: document.getElementById("fetchModels"),
  saveConfig: document.getElementById("saveConfig"),
  statusMsg: document.getElementById("statusMsg"),
  historyToolbar: document.getElementById("historyToolbar"),
  clearHistory: document.getElementById("clearHistory"),
  jobsList: document.getElementById("jobsList"),
  historyList: document.getElementById("historyList"),
  historyEmpty: document.getElementById("historyEmpty"),
  historyCount: document.getElementById("historyCount"),
  version: document.getElementById("version")
};

let selectedProvider = "deepseek";
let providerProfiles = {};
let historyPollTimer = null;
const ACTIVE_JOB_STATUSES = new Set(["queued", "cleaning", "translating", "finalizing"]);

function providerMeta(id) {
  return PROVIDERS.find((item) => item.id === id) || PROVIDERS[0];
}

function setStatus(text, type = "") {
  nodes.statusMsg.textContent = text;
  nodes.statusMsg.className = type ? `status-msg ${type}` : "status-msg";
}

function captureCurrentProfile() {
  const baseUrl = nodes.baseUrl.value.trim().replace(/\/+$/, "");
  const apiKey = nodes.apiKey.value.trim();
  const model = nodes.model.value.trim();
  providerProfiles[selectedProvider] = {
    baseUrl,
    apiKey,
    model,
    ...(selectedProvider === "custom" ? { customProtocol: nodes.customProtocol.value } : {})
  };
}

function selectProvider(id, { savePrevious = true } = {}) {
  const nextId = providerMeta(id).id;
  if (savePrevious) {
    captureCurrentProfile();
    chrome.storage.local.set({ aiProviderConfigs: providerProfiles }).catch(() => {});
  }
  selectedProvider = nextId;
  for (const card of nodes.providerGrid.querySelectorAll(".provider-card")) {
    card.classList.toggle("selected", card.dataset.provider === selectedProvider);
  }
  const meta = providerMeta(selectedProvider);
  const isCustom = selectedProvider === "custom";
  nodes.customProtocolField.hidden = !isCustom;
  nodes.baseUrl.placeholder = isCustom ? "https://api.example.com/v1" : meta.defaultBase;
  nodes.model.placeholder = isCustom ? t("placeholderCustomModel", "例如 gpt-4.1-mini") : meta.defaultModel;

  const saved = providerProfiles[selectedProvider] || {};
  nodes.baseUrl.value = saved.baseUrl || meta.defaultBase;
  nodes.apiKey.value = saved.apiKey || "";
  nodes.model.value = saved.model || meta.defaultModel;
  if (isCustom) {
    nodes.customProtocol.value = ["openai", "gemini", "claude"].includes(saved.customProtocol)
      ? saved.customProtocol
      : "openai";
  }
  nodes.apiKey.type = "password";
  nodes.toggleKey.textContent = t("btnShow", "显示");
  setModelSuggestions([]);
  setStatus("");
}

function renderProviderGrid() {
  nodes.providerGrid.replaceChildren();
  for (const item of PROVIDERS) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "provider-card";
    card.dataset.provider = item.id;

    const icon = document.createElement("span");
    icon.className = "provider-icon";
    icon.style.webkitMaskImage = `url("${item.icon}")`;
    icon.style.maskImage = `url("${item.icon}")`;
    icon.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "provider-name";
    name.textContent = item.nameKey ? t(item.nameKey, item.name) : item.name;

    card.append(icon, name);
    card.addEventListener("click", () => {
      if (item.id === selectedProvider) return;
      selectProvider(item.id, { savePrevious: true });
    });
    nodes.providerGrid.appendChild(card);
  }
}

function setupTabs() {
  const navButtons = document.querySelectorAll(".nav-btn");
  navButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      navButtons.forEach((b) => b.classList.toggle("active", b === btn));
      const tab = btn.dataset.tab;
      document.getElementById("tab-engine").hidden = tab !== "engine";
      document.getElementById("tab-history").hidden = tab !== "history";
    });
  });
}

async function ensureCustomOriginPermission(rawBaseUrl) {
  const trimmed = String(rawBaseUrl || "").trim();
  if (!trimmed) return true;
  let originPattern;
  try {
    const parsed = new URL(trimmed);
    if (!["https:", "http:"].includes(parsed.protocol)) {
      throw new Error(t("statusErrBaseUrlProtocol", "接口地址须以 http:// 或 https:// 开头"));
    }
    if (DEFAULT_ORIGINS.has(parsed.origin)) return true;
    originPattern = `${parsed.origin}/*`;
  } catch (error) {
    throw error instanceof TypeError ? new Error(t("statusErrBaseUrlInvalid", "接口地址格式无效")) : error;
  }
  if (!chrome.permissions?.request) return true;
  const granted = await chrome.permissions.request({ origins: [originPattern] });
  if (!granted) {
    throw new Error(t("statusErrOriginPermission", `未授予访问 ${originPattern} 的权限`, [originPattern]));
  }
  return true;
}

function populateSelect(select, items) {
  select.replaceChildren();
  for (const item of items) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.name;
    select.appendChild(option);
  }
}

function setModelSuggestions(models) {
  nodes.modelOptions.replaceChildren();
  for (const id of models) {
    const option = document.createElement("option");
    option.value = id;
    nodes.modelOptions.appendChild(option);
  }
}

function jobStatusLabel(job) {
  if (job.status === "queued" || job.status === "cleaning") return t("jobStatusPreparing", "准备中…");
  if (job.status === "translating") return t("jobStatusTranslating", `翻译中 · ${Number(job.progress || 0)}%`, [String(Number(job.progress || 0))]);
  if (job.status === "finalizing") return t("jobStatusFinalizing", "整理字幕…");
  if (job.status === "failed") return t("jobStatusFailed", "翻译失败");
  if (job.status === "cancelled") return t("jobStatusCancelled", "已停止");
  return job.status;
}

function renderJobsList(jobs) {
  nodes.jobsList.replaceChildren();
  nodes.jobsList.hidden = jobs.length === 0;

  for (const job of jobs) {
    const row = document.createElement("div");
    row.className = "history-row";

    const meta = document.createElement("div");
    meta.className = "history-meta-wrap";

    const title = document.createElement("a");
    title.className = "history-title";
    title.href = job.url || `https://www.youtube.com/watch?v=${encodeURIComponent(job.videoId)}`;
    title.target = "_blank";
    title.rel = "noopener noreferrer";
    title.textContent = job.title || job.videoId;

    const isActive = ACTIVE_JOB_STATUSES.has(job.status);
    const langName = TARGET_LANGUAGES.find((l) => l.id === job.targetLang)?.name || job.targetLang;
    const statusLine = document.createElement("div");
    statusLine.className = `job-badge tabular ${isActive ? "active" : job.status}`;
    statusLine.textContent = `${langName} · ${jobStatusLabel(job)}`;

    meta.append(title, statusLine);

    if (isActive) {
      const barWrap = document.createElement("div");
      barWrap.className = "job-progress";
      const bar = document.createElement("div");
      bar.className = "job-progress-bar";
      bar.style.width = `${Math.max(4, Math.min(100, Number(job.progress || 0)))}%`;
      barWrap.appendChild(bar);
      meta.appendChild(barWrap);
    } else if (job.status === "failed" && job.error) {
      const err = document.createElement("div");
      err.className = "job-error";
      err.title = job.error;
      err.textContent = job.error;
      meta.appendChild(err);
    }

    const actions = document.createElement("div");
    actions.className = "history-actions";

    const openLink = document.createElement("a");
    openLink.className = "btn btn-sm btn-link";
    openLink.href = title.href;
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    openLink.textContent = t("btnOpenVideo", "打开视频");
    actions.appendChild(openLink);

    if (isActive) {
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "btn btn-sm btn-danger";
      stopBtn.textContent = t("btnStop", "停止");
      stopBtn.addEventListener("click", async () => {
        stopBtn.disabled = true;
        await chrome.runtime.sendMessage({ type: "STOP_SUBTITLE_JOB", jobId: job.jobId }).catch(() => null);
        await loadHistory();
      });
      actions.appendChild(stopBtn);
    } else {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn-sm";
      retryBtn.textContent = t("btnRetry", "重试");
      retryBtn.addEventListener("click", async () => {
        retryBtn.disabled = true;
        await chrome.runtime.sendMessage({ type: "RETRY_SUBTITLE_JOB", jobId: job.jobId, videoId: job.videoId, title: job.title }).catch(() => null);
        await loadHistory();
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn btn-sm btn-danger";
      deleteBtn.textContent = t("btnDelete", "删除");
      deleteBtn.addEventListener("click", async () => {
        await chrome.runtime.sendMessage({ type: "DELETE_SUBTITLE_JOB", jobId: job.jobId }).catch(() => null);
        await loadHistory();
      });

      actions.append(retryBtn, deleteBtn);
    }

    row.append(meta, actions);
    nodes.jobsList.appendChild(row);
  }
}

function syncHistoryPolling(hasActiveJobs) {
  if (hasActiveJobs && historyPollTimer === null) {
    historyPollTimer = setInterval(() => {
      void loadHistory();
    }, 2000);
  } else if (!hasActiveJobs && historyPollTimer !== null) {
    clearInterval(historyPollTimer);
    historyPollTimer = null;
  }
}

async function loadHistory() {
  const res = await chrome.runtime.sendMessage({ type: "GET_SUBTITLE_HISTORY" }).catch(() => null);
  const items = res?.ok ? (res.items || []) : [];
  const jobs = res?.ok ? (res.jobs || []) : [];
  const hasActiveJobs = jobs.some((job) => ACTIVE_JOB_STATUSES.has(job.status));
  const hasClearable = items.length > 0 || jobs.some((job) => !ACTIVE_JOB_STATUSES.has(job.status));

  nodes.historyCount.textContent = String(items.length + jobs.length);
  nodes.historyToolbar.hidden = !hasClearable;
  renderJobsList(jobs);
  nodes.historyList.replaceChildren();
  nodes.historyList.hidden = items.length === 0;
  nodes.historyEmpty.hidden = items.length > 0 || jobs.length > 0;
  syncHistoryPolling(hasActiveJobs);

  for (const item of items) {
    const row = document.createElement("div");
    row.className = "history-row";

    const meta = document.createElement("div");
    meta.className = "history-meta-wrap";

    const title = document.createElement("a");
    title.className = "history-title";
    title.href = item.url || `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}`;
    title.target = "_blank";
    title.rel = "noopener noreferrer";
    title.textContent = item.title || item.videoId;

    const sub = document.createElement("div");
    sub.className = "history-meta tabular";
    const langName = TARGET_LANGUAGES.find((l) => l.id === item.targetLang)?.name || item.targetLang;
    const cueCountLabel = t("historyCueCount", `${item.cueCount} 条`, [String(item.cueCount)]);
    const provider = PROVIDERS.find((entry) => entry.id === item.provider);
    const providerName = provider?.nameKey ? t(provider.nameKey, provider.name) : (provider?.name || item.provider);
    sub.textContent = `${langName} · ${providerName} / ${item.model} · ${cueCountLabel}`;

    meta.append(title, sub);

    const actions = document.createElement("div");
    actions.className = "history-actions";

    const openLink = document.createElement("a");
    openLink.className = "btn btn-sm btn-link";
    openLink.href = title.href;
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    openLink.textContent = t("btnOpenVideo", "打开视频");

    const exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "btn btn-sm btn-export";
    exportBtn.textContent = t("btnExportVtt", "导出 VTT");
    exportBtn.addEventListener("click", async () => {
      const exported = await chrome.runtime.sendMessage({ type: "EXPORT_SUBTITLE_VTT", id: item.id }).catch(() => null);
      if (!exported?.ok) return;
      const blob = new Blob([exported.vtt], { type: "text/vtt;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = exported.filename || `${item.videoId}.vtt`;
      link.click();
      URL.revokeObjectURL(url);
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-sm btn-danger";
    deleteBtn.textContent = t("btnDelete", "删除");
    deleteBtn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "DELETE_SUBTITLE", id: item.id }).catch(() => null);
      await loadHistory();
    });

    actions.append(openLink, exportBtn, deleteBtn);
    row.append(meta, actions);
    nodes.historyList.appendChild(row);
  }
}

nodes.clearHistory.addEventListener("click", async () => {
  if (!window.confirm(t("confirmClearHistory", "确定清空所有已翻译字幕及本地缓存？"))) return;
  nodes.clearHistory.disabled = true;
  try {
    await chrome.runtime.sendMessage({ type: "CLEAR_SUBTITLE_HISTORY" });
    await loadHistory();
  } finally {
    nodes.clearHistory.disabled = false;
  }
});

nodes.toggleKey.addEventListener("click", () => {
  const hidden = nodes.apiKey.type === "password";
  nodes.apiKey.type = hidden ? "text" : "password";
  nodes.toggleKey.textContent = hidden ? t("btnHide", "隐藏") : t("btnShow", "显示");
});

nodes.fetchModels.addEventListener("click", async () => {
  const baseUrl = nodes.baseUrl.value.trim().replace(/\/+$/, "");
  const apiKey = nodes.apiKey.value.trim();
  if (!baseUrl) {
    setStatus(t("statusErrFillBaseUrlFirst", "请先填写接口地址"), "error");
    return;
  }
  if (!apiKey) {
    setStatus(t("statusErrFillApiKeyFirst", "请先填写 API Key"), "error");
    return;
  }
  nodes.fetchModels.disabled = true;
  setStatus(t("statusFetchingModels", "正在拉取模型列表…"));
  try {
    await ensureCustomOriginPermission(baseUrl);
    const res = await chrome.runtime.sendMessage({
      type: "FETCH_AI_MODELS",
      provider: selectedProvider,
      customProtocol: selectedProvider === "custom" ? nodes.customProtocol.value : undefined,
      apiKey,
      baseUrl
    });
    if (!res?.ok) throw new Error(res?.error || t("statusErrFetchModels", "拉取模型失败"));
    setModelSuggestions(res.models || []);
    if (res.models?.length && !res.models.includes(nodes.model.value.trim())) {
      nodes.model.value = res.models[0];
    }
    const count = String(res.models?.length || 0);
    setStatus(t("statusModelsFetched", `已获取 ${count} 个可用模型`, [count]), "ok");
  } catch (error) {
    setStatus(error.message || t("statusErrFetchModels", "拉取模型失败"), "error");
  } finally {
    nodes.fetchModels.disabled = false;
  }
});

nodes.saveConfig.addEventListener("click", async () => {
  const baseUrl = nodes.baseUrl.value.trim().replace(/\/+$/, "");
  const apiKey = nodes.apiKey.value.trim();
  const model = nodes.model.value.trim() || providerMeta(selectedProvider).defaultModel;
  const targetLang = nodes.targetLang.value;
  const customProtocol = selectedProvider === "custom" ? nodes.customProtocol.value : undefined;

  if (!baseUrl) {
    setStatus(t("statusErrFillBaseUrl", "请填写接口地址"), "error");
    return;
  }
  if (!apiKey) {
    setStatus(t("statusErrFillApiKey", "请填写 API Key"), "error");
    return;
  }
  if (!model) {
    setStatus(t("statusErrFillModel", "请填写模型名称"), "error");
    return;
  }
  nodes.saveConfig.disabled = true;
  try {
    await ensureCustomOriginPermission(baseUrl);
    const { settings = {} } = await chrome.storage.local.get(["settings"]);
    providerProfiles[selectedProvider] = {
      baseUrl,
      apiKey,
      model,
      ...(selectedProvider === "custom" ? { customProtocol } : {})
    };
    await chrome.storage.local.set({
      aiConfig: { provider: selectedProvider, customProtocol, apiKey, model, baseUrl },
      aiProviderConfigs: providerProfiles,
      settings: { ...settings, targetLang }
    });
    nodes.model.value = model;
    nodes.baseUrl.value = baseUrl;
    setStatus(t("statusConfigSaved", "配置已保存"), "ok");
  } catch (error) {
    setStatus(error.message || t("statusErrSaveFailed", "保存失败"), "error");
  } finally {
    nodes.saveConfig.disabled = false;
  }
});

function defaultTargetLang() {
  const ui = (typeof chrome !== "undefined" ? chrome.i18n?.getUILanguage?.() : "") || "";
  if (!ui) return "zh-Hans";
  const lower = ui.toLowerCase();
  if (lower.startsWith("zh-hant") || lower.startsWith("zh-tw") || lower.startsWith("zh-hk") || lower.startsWith("zh-mo")) return "zh-Hant";
  if (lower.startsWith("zh")) return "zh-Hans";
  const short = lower.split("-")[0];
  const matched = TARGET_LANGUAGES.find((l) => l.id === short);
  return matched ? matched.id : "en";
}

function applyI18n() {
  const ui = typeof chrome !== "undefined" ? chrome.i18n?.getUILanguage?.() : "";
  if (ui) document.documentElement.lang = ui;
  document.title = t("optionsPageTitle", "VidLingo 设置");
  for (const el of document.querySelectorAll("[data-i18n]")) {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key, el.textContent);
  }
}

async function init() {
  applyI18n();
  renderProviderGrid();
  setupTabs();
  populateSelect(nodes.targetLang, TARGET_LANGUAGES);
  nodes.version.textContent = `v${chrome.runtime.getManifest().version}`;

  const { aiConfig = {}, aiProviderConfigs = {}, settings = {} } = await chrome.storage.local.get([
    "aiConfig",
    "aiProviderConfigs",
    "settings"
  ]);
  providerProfiles = aiProviderConfigs && typeof aiProviderConfigs === "object" ? { ...aiProviderConfigs } : {};
  const provider = PROVIDERS.some((p) => p.id === aiConfig.provider) ? aiConfig.provider : "deepseek";
  if (PROVIDERS.some((p) => p.id === aiConfig.provider) && !providerProfiles[aiConfig.provider]) {
    providerProfiles[aiConfig.provider] = {
      baseUrl: aiConfig.baseUrl || "",
      apiKey: aiConfig.apiKey || "",
      model: aiConfig.model || "",
      ...(aiConfig.provider === "custom" ? { customProtocol: aiConfig.customProtocol || "openai" } : {})
    };
  }
  selectProvider(provider, { savePrevious: false });
  nodes.targetLang.value = TARGET_LANGUAGES.some((l) => l.id === settings.targetLang)
    ? settings.targetLang
    : defaultTargetLang();

  await loadHistory();
}

init();
