const uiLang = ((typeof chrome !== "undefined" ? chrome.i18n?.getUILanguage?.() : "") || navigator.language || "en").toLowerCase();
const zh = uiLang.startsWith("zh");
const ja = uiLang.startsWith("ja");

function t(key, fallback) {
  const msg = typeof chrome !== "undefined" ? chrome.i18n?.getMessage?.(key) : "";
  return msg || fallback;
}

const PROVIDERS = {
  deepseek: { name: "DeepSeek", icon: "icons/translation-sources/deepseek.svg" },
  gemini: { name: "Gemini", icon: "icons/translation-sources/gemini.svg" },
  openai: { name: "OpenAI", icon: "icons/translation-sources/openai.svg" },
  claude: { name: "Claude", icon: "icons/translation-sources/claude.svg" },
  qwen: { name: "Qwen", icon: "icons/translation-sources/qwen.svg" },
  custom: { name: t("providerCustom", zh ? "自定义" : "Custom"), icon: "icons/translation-sources/custom.svg" }
};

const guideLink = document.getElementById("guideLink");
const guideLabel = document.getElementById("guideLabel");
const providerHeading = document.getElementById("providerHeading");
const providerCard = document.getElementById("providerCard");
const providerLogo = document.getElementById("providerLogo");
const statusBadge = document.getElementById("statusBadge");
const statusPlug = document.getElementById("statusPlug");
const statusText = document.getElementById("statusText");
const statusDetail = document.getElementById("statusDetail");
const openSettings = document.getElementById("openSettings");
const openSettingsLabel = document.getElementById("openSettingsLabel");

document.documentElement.lang = (typeof chrome !== "undefined" ? chrome.i18n?.getUILanguage?.() : "") || (zh ? "zh-Hans" : ja ? "ja" : "en");
const guideLocale = zh ? "zh" : ja ? "ja" : "en";
guideLink.href = `https://www.vidlingo.online/${guideLocale}/how-it-works`;
guideLabel.textContent = t("popupGuide", zh ? "查看使用教程" : "Guide");
providerHeading.textContent = t("popupProviderHeading", zh ? "AI 服务商" : "AI Provider");
statusText.textContent = t("popupChecking", zh ? "检查中…" : "Checking…");
openSettingsLabel.textContent = t("popupSettings", zh ? "设置" : "Settings");

function renderProviderStatus(configured, providerId, modelName) {
  const meta = PROVIDERS[String(providerId || "").toLowerCase()];
  providerCard.classList.toggle("configured", configured);
  providerCard.classList.toggle("unconfigured", !configured);
  statusBadge.textContent = configured
    ? t("popupConfiguredBadge", zh ? "已配置" : "Configured")
    : t("popupUnconfiguredBadge", zh ? "未配置" : "Not configured");
  statusBadge.hidden = false;
  statusPlug.hidden = configured;
  providerLogo.hidden = !configured;
  if (configured) {
    providerLogo.src = meta?.icon || "icons/translation-sources/custom.svg";
    statusText.textContent = meta?.name || providerId || providerHeading.textContent;
    statusDetail.textContent = modelName || "";
  } else {
    statusText.textContent = t("popupConfigureProvider", zh ? "配置 AI 服务商" : "Configure AI provider");
    statusDetail.textContent = t("popupUnconfigured", zh ? "完成配置后即可使用字幕翻译" : "Set up a provider to translate subtitles");
    openSettingsLabel.textContent = t("popupGoToSettings", zh ? "前往设置" : "Open settings");
  }
  statusDetail.hidden = !statusDetail.textContent;
}

async function load() {
  try {
    const data = await chrome.runtime.sendMessage({ type: "GET_LOCAL_STATUS" });
    if (!data?.ok) throw new Error(data?.error || "Unavailable");
    renderProviderStatus(Boolean(data.ai?.configured), data.ai?.provider, data.ai?.model);
  } catch {
    renderProviderStatus(false);
  }
}

openSettings.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

load();
