export type SeasonKey = "spring" | "summer" | "autumn" | "winter";

export type ColorKey = "white" | "pink" | "red" | "yellow" | "blue-purple";

export type GroupByMode = "season" | "family" | "color";

export type CollectionFilter = "all" | "collected" | "uncollected";

/** 图鉴中的一种“主花种”（既包含预置 24 种，也兼容后续新发现的清单外花卉） */
export interface FlowerSpecies {
  id: string;
  catalogNo: string;
  name: string;
  latinName: string;
  family: string;
  genus: string;
  season: SeasonKey;
  bloomPeriod: string;
  colorGroup: ColorKey;
  /** 植物颜料点缀色（柔和克制，仅作色系提示与示例纸面微调） */
  colorSwatch: string;
  flowerLanguage: string;
  /** 未点亮时给普通人的寻花线索 */
  hint: string;
  isPreset: boolean;
}

/** 单次拍照采集记录（同一种花可以遇见很多次） */
export interface FlowerSighting {
  id: string;
  speciesId: string;
  /** 真实照片 DataURL/BlobURL；阶段 1.5 演示模式可为空，改由示例标本纸面承载 */
  photoUrl?: string;
  capturedAt: string;
  /** 细分品种注记，例如“染井吉野樱” */
  cultivarNote?: string;
  /** 拍摄地点随记，例如“小区东门林荫道” */
  locationNote?: string;
  isDemo?: boolean;
}

/** 某一花种在用户图鉴里的收集状态 */
export interface CollectedEntry {
  speciesId: string;
  coverSightingId: string;
  sightings: FlowerSighting[];
}
