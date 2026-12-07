import { NextResponse, type NextRequest } from "next/server";
import {
  buildIdentifySystemPrompt,
  buildIdentifyUserPrompt,
  buildMockIdentifyResult,
  normalizeIdentifyResponse,
  type IdentifyContextHint,
} from "@/lib/identifyPrompt";
import type { DevMockAiMode } from "@/types/flower";

const IS_DEV = process.env.NODE_ENV === "development";
const MAX_IMAGE_DATA_URL_LENGTH = 5_500_000; // ~4 MB base64 安全上限
const REQUEST_TIMEOUT_MS = 28_000;

const GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

// 轻量内存日限流计数器（按天自动归零，单实例/开发与中小规模部署足够稳妥）
interface DailyCounterState {
  dateKey: string;
  globalCount: number;
  byClient: Map<string, number>;
}

const rateLimitState: DailyCounterState = {
  dateKey: "",
  globalCount: 0,
  byClient: new Map(),
};

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function resetCounterIfNewDay(): void {
  const today = getTodayKey();
  if (rateLimitState.dateKey !== today) {
    rateLimitState.dateKey = today;
    rateLimitState.globalCount = 0;
    rateLimitState.byClient.clear();
  }
}

function getClientKey(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

function getActiveConfig() {
  const provider = (process.env.VISION_PROVIDER || "gemini")
    .trim()
    .toLowerCase();

  if (provider === "openai-compatible") {
    const baseUrl = (process.env.VISION_API_BASE_URL || "").trim().replace(/\/+$/, "");
    const apiKey = (process.env.VISION_API_KEY || "").trim();
    const model = (process.env.VISION_MODEL || "").trim();
    return {
      provider: "openai-compatible" as const,
      configured: Boolean(baseUrl && apiKey && model),
      baseUrl,
      apiKey,
      model: model || "(未填写 VISION_MODEL)",
    };
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const model = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  return {
    provider: "gemini" as const,
    configured: Boolean(apiKey),
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    apiKey,
    model,
  };
}

function parseImageDataUrl(dataUrl: string): {
  mimeType: string;
  base64Data: string;
} | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1],
    base64Data: match[2],
  };
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxRetries = 1
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      // 仅在网络层偶发抖动且还有重试次数时短等后重试一次
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 450));
      }
    }
  }
  throw lastError;
}

function formatNetworkCause(err: unknown): string {
  if (!IS_DEV || !(err instanceof Error)) return "";
  const cause = (err as Error & { cause?: { code?: string; message?: string } })
    .cause;
  const code = cause?.code || (err.name === "AbortError" ? "TIMEOUT" : "");
  return code ? `（诊断码：${code}）` : "";
}

async function listAvailableGeminiModels(apiKey: string): Promise<
  Array<{ id: string; displayName: string; description: string }>
> {
  const res = await fetchWithRetry(
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
    {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
    },
    12_000,
    1
  );
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    models?: Array<{
      name?: string;
      displayName?: string;
      description?: string;
      supportedGenerationMethods?: string[];
    }>;
  } | null;

  const rawModels = data?.models ?? [];
  return rawModels
    .filter((m) => {
      const id = (m.name || "").replace(/^models\//, "");
      const methods = m.supportedGenerationMethods ?? [];
      if (!methods.includes("generateContent")) return false;
      if (!id.startsWith("gemini-")) return false;
      // 过滤掉纯语音/纯生图/纯嵌入/转写等不适合识花 JSON 的特化模型
      if (
        /(embedding|tts|image|nano-banana|transcribe|live|native-audio|computer-use|robotics|customtools)/i.test(
          id
        )
      ) {
        return false;
      }
      return true;
    })
    .map((m) => ({
      id: (m.name || "").replace(/^models\//, ""),
      displayName: m.displayName || (m.name || "").replace(/^models\//, ""),
      description: (m.description || "").slice(0, 72),
    }))
    .sort((a, b) => {
      // 把推荐的 Flash / Flash-Lite 模型排前面，方便挑性价比款
      const score = (id: string) => {
        if (/flash-lite/i.test(id)) return 0;
        if (/flash/i.test(id)) return 1;
        if (/hydrogen|pro/i.test(id)) return 2;
        return 3;
      };
      return score(a.id) - score(b.id) || b.id.localeCompare(a.id);
    });
}

async function callGeminiOnce(params: {
  apiKey: string;
  model: string;
  mimeType: string;
  base64Data: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;

  try {
    const res = await fetchWithRetry(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // 通过请求头传递密钥，避免密钥出现在 URL 日志里
          "x-goog-api-key": params.apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: params.systemPrompt }],
          },
          contents: [
            {
              role: "user",
              parts: [
                { text: params.userPrompt },
                {
                  inline_data: {
                    mime_type: params.mimeType,
                    data: params.base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      },
      REQUEST_TIMEOUT_MS,
      1
    );

    const data = (await res.json().catch(() => null)) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      error?: { message?: string; status?: string };
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: data?.error?.message || `Gemini API 返回状态码 ${res.status}`,
      };
    }

    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim();

    if (!text) {
      return {
        ok: false,
        status: 502,
        message: "Gemini 未返回可读取的文本结果。",
      };
    }

    return { ok: true, text };
  } catch (err) {
    const diag = formatNetworkCause(err);
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        status: 504,
        message: `连接 Gemini 超时${diag}。本地网络或代理偶发慢时点「重试」通常就会恢复，也可以试试换更轻快的 Flash-Lite 模型。`,
      };
    }
    return {
      ok: false,
      status: 502,
      message: `暂时无法连接到 Gemini 服务器${diag}。多半是代理节点短暂抖动（已自动重试过一次），点「重试」或切换稳定节点再试试。`,
    };
  }
}

async function callOpenAiCompatible(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  imageDataUrl: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const endpoint = `${params.baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: params.systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: params.userPrompt },
              { type: "image_url", image_url: { url: params.imageDataUrl } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message:
          data?.error?.message || `模型接口返回状态码 ${res.status}`,
      };
    }

    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      return {
        ok: false,
        status: 502,
        message: "模型接口未返回有效文本内容。",
      };
    }

    return { ok: true, text };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, status: 504, message: "连接视觉模型超时，请稍后再试。" };
    }
    return {
      ok: false,
      status: 502,
      message: "连接视觉模型接口失败，请检查 VISION_API_BASE_URL 与网络连接。",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** 仅返回是否已配置和当前所选模型名；开发模式下传 ?listModels=1 可实时拉取当前 Gemini Key 可用的模型清单（绝不暴露密钥） */
export async function GET(req: NextRequest) {
  const cfg = getActiveConfig();
  const wantModels =
    IS_DEV &&
    req.nextUrl.searchParams.get("listModels") === "1" &&
    cfg.provider === "gemini" &&
    cfg.configured;

  let availableModels: Array<{
    id: string;
    displayName: string;
    description: string;
  }> = [];

  if (wantModels) {
    try {
      availableModels = await listAvailableGeminiModels(cfg.apiKey);
    } catch {
      availableModels = [];
    }
  }

  return NextResponse.json({
    configured: cfg.configured,
    provider: cfg.provider,
    model: cfg.model,
    availableModels,
  });
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();

  let body: {
    imageDataUrl?: string;
    context?: IdentifyContextHint;
    mockMode?: DevMockAiMode;
    modelOverride?: string;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { errorCode: "BAD_REQUEST", error: "请求格式不正确。" },
      { status: 400 }
    );
  }

  // 开发模式实验台「模拟 AI 识花」：零成本测完 4 种交互分支
  if (IS_DEV && body.mockMode && body.mockMode !== "off") {
    await new Promise((r) => setTimeout(r, 420));
    const mockResult = buildMockIdentifyResult(body.mockMode);
    mockResult.meta.latencyMs = Date.now() - startedAt;
    return NextResponse.json(mockResult);
  }

  const imageDataUrl = body.imageDataUrl?.trim() || "";
  if (!imageDataUrl || !imageDataUrl.startsWith("data:image/")) {
    return NextResponse.json(
      { errorCode: "BAD_REQUEST", error: "缺少有效的图片数据。" },
      { status: 400 }
    );
  }

  if (imageDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
    return NextResponse.json(
      {
        errorCode: "PAYLOAD_TOO_LARGE",
        error: "图片体积超出识别上限，请重新压片后再试。",
      },
      { status: 413 }
    );
  }

  const cfg = getActiveConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      {
        errorCode: "NOT_CONFIGURED",
        error:
          "还没有在 .env.local 里填入视觉大模型 API Key。你可以先把 Key 贴进 .env.local 并重启服务，现在也能直接手动选花收录。",
      },
      { status: 503 }
    );
  }

  // 上线防刷保险丝（开发模式默认放宽，方便反复拍花调试）
  if (!IS_DEV) {
    resetCounterIfNewDay();
    const globalLimit = Math.max(
      1,
      Number.parseInt(process.env.DAILY_GLOBAL_LIMIT || "200", 10) || 200
    );
    if (rateLimitState.globalCount >= globalLimit) {
      return NextResponse.json(
        {
          errorCode: "RATE_LIMITED",
          error:
            "全站今天的 AI 识花额度已经用完啦，你仍然可以手动选花收入标本册，明天会自动恢复。",
        },
        { status: 429 }
      );
    }

    const freeLimit = Math.max(
      1,
      Number.parseInt(process.env.DAILY_FREE_LIMIT || "3", 10) || 3
    );
    const passcodes = (process.env.ACCESS_PASSCODES || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const suppliedPasscode = req.headers.get("x-petally-passcode")?.trim() || "";
    const hasPasscode =
      Boolean(suppliedPasscode) && passcodes.includes(suppliedPasscode);
    const perUserLimit = hasPasscode ? Math.max(30, freeLimit) : freeLimit;

    const clientKey = getClientKey(req);
    const used = rateLimitState.byClient.get(clientKey) ?? 0;
    if (used >= perUserLimit) {
      return NextResponse.json(
        {
          errorCode: "RATE_LIMITED",
          error: `今天的免费 AI 识花次数（${perUserLimit} 次）用完啦，你依然可以手动选花记录，明天会自动恢复。`,
        },
        { status: 429 }
      );
    }

    rateLimitState.globalCount += 1;
    rateLimitState.byClient.set(clientKey, used + 1);
  }

  const systemPrompt = buildIdentifySystemPrompt();
  const userPrompt = buildIdentifyUserPrompt(body.context);

  // 仅本地开发实验台允许临时覆写模型 ID，方便免重启对比不同模型效果
  const safeModelOverride =
    IS_DEV &&
    typeof body.modelOverride === "string" &&
    /^[a-zA-Z0-9._-]{2,80}$/.test(body.modelOverride.trim())
      ? body.modelOverride.trim()
      : null;

  const effectiveModel = safeModelOverride ?? cfg.model;

  let usedModel = effectiveModel;
  let upstreamText = "";

  if (cfg.provider === "gemini") {
    const parsedImg = parseImageDataUrl(imageDataUrl);
    if (!parsedImg) {
      return NextResponse.json(
        { errorCode: "BAD_REQUEST", error: "图片编码格式无法解析。" },
        { status: 400 }
      );
    }

    // 若用户显式选了某个模型则严格按它调；仅在默认配置返回 404 时才按备选 Flash 列表兜底
    const candidateModels = safeModelOverride
      ? [safeModelOverride]
      : Array.from(new Set([effectiveModel, ...GEMINI_FALLBACK_MODELS]));

    let lastErrorStatus = 502;
    let lastErrorMessage = "识花请求未能成功返回。";

    for (let i = 0; i < candidateModels.length; i += 1) {
      const targetModel = candidateModels[i];
      const res = await callGeminiOnce({
        apiKey: cfg.apiKey,
        model: targetModel,
        mimeType: parsedImg.mimeType,
        base64Data: parsedImg.base64Data,
        systemPrompt,
        userPrompt,
      });

      if (res.ok) {
        usedModel = targetModel;
        upstreamText = res.text;
        break;
      }

      lastErrorStatus = res.status;
      lastErrorMessage = res.message;

      // 仅当模型名不存在（404）时自动试下一个备选 Flash 模型；鉴权/限流/网络错误直接返回
      if (res.status !== 404) {
        break;
      }
    }

    if (!upstreamText) {
      const friendlyMessage =
        lastErrorStatus === 401 || lastErrorStatus === 403
          ? "Gemini API Key 似乎没有通过验证，请检查 .env.local 里的 GEMINI_API_KEY 是否复制完整、没有多余空格。"
          : lastErrorStatus === 429
            ? "当前 Gemini 免费层触发了短时限速（RPM/RPD），稍微等十几秒再点「重新识别」，或先手动选花。"
            : lastErrorMessage;

      return NextResponse.json(
        {
          errorCode:
            lastErrorStatus === 504 || lastErrorStatus === 502
              ? "NETWORK_ERROR"
              : "UPSTREAM_ERROR",
          error: friendlyMessage,
        },
        { status: lastErrorStatus >= 400 ? lastErrorStatus : 502 }
      );
    }
  } else {
    const res = await callOpenAiCompatible({
      baseUrl: cfg.baseUrl,
      apiKey: cfg.apiKey,
      model: cfg.model,
      imageDataUrl,
      systemPrompt,
      userPrompt,
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          errorCode:
            res.status === 504 || res.status === 502
              ? "NETWORK_ERROR"
              : "UPSTREAM_ERROR",
          error: res.message,
        },
        { status: res.status >= 400 ? res.status : 502 }
      );
    }
    upstreamText = res.text;
  }

  try {
    const normalized = normalizeIdentifyResponse(upstreamText, {
      provider: cfg.provider,
      model: usedModel,
      latencyMs: Date.now() - startedAt,
    });
    return NextResponse.json(normalized);
  } catch (err) {
    return NextResponse.json(
      {
        errorCode: "PARSE_ERROR",
        error:
          err instanceof Error
            ? err.message
            : "解析 AI 识花结果失败，请点重试或手动选花。",
      },
      { status: 502 }
    );
  }
}
