# LD2454 Lovelace 配置指南

[English](./README.md)

本指南说明如何在 Home Assistant 中使用 `tests/ld2454.yaml` 这份配置文件。

## 1. 简介

`ld2454.yaml` 是 Hi-Link LD2454 毫米波多目标追踪雷达配合
[mmwave-card](https://github.com/zomco/mmwave-card) 使用的基础 Lovelace 卡片配置。
它让你在 Home Assistant 中实时追踪最多 3 个目标，并显示几何边界校准结果。

依据官方 `ld2454-说明书.pdf`（V1.00）与 `ld2454-通信协议.pdf`（V1.00），
LD2454 为 24 GHz 二维追踪雷达：水平视场角 ±60°（120°）、俯仰视场角 ±30°（60°）、
规格表最大量程 8 m（说明书第 7 章壁挂 1.5–2 m 追踪示图 6 m）、刷新率 10 Hz、
串口 `256000 bps`（`8N1`，3.3 V TTL），供电支持 `J1 Pin1 5V (>200 mA)` 与
`J2 Pin1 3.3V`（盲区、角度分辨率与测距精度在官方资料中未公布/未知）。
因其上报二维坐标而不只是距离，可参与[多雷达融合](https://github.com/zomco/mmwave-fusion)。

## 2. 日常占用视图与校准实时验证视图

- 默认日常视图遵守隐私模式，展示有人/目标计数与区域边界，不在户型画布上绘制实时目标点。
- 打开校准第 3 步（**实时验证**）可只读查看经安装/姿态角校准变换后的目标点与实时房间坐标（不写入设备配置）。

## 3. 使用方法

### 方法 A：通过界面编辑器（推荐）

1. 打开仪表板，点击右上角 **“编辑仪表板”**，再点击 **“添加卡片”**。
2. 搜索 **"MMWave Radar Card"**，型号选择 `ld2454`（或在设备下拉中选中接入的 LD2454 设备自动匹配实体）。

### 方法 B：通过 YAML 模式

将以下配置复制到目标视图的 `cards` 数组中：

```yaml
cards:
  - type: custom:mmwave-card
    radar_model: ld2454
    presence_entity: binary_sensor.ld2454_presence
    frame_entity: sensor.ld2454_target_frame
    target_1_x_entity: sensor.ld2454_target_1_x
    target_1_y_entity: sensor.ld2454_target_1_y
    target_1_speed_entity: sensor.ld2454_target_1_speed
    target_2_x_entity: sensor.ld2454_target_2_x
    target_2_y_entity: sensor.ld2454_target_2_y
    target_2_speed_entity: sensor.ld2454_target_2_speed
    target_3_x_entity: sensor.ld2454_target_3_x
    target_3_y_entity: sensor.ld2454_target_3_y
    target_3_speed_entity: sensor.ld2454_target_3_speed
    polygon_entity: text.ld2454_zone_polygon
    room_w: 400
    room_d: 350
```

## 4. 修改实体 ID

上述示例对应本仓库共享 ESPHome 配置的默认命名；请在 **开发者工具 → 状态** 中核对并替换为你实际的实体 ID。

## 5. 配置项说明

- **`type`**：`custom:mmwave-card`（固定值）
- **`radar_model`**：`ld2454`（固定值）
- **`presence_entity`**：【必填】存在状态二值传感器（`missing` / `unavailable` / 非 `on`/`off` 值将显式报存在异常，不当作合法无人）。
- **`frame_entity`**：【可选，推荐】原子 JSON 目标帧传感器（`sensor.<device>_target_frame`，输出单位为 `cm` 与 `cm/s`）。配置后严格仅从该实体读取（可配合 `frame_stale_after_s` 过期超时），失败时不回退到独立 X/Y 实体；建议将其排除出 HA Recorder。
- **`target_n_x_entity` / `target_n_y_entity`**：【未配置 `frame_entity` 时必填】目标 n 的局部 X/Y 坐标（支持 `cm`、`m`、`mm`；省略单位时按 `mm` 兼容换算）。
- **`target_n_speed_entity`**：【可选】目标 n 的速度传感器（支持 `cm/s`、`mm/s`、`m/s`；省略单位时默认 `cm/s`）。
- **`polygon_entity`**：【可选】边界多边形文本同步实体（`text.<device>_zone_polygon`）。
- **`room_w` / `room_d`**：房间物理宽度与深度（`cm`），仅用于画布缩放，不影响校准精度。
