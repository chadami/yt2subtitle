const dot = document.getElementById("dot");
const state = document.getElementById("state");
const detail = document.getElementById("detail");
const statusIcon = document.getElementById("statusIcon");
const engine = document.getElementById("engine");
const provider = document.getElementById("provider");
const model = document.getElementById("model");
const openSettings = document.getElementById("openSettings");
const openSettingsLabel = document.getElementById("openSettingsLabel");
const zh = (navigator.language || "en").toLowerCase().startsWith("zh");

if (!zh) {
  document.documentElement.lang = "en";
  document.getElementById("engineLabel").textContent = "Current AI engine";
  document.getElementById("hint").textContent = "Adjust subtitle style in the YouTube player panel.";
}

function render(configured, title, subtitle) {
  state.textContent = title;
  detail.textContent = subtitle;
  dot.classList.toggle("ok", configured);
  statusIcon.src = configured ? "icons/popup-check.svg" : "icons/popup-plugs.svg";
  engine.hidden = !configured;
  openSettings.classList.toggle("secondary", configured);
  openSettingsLabel.textContent = configured
    ? (zh ? "打开设置" : "Open settings")
    : (zh ? "前往配置" : "Configure AI");
}

async function load() {
  try {
    const data = await chrome.runtime.sendMessage({ type: "GET_LOCAL_STATUS" });
    if (!data?.ok) throw new Error(data?.error || "Unavailable");
    if (data.ai?.configured) {
      provider.textContent = data.ai.provider || "";
      provider.hidden = !provider.textContent;
      model.textContent = data.ai.model || "";
      render(true, zh ? "已就绪" : "Ready", zh ? "AI 翻译引擎已配置" : "AI translation engine ready");
    } else {
      render(false, zh ? "未配置 AI" : "AI not configured", zh ? "请先配置 API Key 与模型" : "Configure your API key and model");
    }
  } catch {
    render(false, zh ? "未配置 AI" : "AI not configured", zh ? "请先配置 API Key 与模型" : "Configure your API key and model");
  }
}

openSettings.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

load();
