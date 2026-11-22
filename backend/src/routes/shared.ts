import { z } from "zod";
import { query } from "../db.js";
import { hashRawCues } from "../subtitleLibrary.js";
import type { RawCue } from "../subtitles.js";

export const MAX_RAW_CUES = 20_000;

export const httpUrlSchema = z.string().url().refine((value) => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}, "URL must use http or https");

export const rawCueSchema = z.object({
  start: z.number().finite().min(0),
  end: z.number().finite().min(0),
  text: z.string()
});

export const rawCuesSchema = z.array(rawCueSchema).min(1).max(MAX_RAW_CUES);

export const videoInputSchema = z.object({
  videoId: z.string().min(6).max(64),
  url: httpUrlSchema,
  title: z.string().default(""),
  channel: z.string().default(""),
  description: z.string().default("")
});

export function parseJsonValue<T>(value: T | string): T {
  return typeof value === "string" ? (JSON.parse(value) as T) : value;
}

export async function upsertVideoAndCaptionSource(input: {
  video: z.infer<typeof videoInputSchema>;
  sourceLang: string;
  captionType: "manual" | "auto";
  rawCues: RawCue[];
}) {
  await query(
    `insert into videos (video_id, url, title, channel, description)
     values ($1, $2, $3, $4, $5)
     on conflict (video_id) do update set
       url = excluded.url,
       title = excluded.title,
       channel = excluded.channel,
       description = excluded.description,
       updated_at = now()`,
    [input.video.videoId, input.video.url, input.video.title, input.video.channel, input.video.description]
  );
  const cueHash = hashRawCues(input.rawCues);
  const caption = await query<{ id: string }>(
    `insert into caption_sources (video_id, source_lang, caption_type, cue_hash, raw_cues_json)
     values ($1, $2, $3, $4, $5)
     on conflict (video_id, source_lang, caption_type, cue_hash)
     where cue_hash is not null
     do update set raw_cues_json = excluded.raw_cues_json returning id`,
    [input.video.videoId, input.sourceLang, input.captionType, cueHash, JSON.stringify(input.rawCues)]
  );
  return { captionSourceId: caption.rows[0].id, cueHash };
}
