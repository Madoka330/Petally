import { COLOR_META, PRESET_FLOWERS } from "@/data/flowers";
import type {
  AiCandidate,
  AiSpeciesDraft,
  ColorKey,
  DevMockAiMode,
  FlowerIdentifyResult,
  IdentificationConfidence,
  MatchLevel,
  SeasonKey,
} from "@/types/flower";

const PRESET_CATALOG_SUMMARY = PRESET_FLOWERS.map(
  (f) => `${f.id}|${f.name}|${f.family}|${f.bloomPeriod}`
).join("\n");

const PRESET_BY_ID = new Map(PRESET_FLOWERS.map((f) => [f.id, f]));
const PRESET_BY_NAME = new Map(PRESET_FLOWERS.map((f) => [f.name, f]));

export interface IdentifyContextHint {
  capturedAt?: string;
  city?: string;
  activeMonth?: number;
}

/**
 * 构建贴合植物标本手账气质（去 AI 味、诚实、先看特征再下结论）的系统提示词
 */
export function buildIdentifySystemPrompt(): string {
  return `你是 Petally（植物标本手账）里的植物识别伙伴，像一个懂花又实在的朋友在帮用户辨认随手拍下的花。

请先仔细观察画面中的花瓣数量与形状、花蕊结构、花序排列以及叶片形态，再给出严格合法的 JSON 结果（不要输出任何 Markdown 代码块以外的解释文字）。

【精选 48 种主花种目录（格式：id|中文名|科|常见花期）】
${PRESET_CATALOG_SUMMARY}

【识别与归类原则】
1. 先判断画面主角是不是“花或明显带花蕾的开花植物”：
   - 如果画面主要是纯绿树叶、光秃树干/远景大树、枯叶、草坪、水杯、人物、建筑或完全看不清花的轮廓，请诚实设 "isFlower": false，用一句轻松自然的中文写在 "nonFlowerMessage" 里，绝不硬编花名。
2. 归类到主花种（避免把普通用户绕晕）：
   - 凡是属于上面 48 种之一（含常见俗名/近缘园艺种，如“八仙花/洋绣球”归 hydrangea，“三色堇”归 viola，“腊梅”归 wintersweet，“月季/玫瑰/丰花月季”归 chinese-rose，“茶花”归 camellia），请将 "matchedPresetId" 设为对应的准确 id，并把更细的园艺品种名放进 "cultivarNote"（例如“染井吉野樱”“重瓣粉茶梅”）。
   - 如果画面里确定是一种清晰可见的花，但确实不在上面 48 种目录里（例如蓝雪花、酢浆草、石蒜之外的蒜香藤、美女樱、羽衣甘蓝、紫叶李花、红花檵木、鸡冠花等），请把 "matchedPresetId" 设为 null，并填写完整的 "unlistedSpecies" 对象，帮它自动新开一页图鉴。
3. 诚实校准把握程度（"confidence"）并**始终给出按把握从高到低排序的 Top-3 候选（"candidates"）**：
   - "high"：花朵清晰、形态特征明确（对应前端展示「特征吻合」）。
   - "medium"：花朵可辨认但部分关键部位被遮挡或存在近缘种（对应「形态相近」）。
   - "low"：花太远、逆光模糊或只有花苞（对应「疑似参考」）。
   - **重要**：无论 "confidence" 是高还是低，只要 "isFlower" 为 true，请在 "candidates" 中**始终返回 2~3 个按可能性从高到低排序的候选**（第 1 项即你的首选判断，第 2、3 项是最容易与它混淆的近缘花种）。每个候选必须附带：
     - "matchLevel": "exact"（特征吻合）| "close"（形态相近）| "possible"（疑似参考）；
     - "matchedPresetId"（若属于 48 种预设之一则填准确 id，否则填 null）；
     - "latinName"（标准拉丁学名，方便前端拉取植物图库标准参考图供用户核对）；
     - "reason"（15~28 字的具体形态对比理由，告诉用户怎么肉眼核对）。
4. 语言风格（说人话，不端着）：
   - "visualClue" 用 1 句具体好懂的话描述你看到的植物特征（如“五片椭圆形花瓣带浅裂，叶缘有细锯齿”）。
   - 若生成 "unlistedSpecies"，"flowerLanguage" 与 "hint" 要温暖、具体、有画面感，禁止空洞套话（不要用“不仅象征着……更承载着……”这类模板）。

【必须严格返回的 JSON 结构】
{
  "isFlower": true,
  "confidence": "high" | "medium" | "low",
  "visualClue": "一句话具体描述看到的花瓣、花蕊或叶片特征",
  "matchedPresetId": "若首选属于48种之一填准确id，否则填null",
  "cultivarNote": "可选的细分品种注记，不确定填null",
  "nonFlowerMessage": "仅当 isFlower 为 false 时填写的温和提示，否则填null",
  "candidates": [
    {
      "matchedPresetId": "若在48种内填id，否则null",
      "name": "按可能性排序的候选中文花名（第1项为首选，后2项为最像的近缘花）",
      "latinName": "标准拉丁学名（用于拉取植物参考图）",
      "matchLevel": "exact" | "close" | "possible",
      "reason": "肉眼核对要点（15~28字）"
    }
  ],
  "unlistedSpecies": {
    "name": "中文常见名（仅当 isFlower 为 true 且不在48种内时填写，否则整个字段填 null）",
    "latinName": "拉丁学名",
    "family": "科名（如 酢浆草科）",
    "genus": "属名（如 酢浆草属）",
    "season": "spring" | "summer" | "autumn" | "winter",
    "bloomPeriod": "如 3–5 月",
    "bloomMonths": [3, 4, 5],
    "colorGroup": "white" | "pink" | "red" | "yellow" | "blue-purple",
    "colorSwatch": "#HEX柔和色值",
    "flowerLanguage": "1~2句自然温暖的花语",
    "hint": "一句接地气的常见生长地线索"
  }
}`;
}

export function buildIdentifyUserPrompt(ctx?: IdentifyContextHint): string {
  const hints: string[] = [];
  if (ctx?.capturedAt) {
    hints.push(`拍摄日期：${ctx.capturedAt}`);
  } else if (ctx?.activeMonth) {
    hints.push(`当前月份：${ctx.activeMonth} 月`);
  }
  if (ctx?.city) {
    hints.push(`拍摄城市：${ctx.city}`);
  }

  const contextLine =
    hints.length > 0
      ? `补充时空线索（仅供参考，以画面实物为准）：${hints.join("，")}。`
      : "无额外时空线索，请直接根据画面辨认。";

  return `请识别这张照片里的植物并返回严格 JSON。\n${contextLine}`;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function safeSeason(val: unknown): SeasonKey {
  if (
    val === "spring" ||
    val === "summer" ||
    val === "autumn" ||
    val === "winter"
  ) {
    return val;
  }
  return "spring";
}

function safeColorGroup(val: unknown): ColorKey {
  if (
    val === "white" ||
    val === "pink" ||
    val === "red" ||
    val === "yellow" ||
    val === "blue-purple"
  ) {
    return val;
  }
  return "pink";
}

function safeHexColor(val: unknown, fallbackColorGroup: ColorKey): string {
  if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return COLOR_META[fallbackColorGroup].swatch;
}

function safeBloomMonths(val: unknown, season: SeasonKey): number[] {
  if (Array.isArray(val)) {
    const cleaned = Array.from(
      new Set(
        val
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12)
      )
    ).sort((a, b) => a - b);
    if (cleaned.length > 0) return cleaned;
  }
  if (season === "spring") return [3, 4, 5];
  if (season === "summer") return [6, 7, 8];
  if (season === "autumn") return [9, 10, 11];
  return [12, 1, 2];
}

function safeConfidence(val: unknown): IdentificationConfidence {
  if (val === "high" || val === "medium" || val === "low") {
    return val;
  }
  return "medium";
}

function safeMatchLevel(
  val: unknown,
  rankIndex: number,
  overallConfidence: IdentificationConfidence
): MatchLevel {
  if (val === "exact" || val === "close" || val === "possible") {
    return val;
  }
  if (rankIndex === 0) {
    return overallConfidence === "high"
      ? "exact"
      : overallConfidence === "medium"
        ? "close"
        : "possible";
  }
  return rankIndex === 1 ? "close" : "possible";
}

function resolvePresetId(
  rawId: unknown,
  fallbackName?: unknown
): string | undefined {
  if (typeof rawId === "string" && PRESET_BY_ID.has(rawId.trim())) {
    return rawId.trim();
  }
  if (typeof fallbackName === "string") {
    const clean = fallbackName.trim();
    const direct = PRESET_BY_NAME.get(clean);
    if (direct) return direct.id;
  }
  return undefined;
}

/** 将大模型返回的原始文本安全解析并归一化为强类型识花结果 */
export function normalizeIdentifyResponse(
  rawText: string,
  meta: FlowerIdentifyResult["meta"]
): FlowerIdentifyResult {
  const jsonText = stripJsonFences(rawText);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    throw new Error("模型返回的结果格式不够规整，请重试一次或手动选花。");
  }

  const isFlower = parsed.isFlower !== false;
  const confidence = safeConfidence(parsed.confidence);
  const visualClue =
    typeof parsed.visualClue === "string" && parsed.visualClue.trim()
      ? parsed.visualClue.trim()
      : isFlower
        ? "已观察画面中的花瓣与叶片特征。"
        : "画面里没有看到明显开放的花朵。";

  if (!isFlower) {
    return {
      isFlower: false,
      confidence,
      visualClue,
      nonFlowerMessage:
        typeof parsed.nonFlowerMessage === "string" &&
        parsed.nonFlowerMessage.trim()
          ? parsed.nonFlowerMessage.trim()
          : "这张照片看起来不太像花，要不要换一张靠近花朵的照片？如果确实是花，也可以直接在下面手动选一页。",
      meta,
    };
  }

  const rawUnlisted =
    parsed.unlistedSpecies && typeof parsed.unlistedSpecies === "object"
      ? (parsed.unlistedSpecies as Record<string, unknown>)
      : null;

  const matchedPresetId = resolvePresetId(
    parsed.matchedPresetId,
    rawUnlisted?.name
  );

  let unlistedSpecies: AiSpeciesDraft | undefined;
  if (!matchedPresetId && rawUnlisted && typeof rawUnlisted.name === "string" && rawUnlisted.name.trim()) {
    const season = safeSeason(rawUnlisted.season);
    const colorGroup = safeColorGroup(rawUnlisted.colorGroup);
    unlistedSpecies = {
      name: rawUnlisted.name.trim(),
      latinName:
        typeof rawUnlisted.latinName === "string" &&
        rawUnlisted.latinName.trim()
          ? rawUnlisted.latinName.trim()
          : "Species incognita",
      family:
        typeof rawUnlisted.family === "string" && rawUnlisted.family.trim()
          ? rawUnlisted.family.trim()
          : "待补充科",
      genus:
        typeof rawUnlisted.genus === "string" && rawUnlisted.genus.trim()
          ? rawUnlisted.genus.trim()
          : "待补充属",
      season,
      bloomPeriod:
        typeof rawUnlisted.bloomPeriod === "string" &&
        rawUnlisted.bloomPeriod.trim()
          ? rawUnlisted.bloomPeriod.trim()
          : "四季可见",
      bloomMonths: safeBloomMonths(rawUnlisted.bloomMonths, season),
      colorGroup,
      colorSwatch: safeHexColor(rawUnlisted.colorSwatch, colorGroup),
      flowerLanguage:
        typeof rawUnlisted.flowerLanguage === "string" &&
        rawUnlisted.flowerLanguage.trim()
          ? rawUnlisted.flowerLanguage.trim()
          : "在清单之外偶遇的小小惊喜，留给今天的散步。",
      hint:
        typeof rawUnlisted.hint === "string" && rawUnlisted.hint.trim()
          ? rawUnlisted.hint.trim()
          : "常在公园绿地、路边花坛或植物园偶遇。",
    };
  }

  const candidates: AiCandidate[] = [];
  if (Array.isArray(parsed.candidates)) {
    for (let idx = 0; idx < Math.min(3, parsed.candidates.length); idx += 1) {
      const item = parsed.candidates[idx];
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name.trim() : "";
      if (!name) continue;
      const presetId = resolvePresetId(obj.matchedPresetId, name);
      candidates.push({
        matchedPresetId: presetId,
        name: presetId ? PRESET_BY_ID.get(presetId)?.name ?? name : name,
        latinName:
          typeof obj.latinName === "string" && obj.latinName.trim()
            ? obj.latinName.trim()
            : presetId
              ? PRESET_BY_ID.get(presetId)?.latinName
              : undefined,
        matchLevel: safeMatchLevel(obj.matchLevel, idx, confidence),
        reason:
          typeof obj.reason === "string" && obj.reason.trim()
            ? obj.reason.trim()
            : "花瓣形态与色调比较接近",
      });
    }
  }

  const cultivarNote =
    typeof parsed.cultivarNote === "string" &&
    parsed.cultivarNote.trim() &&
    parsed.cultivarNote.trim().toLowerCase() !== "null"
      ? parsed.cultivarNote.trim()
      : undefined;

  return {
    isFlower: true,
    confidence,
    visualClue,
    matchedPresetId,
    cultivarNote,
    unlistedSpecies,
    candidates: candidates.length > 0 ? candidates : undefined,
    meta,
  };
}

/** 开发模式「模拟 AI 识花」生成 4 种典型场景，不消耗真实 API 额度 */
export function buildMockIdentifyResult(
  mode: Exclude<DevMockAiMode, "off">
): FlowerIdentifyResult {
  const baseMeta = {
    provider: "mock-sandbox",
    model: `模拟模式 · ${mode}`,
    latencyMs: 320,
    isMock: true,
  };

  if (mode === "preset-high") {
    return {
      isFlower: true,
      confidence: "high",
      visualClue:
        "花瓣厚实呈叠瓣状，革质深绿叶片边缘有细密锯齿，是很典型的冬日山茶特征。",
      matchedPresetId: "camellia",
      cultivarNote: "重瓣红山茶",
      candidates: [
        {
          matchedPresetId: "camellia",
          name: "山茶",
          latinName: "Camellia japonica",
          matchLevel: "exact",
          reason: "花瓣厚实紧凑、叶面油亮有细锯齿，与红山茶吻合",
        },
        {
          matchedPresetId: "sasanqua",
          name: "茶梅",
          latinName: "Camellia sasanqua",
          matchLevel: "close",
          reason: "若花朵略小且花瓣一片片散落，则更偏向茶梅",
        },
        {
          matchedPresetId: "chinese-rose",
          name: "月季",
          latinName: "Rosa chinensis",
          matchLevel: "possible",
          reason: "花色接近，但月季枝条常带刺且叶片为羽状复叶",
        },
      ],
      meta: baseMeta,
    };
  }

  if (mode === "uncertain-candidates") {
    return {
      isFlower: true,
      confidence: "low",
      visualClue:
        "画面略微逆光，能看出是深绿革质叶上的粉红色多瓣花，但花萼与花柄看不太清。",
      matchedPresetId: "sasanqua",
      candidates: [
        {
          matchedPresetId: "sasanqua",
          name: "茶梅",
          latinName: "Camellia sasanqua",
          matchLevel: "close",
          reason: "花朵稍小且花瓣展开较松散，初冬花坛很常见",
        },
        {
          matchedPresetId: "camellia",
          name: "山茶",
          latinName: "Camellia japonica",
          matchLevel: "close",
          reason: "叶片光泽感很接近，若花瓣更厚更紧凑偏向山茶",
        },
        {
          matchedPresetId: "chinese-rose",
          name: "月季",
          latinName: "Rosa chinensis",
          matchLevel: "possible",
          reason: "若枝条带刺且为羽状复叶，则属于冬花月季",
        },
      ],
      meta: baseMeta,
    };
  }

  if (mode === "unlisted-ex") {
    return {
      isFlower: true,
      confidence: "high",
      visualClue:
        "三片倒心形小叶配淡紫红色五瓣漏斗状小花，是路边砖缝和草坪里常见的红花酢浆草。",
      unlistedSpecies: {
        name: "红花酢浆草",
        latinName: "Oxalis corymbosa",
        family: "酢浆草科",
        genus: "酢浆草属",
        season: "spring",
        bloomPeriod: "3–11 月",
        bloomMonths: [3, 4, 5, 6, 7, 8, 9, 10, 11],
        colorGroup: "pink",
        colorSwatch: "#D78CA8",
        flowerLanguage: "不起眼的草坪角落里，总有一小簇安静又顽强的粉紫微光。",
        hint: "校园草坪边缘、树池或石阶缝隙里低头常能遇见，阴天时会轻轻合拢。",
      },
      candidates: [
        {
          name: "红花酢浆草",
          latinName: "Oxalis corymbosa",
          matchLevel: "exact",
          reason: "三出倒心形复叶与五瓣粉紫小花是标志特征",
        },
        {
          matchedPresetId: "viola",
          name: "角堇",
          latinName: "Viola cornuta",
          matchLevel: "possible",
          reason: "花色接近，但角堇花瓣呈上下不对称的蝴蝶状",
        },
      ],
      cultivarNote: "关节酢浆草 / 红花酢浆草",
      meta: baseMeta,
    };
  }

  return {
    isFlower: false,
    confidence: "high",
    visualClue: "画面里主要是一片深绿树叶与枝干背景，没有看到清晰开放的花朵。",
    nonFlowerMessage:
      "这张看起来更像树叶或风景，暂时没找到明显的花朵主角。可以换一张凑近花瓣的照片，如果角落里确实藏着花，也可以直接手动选一页。",
    meta: baseMeta,
  };
}
