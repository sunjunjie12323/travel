# 素旅记 · 旅行书屋

[周末出走](https://sunjunjie12323.github.io/travel/#weekend) · [打开旅行书屋](https://sunjunjie12323.github.io/travel/) · [旅行地图](https://sunjunjie12323.github.io/travel/#map) · [AI 导游](https://sunjunjie12323.github.io/travel/#guide) · [创作绘本](https://sunjunjie12323.github.io/travel/#story)

先算好周六几点能回来、要花多少钱，再把这一天的照片、声音、手写和故事整理成一本能翻阅的旅行绘本。

**2026 年 12 月 24 日更新**　[看这次改版和 11 篇论坛作品的对照](docs/WEEKEND-REVIEW.md)

[试一次青岩古镇一日游](https://sunjunjie12323.github.io/travel/#weekend)。把每人预算改成 65 元，点建议去掉末站，看看为什么能省 18 元、提前一小时回来。再点「翻看这趟的样书」读完 8 页，改写书名或下载 PDF。试读无需登录和上传照片。时间、费用都是可调整的示例，出发前请核实。

![在书屋里试算一天的路线](docs/images/weekend.jpg)

## 用自己的照片做书

- 从「行程中心」打开一段行程，点「把这一程装进书里」。核对同日同站和同日同城的照片，补选、写下寄语，在本机成书或交给 AI 编排。

- 在相机柜点相机拍照，点相机包打开相册。在地图标记位置，回到书桌整理贴纸和手记。
- 从相册挑选 1 至 24 张照片，由 AI 统筹全书文字与排版。可以对照改写前后的草稿、切换画风、导出 PDF。
- 告诉导游从哪里出发、想去哪儿、预算和偏好，按对话调整行程。价格、可订性以购票平台为准。
- 在旅行社区阅读游记、收藏路线或分享公开照片。

## 两种使用方式

固定网址由 GitHub Pages 提供。书屋、相册、地图和本机编辑可在服务端离线时使用。AI 创作、实时查询、账号和社区互动依赖另行运行的在线服务。相册和草稿保存在当前站点的浏览器存储中，切换设备或域名前请做好备份。请勿将同一台公共设备上的访客模式作为私人存储。

本机运行需要 Python 3.11 或更高版本，以及 Node.js 18 或更高版本。建议在空的 Python 虚拟环境中执行以下命令。

```sh
python -m pip install -r requirements.txt
npm ci --prefix tools
python tools/dev_demo.py
```

访问 [本机书屋](http://127.0.0.1:4173/)。启动器默认在本机 4173 和 4180 端口运行网页及 AI 服务。只需要本地记录时，可单独运行 `python web/server.py`。

## 目录与配置

- `web/` 包含网页、三维场景和 AI 接口。同步和社区使用仓库根目录的 Python 模块及本地 SQLite 数据库。
- `android/` 包含 Android 原生端和加载网页的应用模块。
- `tools/` 包含启动器、专项测试、浏览器操作验证和依赖清单。
- [AI 及查价配置](docs/GUIDE-BOOKING.md) · [书屋操作说明](docs/STUDIO-REBUILD.md)

识图使用书屋配置的 Ollama 模型，GPT 编排需要单独配置服务端凭证。开启 GPT 直接识图或云端重绘会提示发送所选缩略图。云端处理可能收费。密钥仅放在服务端，账号库、私人相册、密钥和本地备份均不随源码分发。

## 发布与维护

网页发布在 `gh-pages` 的根目录。维护者确认 `main` 已推送后，运行 `python tools/publish_pages.py`。脚本只从已提交的网页资源创建发布版本，保留独立的在线服务地址，使用常规的非强制推送。

在线接口由 `python tools/host_pages.py` 提供。运行端需要 Git、cloudflared、Python 依赖、Node.js 及当前仓库的发布权限。程序仅监听本机回环地址，使用独立的 `.local-data/online/public.sqlite3`，通过 HTTPS 隧道接入。访问来源为本项目的 GitHub Pages 域名。隧道地址更新时，发布程序仅修改 `gh-pages` 的 `service.json`，不修改前端域名。域名变更可能需要重新登录，站点重新发布需要等待一段时间。部分浏览器可能限制跨站登录。

主机离线、未登录、网络受限或隧道不可用时，联网功能会暂停。隧道属于演示环境，不提供全天候可用性保证。运行前请为模型服务配置额度和费用限制。要暂停该在线服务，在 `.local-data/online/` 下创建空文件 `STOP`，要恢复请移除它并重新启动。固定网页不受影响。

验证线上版本可运行 `node tools/webprobe/study-public.cjs`。追加 `--live` 会发送一次示例行程请求，可能产生模型费用。
