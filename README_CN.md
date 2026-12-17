<div align="center">
  <img src="./assets/mmwave_logo.svg" alt="MMWave Logo" width="200"/>
  <h1>MMWave Radar HA Card</h1>
</div>

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![GitHub Release](https://img.shields.io/github/release/zomco/mmwave-card.svg)](https://github.com/zomco/mmwave-card/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[English](./README.md)

[mmwave.owkor.com](https://mmwave.owkor.com/) 上那些雷达的 Home Assistant 卡片。它显示存在、距离或位置，以及该型号实际支持的设置。

<img src="./assets/screenshot-live.gif" alt="实时视图" width="600">

先在网页上烧录，再：

1. 用 HACS 按 **Lovelace** 插件安装，然后重启 Home Assistant。

   [![Open your Home Assistant instance and open a repository inside HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=zomco&repository=mmwave-card&category=plugin)

2. 编辑仪表盘，添加卡片，搜索 **MMWave Radar Card**。选择型号后核对自动匹配的实体。
3. 按顺序校准：画房间边界、做朝向、再看实时点是否跟手。1D 雷达没有朝向校准，用最近和最远距离代替房间多边形。

1D 显示距离弧。2D 在地面上显示目标。已经选过、但不在公开列表里的旧型号，已有配置仍能打开。

## 许可证

MIT © zomco
