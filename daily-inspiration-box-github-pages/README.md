# 每日灵感盲盒

一个无后端、纯本地存储的个人创作灵感小游戏 MVP。

## 运行

当前环境没有 Node.js 依赖，项目使用原生 ES Module，可直接通过任意静态服务器运行。例如：

```bash
python3 -m http.server 4173
```

然后打开 `http://localhost:4173/`。

## 发布到 GitHub Pages

将 `index.html`、`app.js`、`styles.css` 和 `creative_keyword_library_v1.json` 放在仓库根目录，在仓库的 **Settings → Pages** 中选择从 `main` 分支根目录发布即可。项目不依赖 Node.js、后端接口或构建步骤，手机可直接访问 GitHub Pages 地址。

## 核心实现

- 每个本地日期最多抽取 3 组关键词。
- 三组候选关键词会保存在 `localStorage`，刷新不会更换关键词。
- 用户可以从三组候选中选择一组完成并保存，未选择的候选组不要求完成。
- 四种玩法与提示词均为应用内置静态数据。
- 关键词词库独立维护在 `creative_keyword_library_v1.json`，抽取逻辑按词库声明的三个 `slot` 读取。
- 词条的 `categoryId` 与 `tags` 会随当前任务和作品保存，但标签不会展示在界面上。
- 作品档案按保存时间倒序保存在本地，可查看与主动删除。
