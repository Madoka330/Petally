import type {
  CollectedEntry,
  FlowerSighting,
  FlowerSpecies,
} from "@/types/flower";

const DB_NAME = "petally-herbarium";
const DB_VERSION = 1;

const STORE_SIGHTINGS = "sightings";
const STORE_SPECIES_META = "species_meta";
const STORE_CUSTOM_SPECIES = "custom_species";

interface SpeciesMetaRecord {
  speciesId: string;
  coverSightingId: string;
  updatedAt: number;
}

export interface HerbariumSnapshot {
  collection: Record<string, CollectedEntry>;
  customSpecies: FlowerSpecies[];
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("当前环境不支持浏览器本地数据库 IndexedDB。"));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SIGHTINGS)) {
        const store = db.createObjectStore(STORE_SIGHTINGS, { keyPath: "id" });
        store.createIndex("by_species", "speciesId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SPECIES_META)) {
        db.createObjectStore(STORE_SPECIES_META, { keyPath: "speciesId" });
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOM_SPECIES)) {
        db.createObjectStore(STORE_CUSTOM_SPECIES, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("无法打开本地标本数据库。"));
  });
}

function promisifyRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("数据库读写失败。"));
  });
}

function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("数据库事务提交失败。"));
    tx.onabort = () => reject(tx.error ?? new Error("数据库事务已中止。"));
  });
}

/** 读取浏览器本地保存的全部花卉收集记录与自定义新花种 */
export async function loadHerbariumSnapshot(): Promise<HerbariumSnapshot> {
  if (!isIndexedDbAvailable()) {
    return { collection: {}, customSpecies: [] };
  }

  const db = await openDatabase();
  try {
    const tx = db.transaction(
      [STORE_SIGHTINGS, STORE_SPECIES_META, STORE_CUSTOM_SPECIES],
      "readonly"
    );

    const [sightings, metas, customSpecies] = await Promise.all([
      promisifyRequest(
        tx.objectStore(STORE_SIGHTINGS).getAll() as IDBRequest<FlowerSighting[]>
      ),
      promisifyRequest(
        tx.objectStore(STORE_SPECIES_META).getAll() as IDBRequest<
          SpeciesMetaRecord[]
        >
      ),
      promisifyRequest(
        tx.objectStore(STORE_CUSTOM_SPECIES).getAll() as IDBRequest<
          FlowerSpecies[]
        >
      ),
    ]);

    const metaMap = new Map<string, SpeciesMetaRecord>();
    for (const meta of metas) {
      metaMap.set(meta.speciesId, meta);
    }

    const grouped = new Map<string, FlowerSighting[]>();
    for (const sighting of sightings) {
      const list = grouped.get(sighting.speciesId) ?? [];
      list.push(sighting);
      grouped.set(sighting.speciesId, list);
    }

    const collection: Record<string, CollectedEntry> = {};
    for (const [speciesId, list] of grouped.entries()) {
      list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      const savedCoverId = metaMap.get(speciesId)?.coverSightingId;
      const validCoverId = list.some((s) => s.id === savedCoverId)
        ? (savedCoverId as string)
        : list[0].id;

      collection[speciesId] = {
        speciesId,
        coverSightingId: validCoverId,
        sightings: list,
      };
    }

    return { collection, customSpecies };
  } finally {
    db.close();
  }
}

/** 存入一条新的采集记录；如果是该花种的首条记录，自动设为封面 */
export async function saveSightingToDb(
  sighting: FlowerSighting
): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_SIGHTINGS, STORE_SPECIES_META], "readwrite");
    const sightingStore = tx.objectStore(STORE_SIGHTINGS);
    const metaStore = tx.objectStore(STORE_SPECIES_META);

    sightingStore.put(sighting);

    const existingMeta = await promisifyRequest(
      metaStore.get(sighting.speciesId) as IDBRequest<
        SpeciesMetaRecord | undefined
      >
    );
    if (!existingMeta) {
      metaStore.put({
        speciesId: sighting.speciesId,
        coverSightingId: sighting.id,
        updatedAt: Date.now(),
      } satisfies SpeciesMetaRecord);
    }

    await waitForTransaction(tx);
  } finally {
    db.close();
  }
}

/** 更新某条采集记录的地点、城市、手记或品种注记 */
export async function updateSightingInDb(
  sightingId: string,
  patch: Partial<
    Pick<
      FlowerSighting,
      "city" | "locationNote" | "fieldNote" | "cultivarNote" | "coordinates"
    >
  >
): Promise<FlowerSighting | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_SIGHTINGS], "readwrite");
    const store = tx.objectStore(STORE_SIGHTINGS);
    const existing = await promisifyRequest(
      store.get(sightingId) as IDBRequest<FlowerSighting | undefined>
    );
    if (!existing) {
      return null;
    }
    const updated: FlowerSighting = { ...existing, ...patch };
    store.put(updated);
    await waitForTransaction(tx);
    return updated;
  } finally {
    db.close();
  }
}

/** 切换某一花种在图鉴墙上的封面照片 */
export async function setSpeciesCoverInDb(
  speciesId: string,
  sightingId: string
): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_SPECIES_META], "readwrite");
    tx.objectStore(STORE_SPECIES_META).put({
      speciesId,
      coverSightingId: sightingId,
      updatedAt: Date.now(),
    } satisfies SpeciesMetaRecord);
    await waitForTransaction(tx);
  } finally {
    db.close();
  }
}

/** 删除一条采集记录，并自动维护封面或还原未点亮状态；若删光的是图鉴外新发现的最后一张，一并彻底清除其花种记录不留空壳 */
export async function deleteSightingFromDb(
  speciesId: string,
  sightingId: string
): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(
      [STORE_SIGHTINGS, STORE_SPECIES_META, STORE_CUSTOM_SPECIES],
      "readwrite"
    );
    const sightingStore = tx.objectStore(STORE_SIGHTINGS);
    const metaStore = tx.objectStore(STORE_SPECIES_META);
    const customSpeciesStore = tx.objectStore(STORE_CUSTOM_SPECIES);

    sightingStore.delete(sightingId);

    const remaining = await promisifyRequest(
      sightingStore
        .index("by_species")
        .getAll(speciesId) as IDBRequest<FlowerSighting[]>
    );
    const filtered = remaining
      .filter((s) => s.id !== sightingId)
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

    if (filtered.length === 0) {
      metaStore.delete(speciesId);
      // 48 种精选花不在此表，delete 为安全空操作；图鉴外新发现则会连壳一起彻底清除
      customSpeciesStore.delete(speciesId);
    } else {
      const meta = await promisifyRequest(
        metaStore.get(speciesId) as IDBRequest<SpeciesMetaRecord | undefined>
      );
      if (!meta || meta.coverSightingId === sightingId) {
        metaStore.put({
          speciesId,
          coverSightingId: filtered[0].id,
          updatedAt: Date.now(),
        } satisfies SpeciesMetaRecord);
      }
    }

    await waitForTransaction(tx);
  } finally {
    db.close();
  }
}

/** 为阶段 3 预留：当 AI 认出精选清单外的新花时，自动新开一页写入本地 */
export async function saveCustomSpeciesToDb(
  species: FlowerSpecies
): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOM_SPECIES], "readwrite");
    tx.objectStore(STORE_CUSTOM_SPECIES).put(species);
    await waitForTransaction(tx);
  } finally {
    db.close();
  }
}

/** 开发者实验台专用：一键清空本地 IndexedDB 全部标本与自定义新发现 */
export async function clearHerbariumDb(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDatabase();
  try {
    const tx = db.transaction(
      [STORE_SIGHTINGS, STORE_SPECIES_META, STORE_CUSTOM_SPECIES],
      "readwrite"
    );
    tx.objectStore(STORE_SIGHTINGS).clear();
    tx.objectStore(STORE_SPECIES_META).clear();
    tx.objectStore(STORE_CUSTOM_SPECIES).clear();
    await waitForTransaction(tx);
  } finally {
    db.close();
  }
}
