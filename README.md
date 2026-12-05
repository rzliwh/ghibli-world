# 湖畔冰川 · 吉卜力风 3D 开放世界

一个纯前端的 3D 漫游小项目，用 Three.js 构建，吉卜力风格的湖畔冰川场景。
全部代码打包进单个 `index.html`，无外部资源依赖，打开即可玩。

在线体验：https://rzliwh.github.io/ghibli-world/

## 操作

- `W A S D` 移动
- 鼠标拖拽 360° 环视
- `空格` / `E` 上升，`C` / `Q` 下降
- `F` 行走 / 飞行切换
- `Shift` 加速，滚轮调速
- `1`–`6` 传送到草原、栈桥、湖心岛、小屋、冰川顶、高空

## 本地运行

直接双击 `index.html`，或者起一个静态服务：

```bash
npx serve .
```

## 修改后重新打包

源码在 `src/`，打包脚本是 `build.mjs`：

```bash
npm install
node build.mjs
```

会重新生成根目录的 `index.html`。

## 目录

- `src/` 源码（main、world、glacier、water、sky、flora、props、audio、post 等模块）
- `index.html` 打包产物，GitHub Pages 直接托管这个文件
- `build.mjs` 打包脚本（esbuild，单文件内联）
