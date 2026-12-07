export type SeasonKey = "spring" | "summer" | "autumn" | "winter";

export type ColorKey = "white" | "pink" | "red" | "yellow" | "blue-purple";

export type GroupByMode = "season" | "family" | "color";

export type CollectionFilter = "all" | "in-season" | "collected" | "uncollected";

/** 图鉴中的一种“主花种”（既包含预置 48 种四季精选，也兼容拍到的图鉴外新发现 EX） */
export interface FlowerSpecies {
  id: string;
  catalogNo: string;
  name: string;
  latinName: string;
  family: string;
  genus: string;
  season: SeasonKey;
  bloomPeriod: string;
  /** 主要开花月份（1~12），驱动「当季可寻」筛选 */
  bloomMonths?: number[];
  colorGroup: ColorKey;
  /** 植物颜料点缀色（柔和克制，仅作色系提示与示例纸面微调） */
  colorSwatch: string;
  flowerLanguage: string;
  /** 未点亮时给普通人的寻花线索 */
  hint: string;
  isPreset: boolean;
}

/** 采集坐标（统一使用国际标准 WGS-84，方便与开源地图对齐，也为后续国内底图留转换口） */
export interface GeoPoint {
  lat: number;
  lng: number;
  source: "exif" | "gps" | "manual";
}

/** 常用 / 附近地点快捷胶囊 */
export interface PlaceSuggestion {
  locationNote: string;
  city?: string;
  useCount: number;
  lastUsedAt: number;
  distanceMeters?: number;
  isNearby: boolean;
}

/** 单次拍照采集记录（同一种花可以遇见很多次） */
export interface FlowerSighting {
  id: string;
  speciesId: string;
  /** 压缩后的主照片 DataURL；演示模式可为空，改由示例标本纸面承载 */
  photoUrl?: string;
  /** 轻量缩略图 DataURL（用于图鉴网格与阶段 4 地图叠放圆片） */
  thumbUrl?: string;
  /** 展示用采集日期，例如 2026.04.06 */
  capturedAt: string;
  /** 写入时间戳（用于时间轴排序与常用地名推荐） */
  createdAt?: number;
  /** 细分品种注记，例如“染井吉野樱” */
  cultivarNote?: string;
  /** 所在城市，例如“杭州”（供阶段 4 顶部「已点亮城市」条使用） */
  city?: string;
  /** 自定义地点称呼，例如“图书馆东侧草坪” */
  locationNote?: string;
  /** 经纬度坐标（供阶段 4 赏花地图落点） */
  coordinates?: GeoPoint;
  /** 用户写下的采集手记 / 当时心情（选填，随时可补写或修改） */
  fieldNote?: string;
  isDemo?: boolean;
}

/** 某一花种在用户图鉴里的收集状态 */
export interface CollectedEntry {
  speciesId: string;
  coverSightingId: string;
  sightings: FlowerSighting[];
}

export type IdentificationConfidence = "high" | "medium" | "low";

/** 植物博物鉴定风可信度分档：特征吻合 / 形态相近 / 疑似参考 */
export type MatchLevel = "exact" | "close" | "possible";

/** 开发者实验台：免消耗 API 的模拟识花分支 */
export type DevMockAiMode =
  | "off"
  | "preset-high"
  | "uncertain-candidates"
  | "unlisted-ex"
  | "non-flower";

/** 当 AI 认出精选 48 种之外的新花时，自动生成的隐藏发现档案草稿 */
export interface AiSpeciesDraft {
  name: string;
  latinName: string;
  family: string;
  genus: string;
  season: SeasonKey;
  bloomPeriod: string;
  bloomMonths: number[];
  colorGroup: ColorKey;
  colorSwatch: string;
  flowerLanguage: string;
  hint: string;
}

/** 按把握排序的 Top-3 候选花种 */
export interface AiCandidate {
  matchedPresetId?: string;
  name: string;
  latinName?: string;
  matchLevel: MatchLevel;
  reason: string;
}

/** 标准植物参考图查询结果（iNaturalist / Wikipedia 公开接口） */
export interface ReferencePhotoResult {
  imageUrl: string | null;
  source: "inaturalist" | "wikipedia" | "none";
  attribution?: string;
  searchUrl: string;
}

/** /api/identify 返回的统一结构化识花结果 */
export interface FlowerIdentifyResult {
  isFlower: boolean;
  confidence: IdentificationConfidence;
  /** AI 观察到的花瓣/叶片/花序特征（先看图说话再下结论） */
  visualClue: string;
  /** 若归入 48 种预设主花种之一，返回对应 ID */
  matchedPresetId?: string;
  /** 非花卉时的友好提示 */
  nonFlowerMessage?: string;
  /** 细分品种注记，如“重瓣红山茶” */
  cultivarNote?: string;
  /** 若属于图鉴外新花，提供可直接入册的新发现档案草稿 */
  unlistedSpecies?: AiSpeciesDraft;
  /** 把握不高时给出的 2~3 个候选 */
  candidates?: AiCandidate[];
  meta: {
    provider: string;
    model: string;
    latencyMs: number;
    isMock?: boolean;
  };
}
