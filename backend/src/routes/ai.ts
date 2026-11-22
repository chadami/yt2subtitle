import { Router } from "express";
import { z } from "zod";
import { aiProviders, fetchProviderModels, type AiConfig } from "../ai.js";
import { env } from "../env.js";

export const aiRouter = Router();

export function loadLocalAiConfig(): AiConfig {
  if (!env.LOCAL_AI_API_KEY.trim()) {
    throw Object.assign(new Error("请在 VidLingo 应用中配置 AI API Key。"), { status: 400, code: "AI_NOT_CONFIGURED" });
  }
  return { provider: env.LOCAL_AI_PROVIDER, apiKey: env.LOCAL_AI_API_KEY.trim(),
    model: env.LOCAL_AI_MODEL.trim(), baseUrl: env.LOCAL_AI_BASE_URL.trim() || undefined };
}

aiRouter.get("/settings", (_req, res) => {
  res.json({ configured: Boolean(env.LOCAL_AI_API_KEY.trim()), provider: env.LOCAL_AI_PROVIDER,
    model: env.LOCAL_AI_MODEL, managedBy: "desktop-app" });
});

function validateBaseUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim().replace(/\/+$/, "");
  if (!trimmed) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Object.assign(new Error("Base URL 格式不正确"), { status: 400 });
  }
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.host) {
    throw Object.assign(new Error("Base URL 需要以 http:// 或 https:// 开头"), { status: 400 });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error("Base URL 不能包含账号或密码"), { status: 400 });
  }
  return trimmed;
}

aiRouter.post("/models", async (req, res, next) => {
  try {
    const input = z.object({ provider: z.enum(aiProviders), apiKey: z.string().min(8), baseUrl: z.string().optional() }).parse(req.body);
    const baseUrl = validateBaseUrl(input.baseUrl);
    res.json({ models: await fetchProviderModels(input.provider, input.apiKey.trim(), baseUrl) });
  } catch (error) { next(error); }
});
