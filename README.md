# Hachile Forum

[打开论坛](https://forum.hachile.org/) / [社区指南](https://forum.hachile.org/#/guide) / [个人主页](https://home.hachile.org/)

Hachile 站群共用的公开讨论区。访客无需登录即可浏览、搜索和按活跃度、发布时间或热度切换列表。选好身份后，可以发布主题、跟帖、点赞和删除自己的内容。

| 分区 | 用途 |
| --- | --- |
| [主页留言](https://forum.hachile.org/#/board/home) | 给 Gunpowder 留言。个人主页展示最新三篇访客主题，过滤站务指南。 |
| [友链申请](https://forum.hachile.org/#/new/links) | 提交公开的 HTTPS 地址和网站简介。申请需要人工处理。 |
| [站点反馈](https://forum.hachile.org/#/board/feedback) | 选择或填写 Hachile 域名，按站点筛选问题。 |
| [自由讨论](https://forum.hachile.org/#/board/chat) | 交流项目、学习和生活。 |

## 身份与公开范围

- 本机身份使用随机 HttpOnly Cookie，最长保留一年。清除浏览器数据会失去该身份。昵称允许重复，删除权限按身份验证。
- [UniGun](https://github.com/GPDdev/unigun.hachile.org) 授权支持跨设备管理。论坛会话最长 24 小时，每次写入都需要新的单次票据，经 Worker 服务绑定兑换。两种身份各自保留原有内容。
- 昵称、身份类型、帖子、回复、链接、时间和点赞数对所有人可见。草稿暂存在当前标签页。
- 作者可以用发帖时的身份随时删除自己的内容。在[我的帖子](https://forum.hachile.org/#/mine)、主题列表或详情页点「删除」并确认，回复则在对应楼层删除。没有时间限制。删除主题会清除作者名称、标题、正文、链接及点赞，已有回复仍保留。手机上点右上角的账号即可打开「我的帖子」。
- 原个人主页的公开留言以「旧留言」标记出现在主页留言区，保留原昵称、时间和主题编号，可以回复和点赞。原作者可用发布时的浏览器打开[管理我的留言](https://home.hachile.org/#discussion-archive)。从 Home 删除后，论坛同步清除原文和点赞，保留其他人的回复。

## 本地运行

使用 Node.js 24、npm、Python 3。在仓库根目录执行以下命令启动本地 D1 和 API。

```sh
npm ci
npm run db:local
npm run api
```

另开终端运行静态站点。

```sh
python -m http.server 18805 --bind 127.0.0.1 --directory docs
```

打开 http://localhost:18805/ 。本机身份可以单独测试。联调 UniGun 时需同时启动其本地 Worker，使用 localhost:18787 和同一主机名 localhost，配置见 UniGun 仓库。API 本地端口为 18806。

```sh
npm test
node --check docs/forum.js
node --check docs/sky.js
```

测试使用内存 SQLite，覆盖公开读取、身份归属、票据、点赞、脱敏删除、分页和限流。修改界面后，请用手机和桌面宽度检查浅色、深色、键盘操作及减少动态效果设置。

## 结构和部署

- `docs/` 包含静态前端和 Canvas 像素列车。分区与帖子使用 URL 片段，直接访问不需要路由重写。GitHub Pages 从 main 的 /docs 发布，入口保留查询参数和帖子地址跳转到正式域名。
- `wrangler.web.jsonc` 把同一份静态文件发布到 Cloudflare Workers Static Assets，绑定 forum.hachile.org。修改静态文件后须同时推送 main 和发布静态 Worker。
- `worker/index.js` 在 forum-api.hachile.org 提供 API。生产环境仅允许论坛源写入，Home 只能读取公开数据。使用绑定参数、内容长度校验和写入限流。
- `wrangler.jsonc` 配置 D1、限流和 UniGun 的 `ForumLogin` 服务入口。论坛使用现有 home-discussions 库中的 `forum_` 前缀表和独立的 `forum_migrations` 迁移记录。不要重建共享数据库。
- `worker/migrations/` 中第一个迁移建表，第二个迁移添加四篇带有站务标记的分区指南。自建实例请替换域名、数据库绑定和 UniGun 服务，先验证本地迁移。
- `worker/import-home.sql` 仅用于与 Home 共享数据库的部署。先核对旧表结构和 ID 冲突，再用 Wrangler D1 在库内执行此脚本。它跳过隐藏内容和已存在的记录，安装删除同步触发器，不复制删除凭据。独立部署无需执行。

维护者登录 Wrangler 并核对目标账户，按需执行以下命令。

```sh
npx wrangler d1 migrations apply home-discussions --remote --config wrangler.jsonc
npm run deploy
npx wrangler deploy --config wrangler.web.jsonc
```

### API

| 方法和路径 | 功能 |
| --- | --- |
| GET / POST / DELETE `/api/session` | 读取或切换身份，退出论坛的 UniGun 登录 |
| GET / POST `/api/threads` | 查询列表、搜索、筛选或发表主题 |
| GET `/api/threads/:id` | 读取主题和分页回复 |
| POST `/api/threads/:id/replies` | 回复主题 |
| PUT `/api/messages/:id/like` | 点赞或取消点赞 |
| DELETE `/api/messages/:id` | 删除当前身份发布的主题或回复 |

## 许可证

本仓库代码采用 [MIT 许可证](LICENSE)。访客发表的内容归相应作者所有。
