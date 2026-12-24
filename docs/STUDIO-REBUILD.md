# 素旅记 · 旅行书屋

这一版更新 `web/` 的网页入口与交互层。产品范围参考《素旅记-产品功能说明书》。本轮更新了网页及其 Python 服务。社区使用同一个账号库，并在首次访问时增建独立的社区数据表。保留原回忆、账号和共享行程。Android 原生界面、Travel2 和旧静态包未改动。详细功能、限制和回归记录见 [功能核对表](./JOURNEY-CHECKLIST.md)。

## 周末出走与旅程总结

2026 年 12 月 24 日更新。首次进入可点「试走一趟」，也能从行程中心或 [固定网址](https://sunjunjie12323.github.io/travel/#weekend) 直接试算。起点为第一站，填好最晚到家时间、返程预留和每人预算，再点「调整预估花费」。若删去末站就可满足限制，页面会显示能节省的金额与时间。试读仅使用内置图和本机画笔。详细数字和使用限制见[改版记录](WEEKEND-REVIEW.md)。

新建行程的日期取设备当天，周末默认选最近一次还未过去的周六。修改出发日期会按原天数重算返回日期。缩短行程时，如后几天已有安排，会先提示处理。历史照片和票夹保留原日期。出发前核对会提醒站点时间倒排、总账超支、票据超出行程日期，以及机票或火车票距未完成站点不足 30 分钟的情形。

从行程详情进入「把这一程装进书里」。系统按日期、站名和城市匹配照片，先排除私密照片，可手工补选，单本最多 24 张。直接成书采用本机画笔、照片信息和已写的文字。AI 编排先进入选图页，再按选择的识图方式确认生成。请勿将含有私人信息的绘本或导出文件公开分享。

## 打开与操作

在仓库根目录运行 `python web/server.py`，访问 [本机书屋](http://127.0.0.1:4173/)。已有本机服务时直接刷新。相册与站点来源绑定，查找旧数据时请沿用原来的浏览器、域名与端口。需要 WebGL 才能进入实时房间。`?q=low` 可降低渲染负担，系统的“减少动态效果”会让镜头直接到位。

- **右上角的指南针**可进入全景。拖动或按方向键环顾。窗侧书架进入绘本，后墙书架打开旅行回顾。底部地图可从路线切换到足迹和贵州九市州。
- **书桌**显示最近旅程、待整理数量与往年今日。相邻记录相隔超过 72 小时会自动分段。点相片打开对应记录，点画册开书。
- **书页**支持点目录、拖动翻页和方向键翻页。轻触贴纸可调整位置，双指可缩放、旋转，再点一次可看详情。底部可添加手写、文字、图案和表情。点叉或 Esc 合书。
- **相机柜**点击相机可拍照或录制三秒 Live，点击相机包打开回忆相册，可浏览或导入照片。使用麦克风、相机和定位时按浏览器提示授权。镜前的相框展示收藏。
- **数据**沿用 `guikesong_web_v2`、IndexedDB `suoxingji/media` 和 v2 备份。设置里可以导出含私密内容的本机备份。导入同 ID 记录时保留本机版本。手动同步与当前打开期间的自动同步均需用户选择。自动同步遇到版本冲突会暂停。清空本机前请自行保留副本。
- **网络**登录、共享行程和旅行社区由 Python 服务提供。社区图片解码和重新编码需要 Pillow。真实讲解和目的地探索还依赖已配置的 AI 代理。生成前会提示将所选照片和地点发给服务，私密照片不可发送。天气由用户点击后按城市坐标向 Open-Meteo 请求。示例讲解与行程来自 `web/demo`。离线可用性依赖之前缓存的公开资源，账号和在线查询仍需联网。

## AI 导游

可直接说“明天从贵阳去北京玩三天，列车价格适中，酒店口碑好又不贵”。先看按天安排和推荐理由，点「查看备选」比较其他选择。行程详情可带入已有路线。查价范围、酒店推广和部署验证见[导游查价与酒店推广](GUIDE-BOOKING.md)。

[打开 AI 导游](http://127.0.0.1:4173/#guide)，直接发一句“贵阳玩两天，想去天河潭”。按天查看路线后可以接着说“第二天下午两点再出门”。点自定义可改时间、地点、顺序、预算或天数，下一次对话会沿用修改后的草稿。点保存行程或更新行程才写入行程中心。关闭面板再打开可接着聊，刷新前请先保存需要的行程。

行程详情和地图的路线页也能带着当前路线进入同一对话。更多菜单保留旅行偏好、照片讲解、比较目的地及住宿交通查询。发送时会附上最近几轮对话、当前路线和旅行偏好，不附带相册、账单或票夹。生成的路线和讲解仅供参考，开放时间和交通请另行核对。

服务使用 `POST /api/ai/travel-chat`。配置本机 Ollama 时，或 MoMA 返回 403 时，对话规划可使用服务端本机已运行的 Ollama 和已安装的 `qwen2.5:3b`。本地生成的回答有标识。照片识别、原有讲解服务与实时查询仍依赖各自的服务。导游一次处理 1 至 31 天，长路线受模型长度和超时限制。

## 地图和社区

[地图](http://127.0.0.1:4173/#map)可选点、按距离查看附近景点和贵阳的参考车站、规划多日行程。选择「照片」可以按地点查看非私密回忆。位置来自主动选点、同名景点匹配或城市归组。圆点固定在地点坐标上，标签避让时由虚线连到圆点。点选视野内的地点只更新高亮和详情。快速点两个地点不会触发放大，可以双指、滚轮或加减按钮缩放。城市中心、站点和景点仅供参考。街道图按需联网，直线排序不考虑道路和班次。在线地图服务会接收当前视野范围的瓦片请求。

[社区](http://127.0.0.1:4173/#community)由 `web/journal/community.js`、`web/journal_community.py` 和 `web/server.py` 提供。发现页按图片比例排列，支持按地点、作者、正文、话题和分类查找。点作者头像进入其公开笔记列表。关注、收藏和我的发布按账号显示。编辑精选取自项目内的示例图文，点赞与评论来自实际互动。游客对精选的点赞、收藏和对作者的关注保存在当前浏览器，登录后切换到账号内容。笔记可从设备或非私密相册选择最多四张图，点选配图设为封面。发布前可预览，作者可撤回。公开会让该服务的访问者看到图片、标题、正文、地点和账号名，撤回无法收回别人已保存的副本。举报会写入数据库并对举报人隐藏，正式运营仍需审核流程。

## 地图素材与重建

- `routes.js`、`city-layer.js`、`cartography.js` 与 `map.js` 分别负责路线和照片地图、贵阳路网、足迹几何与海报交互。[Leaflet 1.9.4](https://leafletjs.com/) 的发行文件和许可保留在 `web/vendor/leaflet`。
- [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) 的高程来自包括 NASA SRTM 和 NOAA ETOPO1 在内的来源，见[数据署名](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)。执行 `python tools/study-relief.py` 生成分级地形，需要 NumPy、SciPy、Pillow 与 requests。地形图只用于地貌参考。
- `web/journal/guiyang-osm.json` 是单独发布的衍生数据集，© OpenStreetMap contributors，[ODbL 1.0](https://www.openstreetmap.org/copyright)。从 [Geofabrik 贵州地区](https://download.geofabrik.de/asia/china/guizhou.html) 的 OSM PBF 截取主干路、河道、地铁线、部分站点和五个地标参考点，简化线条、筛选名称，保留数据时间戳。把原始 PBF 放在 `tmp/upgrade/guizhou.osm.pbf`，安装 osmium 和 shapely 后执行 `python tools/study-city.py`。在线街道底图遵循 [OSM 瓦片规则](https://operations.osmfoundation.org/policies/tiles/)，不做离线下载。
- 城市和省份来自项目的坐标表，贵州手绘素材来自 `web/map/stickers`，杭州示例来自 `web/demo/explore.json`。地图数据有更新时请同步调整 `web/sw.js` 的缓存版本。

## 代码与素材

`index.html` 加载 `journal/main.js`。`ui.js` 管理弹层和操作，`state.js` 负责存储、备份与旅程分组。`reader.js`、`capture.js`、`library.js`、`personal.js`、`trips.js` 分别承载书页编辑、拍摄、相册和地图、个人空间、行程与 AI。保留原有 `idb.js` 和 `cutout.js` 作为数据和图像处理库。

`journal/scene/room.js` 和 `interior.js` 按米搭建室内，`craft.js` 与 `objects.js` 负责几何和材质，`volume.js` 控制装订、翻盖和弯曲书页。`director.js` 单独定义相机路径和环视，`lens.js` 按深度控制景深。`lighting.js` 为建筑表面分配第二套 UV，读取环境遮蔽和窗光贴图。`studio.js` 按需重绘，静止或打开弹层时暂停连续渲染。

相机包来自项目原有 `assets/models/camera-bag`。木材、皮革与亚麻的贴图来自项目素材库 `assets/tex-web`。以下模型根据 [Poly Haven 的 CC0 授权](https://polyhaven.com/license) 转成内嵌材质的 GLB，并针对浏览器压缩纹理。

[相机](https://polyhaven.com/a/Camera_01) · [盆栽](https://polyhaven.com/a/potted_plant_02) · [阅读椅](https://polyhaven.com/a/mid_century_lounge_chair) · [百科全书](https://polyhaven.com/a/book_encyclopedia_set_01) · [台钟](https://polyhaven.com/a/mantel_clock_01) · [茶具](https://polyhaven.com/a/tea_set_01)

若更改静态几何的位置、次序或尺寸，启动网页服务后运行 `node tools/study-light.cjs` 和 `python tools/study-light.py` 重新烘焙。离线工具依赖 Playwright、NumPy、Pillow、OpenCV 和 embreex，发布页面无需这些工具。

## 验证

启动本地 4173 服务后，在根目录执行下列命令。浏览器路径由 `tools/webprobe/browser-runtime.cjs` 查找。

```powershell
node tools/webprobe/study-room.cjs
node tools/webprobe/study-photo.cjs
node tools/webprobe/study-emoji.cjs
node tools/webprobe/study-map-stability.cjs
python tools/check_asset_budget.py
python -m pytest -q tools/test_shared_trip.py tools/test_sync_service.py tools/test_journal_community.py
```

账号和行程回归会创建临时账号。单独打开终端，在一个空闲的 4194 端口使用独立数据库。

```powershell
New-Item -ItemType Directory -Force -Path tmp/studio | Out-Null
$env:HOST='127.0.0.1'
$env:PORT='4194'
$env:GUIKESONG_SYNC_DB=(Join-Path (Get-Location) 'tmp/studio/verification.sqlite3')
python web/server.py
```

在另一个终端执行下列命令。请确认端口对应独立数据库，社区和账号测试会写入测试用户。完成后关闭该临时服务。

```powershell
$env:STUDIO_URL='http://127.0.0.1:4194/'
$env:ISOLATED_PORT='4194'
node tools/webprobe/study-journey.cjs
node tools/webprobe/study-community.cjs
node tools/webprobe/study-routes.cjs
node tools/webprobe/study-guide.cjs
node tools/webprobe/study-proof.cjs
node tools/webprobe/study-organize.cjs
```

本次检查使用隔离 Chromium、模拟摄像头、示例内容与旧格式测试记录。验证了横竖屏、无 WebGL 降级、断网重开、触控编辑相关操作、旧数据回读、贴纸制作、账号、行程和备份。两段无界面预览以固定时间步采集实际场景，视频帧率不代表设备实测帧率。真机摄像头、多人跨设备协作、线上 AI、实时天气、外部预订、发布和打印硬件仍需独立验证。旧版探针对应的界面选择器和全局变量已经退役。


## 书页操作与社区验证

- `node tools/webprobe/study-drag.cjs` 在 3D 书页上连续移动贴纸，检查重绘次数、松手位置、双指缩放旋转和单指续拖。`node tools/webprobe/study-emoji.cjs` 检查二维模式下表情和选框的对齐。
- `python -m pytest tools/test_journal_community.py` 检查接口和权限。`python tools/test_community_browser.py` 使用临时数据库及本机 4194 端口运行双账号流程及不同屏幕尺寸测试，退出时关闭测试服务。
- 书屋服务需重新加载 Python 代码才能让编辑精选评论与账号关注生效。新版静态页兼容旧服务，旧服务下的关注和精选互动只保存在本机。
