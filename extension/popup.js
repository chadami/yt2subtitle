const PROVIDERS = {
  deepseek: { name: "DeepSeek", icon: "icons/translation-sources/deepseek.svg" },
  gemini: { name: "Gemini", icon: "icons/translation-sources/gemini.svg" },
  openai: { name: "OpenAI", icon: "icons/translation-sources/openai.svg" },
  claude: { name: "Claude", icon: "icons/translation-sources/claude.svg" },
  qwen: { name: "Qwen", icon: "icons/translation-sources/qwen.svg" },
  custom: { name: "Custom", icon: "icons/translation-sources/custom.svg" }
};

const guideLink = document.getElementById("guideLink");
const guideLabel = document.getElementById("guideLabel");
const providerHeading = document.getElementById("providerHeading");
const providerLogo = document.getElementById("providerLogo");
const statusCheck = document.getElementById("statusCheck");
const statusPlug = document.getElementById("statusPlug");
const statusText = document.getElementById("statusText");
const openSettings = document.getElementById("openSettings");
const openSettingsLabel = document.getElementById("openSettingsLabel");
const zh = (navigator.language || "en").toLowerCase().startsWith("zh");

if (!zh) {
  document.documentElement.lang = "en";
  guideLink.href = "https://www.vidlingo.online/en/how-it-works";
  guideLabel.textContent = "Guide";
  providerHeading.textContent = "AI Provider";
  openSettingsLabel.textContent = "Settings";
}

function renderConfigured(providerId, modelName) {
  const key = String(providerId || "").toLowerCase();
  const meta = PROVIDERS[key];
  const displayName = meta?.name || providerId || "";
  statusText.textContent = [displayName, modelName].filter(Boolean).join(" / ");
  statusCheck.hidden = false;
  statusPlug.hidden = true;
  providerLogo.src = meta?.icon || "icons/translation-sources/custom.svg";
  providerLogo.hidden = false;
}

function renderUnconfigured() {
  statusText.textContent = zh ? "请配置 AI 服务商后开始使用" : "Configure an AI provider to get started";
  statusCheck.hidden = true;
  statusPlug.hidden = false;
  providerLogo.src = "";
  providerLogo.hidden = true;
}

async function load() {
  try {
    const data = await chrome.runtime.sendMessage({ type: "GET_LOCAL_STATUS" });
    if (!data?.ok) throw new Error(data?.error || "Unavailable");
    if (data.ai?.configured) {
      renderConfigured(data.ai.provider, data.ai.model);
    } else {
      renderUnconfigured();
    }
  } catch {
    renderUnconfigured();
  }
}

openSettings.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

load();
