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
