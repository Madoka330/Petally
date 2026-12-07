import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";

export type MapTileProviderId = "openfreemap-herbarium" | "osm-fallback";

export interface MapProviderConfig {
  id: MapTileProviderId;
  label: string;
  /** MapLibre 接受的样式 URL 或内联 StyleSpecification */
  style: string | StyleSpecification;
  isVector: boolean;
}

/**
 * 独立的地图底图适配层
 * - 默认采用完全开源、免 API Key 的 OpenFreeMap Positron 矢量底图，并在加载后微调为植物标本纸色调 + 中文地名优先。
 * - 若网络受限导致矢量瓦片加载失败，自动回退至 OSM 栅格底图。
 * - 日后如需接入高德自定义淡雅底图（显示更精细的国内校园教学楼与小路名），只需在此新增 provider 并在传入前做 WGS-84 -> GCJ-02 转换即可，无需改动上层地图交互组件。
 */
export const OPENFREEMAP_HERBARIUM_PROVIDER: MapProviderConfig = {
  id: "openfreemap-herbarium",
  label: "OpenFreeMap 手账底图",
  style: "https://tiles.openfreemap.org/styles/positron",
  isVector: true,
};

export const OSM_FALLBACK_PROVIDER: MapProviderConfig = {
  id: "osm-fallback",
  label: "OpenStreetMap 备用底图",
  isVector: false,
  style: {
    version: 8,
    sources: {
      "osm-raster": {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "osm-raster-layer",
        type: "raster",
        source: "osm-raster",
        paint: {
          "raster-saturation": -0.45,
          "raster-brightness-min": 0.14,
          "raster-contrast": -0.08,
        },
      },
    ],
  },
};

/**
 * 在 OpenFreeMap Positron 矢量样式加载完毕后：
 * 1. 将城市、公园、道路等标注切换为简体中文优先（name:zh -> name:zh-Hans -> name）；
 * 2. 将底图微调为 Petally 档案纸白（#F6F7F2）、柔和灰绿公园（#E5EEE4）与淡青水系（#E0EAEB），让花卉圆片成为绝对主角。
 */
export function applyBotanicalHerbariumTheme(map: MapLibreMap): void {
  const style = map.getStyle();
  if (!style?.layers) return;

  for (const layer of style.layers) {
    const id = layer.id.toLowerCase();

    try {
      // 1. 优先展示中文地名（跳过高速编号/盾牌类图层）
      if (layer.type === "symbol" && layer.layout && "text-field" in layer.layout) {
        const rawField = JSON.stringify(layer.layout["text-field"] ?? "");
        if (!rawField.includes("ref") && !id.includes("shield") && !id.includes("number")) {
          map.setLayoutProperty(layer.id, "text-field", [
            "coalesce",
            ["get", "name:zh"],
            ["get", "name:zh-Hans"],
            ["get", "name:zh-CN"],
            ["get", "name"],
          ]);
        }
        map.setPaintProperty(
          layer.id,
          "text-color",
          id.includes("water") ? "#58706C" : "#3A4B41"
        );
        map.setPaintProperty(layer.id, "text-halo-color", "rgba(246, 247, 242, 0.92)");
        continue;
      }

      // 2. 档案纸白底色
      if (layer.type === "background") {
        map.setPaintProperty(layer.id, "background-color", "#F6F7F2");
        continue;
      }

      // 3. 柔和植物水系与公园绿地
      if (layer.type === "fill") {
        if (id.includes("water")) {
          map.setPaintProperty(layer.id, "fill-color", "#DFEAEB");
        } else if (
          id.includes("park") ||
          id.includes("grass") ||
          id.includes("wood") ||
          id.includes("forest") ||
          id.includes("garden") ||
          id.includes("green") ||
          id.includes("landcover")
        ) {
          map.setPaintProperty(layer.id, "fill-color", "#E6EFE4");
        } else if (id.includes("building")) {
          map.setPaintProperty(layer.id, "fill-color", "#ECEFE8");
          if (layer.paint && "fill-outline-color" in layer.paint) {
            map.setPaintProperty(layer.id, "fill-outline-color", "#DCE2D6");
          }
        } else if (id.includes("landuse") || id.includes("residential")) {
          map.setPaintProperty(layer.id, "fill-color", "#F2F4EE");
        }
        continue;
      }

      // 4. 水系线与柔和边界线
      if (layer.type === "line") {
        if (id.includes("waterway")) {
          map.setPaintProperty(layer.id, "line-color", "#D6E4E5");
        } else if (id.includes("boundary")) {
          map.setPaintProperty(layer.id, "line-color", "#C9D3C3");
        }
      }
    } catch {
      // 个别样式图层不支持某属性时静默跳过，避免影响地图渲染
    }
  }
}
