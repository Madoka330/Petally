# Petally 成长笔记与进度交接本

> 这份文档是写给你的「项目成长日记」，同时也是 AI 换新窗口时的「记忆交接本」。每完成一个小阶段，我们都会往这里记一笔。

---

## 当前进度

- **当前阶段**：阶段 3 · 视觉大模型识花全链路（Gemini + OpenAI 兼容双协议后端 `/api/identify`、`.env.local` 零泄露配置、高把握秒认 / 拿不准候选确认 / 图鉴外自动新开 `EX` 页 / 非花卉提醒、实验台模拟识花模式与防刷限流保险丝）已完成并真图实测跑通！
- **下一步目标**：阶段 5 · 手机外拍前把剩余真花测试完、按需在实验台增加「同图多模型横评」，并部署到 Vercel 开启手机真机 HTTPS 外拍（PWA）
- **已确定技术栈**：Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4 + 本地 IndexedDB + 视觉大模型 API + MapLibre GL JS（开源底图，预留高德升级口）
- **已确定视觉风格**：植物标本手账风（详见 [DESIGN.md](./DESIGN.md)）

### 里程碑清单

- [x] **阶段 0**：敲定技术栈、视觉风格、防失忆规则与开源去 AI 味技能，初始化 Git 并推上 GitHub
- [x] **阶段 1**：搭建 Next.js 项目骨架，跑起本地开发服务器
- [x] **阶段 1.5**：通过 `/grill-me` 确立混合图鉴收集玩法，升级为 24 种四季花卉图鉴墙（支持按花期/科属/花色切换、未点亮寻花线索、手账详情页含花语与采集时间轴换封面）
- [x] **阶段 2**：接通真实相机拍照 / 相册选图、图片压缩、EXIF/GPS 自动定位（附最近/附近常用地名快捷胶囊）+ 选填采集手记，以及本地 `IndexedDB` 持久化存储
- [x] **阶段 2.5**：借鉴《动森》《宝可梦》《Merlin》升级为「48 种四季精选 + `EX` 图鉴外新发现」双轨制与「当季可寻」筛选，并配齐仅限开发模式的 MC 创造模式实验台与本地 `test-photos/` 测试相册
- [x] **阶段 3**：接通大模型视觉 API，拍照识别主花种、分类与花语（把握不高时给候选确认），真正点亮图鉴或新开一页！
- [x] **阶段 4**：上线「赏花地图」与底部三段式手账栏（图鉴 · 拍一朵花 · 地图），实现顶部已点亮城市条、叠放标本圆片防挤压聚合与底部花束卡片带
- [ ] **阶段 5**：部署上线，拿着手机出门实拍点亮你的第一批真花！

---

## Petally 零件地图

| 文件 / 目录 | 人话绰号 | 它是干嘛的 |
| :--- | :--- | :--- |
| `AGENTS.md` | 员工入职手册 | 每次新开对话窗口，AI 会自动读它，保证不失忆、保持教学风格和去 AI 味规范 |
| `DESIGN.md` | 审美宪法 | 规定 Petally 的配色、字体和标本手账风长相，防止 AI 每次画出来的页面风格乱跑 |
| `LEARNING_NOTES.md` | 成长日记 & 交接本 | 你正在看的这份文件，记录进度和已经学过的概念 |
| `.agents/skills/impeccable/` | 前端设计总监 | 开源前端去 AI 味技能（`pbakaus/impeccable`），帮我们审查和打磨 UI 质感 |
| `.agents/skills/frontend-design/` | 审美防呆指南 | Anthropic 官方开源前端设计技能，防止页面落入平庸模板 |
| `.agents/skills/humanizer-zh/` | 语文去味老师 | 开源中文去 AI 味技能（`op7418/Humanizer-zh`），让网页文案和 AI 识花介绍都说人话 |
| `.gitignore` | 门卫小黑名单 | 告诉 Git 哪些文件绝对不要传到网上（比如装着 API 密码的 `.env.local` 和庞大的依赖包） |
| `package.json` | 项目身份证 & 依赖清单 | 记录 Petally 用了哪些开源库（Next.js、React、Tailwind、图标库）以及启动/构建命令 |
| `src/app/layout.tsx` | 网页总相框 | 负责整个网站的外壳：加载思源宋体/黑体/衬线学名字体、设定中文语言和网页标题 |
| `src/app/globals.css` | 颜料调色盘 | 把 `DESIGN.md` 里的档案纸白、苍松墨绿、苔藓绿写成全站通用的 CSS 颜色变量 |
| `src/app/page.tsx` | 首页入口 | 挂载 `HerbariumWall`，让打开网站第一眼直接进入图鉴收集墙 |
| `src/types/flower.ts` | 数据说明书 | 用 TypeScript 定义每一朵花、每一次拍照遇见、以及图鉴收集记录长什么样 |
| `src/data/flowers.ts` | 48 种四季花卉档案库 | 预置春夏秋冬各 12 种常见花（含百合、芍药、月季、紫藤、康乃馨、蝴蝶兰等）的学名、科属、精确开花月份、花语与寻花线索，以及 `EX` 测试样本 |
| `src/components/HerbariumWall.tsx` | 图鉴收集墙 | 主页核心组件：管着双轨进度条（`X / 48` + `新发现 +N`）、当季可寻筛选、按花期/科属/花色分组、真实相机/相册触发和 `IndexedDB` 读写 |
| `src/components/DevSandboxDrawer.tsx` | MC 创造模式实验台 | 仅本地开发可见的右侧滑出实验台：支持直喂 `test-photos/` 原图、一键撒花、解锁 `EX` 新发现、月份时间机器和一键清库 |
| `src/app/api/dev/test-photos/` | 本地测试相册管道 | 仅在 `NODE_ENV === "development"` 下生效的后端接口，把 `test-photos/` 里的手机原图连同 EXIF 完整送到前端测试 |
| `test-photos/` | 私房测试照片夹 | 放手机实拍花照用于快速测试；已被 `.gitignore` 严格屏蔽，绝不会上传 GitHub |
| `src/components/SpecimenDetailModal.tsx` | 植物标本手账弹窗 | 点开任意一朵花弹出的详情手账：支持展示与随时修改地点/手记、删除记录、记录新一次遇见以及切换封面照 |
| `src/components/CaptureRecordModal.tsx` | 新标本装裱台 | 拍完或选图后弹出的收录确认窗：负责展示压缩后的照片、挑选归入花种、自动回填定位与常用地名胶囊、写下采集手记 |
| `src/lib/exif.ts` | 照片暗袋侦探 | 纯前端解析 JPEG 原图头部的 EXIF 信息，在图片被压缩前抢救出拍摄日期和 GPS 经纬度，并计算两地距离 |
| `src/lib/image.ts` | 植物压片机 | 利用浏览器 Canvas 把几 MB 的原图压成省空间的标本大图（≤1280px）和网格/地图缩略图（≤420px） |
| `src/lib/location.ts` | 寻路与地名助手 | 负责调用浏览器 GPS、把经纬度翻译成城市与大概地名，并从历史记录里算出“附近/常用地名胶囊” |
| `src/lib/db.ts` | 本地标本仓库（IndexedDB） | 浏览器内置的离线数据库，持久化保存每一条采集记录、照片、封面设置，并为阶段 3 的新花种预留了专属仓位 |
| `src/lib/mapStyle.ts` | 地图底图调色台 | 独立的底图适配层：接入免 Key 开源 OpenFreeMap Positron 矢量底图、切换中文地名、调成植物标本纸色调，并预留 OSM 备用回退与高德扩展口 |
| `src/lib/mapClustering.ts` | 防挤压排布算盘 | 按当前屏幕像素距离把近处花朵自动合成「叠放标本纸环」，并汇总顶部「已点亮城市」胶囊和地理边界 |
| `src/components/FlowerMapView.tsx` | 赏花地图画布 | 集成 MapLibre GL JS、城市一键飞跃、无红点叠放标本圆片、底部可横滑花束卡片带与空状态引导 |
| `public/maplibre-gl-worker.mjs` | 地图后台小工 | MapLibre 渲染矢量瓦片所需的 Web Worker 脚本，显式放进 `public/` 避开 Turbopack 路径解析坑 |
| `docs/VISION_API_GUIDE.md` | 视觉大模型摸索指南 | 整理各家视觉 API 官网、5 点速查官方文档法、识花提示词技巧、防刷三层方案与后续同图横评计划 |
| `.env.example` / `.env.local` | 密钥模板与私密保险箱 | `.env.example` 记录可填配置项并上传 GitHub；`.env.local` 存放你的真实 `GEMINI_API_KEY`，被 `.gitignore` 严格锁死在本地 |
| `src/lib/identifyPrompt.ts` | 识花指令与安检员 | 把 48 种清单、拍照季节/城市和去 AI 味规范写进系统提示词，并负责把模型吐出的 JSON 清洗校验成安全数据结构，同时提供 4 种模拟模式 |
| `src/app/api/identify/route.ts` | 后厨识花调度台 | Next.js 服务端接口：用请求头安全携带 Key 调 Gemini（404 时自动备选 Flash）或 OpenAI 兼容接口，并内置上线每日限流防刷保险丝 |

---

## 已解锁概念图鉴

1. **常驻规则（`AGENTS.md`）vs 按需技能（`Skills`）**
   - `AGENTS.md` 是“贴在墙上的必背守则”，每场对话都会读；`Skills` 是“放在书架上的专业词典”，只有画页面或改文案时才翻开，省脑子（省上下文）又专业。
2. **前后端一体（Next.js）与密钥安全**
   - 前端是顾客看到的店面，后端是锁着门的后厨。大模型 API Key 就像银行卡密码，必须锁在后端的 `.env.local` 里，绝不能放到前端代码里。
3. **Git 与 `.gitignore`**
   - Git 是代码的“游戏存档器”，每次改好一点就存个档（commit），改坏了随时读档；`.gitignore` 用来把私密密钥和临时文件挡在存档门外。
4. **CSS 变量（Design Tokens）**
   - 与其在几十个文件里反复写死 `#2E5A44`，不如在 `globals.css` 里先给它起个名字叫 `--moss`（苔藓绿）。以后想微调配色，只要改一处，全站按钮瞬间同步换色。
5. **服务端组件 vs 客户端组件（`"use client"`）**
   - 在 Next.js 里，默认页面像“印好的宣传单”（服务端组件，加载快、省手机流量）；只有需要响应点击、记住切换状态（比如 `useState`）的局部零件，才在文件第一行贴上 `"use client"` 变成“可互动的小机关”。
6. **数据与界面分离 + `useMemo` 视图派生**
   - 我们并没有把 24 朵花写死成三份网页代码，而是只在 `flowers.ts` 存了一份干净的数据；不管你切到「按花期」「按科属」还是「按花色」，React 都用 `useMemo` 从同一份数据里实时重新分组排布——一份数据，千变万化的视图。
7. **为什么存照片用 `IndexedDB` 而不是 `localStorage`？**
   - `localStorage` 像贴在冰箱门上的便利贴，最多存约 5MB 文字，放十几张照片就爆了；`IndexedDB` 则是浏览器自带的地下储藏室，能异步存下几百 MB 的图片与结构化记录，关掉网页甚至断网重启都在。
8. **先抢救 EXIF，再用 Canvas 压片**
   - 手机拍的原图动辄 5~10 MB，而且用 Canvas 缩图后会自动剥掉原图自带的拍摄时间和 GPS 坐标（EXIF）。所以我们用 `Promise.all` 双线并行：一边从原图最前 128 KB 抢救出 EXIF 坐标和日期，一边压出大图和缩略图，两全其美！
9. **开发环境专属的「创造模式」（`process.env.NODE_ENV`）与静态预渲染坑**
   - 用 `NODE_ENV === "development"` 包住实验台按钮和测试相册 API，上线构建时 Next.js 会自动把它们摘干净，正式用户完全看不见。
   - 另外我们还踩到了一个 Next.js 16 经典好坑：页面渲染时直接写 `new Date()` 会把构建当天的日期写死进静态 HTML，改成在浏览器挂载后异步读取，每个访客就能永远看到自己当下真实的月份。
10. **矢量地图（WebGL）+ 屏幕像素聚合 + Web Worker 排错**
   - 矢量瓦片（MapLibre + OpenFreeMap）发过来的不是“死图片”，而是“道路/水系/地名数据”，所以加载完后我们能在代码里实时把地名切中文、把公园调成淡灰绿。
   - 用 `map.project([lng, lat])` 把经纬度转成屏幕像素，只要两朵花在屏幕上小于 56px 就合成一枚「叠放纸环」——无论缩到全国还是放到校园花坛都不会互相遮挡。
   - 这次还顺手抓到一个经典打包坑：Next.js 16 Turbopack 没自动托管 MapLibre 的 Web Worker 脚本导致返回 HTML 404，把它放进 `public/` 并调用 `setWorkerUrl()` 就彻底根治了。
11. **服务端环境变量零泄露 + 结构化 JSON 校验 + StrictMode 防抖**
   - 不带 `NEXT_PUBLIC_` 前缀的环境变量（如 `GEMINI_API_KEY`）只活在 Next.js 后端内存里，绝不会被打包进浏览器代码；我们用 `x-goog-api-key` 请求头传给 Google，连 URL 日志里都不会留下痕迹。
   - 大模型偶尔会多套一层 Markdown 代码块或拼错小字段，所以后端必须有一层“安检员”（`normalizeIdentifyResponse`）做清洗和兜底，绝不直接把模型原文信任喂给界面。
   - 开发模式下 React StrictMode 会故意挂载两次帮我们查隐患，加一个 80ms 轻量防抖就能避免每次打开照片白白多调一次 API。

---

## 灵感池（以后慢慢做的好玩点子）

- 我的个人花卉标本馆 / 图鉴（把拍过的花存下来）
- 给这朵花生成拍立得风格分享图
- 植物养护提醒 / 拍叶子诊断植物是不是生病了
- （随时把你冒出来的新脑洞记在这里！）
