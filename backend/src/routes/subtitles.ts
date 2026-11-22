import { openPlayback, updatePlayback, closePlayback } from "../playbackTranslation.js";
import { Router } from "express";
import { z } from "zod";
import { requireUserId } from "../auth.js";
import { query } from "../db.js";
import { DEFAULT_STYLE_ID } from "../subtitleLibrary.js";
import { finalizeTranslatedCues, toVtt, type TranslatedCue } from "../subtitles.js";
import { isChineseTarget } from "../chineseSubtitles.js";
import { parseJsonValue, rawCuesSchema, upsertVideoAndCaptionSource, videoInputSchema } from "./shared.js";

export const subtitlesRouter = Router();

async function subtitleResponse(row: Record<string, unknown>) {
  const savedCues = parseJsonValue(row.cues as TranslatedCue[] | string);
  // Apply the display policy to existing local subtitles without regenerating translations.
  const chinese = isChineseTarget(String(row.targetLang || ""));
  let formattingCues = savedCues;
  if (chinese && row.jobId) {
    // Saved display cues may already contain an obsolete break inside a word.
    // Reflow from the original AI batches only when they reproduce all saved text.
    const chunks = await query<{ cues: TranslatedCue[] | string }>(
      'select cues_json as cues from translation_job_chunks where job_id=$1 order by chunk_index', [row.jobId]);
    const originals = chunks.rows.flatMap(chunk => parseJsonValue(chunk.cues));
    const content = (items: TranslatedCue[]) => items.map(cue => cue.text.replace(/\s/gu, "")).join("");
    if (originals.length && content(originals) === content(savedCues)) formattingCues = originals;
  }
  const cues = chinese ? finalizeTranslatedCues(formattingCues, String(row.targetLang)) : savedCues;
  return {
    status: "completed",
    subtitleId: row.subtitleId,
    videoId: row.videoId,
    sourceLang: row.sourceLang,
    targetLang: row.targetLang,
    styleId: row.styleId,
    strategyId: row.strategyId,
    strategyVersion: row.strategyVersion,
    accessSource: "local",
    cues,
    vttText: chinese ? toVtt(cues) : row.vttText
  };
}

subtitlesRouter.post("/resolve", async (req, res, next) => {
  try {
    const userId = await requireUserId(req.headers.authorization);
    const input = z.object({
      video: videoInputSchema,
      sourceLang: z.string().default("en"),
      targetLang: z.string().default("zh-Hans"),
      captionType: z.enum(["manual", "auto"]).default("manual"),
      styleId: z.string().default(DEFAULT_STYLE_ID),
      rawCues: rawCuesSchema
    }).parse(req.body);

    const { captionSourceId, cueHash } = await upsertVideoAndCaptionSource({
      video: input.video,
      sourceLang: input.sourceLang,
      captionType: input.captionType,
      rawCues: input.rawCues
    });
    const privateResult = await query(
      `select id as "subtitleId", video_id as "videoId", source_lang as "sourceLang",
       target_lang as "targetLang", style_id as "styleId", strategy_id as "strategyId",
       strategy_version as "strategyVersion", job_id as "jobId", cues_json as cues, vtt_text as "vttText"
       from translated_subtitles
       where caption_source_id = $1 and target_lang = $2 and style_id = $3
         and created_by_user_id = $4
       order by created_at desc limit 1`,
      [captionSourceId, input.targetLang, input.styleId, userId]
    );
    if (privateResult.rows[0]) {
      return res.json({ ...await subtitleResponse(privateResult.rows[0]), captionSourceId, cueHash });
    }

    return res.status(404).json({ status: "missing", captionSourceId, cueHash });
  } catch (error) {
    next(error);
  }
});

subtitlesRouter.get("/by-video/:videoId", async (req, res, next) => {
  try {
    const sourceLang = typeof req.query.sourceLang === "string" && req.query.sourceLang
      ? req.query.sourceLang
      : null;
    const targetLang = String(req.query.targetLang || "zh-Hans");
    const userId = await requireUserId(req.headers.authorization);
    const result = await query(
      `select id as "subtitleId", video_id as "videoId", source_lang as "sourceLang",
       target_lang as "targetLang", strategy_id as "strategyId", strategy_version as "strategyVersion",
       job_id as "jobId", cues_json as cues, vtt_text as "vttText"
       from translated_subtitles
       where video_id = $1 and ($2::text is null or source_lang = $2) and target_lang = $3
       and provider_mode = 'user' and created_by_user_id = $4
       order by created_at desc limit 1`,
      [req.params.videoId, sourceLang, targetLang, userId]
    );
    if (!result.rows[0]) return res.status(404).json({ status: "missing" });
    res.json(await subtitleResponse(result.rows[0]));
  } catch (error) {
    next(error);
  }
});

subtitlesRouter.post("/playback/open", async (req, res, next) => {
  try {
    const owner = await requireUserId(req.headers.authorization);
    const input = z.object({
      clientId: z.string().min(1).max(120),
      video: videoInputSchema,
      sourceLang: z.string(),
      targetLang: z.string(),
      captionType: z.enum(["manual", "auto"]),
      rawCues: rawCuesSchema,
      position: z.number().finite().min(0).default(0),
      paused: z.boolean().default(false)
    }).parse(req.body);
    const { captionSourceId } = await upsertVideoAndCaptionSource({
      video: input.video,
      sourceLang: input.sourceLang,
      captionType: input.captionType,
      rawCues: input.rawCues
    });
    res.json(await openPlayback({
      owner,
      clientId: input.clientId,
      captionId: captionSourceId,
      source: input.sourceLang,
      target: input.targetLang,
      raw: input.rawCues,
      captionType: input.captionType,
      position: input.position,
      paused: input.paused
    }));
  } catch (error) { next(error); }
});
subtitlesRouter.post("/playback/update", async(req,res,next)=>{
  try {
    const owner=await requireUserId(req.headers.authorization);
    const input=z.object({sessionId:z.string().uuid(),position:z.number().min(0),paused:z.boolean(),seeking:z.boolean().default(false),sequence:z.number().int().min(1)}).parse(req.body);
    res.json(await updatePlayback(owner,input.sessionId,input));
  }catch(error){next(error);}
});
subtitlesRouter.post("/playback/close",async(req,res,next)=>{
  try {const owner=await requireUserId(req.headers.authorization);const input=z.object({sessionId:z.string().uuid()}).parse(req.body);res.json(closePlayback(owner,input.sessionId));}
  catch(error){next(error);}
});
