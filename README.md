<div align="center">

<img src="poster.webp" width="100%" alt="流萤 · 末光 | Firefly · AfterFlare">

# 流萤 · 末光 | Firefly · AfterFlare

**《崩坏：星穹铁道》流萤同人动态立绘 — 35 层实时 WebGL 动画**

[**▶ 在线观看**](https://likefirefly.com/FireflyAfterFlare/) ｜ [FireflyDevs](https://github.com/FireflyDevs) ｜ [反馈问题](https://github.com/FireflyDevs/FireflyAfterFlare/issues)

</div>

---

基于 2560 × 1440 原画制作的 35 层实时动态立绘。流萤随呼吸轻轻侧头，发梢、飘带和蝶翼随风舒展，手腕的小沙漏独立摆动；移动鼠标时，她会轻轻侧头，点击画面则可以让她眨眼。视线跟随默认关闭，可在 wallpaper.js 里把 gaze 调回 100 开启。

这里的「动态」指分层待机动画：呼吸起伏、点击眨眼，以及发梢、飘带、蝶翼和沙漏的轻摆，并不是虚拟主播式的完整 Live2D 面部表情与肢体动作绑定。

> 非官方同人作品，与米哈游 / HoYoverse 及《崩坏：星穹铁道》官方无关。素材版权说明见文末。

## 分支说明

| 分支 | 内容 | 体积 | 适合 |
| --- | --- | --- | --- |
| [**main**](https://github.com/FireflyDevs/FireflyAfterFlare/tree/main) | 35 张独立 WebP 图层 | 约 8.2 MB | 想单独替换 / 微调某一层；兼容 `MAX_TEXTURE_SIZE < 8192` 的设备 |
| **atlas-webp**（本分支） | **1 张图集，桌面 8192 / 手机 4096 自动切换** | 约 1.6 / 1.3 MB | 想减少文件 / 请求；桌面约 128 MiB 显存，手机约 64 MiB |

两个分支的引擎和交互相同，只是图层资源的组织方式不同。`main` 是默认分支。

## 本分支：atlas-webp

- `assets/atlas/layers.webp`：8192×4096 桌面图集，35 层全部装进一张图，约 1.6 MB，显存约 128 MiB。
- `assets/atlas/layers-mobile.webp`：4096×4096 手机图集，0.8× 缩放，约 1.3 MB，显存约 64 MiB；避免部分手机无法分配 8192 纹理而黑屏。
- `assets/atlas/rig.js` / `rig-mobile.js`：对应两档图集的 UV 矩形；引擎按同一套 bbox 采样，动画、眨眼、视线和光效都保留。
- `wallpaper.js`：在引擎创建后按 UA / `pointer: coarse` / 实际 `MAX_TEXTURE_SIZE` 选择图集，不再额外创建探测用的临时 WebGL context；`?mobile` 强制手机图集；`?debug` 可在手机屏幕左下角显示引擎状态。
- 如果 8192 图集上传仍失败，`wallpaper.js` 会自动重试一次 4096 图集；两次都失败时只显示首屏海报。
- 图集为 q92 有损重编码，画面与 35 张无损图层非常接近，但不是逐像素一致。

## 交互

| 操作 | 效果 |
| --- | --- |
| 移动鼠标 | 默认关闭视线跟随；头部会轻微侧转（把 `gaze` 调回 `100` 可恢复视线） |
| 点击画面 | 触发一次眨眼 |
| 鼠标静止 | 呼吸、发梢 / 飘带 / 蝶翼摆动、光粒漂浮 |

动作/视线幅度等可在 [`wallpaper.js`](wallpaper.js) 的 `props` 中调整：

```js
const props = { motion:100, gaze:0, particles:true, mouse:true, artwork:true, credits:false };
```

`gaze: 0` 默认关闭眼睛跟随；调回 `100` 开启。

## 本地运行

```bash
git clone -b atlas-webp https://github.com/FireflyDevs/FireflyAfterFlare.git
cd FireflyAfterFlare
python -m http.server 8080
```

打开 <http://127.0.0.1:8080/>。

请用本地服务器打开；直接双击 `index.html` 时，浏览器会因 WebGL 跨域限制拒绝加载本地纹理。

## 目录结构

```text
FireflyAfterFlare/  (atlas-webp)
├── index.html          # 页面入口
├── wallpaper.js        # 启动、交互与 Wallpaper Engine 属性桥接
├── live2d-engine.js    # 自研 WebGL 分层立绘引擎（图集模式）
├── assets/
│   └── atlas/
│       ├── layers.webp        # 桌面 8192×4096 图集
│       ├── layers-mobile.webp # 手机 4096×4096 图集
│       ├── rig.js             # 桌面图集 UV 清单
│       └── rig-mobile.js      # 手机图集 UV 清单
├── poster.webp         # 首屏背景 / 预览图
└── README.md
```

## 版权与免责声明

- 本项目是**非官方同人作品**，与米哈游 / HoYoverse 及《崩坏：星穹铁道》官方无关。
- 角色「流萤」、《崩坏：星穹铁道》原画及相关素材的版权归米哈游所有；其他内容的相关权利、利益均归各自所有者享有。
- 原画被遮挡的局部区域使用了 AI 辅助补绘；动效与渲染代码由本项目实现。
- 本项目仅供非商业交流与免费分享，请勿用于任何商业用途。
- 如权利人提出要求，维护者会及时处理或下架相关内容。
- 代码部分暂未指定开源许可证。
