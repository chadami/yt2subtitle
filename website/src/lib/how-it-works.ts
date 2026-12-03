import type { Locale } from "./i18n";

export type CueComparisonItem = {
  time: string;
  source: string;
  target: string;
  note?: string;
};

export type StepComparison = {
  caption: string;
  beforeLabel: string;
  beforeCues: CueComparisonItem[];
  afterLabel: string;
  afterCues: CueComparisonItem[];
};

export type HowItWorksStep = {
  number: string;
  title: string;
  lead: string;
  points: string[];
  comparison?: StepComparison;
};

export type ScenarioSummary = {
  id: "fresh" | "cached" | "native";
  title: string;
  summary: string;
  outcome: string;
};

export type DemoFrame = {
  progress: number;
  lanes: [string, string, string];
  translated: string;
  source: string;
};

export type HowItWorksDemoCopy = {
  scenarios: Array<{
    id: "fresh" | "cached" | "native";
    label: string;
    path: string[];
    summary: string;
  }>;
  playLabel: string;
  playingLabel: string;
  replayLabel: string;
  laneLabels: [string, string, string];
  progressLabel: string;
  frames: DemoFrame[];
};

export type HowItWorksContent = {
  navLabel: string;
  meta: {
    title: string;
    description: string;
    keywords: string[];
  };
  hero: {
    title: string;
    tldr: string;
    updated: string;
  };
  scenariosHeading: string;
  stepsHeading: string;
  steps: HowItWorksStep[];
  scenarios: ScenarioSummary[];
  demo: HowItWorksDemoCopy;
  faqsHeading: string;
  faqs: Array<{ question: string; answer: string }>;
  cta: {
    text: string;
    button: string;
    homeLink: string;
  };
};

export const howItWorksCopy: Record<Locale, HowItWorksContent> = {
  zh: {
    navLabel: "翻译原理",
    meta: {
      title: "VidLingo 如何翻译 YouTube 字幕：6 步流程与防闪屏原理",
      description:
        "了解 VidLingo 如何在不下载视频、不重新识别音频的前提下，通过先出前 3 句、3 路并行翻译、前后 8 句语境润色与 0.65 秒防闪屏分段，几秒内呈现流畅中文字幕。",
      keywords: [
        "YouTube 字幕翻译原理",
        "YouTube 双语字幕断句",
        "YouTube AI 字幕不卡顿",
        "YouTube 字幕防闪屏",
        "VidLingo 翻译流程",
      ],
    },
    hero: {
      title: "一条 YouTube 字幕是如何变成流畅中文字幕的",
      tldr:
        "VidLingo 不下载视频也不做音频转写，而是直接读取 YouTube 现成字幕，通过“先出前 3 句、再 3 路并行分批、结合前后各 8 句语境润色、按 20 字节奏分行与 0.65 秒防闪屏”6 个步骤，在几秒内让画面开始显示自然流畅的双语字幕。",
      updated: "基于 VidLingo Chrome 插件实际运行逻辑整理",
    },
    scenariosHeading: "不同打开方式，插件怎么走？",
    scenarios: [
      {
        id: "fresh",
        title: "首次翻译新视频",
        summary: "完整走完 6 步流程：前 3 句几秒内抢先显示，其余按每批最多 12 句（约 1400 字）分 3 条通道并行推进。",
        outcome: "不用等整部视频翻完，边看边出后续字幕，全部完成后永久存入本地。",
      },
      {
        id: "cached",
        title: "再次打开看过的视频",
        summary: "第 1 步根据原文字幕内容算出专属“字幕指纹”，直接命中浏览器本地存档，跳过中间全部翻译环节。",
        outcome: "0 秒等待直接显示双语字幕，不重复消耗翻译额度。",
      },
      {
        id: "native",
        title: "视频本身已自带目标语言字幕",
        summary: "第 1 步检测到 YouTube 原生已有对应语言字幕轨道时，直接借用并交给播放器渲染。",
        outcome: "无需调用 AI 翻译，依然支持自定义样式与自由拖动字幕位置。",
      },
    ],
    demo: {
      scenarios: [
        {
          id: "fresh",
          label: "首次翻译新视频",
          path: ["1. 找字幕", "2. 理顺时间", "3. 抢先 + 并行", "4. 语境润色", "5. 分行防闪屏", "6. 存档显示"],
          summary: "前 3 句抢跑先出，剩下按每批最多 12 句切块、3 路并行翻译，边翻边存。",
        },
        {
          id: "cached",
          label: "再次打开看过的视频",
          path: ["1. 命中字幕指纹", "6. 本地秒开显示"],
          summary: "同一份原文字幕已存在浏览器本地，跳过翻译步骤，0 秒直接显示双语字幕。",
        },
        {
          id: "native",
          label: "视频自带目标字幕",
          path: ["1. 借用原生字幕", "6. 直接渲染显示"],
          summary: "视频已自带目标语言轨道时直接借用，不消耗 AI 额度，照样可调样式与位置。",
        },
      ],
      playLabel: "演示边翻边看过程",
      playingLabel: "模拟运行中…",
      replayLabel: "重新演示",
      laneLabels: ["通道 1", "通道 2", "通道 3"],
      progressLabel: "当前进度",
      frames: [
        {
          progress: 10,
          lanes: ["整理时间轴", "待命", "待命"],
          translated: "正在清理重叠时间与半截断句……",
          source: "Preparing clean source captions...",
        },
        {
          progress: 28,
          lanes: ["抢跑完成：前 3 句已上屏", "第 1 批翻译中", "第 2 批翻译中"],
          translated: "欢迎来到今天的评测，我们先来看看外观。",
          source: "Welcome to today’s review, let’s check out the design first.",
        },
        {
          progress: 65,
          lanes: ["翻完第 1~12 句", "翻完第 13~24 句", "正在翻第 25~36 句"],
          translated: "把屏幕掀开之后，你会发现它的接口设计非常克制。",
          source: "Once you open the lid, you will notice the port layout is super minimal.",
        },
        {
          progress: 100,
          lanes: ["漏句核对完成", "语义分行完成", "已存入浏览器本地"],
          translated: "这就是今天全部的体验分享，我们下期再见！",
          source: "That’s all for today’s hands-on experience, see you in the next one!",
        },
      ],
    },
    stepsHeading: "6 个核心步骤详解",
    steps: [
      {
        number: "01",
        title: "找字幕 & 查捷径",
        lead: "插件先读取视频标题、频道、简介与可用字幕轨道，优先走本地存档或原生字幕捷径。",
        points: [
          "如果视频已经自带目标语言字幕，直接借用并渲染，无需翻译。",
          "如果以前翻过同一份原文字幕，通过“字幕指纹”命中浏览器本地存档，立即秒开。",
          "需要翻译时，默认优先选取 YouTube 自动生成字幕（也可在设置中改为作者上传字幕优先）。",
        ],
      },
      {
        number: "02",
        title: "把碎字幕理顺",
        lead: "在翻译前先清洗原始字幕的时间重叠、半截断句和说话人前缀，整理成一条干净时间轴。",
        points: [
          "消除时间打架：修剪上一句与下一句的时间重叠，避免字幕闪烁。",
          "拼回半截句子：上一条末尾没有标点且紧接下一条时，先合并成完整意思。",
          "清理行首多余的说话人标识与无效噪音，只保留需要翻译的正文。",
        ],
        comparison: {
          caption: "第 2 步清洗效果：先消除时间重叠并拼回完整句子，再交给 AI 翻译。",
          beforeLabel: "原始碎字幕",
          beforeCues: [
            { time: "00:12.0 → 00:15.2", source: "HOST: So if we open this", target: "（半截句子，带说话人前缀）" },
            { time: "00:14.8 → 00:17.5", source: "new workspace in the app", target: "（时间与上一句重叠 0.4 秒）" },
          ],
          afterLabel: "清洗后的干净时间轴",
          afterCues: [
            {
              time: "00:12.0 → 00:17.5",
              source: "So if we open this new workspace in the app",
              target: "时间严丝合缝，句子语义完整",
            },
          ],
        },
      },
      {
        number: "03",
        title: "从当前位置抢跑，全局三路前台优先",
        lead: "VidLingo 先从你当前播放位置快翻 3 句让画面秒出字幕，再通过全局 3 路并发池优先推进前台标签页。",
        points: [
          "当前位置抢跑：不管是刚开视频还是中途续播，都会先翻你正在看的 3 句并往后推进，最后自动回补前半段；拖动进度条也会立即切换优先级。",
          "全局 3 路并发 + 前台优先：同时打开多个视频标签页时共享全局 3 并发上限，正在观看的标签页始终优先获得请求槽位，避免触发限流。",
          "超时自愈：若某批超过 2 分钟未返回，自动一分为二重试，避免长视频中途卡死。",
        ],
      },
      {
        number: "04",
        title: "带着上下文“说人话” + 查漏补缺",
        lead: "每次翻译都会附上视频背景与前后各 8 句语境，先顺好中文语序再输出，并自动补翻漏句。",
        points: [
          "语境参考不串行：带上标题、频道、简介以及前文 8 句、后文 8 句帮助理解专有名词与语气，但严格限制只翻译当前句。",
          "按中文口语习惯重排语序：把条件和目的放到动作前面，用“所以、但、还有”替代生硬书面语，保留人名与精确数字。",
          "自动补漏：逐句核对序号，若有漏句会连同前后各 1 句自动打包补翻。",
        ],
        comparison: {
          caption: "第 4 步润色效果：先按中文习惯调整语序，去掉生硬直译腔。",
          beforeLabel: "按英文顺序直译",
          beforeCues: [
            {
              time: "直译",
              source: "Save the file first so you don't lose your progress.",
              target: "先保存文件，为了不丢失你的进度。",
            },
          ],
          afterLabel: "语境润色后",
          afterCues: [
            {
              time: "自然口语",
              source: "Save the file first so you don't lose your progress.",
              target: "为了不弄丢进度，先把文件保存一下。",
            },
          ],
        },
      },
      {
        number: "05",
        title: "按阅读节奏分行 & 防闪屏",
        lead: "中文字幕按每屏约 20 字的语义节奏拆分，保护英文品牌名不被劈开，并保证每条至少停留 0.65 秒。",
        points: [
          "AI 语义分段 + 本地规则兜底：翻译时同步生成自然停顿片段，后台核对拼接一致后采用；不合规则时回退到本地分词规则。",
          "舒适字数与专有名词保护：以 20 字为参考目标（自然标点处放宽到 24 字），连续英文品牌与紧随的中文名词保持在同一条内。",
          "0.65 秒防闪屏：按各片段字数比例估算起止时间，显示时长不足 0.65 秒的短片段会自动合并。",
        ],
        comparison: {
          caption: "第 5 步分行效果：保护“Teenage Engineering 办公室”完整不拆分，并合并过短片段防止闪屏。",
          beforeLabel: "机械按字数硬切",
          beforeCues: [
            { time: "01:05.0 → 01:06.2", source: "Today we visited the Teenage", target: "今天我们去了 Teenage" },
            { time: "01:06.2 → 01:07.8", source: "Engineering office,", target: "Engineering 办公室，" },
            { time: "01:07.8 → 01:08.2", source: "right?", target: "对吧？（仅 0.4 秒闪屏）" },
          ],
          afterLabel: "语义保护 + 防闪屏合并",
          afterCues: [
            {
              time: "01:05.0 → 01:07.1",
              source: "Today we visited the Teenage Engineering office, right?",
              target: "今天我们去了 Teenage Engineering 办公室，对吧？",
              note: "品牌名完整保留，且单条停留时间充足不闪屏",
            },
          ],
        },
      },
      {
        number: "06",
        title: "永久存本地 & 叠在画面上",
        lead: "全部完成后连同双语原文一并存入浏览器本地，在播放器画面上随进度实时同步显示。",
        points: [
          "双语原文一起保存：即使后续 YouTube 临时无法获取字幕，本地存档依然能正常显示中英对照。",
          "实时跟进播放器时间轴：拖动进度条、倍速播放或暂停都会立即同步。",
          "外观与位置可调：支持双语或纯中文模式、自定义字号样式，以及在视频画面上直接拖动位置。",
        ],
      },
    ],
    faqsHeading: "常见问题",
    faqs: [
      {
        question: "刚点翻译为什么几秒就有字幕，拖动进度条也能跟上？",
        answer:
          "VidLingo 会先从你当前播放时间点抢跑翻译 3 句并立刻上屏，同时通过全局 3 路并发池（前台标签页优先）按每批最多 12 句继续往后翻译；拖动进度条时，后续批次也会自动切到新位置优先处理。",
      },
      {
        question: "为什么中文字幕的语序有时和英文原话顺序不一样？",
        answer:
          "英文经常把条件、目的或原因放在句尾。VidLingo 会让 AI 先按照中文母语者的说话习惯重组整句语序，再拆分成适合屏幕阅读的短片段，读起来更像真人在说话。",
      },
      {
        question: "为什么每条字幕长短不一，而且不会一闪而过？",
        answer:
          "插件以约 20 个中文字为参考节奏（标点处可放宽到 24 字），优先在完整语义处断开，并保护英文专有名词不被劈开；同时设定了 0.65 秒的最短停留底线，过短的片段会自动合并防闪屏。",
      },
      {
        question: "翻好的字幕存在哪？看到一半关掉标签页会白翻吗？",
        answer:
          "已翻译的分片和最终成品都会连同英文原文保存在当前浏览器的本地空间里，并与原文字幕指纹绑定。如果翻译到一半关掉标签页，插件会自动停止请求以节省额度，但已翻好的部分会保留下来，下次再打开同一个视频时直接显示并从断点继续翻译。",
      },
    ],
    cta: {
      text: "想在实际看片时体验这套流程，可以直接安装 VidLingo Chrome 插件。",
      button: "添加到 Chrome",
      homeLink: "返回 VidLingo 首页",
    },
  },
  en: {
    navLabel: "How it works",
    meta: {
      title: "How VidLingo Translates YouTube Subtitles in 6 Steps",
      description:
        "See how VidLingo turns YouTube captions into readable bilingual subtitles in seconds—translating the first 3 cues immediately, running 3 parallel lanes with 8-cue context, and preventing flash-by cues.",
      keywords: [
        "how YouTube subtitle translation works",
        "AI subtitle chunking",
        "YouTube bilingual subtitles Chrome extension",
        "VidLingo workflow",
      ],
    },
    hero: {
      title: "How a YouTube caption becomes a readable subtitle in seconds",
      tldr:
        "VidLingo skips video downloads and audio transcription. Instead, it cleans YouTube’s existing captions, translates the first 3 cues immediately, runs 3 parallel lanes with 8-cue surrounding context, splits lines by natural reading rhythm with a 0.65-second anti-flicker floor, and caches the result locally.",
      updated: "Based on the actual VidLingo Chrome extension pipeline",
    },
    scenariosHeading: "What happens when you open a video?",
    scenarios: [
      {
        id: "fresh",
        title: "First time translating a video",
        summary: "Runs all 6 steps: the first 3 cues appear in seconds, while the rest stream through 3 parallel lanes in batches of up to 12 cues (1,400 characters).",
        outcome: "Start watching right away while remaining batches finish and save locally.",
      },
      {
        id: "cached",
        title: "Reopening a video you already translated",
        summary: "Step 1 computes a fingerprint of the source captions and hits your browser’s local cache, skipping every translation step.",
        outcome: "Instant playback with zero wait and zero extra AI cost.",
      },
      {
        id: "native",
        title: "Video already has target-language captions",
        summary: "Step 1 detects YouTube’s native track in your target language and hands it straight to the player overlay.",
        outcome: "No AI calls needed, while keeping VidLingo’s custom styling and draggable placement.",
      },
    ],
    demo: {
      scenarios: [
        {
          id: "fresh",
          label: "New video",
          path: ["1. Find track", "2. Clean timing", "3. First 3 + 3 lanes", "4. Context polish", "5. Readable split", "6. Save & render"],
          summary: "First 3 cues appear immediately; remaining batches of up to 12 cues run across 3 parallel lanes.",
        },
        {
          id: "cached",
          label: "Previously translated",
          path: ["1. Fingerprint hit", "6. Instant render"],
          summary: "Matches the source caption fingerprint in browser storage and loads in 0 seconds.",
        },
        {
          id: "native",
          label: "Native target track",
          path: ["1. Reuse YouTube track", "6. Render overlay"],
          summary: "Reuses YouTube’s existing target track directly with custom styling and drag positioning.",
        },
      ],
      playLabel: "Simulate live translation",
      playingLabel: "Simulating…",
      replayLabel: "Replay",
      laneLabels: ["Lane 1", "Lane 2", "Lane 3"],
      progressLabel: "Progress",
      frames: [
        {
          progress: 10,
          lanes: ["Cleaning overlaps", "Standby", "Standby"],
          translated: "Merging fragmented lines and fixing overlapping timestamps…",
          source: "Preparing clean source captions...",
        },
        {
          progress: 28,
          lanes: ["First 3 cues live", "Batch 1 translating", "Batch 2 translating"],
          translated: "Welcome to today’s review—let’s take a look at the hardware first.",
          source: "Welcome to today’s review, let’s check out the design first.",
        },
        {
          progress: 65,
          lanes: ["Cues 1–12 done", "Cues 13–24 done", "Cues 25–36 running"],
          translated: "Once you open the lid, you notice how minimal the port layout is.",
          source: "Once you open the lid, you will notice the port layout is super minimal.",
        },
        {
          progress: 100,
          lanes: ["Coverage verified", "Line breaks ready", "Saved to browser"],
          translated: "That wraps up today’s hands-on look—see you in the next one.",
          source: "That’s all for today’s hands-on experience, see you in the next one!",
        },
      ],
    },
    stepsHeading: "The 6-step translation pipeline",
    steps: [
      {
        number: "01",
        title: "Find captions & check shortcuts",
        lead: "VidLingo reads the video’s title, channel, description, and caption tracks to see if translation can be skipped.",
        points: [
          "If YouTube already provides a track in your target language, VidLingo uses it directly.",
          "If the exact source captions were translated before, a local fingerprint match loads the saved subtitles immediately.",
          "Otherwise it selects the source track (auto-generated first by default, or creator-uploaded first if chosen in settings).",
        ],
      },
      {
        number: "02",
        title: "Clean fragmented timing",
        lead: "Before translation, VidLingo removes overlapping timestamps, speaker prefixes, and mid-sentence splits.",
        points: [
          "Trims overlapping cue boundaries so two lines do not flicker over each other.",
          "Joins unfinished fragments that lack ending punctuation into complete thoughts.",
          "Strips redundant speaker labels while keeping meaning-bearing dialogue intact.",
        ],
        comparison: {
          caption: "Step 2 cleanup: overlapping fragments become one clean cue before AI ever sees them.",
          beforeLabel: "Raw YouTube captions",
          beforeCues: [
            { time: "00:12.0 → 00:15.2", source: "HOST: So if we open this", target: "(Unfinished fragment + speaker tag)" },
            { time: "00:14.8 → 00:17.5", source: "new workspace in the app", target: "(Overlaps previous cue by 0.4s)" },
          ],
          afterLabel: "Cleaned timeline",
          afterCues: [
            {
              time: "00:12.0 → 00:17.5",
              source: "So if we open this new workspace in the app",
              target: "Clean boundaries, whole thought intact",
            },
          ],
        },
      },
      {
        number: "03",
        title: "Start at playback position, 3-lane foreground pool",
        lead: "VidLingo fast-translates 3 cues from where you are watching first, then shares a global 3-request pool that prioritizes the active tab.",
        points: [
          "Playback-first start: whether starting fresh or resuming mid-video, the 3 cues at your current timestamp run first, moving forward before backfilling earlier cues—and seeking updates priority immediately.",
          "Global 3-lane pool + foreground priority: multiple open video tabs share a 3-request concurrency cap, and the visible tab always gets slots first to avoid rate limits.",
          "Timeout self-healing: if a batch exceeds 2 minutes, VidLingo automatically splits it in half and retries.",
        ],
      },
      {
        number: "04",
        title: "Context-aware translation & gap repair",
        lead: "Each batch includes video metadata plus 8 cues before and 8 cues after as context, followed by automatic missing-cue repair.",
        points: [
          "Context without bleeding: title, channel, description, and 8 neighboring cues on each side guide tone and terminology without leaking text across cue boundaries.",
          "Natural word order: sentences are restructured into natural spoken phrasing with accurate names and numbers.",
          "Coverage check: any cue skipped by the model is automatically re-queued with 1 neighboring cue on each side.",
        ],
        comparison: {
          caption: "Step 4 phrasing: natural spoken structure instead of rigid word-for-word translation.",
          beforeLabel: "Literal order",
          beforeCues: [
            {
              time: "Word-for-word",
              source: "Save the file first so you don't lose your progress.",
              target: "First save the file, in order not to lose your progress.",
            },
          ],
          afterLabel: "Context-polished",
          afterCues: [
            {
              time: "Natural phrasing",
              source: "Save the file first so you don't lose your progress.",
              target: "Save the file first so you don’t lose any work.",
            },
          ],
        },
      },
      {
        number: "05",
        title: "Readable line breaks & anti-flicker timing",
        lead: "Long translations are split at natural phrase boundaries, protecting brand names and enforcing a 0.65-second minimum display time.",
        points: [
          "Semantic display segments: for Chinese targets, the model returns natural phrase breaks verified against the full translation, with rule-based fallback targeting ~20 characters (up to 24 at punctuation).",
          "Brand & modifier protection: multiword names such as “Teenage Engineering 办公室” stay together instead of splitting mid-name.",
          "Anti-flicker floor: segment durations are estimated proportionally by character count, merging any fragment shorter than 0.65 seconds.",
        ],
        comparison: {
          caption: "Step 5 segmentation: keeps brand names intact and merges sub-0.65s fragments.",
          beforeLabel: "Naive character split",
          beforeCues: [
            { time: "01:05.0 → 01:06.2", source: "Today we visited the Teenage", target: "今天我们去了 Teenage" },
            { time: "01:06.2 → 01:07.8", source: "Engineering office,", target: "Engineering 办公室，" },
            { time: "01:07.8 → 01:08.2", source: "right?", target: "对吧？(0.4s flash)" },
          ],
          afterLabel: "Protected & merged",
          afterCues: [
            {
              time: "01:05.0 → 01:07.1",
              source: "Today we visited the Teenage Engineering office, right?",
              target: "今天我们去了 Teenage Engineering 办公室，对吧？",
              note: "Brand name stays intact with comfortable reading time",
            },
          ],
        },
      },
      {
        number: "06",
        title: "Local storage & live player overlay",
        lead: "Completed bilingual subtitles are saved in browser storage and synced to the YouTube video timeline.",
        points: [
          "Saved with source text: even if YouTube temporarily fails to serve captions later, saved bilingual subtitles still load.",
          "Frame-accurate playback sync: seeking, speed changes, and pausing update the overlay immediately.",
          "Flexible display: toggle bilingual or translated-only view, customize typography, and drag the subtitle box anywhere on the video.",
        ],
      },
    ],
    faqsHeading: "Frequently asked questions",
    faqs: [
      {
        question: "Why do subtitles appear in seconds even if I jump to the middle of a video?",
        answer:
          "VidLingo fast-translates 3 cues starting at your current playback position first, then schedules 12-cue batches forward through a shared 3-lane pool (prioritizing the active tab) before backfilling earlier cues. Seeking also reprioritizes the queue right away.",
      },
      {
        question: "Why does VidLingo sometimes reorder clauses compared to the English audio?",
        answer:
          "Natural phrasing differs across languages—for example, placing conditions or reasons before the action in Chinese. VidLingo restructures each cue into natural spoken language before splitting it for display.",
      },
      {
        question: "How does VidLingo prevent subtitles from flashing too quickly?",
        answer:
          "Display segments target comfortable reading lengths (~20 Chinese characters, up to 24 at punctuation), keep brand names intact, and merge any segment whose estimated duration falls below 0.65 seconds.",
      },
      {
        question: "Where are subtitles stored, and what happens if I close a tab mid-translation?",
        answer:
          "Both completed subtitles and partially translated batches are saved locally in your browser under a source-caption fingerprint. Closing a tab immediately stops remaining requests to save tokens, while keeping translated chunks so reopening the video resumes right where it left off.",
      },
    ],
    cta: {
      text: "Try this pipeline directly inside YouTube with the VidLingo Chrome extension.",
      button: "Add to Chrome",
      homeLink: "Back to VidLingo home",
    },
  },
  ja: {
    navLabel: "翻訳の仕組み",
    meta: {
      title: "VidLingo の YouTube 字幕翻訳プロセス：6 つのステップと読みやすさの仕組み",
      description:
        "動画をダウンロードせず、最初の 3 文を先行翻訳し、前後 8 文の文脈付きで 3 並列処理・0.65 秒未満のちらつき防止まで行う VidLingo の字幕翻訳フローを解説します。",
      keywords: [
        "YouTube 字幕翻訳 仕組み",
        "AI 字幕 分割",
        "YouTube バイリンガル字幕",
        "VidLingo 翻訳フロー",
      ],
    },
    hero: {
      title: "YouTube の字幕が数秒で自然な翻訳字幕になるまで",
      tldr:
        "VidLingo は動画をダウンロードしたり音声認識をやり直したりせず、既存の YouTube 字幕を整理したうえで、最初の 3 文を先行翻訳し、残りを前後 8 文の文脈付きで 3 並列処理します。完了後はブラウザに保存され、次回は待ち時間ゼロで再生できます。",
      updated: "VidLingo Chrome 拡張機能の実装ロジックに基づく解説",
    },
    scenariosHeading: "動画を開いたときの 3 つのルート",
    scenarios: [
      {
        id: "fresh",
        title: "初めて翻訳する動画",
        summary: "6 ステップすべてを実行します。最初の 3 文を数秒で表示し、残りは最大 12 文（約 1,400 文字）ごとのバッチを 3 並列で処理します。",
        outcome: "動画全体の完了を待たずに視聴を始められ、完了後はローカルに保存されます。",
      },
      {
        id: "cached",
        title: "以前翻訳した動画を開き直す",
        summary: "ステップ 1 で元字幕のフィンガープリントを照合し、ブラウザ内のローカル保存データから即座に読み込みます。",
        outcome: "待ち時間 0 秒で表示され、AI の利用枠も消費しません。",
      },
      {
        id: "native",
        title: "ターゲット言語の字幕がすでにある動画",
        summary: "ステップ 1 で YouTube 公式の対象言語トラックを検出した場合、翻訳せずにそのままプレーヤーへ渡します。",
        outcome: "AI を使わずに VidLingo の表示スタイルやドラッグ移動機能を利用できます。",
      },
    ],
    demo: {
      scenarios: [
        {
          id: "fresh",
          label: "新規動画",
          path: ["1. 字幕取得", "2. 時間軸整理", "3. 先行3文+3並列", "4. 文脈翻訳", "5. 読みやすい分割", "6. 保存・表示"],
          summary: "最初の 3 文を先行表示し、残りを最大 12 文ずつ 3 並列で翻訳します。",
        },
        {
          id: "cached",
          label: "翻訳済みの動画",
          path: ["1. キャッシュ一致", "6. 即時表示"],
          summary: "ブラウザ保存済みの字幕と一致すれば、翻訳をスキップして 0 秒で表示します。",
        },
        {
          id: "native",
          label: "公式字幕あり",
          path: ["1. 公式字幕を利用", "6. そのまま表示"],
          summary: "対象言語の字幕がある場合はそのまま活用し、表示位置や見た目を調整できます。",
        },
      ],
      playLabel: "翻訳の流れをシミュレーション",
      playingLabel: "シミュレーション中…",
      replayLabel: "もう一度見る",
      laneLabels: ["レーン 1", "レーン 2", "レーン 3"],
      progressLabel: "進捗",
      frames: [
        {
          progress: 10,
          lanes: ["時間軸を整理中", "待機", "待機"],
          translated: "重なった時間軸と途切れた文を整理しています…",
          source: "Preparing clean source captions...",
        },
        {
          progress: 28,
          lanes: ["先行 3 文を表示", "第 1 バッチ翻訳中", "第 2 バッチ翻訳中"],
          translated: "今日のレビューへようこそ。まずはデザインから見ていきましょう。",
          source: "Welcome to today’s review, let’s check out the design first.",
        },
        {
          progress: 65,
          lanes: ["1〜12 文完了", "13〜24 文完了", "25〜36 文翻訳中"],
          translated: "蓋を開けると、ポート配置がとてもすっきりしていることに気づきます。",
          source: "Once you open the lid, you will notice the port layout is super minimal.",
        },
        {
          progress: 100,
          lanes: ["抜け漏れ確認完了", "表示分割完了", "ブラウザに保存完了"],
          translated: "本日のハンズオンは以上です。また次の動画でお会いしましょう。",
          source: "That’s all for today’s hands-on experience, see you in the next one!",
        },
      ],
    },
    stepsHeading: "6 つの翻訳ステップ",
    steps: [
      {
        number: "01",
        title: "字幕の取得とショートカット判定",
        lead: "動画のタイトル・チャンネル・概要欄・字幕一覧を読み取り、翻訳を省略できるか先に確認します。",
        points: [
          "ターゲット言語の字幕がすでにある場合は、そのまま表示に利用します。",
          "同じ元字幕を過去に翻訳していれば、フィンガープリント一致でローカル保存データを即表示します。",
          "翻訳が必要な場合は、自動字幕優先（設定で投稿者字幕優先に変更可能）で元字幕を取得します。",
        ],
      },
      {
        number: "02",
        title: "細切れ字幕のクリーニング",
        lead: "翻訳前に時間の重なりや途中の文、話者ラベルを整理し、一本のきれいなタイムラインに整えます。",
        points: [
          "重なった終了・開始時刻を調整し、字幕のちらつきを防ぎます。",
          "句読点なしで途切れた短い断片を自然な一文へ結合します。",
          "不要な話者プレフィックスを取り除き、翻訳対象を明確にします。",
        ],
        comparison: {
          caption: "ステップ 2：重なりと途切れを整えてから AI に渡します。",
          beforeLabel: "元の字幕",
          beforeCues: [
            { time: "00:12.0 → 00:15.2", source: "HOST: So if we open this", target: "（文の途中で切断・話者ラベル付き）" },
            { time: "00:14.8 → 00:17.5", source: "new workspace in the app", target: "（前の字幕と 0.4 秒重複）" },
          ],
          afterLabel: "整理後",
          afterCues: [
            {
              time: "00:12.0 → 00:17.5",
              source: "So if we open this new workspace in the app",
              target: "重複を解消し、1 つのまとまった文に結合",
            },
          ],
        },
      },
      {
        number: "03",
        title: "再生位置から先行翻訳＋グローバル 3 並列（アクティブタブ優先）",
        lead: "現在の再生位置の 3 文を最優先で翻訳して即座に表示し、残りをアクティブタブ優先のグローバル 3 並列プールで進めます。",
        points: [
          "再生位置優先スタート：途中から再生しても現在位置の 3 文から先に翻訳して後半を進め、前半は後から自動補完します。シーク時にも即座に優先順を切り替えます。",
          "グローバル 3 並列＋アクティブタブ優先：複数タブで同時に開いても全体で最大 3 リクエストに抑えつつ、見ているタブへ優先的に割り当ててレート制限を防ぎます。",
          "タイムアウト自動回復：1 バッチが 2 分を超えた場合は自動で半分に分割して再試行します。",
        ],
      },
      {
        number: "04",
        title: "前後 8 文の文脈翻訳と抜け漏れ補完",
        lead: "動画情報と前後各 8 文を文脈として添えて自然な口語に翻訳し、抜けた文は自動補完します。",
        points: [
          "タイトル・概要欄と前後 8 文を参照しつつ、隣り合う字幕の内容が混ざらないよう厳密に管理します。",
          "直訳を避け、固有名詞や数値を保ったまま自然な話し言葉へ整えます。",
          "番号の抜けがあれば前後 1 文ずつを添えて自動で再翻訳します。",
        ],
        comparison: {
          caption: "ステップ 4：語順とトーンを自然な話し言葉に整えます。",
          beforeLabel: "直訳",
          beforeCues: [
            {
              time: "逐語訳",
              source: "Save the file first so you don't lose your progress.",
              target: "あなたの進捗を失わないために、最初にファイルを保存してください。",
            },
          ],
          afterLabel: "文脈調整後",
          afterCues: [
            {
              time: "自然な字幕",
              source: "Save the file first so you don't lose your progress.",
              target: "作業が消えないよう、先にファイルを保存しておきましょう。",
            },
          ],
        },
      },
      {
        number: "05",
        title: "読みやすい分割と 0.65 秒ちらつき防止",
        lead: "意味のまとまりや固有名詞を保ったまま分割し、0.65 秒未満の一瞬表示を防ぎます。",
        points: [
          "意味の区切りや句読点を優先し、固有名詞や複合語が途中で切れないように調整します。",
          "文字数比率から表示時間を算出し、0.65 秒未満になる短い断片は自動で結合します。",
        ],
      },
      {
        number: "06",
        title: "ローカル保存とプレーヤーへのリアルタイム表示",
        lead: "完成したバイリンガル字幕をブラウザに保存し、動画の再生位置に合わせて表示します。",
        points: [
          "元テキストも一緒に保存するため、後から字幕取得が不安定になっても再生できます。",
          "シーク・倍速再生・一時停止に即座に追従します。",
          "バイリンガル表示・翻訳のみ表示、スタイル調整や画面上のドラッグ移動に対応しています。",
        ],
      },
    ],
    faqsHeading: "よくある質問",
    faqs: [
      {
        question: "動画の途中から見始めても数秒で字幕が出るのはなぜですか？",
        answer:
          "現在の再生位置にある 3 文を最優先で翻訳してすぐ画面に出し、その後はアクティブタブ優先のグローバル 3 並列プールで 12 文単位のバッチを後方へ進め、最後に前半を補完するためです。シークした際も優先順が即座に切り替わります。",
      },
      {
        question: "元の英語と語順が入れ替わることがあるのはなぜですか？",
        answer:
          "条件や理由を先に述べる方が自然な言語では、文単位で意味を保ったまま自然な語順に組み替えてから字幕として表示しているためです。",
      },
      {
        question: "短い字幕が一瞬で消えないようにする工夫はありますか？",
        answer:
          "文字数に応じて表示時間を配分し、推定表示時間が 0.65 秒を下回る断片は隣の字幕と結合してちらつきを防いでいます。",
      },
      {
        question: "字幕の保存先と、翻訳途中でタブを閉じたときの動作はどうなりますか？",
        answer:
          "完了した字幕も途中のバッチも、元字幕のフィンガープリントに紐づけてブラウザのローカル領域に保存されます。途中でタブを閉じると残りのリクエストを自動停止してトークン消費を抑えつつ、翻訳済み部分は保持されるため、再び開いたときは続きから再開できます。",
      },
    ],
    cta: {
      text: "この字幕パイプラインは VidLingo Chrome 拡張機能ですぐに試せます。",
      button: "Chrome に追加",
      homeLink: "VidLingo トップへ戻る",
    },
  },
};
