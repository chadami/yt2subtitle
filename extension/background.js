// src/cryptoShim.ts
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var INITIAL_H = [
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
];
function rotr(value, bits) {
  return value >>> bits | value << 32 - bits;
}
function sha256Bytes(input) {
  const bitLen = input.length * 8;
  const paddedLength = Math.ceil((input.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(input);
  padded[input.length] = 128;
  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 4294967296);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLength - 8, highBits, false);
  view.setUint32(paddedLength - 4, lowBits, false);
  const H = INITIAL_H.slice();
  const W = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ W[i - 15] >>> 3;
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ W[i - 2] >>> 10;
      W[i] = W[i - 16] + s0 + W[i - 7] + s1 >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = e & f ^ ~e & g;
      const temp1 = h + S1 + ch + K[i] + W[i] >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = a & b ^ a & c ^ b & c;
      const temp2 = S0 + maj >>> 0;
      h = g;
      g = f;
      f = e;
      e = d + temp1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2 >>> 0;
    }
    H[0] = H[0] + a >>> 0;
    H[1] = H[1] + b >>> 0;
    H[2] = H[2] + c >>> 0;
    H[3] = H[3] + d >>> 0;
    H[4] = H[4] + e >>> 0;
    H[5] = H[5] + f >>> 0;
    H[6] = H[6] + g >>> 0;
    H[7] = H[7] + h >>> 0;
  }
  return H.map((word) => word.toString(16).padStart(8, "0")).join("");
}
function createHash(algorithm) {
  if (algorithm.toLowerCase() !== "sha256") {
    throw new Error(`Unsupported hash algorithm: ${algorithm}`);
  }
  const encoder = new TextEncoder();
  const chunks = [];
  let totalLength = 0;
  return {
    update(data) {
      const bytes = typeof data === "string" ? encoder.encode(data) : data;
      chunks.push(bytes);
      totalLength += bytes.length;
      return this;
    },
    digest(encoding) {
      if (encoding && encoding !== "hex") {
        throw new Error(`Unsupported digest encoding: ${encoding}`);
      }
      const combined = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.length;
      }
      return sha256Bytes(combined);
    }
  };
}
var cryptoShim_default = { createHash };

// src/core/chineseSubtitles.ts
var CHINESE_SUBTITLE_TARGET_LENGTH = 20;
var CHINESE_SUBTITLE_NATURAL_LENGTH = 24;
var MIN_ESTIMATED_DURATION = 0.65;
var words = new Intl.Segmenter("zh", { granularity: "word" });
function isChineseTarget(language) {
  return language?.trim().toLowerCase().replace(/_/g, "-").split("-")[0] === "zh";
}
function validatedSemanticSegments(value, text) {
  if (!Array.isArray(value) || !value.length || value.length > 64 || value.some((part) => typeof part !== "string" || !part.trim())) return;
  const parts = value.map((part) => part.replace(/\s+/gu, " ").trim());
  const compact = (text2) => text2.replace(/\s/gu, "");
  if (compact(parts.join("")) !== compact(text)) return;
  if (parts.some((part) => !readingLength(part) || readingLength(part) > 64)) return;
  if (parts.some((part, index) => index > 0 && (/[A-Za-z0-9]$/u.test(parts[index - 1]) && /^[A-Za-z0-9]/u.test(part) || /^[，。！？；：、,.!?;:]/u.test(part)))) return;
  return parts;
}
function readingLength(text) {
  return (text.match(/[\p{L}\p{N}]/gu) || []).length;
}
function strongBoundary(text) {
  return /[。！？!?；;.…][”’」』）】》〉]*$/u.test(text.trim());
}
function weakBoundary(text) {
  return /[，,、：:][”’」』）】》〉]*$/u.test(text.trim());
}
function tokens(text, protectEnglish = true) {
  const output = [];
  const blocks = text.match(/[A-Za-z0-9]+(?:[.,:/_'’\-][A-Za-z0-9]+)*[%％]?|[^A-Za-z0-9]+/gu) || [];
  for (const block of blocks) {
    for (const token of /^[A-Za-z0-9]/u.test(block) ? [block] : Array.from(words.segment(block), (item) => item.segment)) {
      if (/^[\s\p{P}\p{S}]+$/u.test(token) && !/^[“‘「『（【《〈]$/u.test(token) && output.length) {
        output[output.length - 1] += token;
      } else {
        output.push(token);
      }
    }
  }
  for (let index = output.length - 2; index >= 0; index -= 1) {
    if (/^[“‘「『（【《〈]$/u.test(output[index])) {
      output.splice(index, 2, output[index] + output[index + 1]);
    }
  }
  if (!protectEnglish) return output;
  const grouped = [];
  for (const token of output) {
    const previous = grouped.at(-1);
    if (previous && !new RegExp("\\p{Script=Han}", "u").test(previous) && /[A-Za-z0-9]\s+$/u.test(previous) && /^[A-Za-z0-9]/u.test(token) && readingLength(previous + token) <= 64 && previous.trim().split(/\s+/u).length < 8) {
      grouped[grouped.length - 1] += token;
    } else {
      grouped.push(token);
    }
  }
  for (let index = 0; index < grouped.length - 1; index += 1) {
    const token = grouped[index];
    if (!/[A-Za-z]/u.test(token) || new RegExp("\\p{Script=Han}", "u").test(token) || strongBoundary(token) || weakBoundary(token) || !new RegExp("^\\p{Script=Han}", "u").test(grouped[index + 1].trim())) continue;
    const following = grouped[index + 1];
    let count = /^(?:的|地|得|和|与|及)$/u.test(following.trim()) && grouped[index + 2] && new RegExp("^\\p{Script=Han}", "u").test(grouped[index + 2].trim()) ? 3 : 2;
    if (/^[人者员师商室厅馆店厂部所社局院站组队机器型版款类级]$/u.test(grouped[index + count]?.trim() || "")) count += 1;
    grouped.splice(index, count, grouped.slice(index, index + count).join(""));
  }
  return grouped;
}
function splitSentence(text) {
  const pending = tokens(text);
  const parts = [];
  while (pending.length) {
    const remaining = readingLength(pending.join(""));
    if (remaining <= CHINESE_SUBTITLE_TARGET_LENGTH) {
      parts.push(pending.join("").trim());
      break;
    }
    const ideal = remaining / Math.ceil(remaining / CHINESE_SUBTITLE_TARGET_LENGTH);
    let length = 0;
    let cut = 1;
    let bestScore = Infinity;
    let punctuationCut = 0;
    let punctuationScore = Infinity;
    for (let index = 0; index < pending.length - 1; index += 1) {
      length += readingLength(pending[index]);
      if (length > CHINESE_SUBTITLE_NATURAL_LENGTH) break;
      if (!length) continue;
      if (weakBoundary(pending[index]) && length >= 4 && remaining - length >= 4) {
        const score2 = Math.abs(length - CHINESE_SUBTITLE_TARGET_LENGTH);
        if (score2 < punctuationScore) {
          punctuationScore = score2;
          punctuationCut = index + 1;
        }
      }
      if (length > CHINESE_SUBTITLE_TARGET_LENGTH) continue;
      const awkward = /[的地得把被和与及从对向让使将很更最]$/u.test(pending[index].trim()) || /^[的地得了着过]/u.test(pending[index + 1].trim());
      const score = Math.abs(length - ideal) - (weakBoundary(pending[index]) && length >= 4 ? 12 : 0) + (awkward ? 8 : 0);
      if (score < bestScore) {
        bestScore = score;
        cut = index + 1;
      }
    }
    if (punctuationCut) {
      parts.push(pending.splice(0, punctuationCut).join("").trim());
      continue;
    }
    if (remaining <= CHINESE_SUBTITLE_NATURAL_LENGTH) {
      parts.push(pending.join("").trim());
      break;
    }
    parts.push(pending.splice(0, cut).join("").trim());
  }
  return parts.filter(Boolean);
}
function splitChineseText(text) {
  const sentences = [];
  let sentence = "";
  for (const token of tokens(text)) {
    sentence += token;
    if (strongBoundary(token)) {
      sentences.push(sentence.trim());
      sentence = "";
    }
  }
  if (sentence.trim()) sentences.push(sentence.trim());
  return sentences.flatMap(splitSentence);
}
function avoidFlashes(parts, duration) {
  while (parts.length > 1) {
    const weights = parts.map((part) => Math.max(1, readingLength(part)));
    const total = weights.reduce((sum, value) => sum + value, 0);
    const short = weights.findIndex((weight) => duration * weight / total < MIN_ESTIMATED_DURATION);
    if (short < 0) break;
    const left = short === 0 ? 0 : short === parts.length - 1 ? short - 1 : weights[short - 1] <= weights[short + 1] ? short - 1 : short;
    parts.splice(left, 2, parts[left] + parts[left + 1]);
  }
  return parts;
}
function estimatedSourceParts(source, weights) {
  if (!source) return weights.map(() => source);
  const sourceTokens2 = tokens(source, false);
  const total = weights.reduce((sum, value) => sum + value, 0);
  const sourceLength = source.length;
  let tokenIndex = 0;
  let sourceOffset = 0;
  let consumedWeight = 0;
  return weights.map((weight, index) => {
    consumedWeight += weight;
    const target = sourceLength * consumedWeight / total;
    const start = tokenIndex;
    while (tokenIndex < sourceTokens2.length && (index === weights.length - 1 || sourceOffset + sourceTokens2[tokenIndex].length / 2 <= target)) {
      sourceOffset += sourceTokens2[tokenIndex++].length;
    }
    return sourceTokens2.slice(start, tokenIndex).join("").trim();
  });
}
function segmentChineseCues(cues) {
  return cues.flatMap((cue) => {
    const text = cue.text.replace(/\s+/gu, " ").trim();
    if (!text) return [];
    const duration = cue.end - cue.start;
    const semantic = validatedSemanticSegments(cue.semanticSegments, text);
    const parts = avoidFlashes(semantic || splitChineseText(text), duration);
    if (parts.length <= 1) return [{ ...cue, text }];
    const weights = parts.map((part) => Math.max(1, readingLength(part)));
    const total = weights.reduce((sum, value) => sum + value, 0);
    const sourceParts = estimatedSourceParts(cue.sourceText, weights);
    let elapsed = 0;
    return parts.map((part, index) => {
      const start = cue.start + duration * elapsed / total;
      elapsed += weights[index];
      return {
        ...cue,
        start,
        end: index === parts.length - 1 ? cue.end : cue.start + duration * elapsed / total,
        text: part,
        sourceText: sourceParts[index],
        ...semantic ? { semanticSegments: [part] } : {}
      };
    });
  });
}

// src/core/subtitles.ts
var BOUNDARY_PUNCTUATION = ["...", "\u2026\u2026", "\uFF0C", ",", "\u3002", ".", "\uFF01", "!", "\uFF1F", "?", "\uFF1B", ";", "\uFF1A", ":"];
var MIN_DISPLAY_DURATION = 1.2;
var MAX_SUBTITLE_CHARACTERS = 42;
var MAX_SUBTITLE_DURATION = 6;
var MAX_SOURCE_INDEX_SPAN = 4;
var MAX_UNBROKEN_SUBTITLE_CHARACTERS = 84;
var MAX_UNBROKEN_SUBTITLE_DURATION = 9;
var AUTO_GROUP_MAX_SOURCE_CHARACTERS = 120;
var AUTO_GROUP_MAX_DURATION = 8;
var AUTO_GROUP_MAX_GAP = 0.8;
var SEMANTIC_SOURCE_MAX_CHARACTERS = 260;
var SEMANTIC_SOURCE_MAX_DURATION = 14;
var MAX_SOURCE_TIMED_GROUP_CHARACTERS = 72;
var MAX_SOURCE_TIMED_GROUP_DURATION = 6;
var MAX_SOURCE_TIMED_GROUP_GAP = 0.45;
var MIN_STANDALONE_DURATION = 0.5;
var MIN_SPLIT_FRAGMENT_CHARACTERS = 4;
var MIN_SOURCE_SPLIT_PART_DURATION = 1;
var SHORT_FINAL_SOURCE_PART_DURATION = 0.75;
var MAX_JAPANESE_CHARACTERS_PER_SECOND = 18;
var MAX_JAPANESE_BOUNDARY_SHIFT = 0.5;
function normalizeText(text) {
  return text.replace(/\s+/g, " ").trim();
}
function isJapaneseTarget(targetLanguage) {
  return targetLanguage?.trim().toLowerCase().replace(/_/g, "-").split("-")[0] === "ja";
}
function normalizeTranslatedText(text, targetLanguage) {
  const normalized = normalizeText(text);
  return isJapaneseTarget(targetLanguage) ? normalized.replace(/，/gu, "\u3001").replace(/([「『（【《〈])、/gu, "$1").replace(/([。！？])」、/gu, "$1\u300D") : normalized;
}
function stripSpeakerMarker(text) {
  return normalizeText(
    text.replace(/^\s*>+\s*/, "").replace(/^\s*[A-Z][A-Za-z ._-]{0,24}:\s+/, "")
  );
}
function isShortBackchannel(text) {
  const normalized = stripSpeakerMarker(text).toLowerCase().replace(/[ .!?]+$/g, "");
  return (/* @__PURE__ */ new Set(["yes", "yeah", "yep", "no", "okay", "ok", "right", "sure", "exactly"])).has(normalized) || normalized.length <= 12 && normalized.split(/\s+/).length <= 3;
}
function joinText(first, second) {
  return normalizeText(`${stripSpeakerMarker(first)} ${stripSpeakerMarker(second)}`);
}
function sourceWords(text) {
  return normalizeText(text).split(/\s+/).filter(Boolean);
}
function joinSourceFragments(first, second) {
  const left = sourceWords(stripSpeakerMarker(first));
  const right = sourceWords(stripSpeakerMarker(second));
  if (!left.length) return right.join(" ");
  if (!right.length) return left.join(" ");
  const maxOverlap = Math.min(left.length, right.length, 8);
  for (let size = maxOverlap; size > 0; size -= 1) {
    const leftTail = left.slice(-size).join(" ").toLowerCase();
    const rightHead = right.slice(0, size).join(" ").toLowerCase();
    if (leftTail === rightHead) {
      return [...left, ...right.slice(size)].join(" ");
    }
  }
  return [...left, ...right].join(" ");
}
function endsAtSourceBoundary(text) {
  return /(?:[.!?;:]|\.\.\.|……|\[[^\]]*(?:music|音乐)[^\]]*\])$/iu.test(normalizeText(text));
}
function splitTrailingIncompleteSourceFragment(text) {
  const match = normalizeText(text).match(/^(.+[.!?;:])\s+([^.!?;:]+)$/u);
  if (!match) return null;
  const prefix = normalizeText(match[1]);
  const tail = normalizeText(match[2]);
  if (!prefix || !tail || endsAtSourceBoundary(tail) || sourceWords(tail).length > 5) return null;
  return { prefix, tail };
}
function isStandaloneMusic(text) {
  return /^\s*\[[^\]]*(music|音乐)[^\]]*\]\s*$/iu.test(text);
}
function resolveSourceUnitOverlaps(cues) {
  const output = [];
  for (const originalCue of cues) {
    let cue = { ...originalCue };
    const previous = output[output.length - 1];
    if (previous && previous.end > cue.start) {
      const trimmedDuration = cue.start - previous.start;
      if (trimmedDuration >= 0.2) {
        previous.end = cue.start;
      } else if (isStandaloneMusic(previous.text)) {
        output.pop();
      } else {
        output.pop();
        cue = {
          start: Math.min(previous.start, cue.start),
          end: Math.max(previous.end, cue.end),
          text: joinSourceFragments(previous.text, cue.text)
        };
        const prior = output[output.length - 1];
        if (prior && prior.end > cue.start && cue.start - prior.start >= 0.2) {
          prior.end = cue.start;
        }
      }
    }
    output.push(cue);
  }
  return output.filter((cue) => cue.end - cue.start >= 0.2);
}
function enforceSourceCueOrder(cues) {
  const output = [];
  for (const originalCue of cues) {
    const cue = { ...originalCue };
    const previous = output[output.length - 1];
    if (previous && previous.end > cue.start) {
      const trimmedPreviousDuration = cue.start - previous.start;
      if (trimmedPreviousDuration >= 0.2) {
        previous.end = cue.start;
      } else {
        cue.start = previous.end;
      }
    }
    if (cue.end - cue.start >= 0.2) output.push(cue);
  }
  return output;
}
function mergeIncompleteSourceCues(cues) {
  const output = [];
  for (const cue of cues) {
    const previous = output[output.length - 1];
    const combinedText = previous ? joinSourceFragments(previous.text, cue.text) : cue.text;
    const canCompletePrevious = previous && !endsAtSourceBoundary(previous.text) && cue.start - previous.end <= AUTO_GROUP_MAX_GAP && cue.end - previous.start <= SEMANTIC_SOURCE_MAX_DURATION && Array.from(combinedText).length <= SEMANTIC_SOURCE_MAX_CHARACTERS;
    if (canCompletePrevious) {
      output[output.length - 1] = {
        start: previous.start,
        end: Math.max(previous.end, cue.end),
        text: combinedText
      };
    } else {
      output.push({ ...cue });
    }
  }
  return output;
}
function splitSourceUnitAtBoundaries(cue) {
  const text = normalizeText(cue.text);
  const parts = text.split(/(?<=[.!?;:])\s+(?=[A-Z\[])/u).filter(Boolean);
  if (parts.length <= 1) return [cue];
  const duration = cue.end - cue.start;
  const totalLength = parts.reduce((sum, part) => sum + Array.from(part).length, 0);
  if (!totalLength || duration / parts.length < MIN_SOURCE_SPLIT_PART_DURATION) return [cue];
  const output = [];
  if (parts.length === 2 && duration <= 3 && sourceWords(parts[1]).length <= 6) {
    const shortFinalDuration = Math.min(SHORT_FINAL_SOURCE_PART_DURATION, duration - MIN_SOURCE_SPLIT_PART_DURATION);
    if (shortFinalDuration >= 0.5) {
      const boundary = cue.end - shortFinalDuration;
      return [
        { start: cue.start, end: boundary, text: parts[0] },
        { start: boundary, end: cue.end, text: parts[1] }
      ];
    }
  }
  let start = cue.start;
  let consumed = 0;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const isLast = index === parts.length - 1;
    consumed += Array.from(part).length;
    const end = isLast ? cue.end : cue.start + duration * (consumed / totalLength);
    output.push({ start, end, text: part });
    start = end;
  }
  return output;
}
function resolveOverlaps(cues) {
  const normalized = cues.map((cue) => ({ ...cue, text: stripSpeakerMarker(cue.text) })).filter((cue) => cue.text && cue.end > cue.start).sort((a, b) => a.start - b.start || a.end - b.end);
  const resolved = [];
  for (let index = 0; index < normalized.length; index += 1) {
    let cue = normalized[index];
    const next = normalized[index + 1];
    if (next && cue.end - next.start > 0.05) {
      if (isShortBackchannel(cue.text) && next.text.length > cue.text.length) {
        normalized[index + 1] = {
          start: Math.min(cue.start, next.start),
          end: Math.max(cue.end, next.end),
          text: joinText(cue.text, next.text)
        };
        continue;
      }
      if (isShortBackchannel(next.text)) {
        cue = {
          start: cue.start,
          end: Math.max(cue.end, next.end),
          text: joinText(cue.text, next.text)
        };
        index += 1;
      } else {
        cue = { ...cue, end: Math.max(cue.start + 0.2, next.start) };
      }
    }
    resolved.push(cue);
  }
  return resolved.map((cue, index) => ({ ...cue, index }));
}
function prepareSourceCues(cues, captionType = "manual") {
  if (captionType !== "auto") {
    return mergeIncompleteSourceCues(resolveOverlaps(cues)).map((cue, index) => ({ ...cue, index }));
  }
  const normalized = cues.map((cue) => ({ ...cue, text: stripSpeakerMarker(cue.text) })).filter((cue) => cue.text && cue.end > cue.start).sort((a, b) => a.start - b.start || a.end - b.end);
  const grouped = [];
  let current = null;
  let carriedText = "";
  for (let index = 0; index < normalized.length; index += 1) {
    const cue = carriedText ? { ...normalized[index], text: joinSourceFragments(carriedText, normalized[index].text) } : normalized[index];
    carriedText = "";
    current = current ? {
      start: current.start,
      end: Math.max(current.end, cue.end),
      text: joinSourceFragments(current.text, cue.text)
    } : { ...cue };
    const next = normalized[index + 1];
    const nextText = next ? joinSourceFragments(current.text, next.text) : current.text;
    const nextEnd = next ? Math.max(current.end, next.end) : current.end;
    const nextGap = next ? next.start - current.end : Number.POSITIVE_INFINITY;
    const wouldExceedLength = Array.from(nextText).length > AUTO_GROUP_MAX_SOURCE_CHARACTERS;
    const wouldExceedDuration = nextEnd - current.start > AUTO_GROUP_MAX_DURATION;
    const hasBoundary = endsAtSourceBoundary(current.text);
    const hasGap = nextGap > AUTO_GROUP_MAX_GAP;
    if (!next || hasBoundary || hasGap || wouldExceedLength || wouldExceedDuration) {
      const trailingFragment = next && !hasBoundary && next.start < current.end ? splitTrailingIncompleteSourceFragment(current.text) : null;
      if (trailingFragment && next.start - current.start >= 0.2) {
        grouped.push({ ...current, end: next.start, text: trailingFragment.prefix });
        carriedText = trailingFragment.tail;
        current = null;
        continue;
      }
      const shouldCapAtNextStart = Boolean(
        next && hasBoundary && next.start < current.end && next.start - current.start >= 0.2
      );
      grouped.push(shouldCapAtNextStart ? { ...current, end: next.start } : current);
      current = null;
    }
  }
  const split = grouped.flatMap(splitSourceUnitAtBoundaries);
  return mergeIncompleteSourceCues(
    enforceSourceCueOrder(resolveSourceUnitOverlaps(split))
  ).map((cue, index) => ({ ...cue, index }));
}
function chunkCues(cues, maxChars = 4200) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const cue of cues) {
    const nextSize = cue.text.length + 24;
    if (current.length && size + nextSize > maxChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(cue);
    size += nextSize;
  }
  if (current.length) chunks.push(current);
  return chunks;
}
function sanitizeTiming(cues) {
  const sorted = [...cues].sort((a, b) => a.start - b.start || a.end - b.end);
  const output = [];
  for (const cue of sorted) {
    let start = cue.start;
    let end = Math.max(cue.end, start + 0.2);
    const previous = output[output.length - 1];
    if (previous && start < previous.end) {
      start = previous.end;
      end = Math.max(end, start + 0.2);
    }
    output.push({ ...cue, start, end, text: cue.text });
  }
  return output;
}
function endsAtPunctuationBoundary(text) {
  const normalized = normalizeText(text);
  const withoutClosingMarks = normalized.replace(/[」』）】》〉]+$/u, "");
  return BOUNDARY_PUNCTUATION.some((mark) => withoutClosingMarks.endsWith(mark));
}
function endsAtStrongPunctuation(text) {
  return /(?:[。.!！？?；;][」』）】》〉]*|\[[^\]]*(?:music|音乐)[^\]]*\])$/iu.test(normalizeText(text));
}
function joinTranslatedText(first, second) {
  const left = normalizeText(first);
  const right = normalizeText(second);
  if (!left) return right;
  if (!right) return left;
  return /[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right) ? `${left} ${right}` : `${left}${right}`;
}
function mergeTranslatedCues(first, second, text) {
  return {
    start: first.start,
    end: Math.max(first.end, second.end),
    text: normalizeText(text),
    sourceText: joinSourceText(first.sourceText, second.sourceText),
    sourceIndexes: mergeSourceIndexes(first.sourceIndexes, second.sourceIndexes)
  };
}
function leadingJapanesePunctuation(text) {
  return normalizeText(text).match(/^((?:[、。！？]+[」』）】》〉]*)|(?:[」』）】》〉]+[、。！？]*))/u);
}
function appendJapanesePunctuation(previousText, punctuation) {
  const previous = normalizeText(previousText);
  if (!punctuation) return previous;
  if (/^[。！？]/u.test(punctuation)) {
    const previousClosing = previous.match(/[」』）】》〉]+$/u)?.[0] || "";
    const punctuationClosing = punctuation.match(/[」』）】》〉]+$/u)?.[0] || "";
    const previousStem = previous.slice(0, previous.length - previousClosing.length).replace(/[、。！？]+$/u, "");
    const punctuationMarks = punctuation.slice(0, punctuation.length - punctuationClosing.length);
    return `${previousStem}${punctuationMarks}${punctuationClosing || previousClosing}`;
  }
  if (punctuation.startsWith("\u3001")) {
    return /[、。！？][」』）】》〉]*$/u.test(previous) ? previous : `${previous}\u3001`;
  }
  return `${previous}${punctuation}`;
}
function repairJapaneseLeadingPunctuation(cues, targetLanguage) {
  if (!isJapaneseTarget(targetLanguage)) return cues;
  const output = [];
  for (const originalCue of sanitizeTiming(cues)) {
    const normalizedText = normalizeTranslatedText(originalCue.text, targetLanguage);
    const leading = leadingJapanesePunctuation(normalizedText);
    const previous = output[output.length - 1];
    if (leading && previous) {
      previous.text = appendJapanesePunctuation(previous.text, leading[0]);
    }
    const text = leading ? normalizeText(normalizedText.slice(leading[0].length)) : normalizedText;
    const repairedText = previous ? text : text.replace(/^[、。！？」』）】》〉]+/u, "");
    if (repairedText) output.push({ ...originalCue, text: repairedText });
  }
  return output;
}
function repairJapaneseCueBoundaries(cues, targetLanguage) {
  if (!isJapaneseTarget(targetLanguage)) return cues;
  const output = [];
  for (const current of repairJapaneseLeadingPunctuation(cues, targetLanguage)) {
    const previous = output[output.length - 1];
    if (!previous) {
      output.push(current);
      continue;
    }
    const isFileExtensionBoundary = /[A-Za-z0-9_-]+\.$/u.test(previous.text) && /^(?:md|html?|css|jsx?|tsx?|json|ya?ml|txt|pdf|pptx?|docx?)(?=[^A-Za-z]|$)/iu.test(current.text);
    const isLatinNameBoundary = /[A-Za-z][A-Za-z0-9'’-]*、$/u.test(previous.text) && /^[A-Z][A-Za-z0-9'’-]*/u.test(current.text);
    const isDetachedParticle = /、$/u.test(previous.text) && /^(?:で|を|に|が|は|も|の|と|へ|から|まで|より|って)(?=[、。！？\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}])/u.test(current.text);
    const isDetachedDesuEnding = /で、$/u.test(previous.text) && /^す(?:[。！？]|$)/u.test(current.text);
    const isOpenQuoteBoundary = /[「『（【《〈]$/u.test(previous.text);
    const isAttributiveModifierBoundary = /(?:された|している|できる|になる|ではない|この新しい|その新しい|あの新しい|同じ)$/u.test(previous.text.replace(/、$/u, "")) && /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}A-Za-z0-9]/u.test(current.text);
    if (isOpenQuoteBoundary) {
      output[output.length - 1] = mergeTranslatedCues(previous, current, `${previous.text}${current.text}`);
    } else if (isFileExtensionBoundary) {
      output[output.length - 1] = mergeTranslatedCues(previous, current, `${previous.text}${current.text}`);
    } else if (isLatinNameBoundary) {
      output[output.length - 1] = mergeTranslatedCues(
        previous,
        current,
        `${previous.text.slice(0, -1)} ${current.text}`
      );
    } else if (isDetachedDesuEnding || isDetachedParticle || isAttributiveModifierBoundary) {
      output[output.length - 1] = mergeTranslatedCues(
        previous,
        current,
        `${previous.text.replace(/、$/u, "")}${current.text}`
      );
    } else {
      output.push(current);
    }
  }
  return output;
}
function joinSourceText(first, second) {
  return joinSourceFragments(first || "", second || "");
}
function visibleLength(text) {
  return Array.from(normalizeText(text)).length;
}
function canMergeSourceTimedCue(current, next) {
  const gap = next.start - current.end;
  const combinedText = joinTranslatedText(current.text, next.text);
  return gap >= -0.05 && gap <= MAX_SOURCE_TIMED_GROUP_GAP && next.end - current.start <= MAX_SOURCE_TIMED_GROUP_DURATION && visibleLength(combinedText) <= MAX_SOURCE_TIMED_GROUP_CHARACTERS && !endsAtStrongPunctuation(current.text) && !isStandaloneMusic(current.text) && !isStandaloneMusic(next.text);
}
function canAbsorbShortFragment(previous, current) {
  const gap = current.start - previous.end;
  const duration = current.end - current.start;
  const combinedText = joinTranslatedText(previous.text, current.text);
  if (gap < -0.05 || gap > 0.05) return false;
  if (isStandaloneMusic(previous.text) || isStandaloneMusic(current.text)) return false;
  if (current.end - previous.start > MAX_SOURCE_TIMED_GROUP_DURATION) return false;
  if (visibleLength(combinedText) > MAX_SOURCE_TIMED_GROUP_CHARACTERS) return false;
  return duration < MIN_STANDALONE_DURATION;
}
function absorbShortFragments(cues) {
  const output = [];
  for (const cue of cues) {
    const previous = output[output.length - 1];
    if (previous && canAbsorbShortFragment(previous, cue)) {
      output[output.length - 1] = {
        start: previous.start,
        end: cue.end,
        text: joinTranslatedText(previous.text, cue.text),
        sourceText: joinSourceText(previous.sourceText, cue.sourceText),
        sourceIndexes: mergeSourceIndexes(previous.sourceIndexes, cue.sourceIndexes)
      };
    } else {
      output.push(cue);
    }
  }
  return output;
}
function groupBySourceTiming(cues) {
  const output = [];
  let current = null;
  for (const cue of sanitizeTiming(cues)) {
    const text = normalizeText(cue.text);
    if (!text) continue;
    const next = { ...cue, text };
    if (current && canMergeSourceTimedCue(current, next)) {
      current = {
        start: current.start,
        end: Math.max(current.end, next.end),
        text: joinTranslatedText(current.text, next.text),
        sourceText: joinSourceText(current.sourceText, next.sourceText),
        sourceIndexes: mergeSourceIndexes(current.sourceIndexes, next.sourceIndexes)
      };
    } else {
      if (current) output.push(current);
      current = next;
    }
  }
  if (current) output.push(current);
  return absorbShortFragments(output);
}
function mergeSourceIndexes(first, second) {
  const indexes = [...first || [], ...second || []];
  return indexes.length ? [...new Set(indexes)].sort((a, b) => a - b) : void 0;
}
function shouldBreakPunctuationBuffer(buffer, current) {
  const combinedText = joinTranslatedText(buffer.text, current.text);
  const combinedIndexes = mergeSourceIndexes(buffer.sourceIndexes, current.sourceIndexes);
  return current.start - buffer.end > MAX_SOURCE_TIMED_GROUP_GAP || current.end - buffer.start > MAX_SOURCE_TIMED_GROUP_DURATION || visibleLength(combinedText) > MAX_SOURCE_TIMED_GROUP_CHARACTERS || sourceIndexSpan(combinedIndexes) > MAX_SOURCE_INDEX_SPAN || isStandaloneMusic(buffer.text) || isStandaloneMusic(current.text);
}
function enforcePunctuationSegmentation(cues) {
  const merged = [];
  let buffer = null;
  for (const cue of [...cues].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const text = normalizeText(cue.text);
    if (!text) continue;
    const current = { ...cue, text };
    if (buffer && shouldBreakPunctuationBuffer(buffer, current)) {
      merged.push(buffer);
      buffer = null;
    }
    buffer = buffer ? {
      start: buffer.start,
      end: Math.max(buffer.end, current.end),
      text: joinTranslatedText(buffer.text, current.text),
      sourceText: joinSourceText(buffer.sourceText, current.sourceText),
      sourceIndexes: mergeSourceIndexes(buffer.sourceIndexes, current.sourceIndexes)
    } : current;
    if (endsAtPunctuationBoundary(buffer.text)) {
      merged.push(buffer);
      buffer = null;
    }
  }
  if (buffer) merged.push(buffer);
  return merged;
}
function enforceReadableDurations(cues) {
  const input = sanitizeTiming(cues);
  const output = [];
  for (let index = 0; index < input.length; index += 1) {
    let current = { ...input[index] };
    const next = input[index + 1];
    const missing = MIN_DISPLAY_DURATION - (current.end - current.start);
    if (missing > 0 && next) {
      current.end += Math.min(missing, Math.max(0, next.start - current.end));
    }
    while (current.end - current.start < MIN_DISPLAY_DURATION && index + 1 < input.length) {
      const following = input[index + 1];
      current = {
        start: current.start,
        end: following.end,
        text: joinTranslatedText(current.text, following.text),
        sourceText: joinSourceText(current.sourceText, following.sourceText),
        sourceIndexes: mergeSourceIndexes(current.sourceIndexes, following.sourceIndexes)
      };
      index += 1;
    }
    if (current.end - current.start < MIN_DISPLAY_DURATION && output.length) {
      const previous = output.pop();
      current = {
        start: previous.start,
        end: current.end,
        text: joinTranslatedText(previous.text, current.text),
        sourceText: joinSourceText(previous.sourceText, current.sourceText),
        sourceIndexes: mergeSourceIndexes(previous.sourceIndexes, current.sourceIndexes)
      };
    }
    output.push(current);
  }
  return sanitizeTiming(output);
}
function boundaryPriority(character) {
  if (/[。.!！？?…]/u.test(character)) return 2;
  if (/[，,、；;：:]/u.test(character)) return 1;
  return 0;
}
function isDigit(character) {
  return Boolean(character && /[0-9]/u.test(character));
}
function isNumericTokenCharacter(character) {
  return Boolean(character && /[0-9.,:％%$¥￥€£]/u.test(character));
}
function boundaryPriorityAt(characters, index) {
  const character = characters[index];
  const previous = characters[index - 1];
  const next = characters[index + 1];
  if (/[.,:]/u.test(character) && isDigit(previous) && isDigit(next)) return 0;
  if (character === "." && /[A-Za-z0-9_-]/u.test(previous || "") && /[A-Za-z]/u.test(next || "")) return 0;
  return boundaryPriority(character);
}
function keepNumericTokenIntact(characters, offset, cutLength) {
  let cut = offset + cutLength;
  const previous = characters[cut - 1];
  const next = characters[cut];
  if (!isNumericTokenCharacter(previous) || !isNumericTokenCharacter(next)) return cutLength;
  while (cut < characters.length && isNumericTokenCharacter(characters[cut])) cut += 1;
  return cut - offset;
}
function isPunctuationOnly(text) {
  return /^[\s，,、。.!！？?；;：:…]+$/u.test(text);
}
function sourceIndexSpan(indexes) {
  if (!indexes?.length) return 0;
  return Math.max(...indexes) - Math.min(...indexes) + 1;
}
function findWordBoundary(characters, offset, maxLength) {
  for (let length = maxLength; length > Math.max(1, Math.floor(maxLength * 0.55)); length -= 1) {
    const previous = characters[offset + length - 1];
    const next = characters[offset + length];
    if (/\s/u.test(previous) || /\s/u.test(next || "")) return length;
  }
  return maxLength;
}
function isKatakanaWordCharacter(character) {
  return Boolean(character && /[\u30a0-\u30ff\u31f0-\u31ff\uff66-\uff9f]/u.test(character));
}
function protectJapaneseKatakanaBoundary(characters, offset, cutLength, maximumCutLength) {
  const cut = offset + cutLength;
  if (!isKatakanaWordCharacter(characters[cut - 1]) || !isKatakanaWordCharacter(characters[cut])) {
    return cutLength;
  }
  let tokenStart = cut - 1;
  while (tokenStart > offset && isKatakanaWordCharacter(characters[tokenStart - 1])) tokenStart -= 1;
  let tokenEnd = cut;
  while (tokenEnd < characters.length && isKatakanaWordCharacter(characters[tokenEnd])) tokenEnd += 1;
  if (/^(?:で|を|に|が|は|も|の|と|へ)$/u.test(characters[tokenEnd] || "") && tokenStart > offset) {
    return tokenStart - offset;
  }
  const rightCutLength = tokenEnd - offset;
  if (rightCutLength <= maximumCutLength) return rightCutLength;
  if (tokenStart > offset) return tokenStart - offset;
  return cutLength;
}
function isLatinTermCharacter(character) {
  return Boolean(character && /[A-Za-z0-9._'’\-]/u.test(character));
}
function protectJapaneseLatinTermBoundary(characters, offset, cutLength, maximumCutLength) {
  const cut = offset + cutLength;
  let left = cut - 1;
  let right = cut;
  while (left >= offset && /\s/u.test(characters[left])) left -= 1;
  while (right < characters.length && /\s/u.test(characters[right])) right += 1;
  if (!isLatinTermCharacter(characters[left]) || !isLatinTermCharacter(characters[right])) return cutLength;
  let termStart = left;
  while (termStart > offset) {
    const previous = characters[termStart - 1];
    if (isLatinTermCharacter(previous)) {
      termStart -= 1;
      continue;
    }
    if (/\s/u.test(previous || "")) {
      let beforeSpace = termStart - 1;
      while (beforeSpace >= offset && /\s/u.test(characters[beforeSpace])) beforeSpace -= 1;
      if (isLatinTermCharacter(characters[beforeSpace])) {
        termStart = beforeSpace;
        continue;
      }
    }
    break;
  }
  let termEnd = right;
  while (termEnd < characters.length) {
    const character = characters[termEnd];
    if (isLatinTermCharacter(character)) {
      termEnd += 1;
      continue;
    }
    if (/\s/u.test(character || "")) {
      let afterSpace = termEnd;
      while (afterSpace < characters.length && /\s/u.test(characters[afterSpace])) afterSpace += 1;
      if (isLatinTermCharacter(characters[afterSpace])) {
        termEnd = afterSpace;
        continue;
      }
    }
    break;
  }
  if (termStart > offset) return termStart - offset;
  const rightCutLength = termEnd - offset;
  return rightCutLength <= maximumCutLength ? rightCutLength : cutLength;
}
function protectJapaneseAttributiveBoundary(characters, offset, cutLength, maximumCutLength) {
  const cut = offset + cutLength;
  const left = characters.slice(offset, cut).join("");
  const right = characters.slice(cut).join("");
  const splitsModifier = /(?:された|している|できる|になる|ではない|この新しい|その新しい|あの新しい|同じ)$/u.test(left) && /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}A-Za-z0-9]/u.test(right);
  if (!splitsModifier) return cutLength;
  const maximumCut = offset + maximumCutLength;
  for (let index = cut; index < maximumCut; index += 1) {
    if (/[、。！？]/u.test(characters[index])) return index + 1 - offset;
  }
  return cutLength;
}
function protectJapaneseQuoteBoundary(characters, offset, cutLength, maximumCutLength) {
  const cut = offset + cutLength;
  const beforeCut = characters.slice(offset, cut).join("");
  const quotePairs = [["\u300C", "\u300D"], ["\u300E", "\u300F"]];
  for (const [opening, closing] of quotePairs) {
    if (beforeCut.lastIndexOf(opening) <= beforeCut.lastIndexOf(closing)) continue;
    const maximumCut = offset + maximumCutLength;
    for (let index = cut; index < maximumCut; index += 1) {
      if (characters[index] !== closing) continue;
      for (let tailIndex = index + 1; tailIndex <= maximumCut; tailIndex += 1) {
        if (/[、。！？]/u.test(characters[tailIndex] || "")) {
          return tailIndex - offset;
        }
      }
      return index + 1 - offset;
    }
  }
  return cutLength;
}
function findBoundaryCut(input) {
  const limit = Math.min(
    input.maxLength,
    input.characters.length - input.offset - 1
  );
  if (limit < input.minLength) return 0;
  let bestLength = 0;
  let bestPriority = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let length = input.minLength; length <= limit; length += 1) {
    const priority = boundaryPriorityAt(input.characters, input.offset + length - 1);
    if (!priority) continue;
    const distance = Math.abs(length - input.idealLength);
    if (priority > bestPriority || priority === bestPriority && distance < bestDistance) {
      bestLength = length;
      bestPriority = priority;
      bestDistance = distance;
    }
  }
  return bestLength;
}
function splitTextIntoParts(text, partCount, forceSafetySplit = false, targetLanguage) {
  const characters = Array.from(normalizeTranslatedText(text, targetLanguage));
  const parts = [];
  let offset = 0;
  for (let partIndex = 0; partIndex < partCount; partIndex += 1) {
    const partsLeft = partCount - partIndex;
    const remaining = characters.length - offset;
    if (partsLeft === 1) {
      parts.push(characters.slice(offset).join("").trim());
      break;
    }
    const idealLength = Math.ceil(remaining / partsLeft);
    const minimumUsefulLength = Math.max(1, Math.floor(Math.min(idealLength, MAX_SUBTITLE_CHARACTERS) * 0.55));
    const naturalLimit = Math.min(
      Math.max(MAX_SUBTITLE_CHARACTERS, idealLength + 10),
      MAX_UNBROKEN_SUBTITLE_CHARACTERS,
      remaining - (partsLeft - 1)
    );
    const boundaryCutLength = findBoundaryCut({
      characters,
      offset,
      minLength: minimumUsefulLength,
      maxLength: naturalLimit,
      idealLength
    });
    const safetyLimit = Math.min(
      forceSafetySplit ? Math.max(idealLength, MAX_SUBTITLE_CHARACTERS) : MAX_UNBROKEN_SUBTITLE_CHARACTERS,
      MAX_UNBROKEN_SUBTITLE_CHARACTERS,
      remaining - (partsLeft - 1)
    );
    let cutLength = boundaryCutLength || (remaining <= safetyLimit && !forceSafetySplit ? remaining : findWordBoundary(characters, offset, safetyLimit));
    cutLength = keepNumericTokenIntact(characters, offset, cutLength);
    if (isJapaneseTarget(targetLanguage)) {
      cutLength = protectJapaneseKatakanaBoundary(
        characters,
        offset,
        cutLength,
        remaining - (partsLeft - 1)
      );
      cutLength = protectJapaneseLatinTermBoundary(
        characters,
        offset,
        cutLength,
        remaining - (partsLeft - 1)
      );
      cutLength = protectJapaneseAttributiveBoundary(
        characters,
        offset,
        cutLength,
        remaining - (partsLeft - 1)
      );
      cutLength = protectJapaneseQuoteBoundary(
        characters,
        offset,
        cutLength,
        remaining - (partsLeft - 1)
      );
    }
    const trailingText = characters.slice(offset + cutLength).join("").trim();
    if (trailingText && (isPunctuationOnly(trailingText) || visibleLength(trailingText) < MIN_SPLIT_FRAGMENT_CHARACTERS)) {
      cutLength = remaining;
    }
    parts.push(characters.slice(offset, offset + cutLength).join("").trim());
    offset += cutLength;
  }
  return mergeTinyParts(mergePunctuationOnlyParts(parts.filter(Boolean)));
}
function mergePunctuationOnlyParts(parts) {
  const output = [];
  for (const part of parts) {
    if (isPunctuationOnly(part) && output.length) {
      output[output.length - 1] = `${output[output.length - 1]}${part}`;
    } else {
      output.push(part);
    }
  }
  while (output.length > 1 && isPunctuationOnly(output[0])) {
    output[1] = `${output[0]}${output[1]}`;
    output.shift();
  }
  return output;
}
function mergeTinyParts(parts) {
  const output = [];
  for (const part of parts) {
    if (visibleLength(part) < MIN_SPLIT_FRAGMENT_CHARACTERS && output.length) {
      output[output.length - 1] = joinTranslatedText(output[output.length - 1], part);
    } else {
      output.push(part);
    }
  }
  while (output.length > 1 && visibleLength(output[0]) < MIN_SPLIT_FRAGMENT_CHARACTERS) {
    output[1] = joinTranslatedText(output[0], output[1]);
    output.shift();
  }
  return output;
}
function splitWordsIntoParts(words2, partCount) {
  const parts = [];
  let offset = 0;
  for (let partIndex = 0; partIndex < partCount; partIndex += 1) {
    const partsLeft = partCount - partIndex;
    if (partsLeft === 1) {
      parts.push(words2.slice(offset).join(" "));
      break;
    }
    const remainingWords = words2.slice(offset);
    const idealLength = visibleLength(remainingWords.join(" ")) / partsLeft;
    const maxEnd = words2.length - (partsLeft - 1);
    let bestEnd = offset + 1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let end = offset + 1; end <= maxEnd; end += 1) {
      const text = words2.slice(offset, end).join(" ");
      const distance = Math.abs(visibleLength(text) - idealLength);
      if (distance < bestDistance) {
        bestEnd = end;
        bestDistance = distance;
      }
    }
    parts.push(words2.slice(offset, bestEnd).join(" "));
    offset = bestEnd;
  }
  return parts.filter(Boolean);
}
function splitCharactersEvenly(text, partCount) {
  const characters = Array.from(text);
  const parts = [];
  let offset = 0;
  for (let partIndex = 0; partIndex < partCount; partIndex += 1) {
    const partsLeft = partCount - partIndex;
    const remaining = characters.length - offset;
    const length = Math.ceil(remaining / partsLeft);
    parts.push(characters.slice(offset, offset + length).join("").trim());
    offset += length;
  }
  return parts.filter(Boolean);
}
function splitSourceTextIntoParts(sourceText, partCount, forceSafetySplit) {
  const text = normalizeText(sourceText || "");
  if (!text) return [];
  if (partCount <= 1) return [text];
  const words2 = text.split(/\s+/).filter(Boolean);
  if (words2.length >= partCount) return splitWordsIntoParts(words2, partCount);
  const naturalParts = splitTextIntoParts(text, partCount, forceSafetySplit);
  if (naturalParts.length === partCount) return naturalParts;
  return splitCharactersEvenly(text, partCount);
}
function distributeIndexes(indexes, partIndex, partCount) {
  if (!indexes?.length) return void 0;
  const start = Math.floor(indexes.length * partIndex / partCount);
  const end = Math.floor(indexes.length * (partIndex + 1) / partCount);
  return indexes.slice(start, Math.max(start + 1, end));
}
function enforceSubtitleLimits(cues, targetLanguage) {
  if (isChineseTarget(targetLanguage)) return segmentChineseCues(sanitizeTiming(cues));
  const output = [];
  for (const cue of sanitizeTiming(cues)) {
    const normalizedText = normalizeTranslatedText(cue.text, targetLanguage);
    const textLength = Array.from(normalizedText).length;
    if (!textLength) continue;
    const duration = Math.max(0.2, cue.end - cue.start);
    const isShortLabel = textLength <= 12 && sourceIndexSpan(cue.sourceIndexes) <= MAX_SOURCE_INDEX_SPAN;
    const requiredParts = Math.max(
      1,
      Math.ceil(textLength / MAX_SUBTITLE_CHARACTERS),
      isShortLabel ? 1 : Math.ceil(duration / MAX_SUBTITLE_DURATION),
      Math.ceil(sourceIndexSpan(cue.sourceIndexes) / MAX_SOURCE_INDEX_SPAN)
    );
    const forceSafetySplit = duration > MAX_UNBROKEN_SUBTITLE_DURATION;
    const parts = splitTextIntoParts(normalizedText, Math.min(requiredParts, textLength), forceSafetySplit, targetLanguage);
    const sourceParts = splitSourceTextIntoParts(cue.sourceText, parts.length, forceSafetySplit);
    const partLengths = parts.map((part) => Math.max(1, visibleLength(part)));
    const totalPartLength = partLengths.reduce((sum, length) => sum + length, 0);
    const minimumPartDuration = isJapaneseTarget(targetLanguage) && duration >= parts.length * MIN_DISPLAY_DURATION ? MIN_DISPLAY_DURATION : 0;
    const flexibleDuration = duration - minimumPartDuration * parts.length;
    let consumedDuration = 0;
    parts.forEach((text, index) => {
      const start = cue.start + consumedDuration;
      const isLast = index === parts.length - 1;
      const weightedDuration = isJapaneseTarget(targetLanguage) ? minimumPartDuration + flexibleDuration * (partLengths[index] / totalPartLength) : duration / parts.length;
      const end = isLast ? cue.end : start + weightedDuration;
      consumedDuration += weightedDuration;
      output.push({
        start,
        end,
        text,
        sourceText: sourceParts[index] || cue.sourceText,
        sourceIndexes: distributeIndexes(cue.sourceIndexes, index, parts.length)
      });
    });
  }
  return sanitizeTiming(output);
}
function continuationPunctuation(text, targetLanguage) {
  if (isJapaneseTarget(targetLanguage)) return "\u3001";
  return /[\u3400-\u9fff]/u.test(text) ? "\uFF0C" : ",";
}
function terminalPunctuation(text, targetLanguage) {
  if (isJapaneseTarget(targetLanguage)) return "\u3002";
  return /[\u3400-\u9fff]/u.test(text) ? "\u3002" : ".";
}
function endsAtReadablePunctuation(text) {
  return /[，,、。.!！？?；;：:…][」』）】》〉]*$/u.test(normalizeText(text));
}
function addContinuationPunctuation(cues, targetLanguage) {
  return cues.map((cue, index) => {
    const next = cues[index + 1];
    if (endsAtReadablePunctuation(cue.text) || isJapaneseTarget(targetLanguage) && /[「『（【《〈]$/u.test(cue.text) || isStandaloneMusic(cue.text) || next && isStandaloneMusic(next.text)) {
      return cue;
    }
    if (!next || next.start - cue.end > MAX_SOURCE_TIMED_GROUP_GAP) {
      return {
        ...cue,
        text: `${normalizeTranslatedText(cue.text, targetLanguage)}${terminalPunctuation(cue.text, targetLanguage)}`
      };
    }
    return {
      ...cue,
      text: `${normalizeTranslatedText(cue.text, targetLanguage)}${continuationPunctuation(cue.text, targetLanguage)}`
    };
  });
}
function minimumJapaneseDuration(cue) {
  return Math.max(
    MIN_DISPLAY_DURATION,
    visibleLength(cue.text) / MAX_JAPANESE_CHARACTERS_PER_SECOND + 1e-3
  );
}
function balanceJapaneseReadingSpeed(cues, targetLanguage) {
  if (!isJapaneseTarget(targetLanguage)) return cues;
  const output = sanitizeTiming(cues).map((cue) => ({ ...cue }));
  for (let index = 0; index < output.length; index += 1) {
    const current = output[index];
    let deficit = minimumJapaneseDuration(current) - (current.end - current.start);
    if (deficit <= 1e-3) continue;
    deficit = Math.min(deficit, MAX_JAPANESE_BOUNDARY_SHIFT);
    const previous = output[index - 1];
    const next = output[index + 1];
    if (previous) {
      const freeGap = Math.max(0, current.start - previous.end);
      const borrowedGap = Math.min(deficit, freeGap);
      current.start -= borrowedGap;
      deficit -= borrowedGap;
    } else {
      const borrowedGap = Math.min(deficit, current.start);
      current.start -= borrowedGap;
      deficit -= borrowedGap;
    }
    if (deficit > 1e-3 && next) {
      const freeGap = Math.max(0, next.start - current.end);
      const borrowedGap = Math.min(deficit, freeGap);
      current.end += borrowedGap;
      deficit -= borrowedGap;
    }
    if (deficit > 1e-3 && next && Math.abs(next.start - current.end) <= 0.05) {
      const available = Math.max(0, next.end - next.start - minimumJapaneseDuration(next));
      const borrowed = Math.min(deficit, available);
      current.end += borrowed;
      next.start += borrowed;
      deficit -= borrowed;
    }
    if (deficit > 1e-3 && previous && Math.abs(current.start - previous.end) <= 0.05) {
      const available = Math.max(0, previous.end - previous.start - minimumJapaneseDuration(previous));
      const borrowed = Math.min(deficit, available);
      previous.end -= borrowed;
      current.start -= borrowed;
    }
  }
  return sanitizeTiming(output);
}
function finalizeTranslatedCues(cues, targetLanguage) {
  if (isChineseTarget(targetLanguage)) return enforceSubtitleLimits(cues, targetLanguage);
  const punctuated = addContinuationPunctuation(
    enforceSubtitleLimits(
      enforceReadableDurations(
        enforcePunctuationSegmentation(
          groupBySourceTiming(repairJapaneseCueBoundaries(cues, targetLanguage))
        )
      ),
      targetLanguage
    ),
    targetLanguage
  );
  return balanceJapaneseReadingSpeed(
    repairJapaneseLeadingPunctuation(punctuated, targetLanguage),
    targetLanguage
  );
}
function toVtt(cues) {
  const lines = ["WEBVTT", ""];
  for (const cue of cues) {
    lines.push(`${formatTime(cue.start, ".")} --> ${formatTime(cue.end, ".")}`);
    lines.push(cue.text);
    lines.push("");
  }
  return lines.join("\n");
}
function formatTime(seconds, sep) {
  const totalMs = Math.round(seconds * 1e3);
  const hours = Math.floor(totalMs / 36e5);
  const minutes = Math.floor(totalMs % 36e5 / 6e4);
  const secs = Math.floor(totalMs % 6e4 / 1e3);
  const ms = totalMs % 1e3;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}${sep}${String(ms).padStart(3, "0")}`;
}
function coveredSourceIndexes(cues) {
  return new Set(cues.flatMap((cue) => cue.sourceIndexes || []).map(Number).filter(Number.isFinite));
}

// src/core/translationStrategies.ts
var defaultStrategy = {
  id: "default",
  version: "2026-07-08.1",
  languageCodes: [],
  displayName: "Default natural subtitle strategy",
  analysisGuidance: [
    "Infer practical terminology and style choices for the requested target language.",
    "Prefer everyday phrasing that feels natural to native viewers of the target language."
  ],
  translationGuidance: [
    "Translate into fluent, natural target-language subtitles that are easy to read while watching.",
    "Avoid word-for-word source-language structure when it sounds unnatural in the target language.",
    "Keep each cue concise without dropping meaning-bearing details."
  ],
  fallbackNotes: "Used when no language-specific strategy is available."
};
var translationStrategies = [
  {
    id: "zh",
    version: "2026-10-24.2",
    languageCodes: ["zh", "zh-Hans", "zh-Hant", "zh-CN", "zh-TW", "zh-HK"],
    displayName: "Natural Chinese subtitle strategy",
    analysisGuidance: [
      "Prefer natural Mandarin that is easy to follow while watching.",
      "Glossary target values should use common Chinese viewer-facing wording, not dictionary-like phrasing."
    ],
    translationGuidance: [
      "Use natural spoken Mandarin for Chinese targets.",
      "Compose the whole Chinese sentence before dividing it for display. Freely restructure clause order within the matching source cue instead of translating each English clause in sequence. Put purpose or condition clauses before the action when this makes the Chinese clearer; do not leave them at the end merely because English does.",
      "Preserve rhetorical questions, irony, doubt and emotional emphasis. For a critical rhetorical question about doing something merely for a small benefit, consider the natural Chinese pattern \u96BE\u9053\u6211\u4EEC\u4E3A\u4E86\u2026\u2026\u5C31\u8981\u2026\u2026\u5417 rather than a neutral \u6211\u4EEC\u662F\u4E0D\u662F\u2026\u2026\u5C31\u4E3A\u4E86\u2026\u2026 question. Choose the order from the intended meaning, not a rigid template.",
      "Use natural sentence and clause punctuation so the backend can display one short spoken thought at a time, aiming for 20 Chinese characters per displayed subtitle, with up to 24 when needed to preserve a natural phrase. Do not merge independent short sentences with commas. Preserve all content; the backend will split longer translations and estimate their display times.",
      'Prefer common expressions like "\u6240\u4EE5", "\u4F46", "\u8FD8\u6709", "\u8FD9\u4E2A/\u5B83" over stiff wording like "\u56E0\u6B64", "\u7136\u800C", "\u6B64\u5916", or "\u8BE5/\u5176" when meaning is unchanged.',
      "Avoid translated-sounding sentence structure; rewrite lightly so the subtitle sounds like something a Chinese speaker would actually say.",
      "Keep names, technical terms, examples, caveats, and contrasts accurate."
    ],
    fallbackNotes: "Also covers Traditional Chinese targets, while preserving the requested target script through the target language code."
  },
  {
    id: "ja",
    version: "2026-07-22.2",
    languageCodes: ["ja", "ja-JP"],
    displayName: "Natural Japanese subtitle strategy",
    analysisGuidance: [
      "Identify whether the speaker tone is casual, polite, expert, comedic, or explanatory so Japanese sentence endings stay consistent.",
      "Glossary targets should prefer natural Japanese terms that viewers would expect in subtitles."
    ],
    translationGuidance: [
      "Translate into natural Japanese subtitles, not literal source-language word order.",
      "Omit subjects or repeated references when Japanese naturally does so and meaning remains clear.",
      "Keep sentence endings and politeness level consistent with the speaker and video context.",
      "Avoid overusing long noun chains; use short spoken clauses that are easy to read at video speed.",
      "Never use the full-width comma \uFF0C in Japanese text. Use the Japanese comma \u3001 instead.",
      "Keep Japanese words and established terms intact within a cue. In particular, never split a katakana word such as \u30B9\u30BF\u30A4\u30EB\u30AC\u30A4\u30C9 into partial strings.",
      "Keep file names and multiword Latin product names intact. Never split forms such as DESIGN.md, CLAUDE.md, Claude Design, or Subtle Gradient Design System across cues.",
      "Never place \u3001 immediately after an opening Japanese quote such as \u300C or \u300E. Keep the quoted name with its opening quote.",
      "Do not split a Japanese attributive modifier from the noun it modifies. Keep forms such as \u6700\u9069\u5316\u3055\u308C\u305F\u30B9\u30BF\u30A4\u30EB\u30AC\u30A4\u30C9 and \u3053\u306E\u65B0\u3057\u3044\u30C1\u30E3\u30C3\u30C8 together.",
      "Before returning each cue, compare it with that cue's own source text. Never swap a clause, example, conclusion, or explanation with an adjacent cue, even when the source sentence crosses cue boundaries.",
      "Preserve every explicit number, percentage, date, amount, rank, and count in the matching cue. Never omit a number merely because its unit or explanation continues in the next cue."
    ],
    fallbackNotes: "Japanese-specific subtitle flow and politeness guidance."
  },
  {
    id: "ko",
    version: "2026-07-08.1",
    languageCodes: ["ko", "ko-KR"],
    displayName: "Natural Korean subtitle strategy",
    analysisGuidance: [
      "Identify the appropriate Korean register from the speaker, channel, and audience.",
      "Glossary targets should use Korean terms that feel common in conversation or media subtitles."
    ],
    translationGuidance: [
      "Translate into natural Korean subtitles with a consistent speech level.",
      "Avoid stiff literal structure and excessive Sino-Korean term stacking when a common Korean expression works better.",
      "Prefer compact spoken phrasing that viewers can read quickly.",
      "Preserve technical terms, proper nouns, numbers, examples, and speaker intent."
    ],
    fallbackNotes: "Korean-specific register and readability guidance."
  },
  {
    id: "th",
    version: "2026-07-08.1",
    languageCodes: ["th", "th-TH"],
    displayName: "Natural Thai subtitle strategy",
    analysisGuidance: [
      "Identify practical Thai terminology and the expected viewer tone from the metadata and transcript.",
      "Glossary targets should prefer natural Thai phrasing over direct source-language calques."
    ],
    translationGuidance: [
      "Translate into natural Thai subtitles that do not preserve English or source-language word order unnecessarily.",
      "Use short, readable clauses and avoid overloaded sentences.",
      "Keep tone conversational unless the speaker is intentionally formal.",
      "Preserve names, numbers, technical terms, examples, and caveats accurately."
    ],
    fallbackNotes: "Thai-specific word-order and subtitle readability guidance."
  },
  defaultStrategy
];
function normalizeLanguageCode(languageCode) {
  return languageCode.trim().toLowerCase().replace(/_/g, "-");
}
function languageFamily(languageCode) {
  return normalizeLanguageCode(languageCode).split("-")[0] || "";
}
function getTranslationStrategy(targetLanguage) {
  const normalizedTarget = normalizeLanguageCode(targetLanguage);
  const exact = translationStrategies.find((strategy) => {
    return strategy.languageCodes.some((code) => normalizeLanguageCode(code) === normalizedTarget);
  });
  if (exact) return exact;
  const targetFamily = languageFamily(normalizedTarget);
  const family = translationStrategies.find((strategy) => {
    return strategy.languageCodes.some((code) => languageFamily(code) === targetFamily);
  });
  return family || defaultStrategy;
}
function numericExpressionCount(text, includeJapaneseNumerals) {
  const pattern = includeJapaneseNumerals ? /[0-9０-９]+(?:[.,:．，：][0-9０-９]+)*|[〇零一二三四五六七八九十百千万億兆]+/gu : /[0-9０-９]+(?:[.,:．，：][0-9０-９]+)*/gu;
  return text.match(pattern)?.length || 0;
}
function hasJapaneseNumericCoverage(sourceText, translatedText) {
  const sourceCount = numericExpressionCount(sourceText, false);
  if (!sourceCount) return true;
  return numericExpressionCount(translatedText, true) >= sourceCount;
}

// src/core/ai.ts
function normalizeBaseUrl(value) {
  const trimmed = (value || "").trim().replace(/\/+$/, "");
  return trimmed;
}
var MAX_SOURCE_REALIGN_SPAN = 10;
var MIN_SOURCE_REALIGN_SCORE = 0.6;
var MIN_SOURCE_REALIGN_IMPROVEMENT = 0.2;
var MAX_CONTEXT_TEXT_LENGTH = 180;
var MAX_VIDEO_DESCRIPTION_CHARS = 400;
var AI_REQUEST_TIMEOUT_MS = 12e4;
var MODEL_FETCH_TIMEOUT_MS = 15e3;
var AI_RETRYABLE_STATUSES = /* @__PURE__ */ new Set([429, 502, 503, 504]);
var AI_MAX_TRANSIENT_RETRIES = 2;
var JSON_FORMAT_REPAIR_INSTRUCTION = `Your previous response could not be parsed as JSON.
Return the answer again as one valid JSON object only.
Do not use markdown fences, comments, explanations, or trailing commas.`;
var providerDefaults = {
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    fallbackModel: "gemini-2.5-flash"
  },
  deepseek: {
    baseUrl: "https://api.deepseek.com",
    fallbackModel: "deepseek-chat"
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    fallbackModel: "gpt-4.1-mini"
  },
  claude: {
    baseUrl: "https://api.anthropic.com/v1",
    fallbackModel: "claude-sonnet-4-5"
  },
  qwen: {
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    fallbackModel: "qwen-plus"
  },
  mimo: {
    baseUrl: "https://api.xiaomimimo.com/v1",
    fallbackModel: "mimo-v2-flash"
  }
};
async function fetchProviderModels(provider, apiKey, baseUrl) {
  const base = normalizeBaseUrl(baseUrl);
  if (provider === "gemini") return fetchGeminiModels(apiKey, base);
  if (provider === "claude") return fetchClaudeModels(apiKey, base);
  return fetchOpenAiCompatibleModels(provider, apiKey, base);
}
function safeUrlHost(url) {
  try {
    return new URL(url).host || url;
  } catch {
    return url.split("?")[0];
  }
}
function extractErrorCause(error) {
  let current = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const obj = current;
    if (Array.isArray(obj.errors) && obj.errors.length > 0) {
      current = obj.errors[0];
      continue;
    }
    if (obj.cause) {
      current = obj.cause;
      continue;
    }
    return {
      code: typeof obj.code === "string" ? obj.code : void 0,
      message: typeof obj.message === "string" ? obj.message : void 0
    };
  }
  return {};
}
function formatAiNetworkError(url, error) {
  const host = safeUrlHost(url);
  const root = extractErrorCause(error);
  const code = root.code || "";
  const detail = root.message || (error instanceof Error ? error.message : String(error));
  let message;
  if (code === "ECONNREFUSED") {
    message = `AI \u63A5\u53E3\u62D2\u7EDD\u8BBF\u95EE\uFF1A${host}\uFF08ECONNREFUSED\uFF0C\u8BF7\u786E\u8BA4\u63A5\u53E3\u670D\u52A1\u5DF2\u542F\u52A8\uFF09`;
  } else if (code === "ENOTFOUND") {
    message = `\u627E\u4E0D\u5230 AI \u63A5\u53E3\u57DF\u540D\uFF1A${host}\uFF08ENOTFOUND\uFF09`;
  } else if (code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") {
    message = `AI \u63A5\u53E3\u8BF7\u6C42\u8D85\u65F6\uFF1A${host}\uFF08${code}\uFF09`;
  } else if (code === "ECONNRESET" || code === "UND_ERR_SOCKET" || code === "EPIPE") {
    message = `AI \u63A5\u53E3\u7F51\u7EDC\u4E2D\u65AD\uFF1A${host}\uFF08${code}\uFF09`;
  } else if (code) {
    message = `AI \u63A5\u53E3\u7F51\u7EDC\u5F02\u5E38\uFF1A${host}\uFF08${code}: ${detail}\uFF09`;
  } else {
    message = `AI \u63A5\u53E3\u7F51\u7EDC\u5F02\u5E38\uFF1A${host}\uFF08${detail}\uFF09`;
  }
  return new Error(message, { cause: error });
}
async function fetchModelEndpoint(url, init) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(MODEL_FETCH_TIMEOUT_MS) });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error(`\u83B7\u53D6\u6A21\u578B\u5217\u8868\u8D85\u65F6\uFF08${MODEL_FETCH_TIMEOUT_MS / 1e3}s\uFF0C${safeUrlHost(url)}\uFF09`);
    }
    throw formatAiNetworkError(url, error);
  }
}
async function fetchOpenAiCompatibleModels(provider, apiKey, baseUrl) {
  const endpoint = baseUrl || providerDefaults[provider].baseUrl;
  const response = await fetchModelEndpoint(`${endpoint.replace(/\/$/, "")}/models`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    }
  });
  if (!response.ok) throw new Error(`Model fetch failed: ${response.status}`);
  const data = await response.json();
  const models = (data.data || []).map((item) => item.id).filter(isNonEmptyString);
  return models.length ? models : [providerDefaults[provider].fallbackModel];
}
async function fetchGeminiModels(apiKey, baseUrl) {
  const endpoint = baseUrl || providerDefaults.gemini.baseUrl;
  const response = await fetchModelEndpoint(`${endpoint}/models?key=${encodeURIComponent(apiKey)}`);
  if (!response.ok) throw new Error(`Model fetch failed: ${response.status}`);
  const data = await response.json();
  const models = (data.models || []).filter((item) => item.supportedGenerationMethods?.includes("generateContent")).map((item) => item.name?.replace(/^models\//, "")).filter(isNonEmptyString);
  return models.length ? models : [providerDefaults.gemini.fallbackModel];
}
async function fetchClaudeModels(apiKey, baseUrl) {
  const endpoint = baseUrl || providerDefaults.claude.baseUrl;
  const response = await fetchModelEndpoint(`${endpoint}/models`, {
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    }
  });
  if (!response.ok) throw new Error(`Model fetch failed: ${response.status}`);
  const data = await response.json();
  const models = (data.data || []).map((item) => item.id).filter(isNonEmptyString);
  return models.length ? models : [providerDefaults.claude.fallbackModel];
}
async function chatJson(config, messages, temperature) {
  const request = (requestMessages, requestTemperature) => config.provider === "gemini" ? geminiChat(config, requestMessages, requestTemperature) : config.provider === "claude" ? claudeChat(config, requestMessages, requestTemperature) : openAiCompatibleChat(config, requestMessages, requestTemperature);
  const text = await request(messages, temperature);
  const parsed = parseJsonObject(text);
  if (parsed) return parsed;
  console.warn("AI JSON response required format repair", {
    provider: config.provider,
    model: config.model || providerDefaults[config.provider].fallbackModel,
    response: summarizeInvalidJson(text)
  });
  const repairedText = await request([
    ...messages,
    { role: "user", content: JSON_FORMAT_REPAIR_INSTRUCTION }
  ], 0);
  const repaired = parseJsonObject(repairedText);
  if (repaired) return repaired;
  console.error("AI JSON format repair failed", {
    provider: config.provider,
    model: config.model || providerDefaults[config.provider].fallbackModel,
    response: summarizeInvalidJson(repairedText)
  });
  throw new Error(`AI response was not valid JSON (${config.provider}/${config.model || providerDefaults[config.provider].fallbackModel})`);
}
function sleepWithSignal(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function retryDelayMs(response, attempt) {
  const header = response.headers?.get?.("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1e3, 1e4);
    const dateMs = Date.parse(header);
    if (!Number.isNaN(dateMs)) {
      const delta = dateMs - Date.now();
      if (delta > 0) return Math.min(delta, 1e4);
    }
  }
  return Math.min(800 * 2 ** attempt, 6e3);
}
async function formatAiHttpError(response) {
  let detail = "";
  try {
    const text = typeof response.text === "function" ? await response.text() : "";
    const compact = normalizeText(text).slice(0, 240);
    if (compact && compact !== "{}") detail = compact;
  } catch {
  }
  return new Error(detail ? `AI request failed: ${response.status} (${detail})` : `AI request failed: ${response.status}`);
}
async function fetchAi(url, init, signal) {
  for (let attempt = 0; attempt <= AI_MAX_TRANSIENT_RETRIES; attempt += 1) {
    signal?.throwIfAborted();
    let response;
    try {
      response = await fetch(url, {
        ...init,
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS)
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new Error(`AI request timed out after ${AI_REQUEST_TIMEOUT_MS / 1e3}s`);
      }
      throw formatAiNetworkError(url, error);
    }
    if (response.ok) return response;
    if (AI_RETRYABLE_STATUSES.has(response.status) && attempt < AI_MAX_TRANSIENT_RETRIES) {
      await sleepWithSignal(retryDelayMs(response, attempt), signal);
      continue;
    }
    throw await formatAiHttpError(response);
  }
  throw new Error("AI request failed");
}
async function openAiCompatibleChat(config, messages, temperature) {
  const custom = normalizeBaseUrl(config.baseUrl);
  const baseUrl = custom || providerDefaults[config.provider].baseUrl;
  const body = {
    model: config.model || providerDefaults[config.provider].fallbackModel,
    messages,
    temperature,
    response_format: { type: "json_object" }
  };
  if (config.provider === "deepseek") body.thinking = { type: "disabled" };
  const response = await fetchAi(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  }, config.signal);
  const data = await response.json();
  return data.choices?.[0]?.message?.content || "{}";
}
async function geminiChat(config, messages, temperature) {
  const system = messages.find((message) => message.role === "system")?.content || "";
  const user = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n\n");
  const model = config.model || providerDefaults.gemini.fallbackModel;
  const endpoint = normalizeBaseUrl(config.baseUrl) || providerDefaults.gemini.baseUrl;
  const response = await fetchAi(`${endpoint}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        temperature,
        responseMimeType: "application/json"
      }
    })
  }, config.signal);
  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "{}";
}
async function claudeChat(config, messages, temperature) {
  const system = messages.find((message) => message.role === "system")?.content || "";
  const userContent = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n\n");
  const endpoint = normalizeBaseUrl(config.baseUrl) || providerDefaults.claude.baseUrl;
  const response = await fetchAi(`${endpoint}/messages`, {
    method: "POST",
    headers: {
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: config.model || providerDefaults.claude.fallbackModel,
      max_tokens: 8192,
      temperature,
      // The system prompt is identical for every batch of a target language. Claude only caches
      // on request; the OpenAI-compatible providers and Gemini cache such a stable prefix automatically.
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: userContent }]
    })
  }, config.signal);
  const data = await response.json();
  return data.content?.map((part) => part.text || "").join("") || "{}";
}
function parseJsonObject(text) {
  const trimmed = text.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "");
  const direct = tryParse(trimmed);
  if (direct) return direct;
  for (const candidate of jsonObjectCandidates(trimmed)) {
    const extracted = tryParse(candidate) || tryParse(removeTrailingCommas(candidate));
    if (extracted) return extracted;
  }
  return null;
}
function jsonObjectCandidates(text) {
  const candidates = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      if (depth === 0) start = index;
      depth += 1;
    } else if (char === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) candidates.push(text.slice(start, index + 1));
    }
  }
  return candidates;
}
function removeTrailingCommas(text) {
  return text.replace(/,\s*([}\]])/g, "$1");
}
function summarizeInvalidJson(text) {
  const trimmed = text.trim();
  return {
    length: text.length,
    hash: cryptoShim_default.createHash("sha256").update(text).digest("hex").slice(0, 12),
    startsWithFence: /^```/.test(trimmed),
    firstCharacter: trimmed[0] || "",
    lastCharacter: trimmed.at(-1) || ""
  };
}
function tryParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
function sourceTokens(text) {
  return normalizeText(text).toLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{N}]+/gu) || [];
}
function tokenOverlapScore(expectedText, actualText) {
  const expected = sourceTokens(expectedText);
  if (!expected.length) return 0;
  const actualCounts = /* @__PURE__ */ new Map();
  for (const token of sourceTokens(actualText)) {
    actualCounts.set(token, (actualCounts.get(token) || 0) + 1);
  }
  let matches = 0;
  for (const token of expected) {
    const count = actualCounts.get(token) || 0;
    if (count > 0) {
      matches += 1;
      actualCounts.set(token, count - 1);
    }
  }
  return matches / expected.length;
}
function joinSourceText2(cues) {
  return normalizeText(cues.map((cue) => cue.text).join(" "));
}
function realignSourceCues(input) {
  const sourceText = normalizeText(input.sourceText);
  if (!sourceText) return input.sourceCues;
  const claimedScore = tokenOverlapScore(sourceText, joinSourceText2(input.sourceCues));
  if (claimedScore >= 1 - MIN_SOURCE_REALIGN_IMPROVEMENT) return input.sourceCues;
  let bestScore = claimedScore;
  let bestCues = input.sourceCues;
  for (let start = 0; start < input.rawCues.length; start += 1) {
    for (let end = start; end < Math.min(input.rawCues.length, start + MAX_SOURCE_REALIGN_SPAN); end += 1) {
      const candidate = input.rawCues.slice(start, end + 1);
      const score = tokenOverlapScore(sourceText, joinSourceText2(candidate));
      if (score > bestScore) {
        bestScore = score;
        bestCues = candidate;
      }
    }
  }
  if (bestCues !== input.sourceCues && bestScore >= MIN_SOURCE_REALIGN_SCORE && bestScore - claimedScore >= MIN_SOURCE_REALIGN_IMPROVEMENT) {
    return bestCues;
  }
  return input.sourceCues;
}
function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}
function boundedText(value, maxLength = MAX_CONTEXT_TEXT_LENGTH) {
  if (typeof value !== "string") return "";
  const text = normalizeText(value);
  return text.length > maxLength ? `${text.slice(0, maxLength).trim()}...` : text;
}
function guidanceBullets(items) {
  return items.map((item) => `- ${item}`).join("\n");
}
function strategyPromptSection(strategy) {
  return `
Strategy:
- Strategy ID: ${strategy.id}
- Strategy version: ${strategy.version}
- Strategy name: ${strategy.displayName}
${strategy.fallbackNotes ? `- Notes: ${strategy.fallbackNotes}` : ""}
`.trim();
}
function systemPrompt(targetLanguage, strategy) {
  return `
You are a senior subtitle translator and timing editor.

Use the video title, channel, description, translation brief, previous context, and next context to understand topic, names, tone, and terminology.
Translate only raw_cues into natural, complete ${targetLanguage} subtitles.

${strategyPromptSection(strategy)}

Rules:
- Output strict JSON only.
- Output exactly one cue for each raw_cue in the current raw_cues array.
- Keep the same order as raw_cues.
- Each output cue must use exactly one source index: the matching raw_cue index.
- Do not merge, skip, duplicate, or reorder source indexes.
- Do not output start/end times.
- Translate only the text of the matching raw_cue.
- Do not move words, meaning, examples, conclusions, or context from neighboring raw_cues into the current output cue.
- If a raw_cue is only a sentence fragment, translate only that fragment; do not complete it with later raw_cues.
- The source field must copy the matching raw_cue text exactly.
- Prefer natural spoken wording over literal translation.
- Write subtitles in conversational language that viewers can understand instantly while watching.
- Prefer short, direct clauses. Avoid formal, bookish, corporate, or translated-sounding wording unless the speaker is intentionally formal.
- Keep names, terms, numbers, examples, caveats, contrasts, and speaker intent accurate.
- Follow the translation brief for terminology and style when it matches the raw subtitle text.
- Treat the raw_cue text as the source of truth. Do not add information from the brief or neighboring context that is not present in the current raw_cue.
- Do not summarize, compress, or drop meaning-bearing details for readability.
${isChineseTarget(targetLanguage) ? "- Reorder clauses freely within the current raw_cue when natural Chinese requires it. First compose the full idiomatic Chinese sentence, then choose display segments. Source clause order and source timing within this cue must not dictate Chinese clause order. Preserve every meaning-bearing detail and never borrow content from other cues." : "- You may lightly reorder words within the current raw_cue so the subtitle sounds natural in the target language, but keep every meaning-bearing detail."}
- Remove only clear ASR disfluencies like "um" or immediate accidental repetitions that carry no meaning.
- Preserve the full translation; never shorten content to meet a length target.
- Restore natural punctuation after correcting the ASR transcript, even when raw_cues contains no punctuation.
- If a source cue is unfinished, preserve its unfinished meaning without borrowing later content.

${isChineseTarget(targetLanguage) ? `Chinese display segmentation:
- For every cue, also return segments: an array of Chinese display fragments, in reading order.
- translation is the full translation. Concatenating segments must reproduce it exactly, apart from whitespace. Do not add, omit, or repeat content.
- Choose boundaries by complete spoken thoughts and grammatical phrases, NOT by equal character counts. Aim for about 20 Chinese characters; allow longer phrases when needed for meaning and names.
- Keep \u65B0\u4E00\u671F, \u66F4\u5E7F\u7684\u9886\u57DF, \u4E00\u4E2A\u6280\u672F\u652F\u6301, and other complete words, modifiers and noun phrases intact. These are examples, not a restricted glossary.
- Keep a person's introductory description with their name where practical. Never leave \u7684, \u4E00\u4E2A, \u8FD9\u6BB5, or an incomplete modifier as an isolated fragment.
- Keep multiword English names intact. Keep directly attached Chinese nouns with them when natural. Do not end a fragment with a stranded conjunction or preposition.
- Separate independent short sentences. Do not force every comma into a new fragment; avoid tiny fragments and avoid combining several independent thoughts into one long fragment.
- Return one outer cue per source index, with several segments inside it when needed. Never return timestamps. The backend estimates times within the original cue.
` : ""}

Language-specific translation guidance:
${guidanceBullets(strategy.translationGuidance)}

Return:
${isChineseTarget(targetLanguage) ? '{"cues":[{"source_indexes":[1],"source":"source text","translation":"\u5148\u6253\u5F00\u6587\u4EF6\uFF0C\u7136\u540E\u4FDD\u5B58\u3002","segments":["\u5148\u6253\u5F00\u6587\u4EF6\uFF0C","\u7136\u540E\u4FDD\u5B58\u3002"]}]}' : '{"cues":[{"source_indexes":[1],"source":"source text","translation":"translated subtitle"}]}'}
`.trim();
}
function isJapaneseTarget2(targetLanguage) {
  return targetLanguage.trim().toLowerCase().replace(/_/g, "-").split("-")[0] === "ja";
}
function compactVideoContext(context) {
  const description = boundedText(
    context.description.replace(/https?:\/\/\S+/gi, " "),
    MAX_VIDEO_DESCRIPTION_CHARS
  );
  return {
    title: boundedText(context.title, 200),
    channel: boundedText(context.channel, 120),
    description
  };
}
function compactPromptCues(cues) {
  return cues.map(({ index, text }) => ({ index, text }));
}
async function translateChunk(input) {
  const strategy = getTranslationStrategy(input.targetLanguage);
  const modelInput = {
    videoContext: compactVideoContext(input.videoContext),
    ...input.translationContext ? { translationBrief: input.translationContext } : {},
    ...input.previousContext.length ? { previousContext: input.previousContext.map((cue) => cue.text) } : {},
    rawCues: compactPromptCues(input.rawCues),
    ...input.nextContext.length ? { nextContext: input.nextContext.map((cue) => cue.text) } : {},
    targetLanguage: input.targetLanguage
  };
  const byIndex = new Map(input.rawCues.map((cue) => [cue.index, cue]));
  const expectedIndexes = input.rawCues.map((cue) => cue.index);
  const translatedByIndex = /* @__PURE__ */ new Map();
  async function requestCues(rawCues, repair = false, enforceNumericCoverage = true) {
    const requestedIndexes = new Set(rawCues.map((cue) => cue.index));
    const requestInput = { ...modelInput, rawCues: compactPromptCues(rawCues) };
    const repairInstruction = repair ? `This is a small repair request. Return exactly ${rawCues.length} cues, one for each raw cue, in this exact index order: ${rawCues.map((cue) => cue.index).join(", ")}. Do not merge fragments or complete a fragment using neighboring context. Preserve every explicit number contained in each matching raw cue.` : "";
    const data = await chatJson(input.aiConfig, [
      { role: "system", content: systemPrompt(input.targetLanguage, strategy) },
      { role: "user", content: JSON.stringify(requestInput) },
      ...repairInstruction ? [{ role: "user", content: repairInstruction }] : []
    ], 0.2);
    const cues = Array.isArray(data.cues) ? data.cues : [];
    const output = /* @__PURE__ */ new Map();
    for (const item of cues) {
      if (!item || typeof item !== "object") continue;
      const sourceIndexes = Array.isArray(item.source_indexes) ? item.source_indexes.map(Number).filter(Number.isFinite) : [];
      const sourceText = String(item.source || "");
      let sourceCues = sourceIndexes.map((index) => byIndex.get(index)).filter(Boolean);
      sourceCues = realignSourceCues({ sourceText, sourceCues, rawCues: input.rawCues });
      const translation = normalizeText(String(item.translation || ""));
      if (sourceCues.length !== 1 || !requestedIndexes.has(sourceCues[0].index) || !translation) continue;
      if (enforceNumericCoverage && isJapaneseTarget2(input.targetLanguage) && !hasJapaneseNumericCoverage(sourceCues[0].text, translation)) continue;
      output.set(sourceCues[0].index, {
        start: Math.min(...sourceCues.map((cue) => cue.start)),
        end: Math.max(...sourceCues.map((cue) => cue.end)),
        text: translation,
        ...isChineseTarget(input.targetLanguage) ? {
          semanticSegments: validatedSemanticSegments(item.segments, translation)
        } : {},
        sourceIndexes: sourceCues.map((cue) => cue.index)
      });
    }
    return output;
  }
  for (const [index, cue] of await requestCues(input.rawCues)) {
    translatedByIndex.set(index, cue);
  }
  const missingIndexes = expectedIndexes.filter((index) => !translatedByIndex.has(index));
  if (missingIndexes.length) {
    const positionsToRepair = /* @__PURE__ */ new Set();
    for (const missingIndex of missingIndexes) {
      const position = input.rawCues.findIndex((cue) => cue.index === missingIndex);
      for (let offset = -1; offset <= 1; offset += 1) {
        if (position + offset >= 0 && position + offset < input.rawCues.length) {
          positionsToRepair.add(position + offset);
        }
      }
    }
    const repairCues = [...positionsToRepair].sort((a, b) => a - b).map((position) => input.rawCues[position]);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const repaired = await requestCues(repairCues, true, attempt === 0);
      if (repaired.size !== repairCues.length) continue;
      for (const [index, cue] of repaired) translatedByIndex.set(index, cue);
      break;
    }
  }
  const stillMissing = expectedIndexes.filter((index) => !translatedByIndex.has(index));
  if (stillMissing.length) {
    console.error("AI subtitle source coverage repair failed", {
      expectedIndexes,
      missingIndexes: stillMissing
    });
    throw new Error("AI subtitle source coverage repair failed");
  }
  return expectedIndexes.map((index) => translatedByIndex.get(index));
}

// src/core/aiDeadline.ts
var AiDeadlineExceeded = class extends Error {
  constructor(stage, timeoutMs) {
    super(`${stage}\u7B49\u5F85\u8D85\u65F6\uFF0C\u5DF2\u505C\u6B62\u672C\u6B21 AI \u8BF7\u6C42`);
    this.stage = stage;
    this.timeoutMs = timeoutMs;
    this.name = "AiDeadlineExceeded";
  }
  stage;
  timeoutMs;
};
async function withAiDeadline(stage, timeoutMs, operation) {
  const controller = new AbortController();
  const failure = new AiDeadlineExceeded(stage, timeoutMs);
  const timer = setTimeout(() => controller.abort(failure), Math.max(1, timeoutMs));
  try {
    const result = await operation(controller.signal);
    controller.signal.throwIfAborted();
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw failure;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// src/store.ts
function resolveApiProvider(provider, customProtocol) {
  if (provider === "custom") return customProtocol || "openai";
  return provider;
}
var DEFAULT_AI_CONFIG = {
  provider: "deepseek",
  apiKey: "",
  model: "deepseek-chat",
  baseUrl: ""
};
var DB_NAME = "vidlingo_subtitles_v1";
var DB_VERSION = 1;
var SUBTITLES_STORE = "subtitles";
var JOBS_STORE = "jobs";
var ACTIVE_STATUSES = /* @__PURE__ */ new Set(["queued", "cleaning", "translating", "finalizing"]);
var RESUMABLE_STATUSES = /* @__PURE__ */ new Set(["cancelled", "failed"]);
function hasSavedChunks(job) {
  return Object.values(job.chunks || {}).some((cues) => Array.isArray(cues) && cues.length > 0);
}
function subtitleId(videoId, sourceLang, captionType, targetLang, styleId, cueHash) {
  return `${videoId}:${sourceLang}:${captionType}:${targetLang}:${styleId}:${cueHash}`;
}
function createMemoryStore() {
  const subtitles = /* @__PURE__ */ new Map();
  const jobs = /* @__PURE__ */ new Map();
  return {
    async saveSubtitle(record) {
      subtitles.set(record.id, structuredClone(record));
    },
    async getSubtitleById(id) {
      const found = subtitles.get(id);
      return found ? structuredClone(found) : null;
    },
    async getLatestSubtitleForVideo(videoId, targetLang) {
      const matches = [...subtitles.values()].filter((item) => item.videoId === videoId && item.targetLang === targetLang).sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ? structuredClone(matches[0]) : null;
    },
    async listSubtitles(limit = 100) {
      return [...subtitles.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit).map((item) => structuredClone(item));
    },
    async deleteSubtitle(id) {
      subtitles.delete(id);
    },
    async deleteSubtitlesForVideo(videoId, targetLang) {
      for (const [id, item] of subtitles.entries()) {
        if (item.videoId === videoId && item.targetLang === targetLang) {
          subtitles.delete(id);
        }
      }
    },
    async clearAllSubtitlesAndFinishedJobs() {
      subtitles.clear();
      for (const [jobId, job] of jobs.entries()) {
        if (!ACTIVE_STATUSES.has(job.status)) {
          jobs.delete(jobId);
        }
      }
    },
    async saveJob(job) {
      jobs.set(job.jobId, structuredClone(job));
    },
    async getJob(jobId) {
      const found = jobs.get(jobId);
      return found ? structuredClone(found) : null;
    },
    async listJobs(limit = 50) {
      return [...jobs.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit).map((job) => structuredClone(job));
    },
    async deleteJob(jobId) {
      jobs.delete(jobId);
    },
    async findActiveJob(videoId, targetLang, cueHash) {
      const matches = [...jobs.values()].filter(
        (job) => job.videoId === videoId && job.targetLang === targetLang && job.cueHash === cueHash && ACTIVE_STATUSES.has(job.status)
      ).sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ? structuredClone(matches[0]) : null;
    },
    async findResumableJob(videoId, targetLang, cueHash) {
      const matches = [...jobs.values()].filter(
        (job) => job.videoId === videoId && job.targetLang === targetLang && job.cueHash === cueHash && RESUMABLE_STATUSES.has(job.status) && hasSavedChunks(job)
      ).sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ? structuredClone(matches[0]) : null;
    },
    async listIncompleteJobs() {
      return [...jobs.values()].filter((job) => ACTIVE_STATUSES.has(job.status)).map((job) => structuredClone(job));
    }
  };
}
function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}
function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}
function createIndexedDbStore() {
  let dbPromise = null;
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SUBTITLES_STORE)) {
          const store = db.createObjectStore(SUBTITLES_STORE, { keyPath: "id" });
          store.createIndex("by_video_target", ["videoId", "targetLang"], { unique: false });
          store.createIndex("by_updated", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains(JOBS_STORE)) {
          const store = db.createObjectStore(JOBS_STORE, { keyPath: "jobId" });
          store.createIndex("by_video", "videoId", { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error("Failed to open IndexedDB"));
      };
    });
    return dbPromise;
  }
  return {
    async saveSubtitle(record) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readwrite");
      tx.objectStore(SUBTITLES_STORE).put(record);
      await transactionDone(tx);
    },
    async getSubtitleById(id) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readonly");
      const result = await requestToPromise(tx.objectStore(SUBTITLES_STORE).get(id));
      return result ?? null;
    },
    async getLatestSubtitleForVideo(videoId, targetLang) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readonly");
      const index = tx.objectStore(SUBTITLES_STORE).index("by_video_target");
      const items = await requestToPromise(index.getAll([videoId, targetLang]));
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      return items[0] ?? null;
    },
    async listSubtitles(limit = 100) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readonly");
      const index = tx.objectStore(SUBTITLES_STORE).index("by_updated");
      const items = [];
      await new Promise((resolve, reject) => {
        const cursorReq = index.openCursor(null, "prev");
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor || items.length >= limit) {
            resolve();
            return;
          }
          items.push(cursor.value);
          cursor.continue();
        };
        cursorReq.onerror = () => reject(cursorReq.error || new Error("Cursor failed"));
      });
      return items;
    },
    async deleteSubtitle(id) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readwrite");
      tx.objectStore(SUBTITLES_STORE).delete(id);
      await transactionDone(tx);
    },
    async deleteSubtitlesForVideo(videoId, targetLang) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readwrite");
      const store = tx.objectStore(SUBTITLES_STORE);
      const index = store.index("by_video_target");
      const items = await requestToPromise(index.getAll([videoId, targetLang]));
      for (const item of items) {
        store.delete(item.id);
      }
      await transactionDone(tx);
    },
    async clearAllSubtitlesAndFinishedJobs() {
      const db = await openDb();
      const tx = db.transaction([SUBTITLES_STORE, JOBS_STORE], "readwrite");
      tx.objectStore(SUBTITLES_STORE).clear();
      const jobStore = tx.objectStore(JOBS_STORE);
      const jobs = await requestToPromise(jobStore.getAll());
      for (const job of jobs) {
        if (!ACTIVE_STATUSES.has(job.status)) {
          jobStore.delete(job.jobId);
        }
      }
      await transactionDone(tx);
    },
    async saveJob(job) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readwrite");
      tx.objectStore(JOBS_STORE).put(job);
      await transactionDone(tx);
    },
    async getJob(jobId) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const result = await requestToPromise(tx.objectStore(JOBS_STORE).get(jobId));
      return result ?? null;
    },
    async listJobs(limit = 50) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const items = await requestToPromise(tx.objectStore(JOBS_STORE).getAll());
      return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
    },
    async deleteJob(jobId) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readwrite");
      tx.objectStore(JOBS_STORE).delete(jobId);
      await transactionDone(tx);
    },
    async findActiveJob(videoId, targetLang, cueHash) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const index = tx.objectStore(JOBS_STORE).index("by_video");
      const items = await requestToPromise(index.getAll(videoId));
      const matches = items.filter(
        (job) => job.targetLang === targetLang && job.cueHash === cueHash && ACTIVE_STATUSES.has(job.status)
      ).sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ?? null;
    },
    async findResumableJob(videoId, targetLang, cueHash) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const index = tx.objectStore(JOBS_STORE).index("by_video");
      const items = await requestToPromise(index.getAll(videoId));
      const matches = items.filter(
        (job) => job.targetLang === targetLang && job.cueHash === cueHash && RESUMABLE_STATUSES.has(job.status) && hasSavedChunks(job)
      ).sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ?? null;
    },
    async listIncompleteJobs() {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const items = await requestToPromise(tx.objectStore(JOBS_STORE).getAll());
      return items.filter((job) => ACTIVE_STATUSES.has(job.status));
    }
  };
}
var defaultStore = null;
function getDefaultStore() {
  if (!defaultStore) {
    defaultStore = typeof indexedDB !== "undefined" ? createIndexedDbStore() : createMemoryStore();
  }
  return defaultStore;
}
async function loadAiConfig(storage = chrome.storage.local) {
  const { aiConfig = {} } = await storage.get(["aiConfig"]);
  const provider = aiConfig.provider || DEFAULT_AI_CONFIG.provider;
  return {
    provider,
    customProtocol: aiConfig.customProtocol || "openai",
    apiKey: String(aiConfig.apiKey || "").trim(),
    model: String(aiConfig.model || (provider === "custom" ? "" : DEFAULT_AI_CONFIG.model)).trim(),
    baseUrl: String(aiConfig.baseUrl || "").trim()
  };
}

// src/i18n.ts
function t(key, fallback, substitutions) {
  const msg = typeof chrome !== "undefined" ? chrome.i18n?.getMessage?.(key, substitutions) : "";
  return msg || fallback;
}

// src/jobEngine.ts
var FIRST_REQUEST_CUES = 3;
var REQUEST_CUES = 12;
var MIN_SPLIT_CUES = 6;
var REQUEST_CHARACTERS = 1400;
var CONTEXT_CUES = 8;
var AI_REQUEST_CONCURRENCY = 3;
var AI_BUDGET_MS = 12e4;
var JobCancelled = class extends Error {
  constructor() {
    super(t("errJobCancelled", "\u4EFB\u52A1\u5DF2\u505C\u6B62"));
    this.name = "JobCancelled";
  }
};
var operations = /* @__PURE__ */ new Map();
var runningJobs = /* @__PURE__ */ new Set();
var playbackPositions = /* @__PURE__ */ new Map();
var foregroundJobId = null;
function setForegroundJob(jobId) {
  foregroundJobId = jobId ? String(jobId) : null;
}
var GlobalAiPool = class {
  constructor(maxConcurrency) {
    this.maxConcurrency = maxConcurrency;
  }
  maxConcurrency;
  inFlight = 0;
  seqCounter = 0;
  waiters = [];
  acquire(jobId, firstUnit, signal) {
    if (signal.aborted) {
      return Promise.reject(signal.reason);
    }
    if (this.inFlight < this.maxConcurrency) {
      this.inFlight++;
      return Promise.resolve(this.makeRelease());
    }
    return new Promise((resolve, reject) => {
      const waiter = {
        jobId,
        firstUnit,
        seq: ++this.seqCounter,
        signal,
        resolve,
        reject,
        onAbort: () => {
          const idx = this.waiters.indexOf(waiter);
          if (idx !== -1) this.waiters.splice(idx, 1);
          reject(signal.reason);
        }
      };
      this.waiters.push(waiter);
      signal.addEventListener("abort", waiter.onAbort, { once: true });
    });
  }
  makeRelease() {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.inFlight = Math.max(0, this.inFlight - 1);
      this.drain();
    };
  }
  compareWaiters(a, b) {
    const aFg = a.jobId === foregroundJobId ? 0 : 1;
    const bFg = b.jobId === foregroundJobId ? 0 : 1;
    if (aFg !== bFg) return aFg - bFg;
    const aFirst = a.firstUnit ? 0 : 1;
    const bFirst = b.firstUnit ? 0 : 1;
    if (aFirst !== bFirst) return aFirst - bFirst;
    return a.seq - b.seq;
  }
  drain() {
    while (this.inFlight < this.maxConcurrency && this.waiters.length > 0) {
      let bestIndex = 0;
      for (let i = 1; i < this.waiters.length; i++) {
        if (this.compareWaiters(this.waiters[i], this.waiters[bestIndex]) < 0) {
          bestIndex = i;
        }
      }
      const [waiter] = this.waiters.splice(bestIndex, 1);
      waiter.signal.removeEventListener("abort", waiter.onAbort);
      if (waiter.signal.aborted) {
        waiter.reject(waiter.signal.reason);
        continue;
      }
      this.inFlight++;
      waiter.resolve(this.makeRelease());
    }
  }
};
var globalAiPool = new GlobalAiPool(AI_REQUEST_CONCURRENCY);
function normalizePlaybackPosition(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}
function updateJobPlaybackPosition(jobId, position) {
  if (!runningJobs.has(jobId)) return false;
  playbackPositions.set(jobId, normalizePlaybackPosition(position));
  return true;
}
function compareUnitsByStart(a, b) {
  const aStart = a.cues[0]?.start ?? 0;
  const bStart = b.cues[0]?.start ?? 0;
  if (aStart !== bStart) return aStart - bStart;
  return (a.cues[0]?.index ?? 0) - (b.cues[0]?.index ?? 0);
}
function pickNextUnitIndex(units, position) {
  if (!units.length) return -1;
  let bestForwardIndex = -1;
  let bestFallbackIndex = 0;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (compareUnitsByStart(unit, units[bestFallbackIndex]) < 0) {
      bestFallbackIndex = i;
    }
    const unitEnd = unit.cues[unit.cues.length - 1]?.end ?? 0;
    if (unitEnd >= position) {
      if (bestForwardIndex === -1 || compareUnitsByStart(unit, units[bestForwardIndex]) < 0) {
        bestForwardIndex = i;
      }
    }
  }
  return bestForwardIndex !== -1 ? bestForwardIndex : bestFallbackIndex;
}
function abortJobOperations(jobId) {
  for (const controller of operations.get(jobId) || []) {
    controller.abort(new JobCancelled());
  }
}
function isJobRunning(jobId) {
  return runningJobs.has(jobId);
}
function hashRawCues(rawCues) {
  const stableCues = rawCues.map((cue) => ({
    start: Number(Number(cue.start).toFixed(3)),
    end: Number(Number(cue.end).toFixed(3)),
    text: String(cue.text || "").trim()
  }));
  return createHash("sha256").update(JSON.stringify(stableCues)).digest("hex");
}
function requestUnits(chunkIndex, cues) {
  const units = [];
  let current = [];
  let characters = 0;
  for (const cue of cues) {
    if (current.length >= REQUEST_CUES || current.length && characters + cue.text.length > REQUEST_CHARACTERS) {
      units.push({ chunkIndex, cues: current });
      current = [];
      characters = 0;
    }
    current.push(cue);
    characters += cue.text.length;
  }
  if (current.length) units.push({ chunkIndex, cues: current });
  return units;
}
function sourceTextForCue(cue, cleanCueByIndex) {
  const parts = [];
  for (const index of cue.sourceIndexes || []) {
    const sourceCue = cleanCueByIndex.get(index);
    if (sourceCue) parts.push(sourceCue.text);
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
function attachSourceText(cues, cleanCueByIndex) {
  return cues.map((cue) => ({
    ...cue,
    sourceText: cue.sourceText || sourceTextForCue(cue, cleanCueByIndex)
  }));
}
async function withJobOperation(jobId, store, operation) {
  const controller = new AbortController();
  const group = operations.get(jobId) || /* @__PURE__ */ new Set();
  group.add(controller);
  operations.set(jobId, group);
  try {
    const job = await store.getJob(jobId);
    if (job?.status === "cancelled") throw new JobCancelled();
    controller.signal.throwIfAborted();
    return await operation(controller.signal);
  } finally {
    group.delete(controller);
    if (!group.size) operations.delete(jobId);
  }
}
function getJobPartialCues(job) {
  const cues = [];
  const indexes = Object.keys(job.chunks || {}).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  for (const index of indexes) {
    cues.push(...job.chunks[index] || []);
  }
  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return finalizeTranslatedCues(cues, job.targetLang).map(({ start, end, text, sourceText }) => ({
    start,
    end,
    text,
    sourceText
  }));
}
async function runSubtitleJob(jobId, deps) {
  if (runningJobs.has(jobId)) return null;
  runningJobs.add(jobId);
  const store = deps.store || getDefaultStore();
  const translate = deps.translateChunkFn || translateChunk;
  try {
    return await withJobOperation(jobId, store, async (jobSignal) => {
      const job = await store.getJob(jobId);
      if (!job) throw new Error("Job not found");
      if (job.status === "cancelled") throw new JobCancelled();
      if (!playbackPositions.has(jobId)) {
        playbackPositions.set(jobId, normalizePlaybackPosition(job.playbackPosition));
      }
      const aiConfigRecord = await deps.getAiConfig();
      if (!aiConfigRecord.apiKey || !aiConfigRecord.model) {
        throw new Error(t("errConfigureApiKeyAndModel", "\u8BF7\u5148\u5728\u63D2\u4EF6\u8BBE\u7F6E\u4E2D\u914D\u7F6E AI API Key \u548C\u6A21\u578B\u3002"));
      }
      const aiConfig = {
        provider: resolveApiProvider(aiConfigRecord.provider, aiConfigRecord.customProtocol),
        apiKey: aiConfigRecord.apiKey,
        model: aiConfigRecord.model,
        baseUrl: aiConfigRecord.baseUrl || void 0
      };
      job.status = "cleaning";
      job.progress = Math.max(job.progress, 10);
      job.error = null;
      job.updatedAt = Date.now();
      await store.saveJob(job);
      const cleanCues = job.cleanCues?.length ? job.cleanCues : prepareSourceCues(job.rawCues, job.captionType);
      job.cleanCues = cleanCues;
      job.status = "translating";
      job.progress = Math.max(job.progress, 25);
      job.updatedAt = Date.now();
      await store.saveJob(job);
      const chunks = chunkCues(cleanCues);
      const chunkResults = chunks.map((_, index) => [...job.chunks?.[index] || []]);
      const completedSources = /* @__PURE__ */ new Set();
      const units = [];
      let firstUnit;
      const needsFirstResult = !chunkResults.some((cues) => cues.length > 0);
      const pendingByChunk = chunks.map((chunk, chunkIndex) => {
        const covered = coveredSourceIndexes(chunkResults[chunkIndex]);
        for (const sourceIndex of covered) completedSources.add(sourceIndex);
        return chunk.filter((cue) => !covered.has(cue.index));
      });
      if (needsFirstResult) {
        const anchorPosition = playbackPositions.get(jobId) ?? normalizePlaybackPosition(job.playbackPosition);
        let anchorChunkIndex = -1;
        let anchorCueOffset = 0;
        for (let chunkIndex = 0; chunkIndex < pendingByChunk.length; chunkIndex++) {
          const pending = pendingByChunk[chunkIndex];
          const offset = pending.findIndex((cue) => cue.end >= anchorPosition);
          if (offset !== -1) {
            anchorChunkIndex = chunkIndex;
            anchorCueOffset = offset;
            break;
          }
          if (anchorChunkIndex === -1 && pending.length > 0) {
            anchorChunkIndex = chunkIndex;
            anchorCueOffset = 0;
          }
        }
        pendingByChunk.forEach((pending, chunkIndex) => {
          if (chunkIndex === anchorChunkIndex && pending.length) {
            const before = pending.slice(0, anchorCueOffset);
            if (before.length) units.push(...requestUnits(chunkIndex, before));
            firstUnit = {
              chunkIndex,
              cues: pending.slice(anchorCueOffset, anchorCueOffset + FIRST_REQUEST_CUES)
            };
            const after = pending.slice(anchorCueOffset + FIRST_REQUEST_CUES);
            if (after.length) units.push(...requestUnits(chunkIndex, after));
          } else if (pending.length) {
            units.push(...requestUnits(chunkIndex, pending));
          }
        });
      } else {
        pendingByChunk.forEach((pending, chunkIndex) => {
          if (pending.length) units.push(...requestUnits(chunkIndex, pending));
        });
      }
      const positionByIndex = new Map(cleanCues.map((cue, position) => [cue.index, position]));
      const cleanCueByIndex = new Map(cleanCues.map((cue) => [cue.index, cue]));
      const pool = new AbortController();
      const poolSignal = AbortSignal.any([jobSignal, pool.signal]);
      async function runUnit(unit, first) {
        poolSignal.throwIfAborted();
        const firstPosition = positionByIndex.get(unit.cues[0].index);
        const lastPosition = positionByIndex.get(unit.cues[unit.cues.length - 1].index);
        const previousContext = cleanCues.slice(Math.max(0, firstPosition - CONTEXT_CUES), firstPosition);
        const nextContext = cleanCues.slice(lastPosition + 1, lastPosition + 1 + CONTEXT_CUES);
        const result = attachSourceText(
          await withAiDeadline(
            first ? "\u9996\u6279 AI \u5B57\u5E55" : "AI \u5B57\u5E55\u6279\u6B21",
            AI_BUDGET_MS,
            (signal) => translate({
              aiConfig: { ...aiConfig, signal: AbortSignal.any([poolSignal, signal]) },
              videoContext: { title: job.title, channel: job.channel, description: job.description },
              previousContext,
              rawCues: unit.cues,
              nextContext,
              targetLanguage: job.targetLang
            })
          ),
          cleanCueByIndex
        );
        jobSignal.throwIfAborted();
        const chunkResult = chunkResults[unit.chunkIndex];
        chunkResult.push(...result);
        chunkResult.sort((a, b) => a.start - b.start || a.end - b.end);
        for (const sourceIndex of coveredSourceIndexes(result)) {
          completedSources.add(sourceIndex);
        }
        job.chunks[unit.chunkIndex] = [...chunkResult];
        job.progress = 25 + Math.round(completedSources.size / Math.max(1, cleanCues.length) * 55);
        job.updatedAt = Date.now();
        await store.saveJob(job);
      }
      let firstRelease = null;
      if (firstUnit) {
        firstRelease = await globalAiPool.acquire(jobId, true, poolSignal);
        try {
          await runUnit(firstUnit, true);
        } catch (error) {
          firstRelease();
          firstRelease = null;
          throw error;
        }
        if (!units.length || poolSignal.aborted) {
          firstRelease();
          firstRelease = null;
        }
      }
      let failure;
      const workerCount = Math.min(AI_REQUEST_CONCURRENCY, units.length);
      const workerPromises = Array.from({ length: workerCount }, () => {
        let slotPromise = globalAiPool.acquire(jobId, false, poolSignal);
        return (async () => {
          while (slotPromise && !poolSignal.aborted) {
            let release;
            try {
              release = await slotPromise;
            } catch {
              return;
            }
            slotPromise = null;
            if (poolSignal.aborted || !units.length) {
              release();
              return;
            }
            const position = playbackPositions.get(jobId) ?? normalizePlaybackPosition(job.playbackPosition);
            const nextIndex = pickNextUnitIndex(units, position);
            if (nextIndex < 0) {
              release();
              return;
            }
            const [unit] = units.splice(nextIndex, 1);
            let splitRetry = false;
            try {
              await runUnit(unit, false);
            } catch (error) {
              if (error instanceof AiDeadlineExceeded && !jobSignal.aborted && !pool.signal.aborted && unit.cues.length >= MIN_SPLIT_CUES) {
                const midpoint = Math.ceil(unit.cues.length / 2);
                units.unshift(
                  { chunkIndex: unit.chunkIndex, cues: unit.cues.slice(0, midpoint) },
                  { chunkIndex: unit.chunkIndex, cues: unit.cues.slice(midpoint) }
                );
                splitRetry = true;
              } else {
                if (failure === void 0) {
                  failure = error;
                  pool.abort(error);
                }
                release();
                return;
              }
            }
            if ((units.length > 0 || splitRetry) && !poolSignal.aborted) {
              slotPromise = globalAiPool.acquire(jobId, false, poolSignal);
            }
            release();
          }
        })();
      });
      if (firstRelease) {
        firstRelease();
        firstRelease = null;
      }
      await Promise.all(workerPromises);
      if (failure !== void 0) throw failure;
      jobSignal.throwIfAborted();
      job.status = "finalizing";
      job.progress = 95;
      job.updatedAt = Date.now();
      await store.saveJob(job);
      const translated = chunkResults.flat();
      const finalized = finalizeTranslatedCues(translated, job.targetLang);
      jobSignal.throwIfAborted();
      const finalCues = finalized.map(({ start, end, text, sourceText }) => ({
        start,
        end,
        text,
        sourceText
      }));
      const vtt = toVtt(finalCues);
      const latest = await store.getJob(jobId);
      if (jobSignal.aborted || latest?.status === "cancelled") {
        throw new JobCancelled();
      }
      await store.deleteSubtitlesForVideo(job.videoId, job.targetLang);
      await store.saveSubtitle({
        id: subtitleId(job.videoId, job.sourceLang, job.captionType, job.targetLang, job.styleId, job.cueHash),
        videoId: job.videoId,
        title: job.title,
        channel: job.channel,
        url: job.url,
        sourceLang: job.sourceLang,
        targetLang: job.targetLang,
        captionType: job.captionType,
        styleId: job.styleId,
        cueHash: job.cueHash,
        provider: aiConfig.provider,
        model: aiConfig.model,
        cues: finalCues,
        vtt,
        updatedAt: Date.now()
      });
      job.status = "completed";
      job.progress = 100;
      job.error = null;
      job.completedAt = Date.now();
      job.updatedAt = Date.now();
      await store.saveJob(job);
      await deps.onJobResolved?.(job);
      return job;
    });
  } catch (error) {
    const existing = await store.getJob(jobId).catch(() => null);
    if (existing) {
      if (error instanceof JobCancelled || existing.status === "cancelled") {
        existing.status = "cancelled";
        existing.updatedAt = Date.now();
        await store.saveJob(existing).catch(() => {
        });
      } else {
        existing.status = "failed";
        existing.error = error instanceof Error ? error.message : String(error);
        existing.updatedAt = Date.now();
        await store.saveJob(existing).catch(() => {
        });
        await deps.onJobResolved?.(existing);
      }
    }
    return existing;
  } finally {
    runningJobs.delete(jobId);
    playbackPositions.delete(jobId);
    if (foregroundJobId === jobId) foregroundJobId = null;
  }
}
async function ensureJobRunning(jobId, deps) {
  if (runningJobs.has(jobId)) return;
  const store = deps.store || getDefaultStore();
  const job = await store.getJob(jobId);
  if (!job) return;
  if (job.status === "queued" || job.status === "cleaning" || job.status === "translating" || job.status === "finalizing") {
    void runSubtitleJob(jobId, deps);
  }
}

// src/background.ts
var PENDING_JOB_TTL_MS = 24 * 60 * 60 * 1e3;
var JOB_ALARM_NAME = "check-subtitle-jobs";
function createBackgroundController(deps = {}) {
  const store = deps.store || getDefaultStore();
  const storage = deps.storage || chrome.storage.local;
  const fetchModels = deps.fetchModelsFn || fetchProviderModels;
  const ensureAlarm = deps.ensureAlarm || (async () => {
    if (typeof chrome === "undefined" || !chrome.alarms) return;
    const existing = await chrome.alarms.get(JOB_ALARM_NAME);
    if (!existing) chrome.alarms.create(JOB_ALARM_NAME, { periodInMinutes: 1 });
  });
  const notify = deps.notify || (async (id, title, message) => {
    if (typeof chrome === "undefined" || !chrome.notifications) return;
    await chrome.notifications.create(id, {
      type: "basic",
      iconUrl: "icons/icon-128.png",
      title,
      message
    });
  });
  const openOptionsPage = deps.openOptionsPage || (async () => {
    await chrome.runtime.openOptionsPage();
  });
  const jobTabs = /* @__PURE__ */ new Map();
  function trackJobTab(jobId, tabId) {
    if (!jobId || typeof tabId !== "number" || !Number.isFinite(tabId)) return;
    let tabs = jobTabs.get(jobId);
    if (!tabs) {
      tabs = /* @__PURE__ */ new Set();
      jobTabs.set(jobId, tabs);
    }
    tabs.add(tabId);
  }
  function untrackJob(jobId) {
    if (jobId) jobTabs.delete(jobId);
  }
  async function onJobResolved(job) {
    untrackJob(job.jobId);
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    const remaining = pendingJobs.filter((item) => item.jobId !== job.jobId);
    if (remaining.length !== pendingJobs.length) {
      await storage.set({ pendingJobs: remaining });
    }
    if (job.status === "completed") {
      await notify(
        `subtitle-ready-${job.jobId}`,
        t("notifySubtitlesReadyTitle", "Subtitles ready"),
        job.title || t("notifySubtitlesReadyBody", "Your translated subtitles are ready.")
      ).catch(() => {
      });
    } else if (job.status === "failed") {
      await notify(
        `subtitle-failed-${job.jobId}`,
        t("notifySubtitlesFailedTitle", "AI subtitle generation failed"),
        job.error || job.title || t("notifySubtitlesFailedBody", "Subtitle generation did not complete.")
      ).catch(() => {
      });
    }
  }
  const engineDeps = {
    store,
    getAiConfig: () => loadAiConfig(storage),
    translateChunkFn: deps.translateChunkFn,
    onJobResolved
  };
  async function getLocalStatus() {
    const ai = await loadAiConfig(storage);
    return {
      ok: true,
      ai: {
        configured: Boolean(ai.apiKey && ai.model),
        provider: ai.provider,
        ...ai.provider === "custom" ? { customProtocol: ai.customProtocol || "openai" } : {},
        model: ai.model,
        baseUrl: ai.baseUrl
      }
    };
  }
  async function syncPreferences() {
    const { settings = {} } = await storage.get(["settings"]);
    return { ok: true, settings };
  }
  async function createSubtitleJob(payload) {
    const ai = await loadAiConfig(storage);
    if (!ai.apiKey || !ai.model) {
      throw new Error(t("errConfigureApiKeyAndModel", "\u8BF7\u5148\u5728\u63D2\u4EF6\u8BBE\u7F6E\u4E2D\u914D\u7F6E AI API Key \u548C\u6A21\u578B\u3002"));
    }
    const videoId = payload.videoId || payload.video?.videoId;
    if (!videoId) throw new Error(t("errMissingVideoId", "\u7F3A\u5C11\u89C6\u9891 ID"));
    const sourceLang = payload.sourceLang || "en";
    const targetLang = payload.targetLang || "zh-Hans";
    const captionType = payload.captionType === "auto" ? "auto" : "manual";
    const styleId = payload.styleId || "accurate";
    const playbackPosition = normalizePlaybackPosition(payload.playbackPosition);
    const rawCues = Array.isArray(payload.rawCues) ? payload.rawCues : [];
    const cueHash = hashRawCues(rawCues);
    if (payload.forceRegenerate === true) {
      await store.deleteSubtitlesForVideo(videoId, targetLang);
    } else {
      const existingActive = await store.findActiveJob(videoId, targetLang, cueHash);
      if (existingActive) {
        if (payload.isForeground !== false) {
          setForegroundJob(existingActive.jobId);
        }
        if (isJobRunning(existingActive.jobId)) {
          updateJobPlaybackPosition(existingActive.jobId, playbackPosition);
        } else if (playbackPosition > 0) {
          existingActive.playbackPosition = playbackPosition;
          existingActive.updatedAt = Date.now();
          await store.saveJob(existingActive);
        }
        void ensureJobRunning(existingActive.jobId, engineDeps);
        return { ok: true, jobId: existingActive.jobId, status: existingActive.status };
      }
      const resumable = await store.findResumableJob(videoId, targetLang, cueHash);
      if (resumable) {
        const now2 = Date.now();
        resumable.status = "queued";
        resumable.error = null;
        resumable.playbackPosition = playbackPosition;
        resumable.updatedAt = now2;
        await store.saveJob(resumable);
        const { pendingJobs: pendingJobs2 = [] } = await storage.get(["pendingJobs"]);
        await storage.set({
          pendingJobs: [
            ...pendingJobs2.filter((item) => item.jobId !== resumable.jobId),
            {
              jobId: resumable.jobId,
              videoId,
              title: resumable.title,
              url: resumable.url,
              sourceLang,
              targetLang,
              captionType,
              styleId,
              createdAt: now2
            }
          ]
        });
        await ensureAlarm();
        if (payload.isForeground !== false) {
          setForegroundJob(resumable.jobId);
        }
        void runSubtitleJob(resumable.jobId, engineDeps);
        return { ok: true, jobId: resumable.jobId, status: resumable.status };
      }
    }
    const now = Date.now();
    const jobId = crypto.randomUUID();
    const job = {
      jobId,
      videoId,
      title: payload.video?.title || "",
      channel: payload.video?.channel || "",
      description: payload.video?.description || "",
      url: payload.video?.url || `https://www.youtube.com/watch?v=${videoId}`,
      sourceLang,
      targetLang,
      captionType,
      styleId,
      cueHash,
      rawCues,
      chunks: {},
      playbackPosition,
      status: "queued",
      progress: 0,
      error: null,
      createdAt: now,
      updatedAt: now
    };
    await store.saveJob(job);
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    const nextPending = [
      ...pendingJobs.filter((item) => item.jobId !== jobId),
      {
        jobId,
        videoId,
        title: job.title,
        url: job.url,
        sourceLang,
        targetLang,
        captionType,
        styleId,
        createdAt: now
      }
    ];
    await storage.set({ pendingJobs: nextPending });
    await ensureAlarm();
    if (payload.isForeground !== false) {
      setForegroundJob(jobId);
    }
    void runSubtitleJob(jobId, engineDeps);
    return { ok: true, jobId, status: job.status };
  }
  async function resolveSubtitle(payload) {
    const videoId = payload.video?.videoId;
    if (!videoId) return { status: "missing" };
    const sourceLang = payload.sourceLang || "en";
    const targetLang = payload.targetLang || "zh-Hans";
    const captionType = payload.captionType === "auto" ? "auto" : "manual";
    const styleId = payload.styleId || "accurate";
    const cueHash = hashRawCues(payload.rawCues || []);
    const id = subtitleId(videoId, sourceLang, captionType, targetLang, styleId, cueHash);
    const saved = await store.getSubtitleById(id);
    if (!saved) return { status: "missing" };
    return {
      status: "completed",
      cues: saved.cues,
      provider: saved.provider,
      model: saved.model,
      vtt: saved.vtt
    };
  }
  async function getSavedSubtitle(videoId) {
    if (!videoId) return { status: "missing" };
    const { settings = {} } = await storage.get(["settings"]);
    const targetLang = settings.targetLang || "zh-Hans";
    const saved = await store.getLatestSubtitleForVideo(videoId, targetLang);
    if (!saved) return { status: "missing" };
    return {
      status: "completed",
      cues: saved.cues,
      provider: saved.provider,
      model: saved.model,
      vtt: saved.vtt
    };
  }
  async function getJobStatus(jobId) {
    const job = await store.getJob(jobId);
    if (!job) throw new Error(t("errJobNotFound", "\u4EFB\u52A1\u4E0D\u5B58\u5728"));
    await ensureJobRunning(jobId, engineDeps);
    return {
      ok: true,
      job: {
        id: job.jobId,
        status: job.status,
        progress: job.progress,
        error: job.error,
        videoId: job.videoId,
        targetLang: job.targetLang
      }
    };
  }
  async function getPartialSubtitles(jobId) {
    const job = await store.getJob(jobId);
    if (!job) throw new Error(t("errJobNotFound", "\u4EFB\u52A1\u4E0D\u5B58\u5728"));
    return {
      ok: true,
      status: job.status,
      progress: job.progress,
      cues: getJobPartialCues(job)
    };
  }
  async function retrySubtitleJob(payload) {
    const job = await store.getJob(payload.jobId);
    if (!job) throw new Error(t("errJobNotFoundRegenerate", "\u4EFB\u52A1\u4E0D\u5B58\u5728\uFF0C\u8BF7\u91CD\u65B0\u751F\u6210"));
    job.status = "queued";
    job.error = null;
    job.updatedAt = Date.now();
    await store.saveJob(job);
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    if (!pendingJobs.some((item) => item.jobId === job.jobId)) {
      await storage.set({
        pendingJobs: [
          ...pendingJobs,
          {
            jobId: job.jobId,
            videoId: job.videoId,
            title: payload.title || job.title || "",
            createdAt: Date.now()
          }
        ]
      });
    }
    await ensureAlarm();
    setForegroundJob(job.jobId);
    void runSubtitleJob(job.jobId, engineDeps);
    return { ok: true, jobId: job.jobId, status: job.status };
  }
  async function stopSubtitleJob(jobId) {
    if (!jobId) throw new Error(t("errNoRunningJob", "\u6CA1\u6709\u6B63\u5728\u8FD0\u884C\u7684\u4EFB\u52A1"));
    untrackJob(jobId);
    abortJobOperations(jobId);
    const job = await store.getJob(jobId);
    if (job && job.status !== "completed" && job.status !== "failed") {
      job.status = "cancelled";
      job.updatedAt = Date.now();
      await store.saveJob(job);
    }
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    await storage.set({
      pendingJobs: pendingJobs.filter((item) => item.jobId !== jobId)
    });
    return { ok: true };
  }
  async function checkSubtitleJobs() {
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    const now = Date.now();
    const resolvedJobIds = /* @__PURE__ */ new Set();
    for (const item of pendingJobs) {
      if (item.createdAt && now - Number(item.createdAt) > PENDING_JOB_TTL_MS) {
        resolvedJobIds.add(item.jobId);
        continue;
      }
      const job = await store.getJob(item.jobId);
      if (!job) {
        resolvedJobIds.add(item.jobId);
        continue;
      }
      if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") {
        resolvedJobIds.add(item.jobId);
      } else {
        await ensureJobRunning(job.jobId, engineDeps);
      }
    }
    const incomplete = await store.listIncompleteJobs();
    for (const job of incomplete) {
      await ensureJobRunning(job.jobId, engineDeps);
    }
    if (resolvedJobIds.size > 0) {
      const { pendingJobs: latest = [] } = await storage.get(["pendingJobs"]);
      const stillPending = latest.filter((item) => !resolvedJobIds.has(item.jobId));
      await storage.set({ pendingJobs: stillPending });
      if (stillPending.length) await ensureAlarm();
    }
  }
  async function handleTabRemoved(tabId) {
    if (typeof tabId !== "number" || !Number.isFinite(tabId)) return;
    for (const [jobId, tabs] of [...jobTabs.entries()]) {
      if (!tabs.delete(tabId)) continue;
      if (tabs.size > 0) continue;
      jobTabs.delete(jobId);
      const job = await store.getJob(jobId);
      if (job && (job.status === "queued" || job.status === "cleaning" || job.status === "translating" || job.status === "finalizing")) {
        await stopSubtitleJob(jobId).catch(() => {
        });
      }
    }
  }
  async function handleMessage(message, sender) {
    const tabId = sender?.tab?.id;
    switch (message?.type) {
      case "OPEN_OPTIONS":
        await openOptionsPage();
        return { ok: true };
      case "CHECK_SUBTITLE_JOBS":
        await checkSubtitleJobs();
        return { ok: true };
      case "CREATE_SUBTITLE_JOB": {
        const result = await createSubtitleJob(message.payload);
        if (result?.ok && result.jobId) trackJobTab(result.jobId, tabId);
        return result;
      }
      case "RESOLVE_SUBTITLE":
        return resolveSubtitle(message.payload);
      case "GET_SAVED_SUBTITLE":
        return getSavedSubtitle(message.videoId);
      case "GET_JOB_STATUS":
        if (message.jobId) trackJobTab(String(message.jobId), tabId);
        return getJobStatus(message.jobId);
      case "GET_PARTIAL_SUBTITLES":
        if (message.jobId) trackJobTab(String(message.jobId), tabId);
        return getPartialSubtitles(message.jobId);
      case "RETRY_SUBTITLE_JOB":
        if (message.jobId) trackJobTab(String(message.jobId), tabId);
        return retrySubtitleJob(message);
      case "STOP_SUBTITLE_JOB":
        return stopSubtitleJob(message.jobId);
      case "UPDATE_JOB_PLAYBACK_POSITION": {
        const jobId = String(message.jobId || "");
        if (jobId) {
          trackJobTab(jobId, tabId);
          if (message.foreground !== false) {
            setForegroundJob(jobId);
          }
        }
        const updated = jobId ? updateJobPlaybackPosition(jobId, Number(message.position)) : false;
        return { ok: true, updated };
      }
      case "SET_FOREGROUND_JOB": {
        const jobId = String(message.jobId || "");
        if (jobId) trackJobTab(jobId, tabId);
        setForegroundJob(jobId || null);
        return { ok: true };
      }
      case "GET_LOCAL_STATUS":
        return getLocalStatus();
      case "ENSURE_SESSION":
        return { ok: true };
      case "SYNC_PREFERENCES":
        return syncPreferences();
      case "OPEN_PLAYBACK_PREVIEW":
      case "UPDATE_PLAYBACK_PREVIEW":
      case "CLOSE_PLAYBACK_PREVIEW":
        return { ok: false, disabled: true };
      case "FETCH_AI_MODELS": {
        const provider = resolveApiProvider(
          message.provider,
          message.customProtocol
        );
        const apiKey = String(message.apiKey || "").trim();
        const baseUrl = String(message.baseUrl || "").trim() || void 0;
        const models = await fetchModels(provider, apiKey, baseUrl);
        return { ok: true, models };
      }
      case "GET_SUBTITLE_HISTORY": {
        const [items, allJobs] = await Promise.all([
          store.listSubtitles(100),
          store.listJobs(50)
        ]);
        const activeStatuses = /* @__PURE__ */ new Set(["queued", "cleaning", "translating", "finalizing"]);
        const jobs = allJobs.filter((job) => job.status !== "completed").sort((a, b) => {
          const aActive = activeStatuses.has(a.status) ? 0 : 1;
          const bActive = activeStatuses.has(b.status) ? 0 : 1;
          return aActive - bActive || b.updatedAt - a.updatedAt;
        }).map((job) => ({
          jobId: job.jobId,
          videoId: job.videoId,
          title: job.title || job.videoId,
          url: job.url,
          targetLang: job.targetLang,
          status: job.status,
          progress: job.progress,
          error: job.error,
          updatedAt: job.updatedAt
        }));
        return {
          ok: true,
          jobs,
          items: items.map((item) => ({
            id: item.id,
            videoId: item.videoId,
            title: item.title || item.videoId,
            url: item.url,
            sourceLang: item.sourceLang,
            targetLang: item.targetLang,
            provider: item.provider,
            model: item.model,
            cueCount: item.cues.length,
            updatedAt: item.updatedAt
          }))
        };
      }
      case "DELETE_SUBTITLE_JOB": {
        const jobId = String(message.jobId || "");
        if (jobId) {
          untrackJob(jobId);
          abortJobOperations(jobId);
          await store.deleteJob(jobId);
          const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
          await storage.set({
            pendingJobs: pendingJobs.filter((item) => item.jobId !== jobId)
          });
        }
        return { ok: true };
      }
      case "EXPORT_SUBTITLE_VTT": {
        const item = await store.getSubtitleById(String(message.id || ""));
        if (!item) throw new Error(t("errSubtitleNotFound", "\u672A\u627E\u5230\u8BE5\u5B57\u5E55\u8BB0\u5F55"));
        const safeTitle = (item.title || item.videoId).replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
        return {
          ok: true,
          vtt: item.vtt,
          filename: `${safeTitle}.${item.targetLang}.vtt`
        };
      }
      case "DELETE_SUBTITLE":
        await store.deleteSubtitle(String(message.id || ""));
        return { ok: true };
      case "CLEAR_SUBTITLE_HISTORY":
        await store.clearAllSubtitlesAndFinishedJobs();
        return { ok: true };
      default:
        return void 0;
    }
  }
  return {
    handleMessage,
    handleTabRemoved,
    checkSubtitleJobs,
    createSubtitleJob,
    resolveSubtitle,
    getSavedSubtitle,
    getJobStatus,
    getPartialSubtitles,
    retrySubtitleJob,
    stopSubtitleJob,
    getLocalStatus,
    ensureAlarm
  };
}
if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
  const controller = createBackgroundController();
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    controller.handleMessage(message, sender).then(
      (result) => {
        if (result !== void 0) sendResponse(result);
      },
      (error) => {
        const type = message?.type;
        if (type === "RESOLVE_SUBTITLE" || type === "GET_SAVED_SUBTITLE") {
          sendResponse({ status: "missing", error: error?.message || String(error) });
        } else {
          sendResponse({ ok: false, error: error?.message || String(error) });
        }
      }
    );
    return Boolean(message?.type);
  });
  if (chrome.tabs?.onRemoved) {
    chrome.tabs.onRemoved.addListener((tabId) => {
      void controller.handleTabRemoved(tabId);
    });
  }
  if (chrome.alarms?.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === JOB_ALARM_NAME) {
        void controller.checkSubtitleJobs();
      }
    });
  }
  chrome.runtime.onInstalled?.addListener(() => {
    void controller.ensureAlarm();
    void controller.checkSubtitleJobs();
  });
  chrome.runtime.onStartup?.addListener(() => {
    void controller.ensureAlarm();
    void controller.checkSubtitleJobs();
  });
  void controller.ensureAlarm();
}
export {
  createBackgroundController
};
