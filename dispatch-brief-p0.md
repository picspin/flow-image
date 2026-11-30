# P0 派活简报（草稿，未派）— 血流动力学沙盒 0D

> 状态：草稿。等用户确认对比剂目录（就按 56/96 已核实格先行，还是先补查 40 格待核实）后再经 Herdr 派给 mini 上 Claude Code。派活前须用户再确认一次。

## 目标
第一阶段只做 0D：先跑通 Web 版，微信小程序只搭架子（无账号/AppID，不阻塞 Web 版）。

## 输入（只读，不改）
- 设计文档：《血流动力学沙盒设计方案》artifact `xie-liu-dong-li-xue-sha-he-she-ji-fang-an`（已含两条原则、§08.5 修正/Enrich、已定决策与开放问题）
- 对比剂目录：`contrast-agents-catalog.md`（8 种碘剂、16 个在档浓度；56/96 格已核实、40 格待核实）

## v1 范围（已定）
- 首发场景唯二：CCTA、CTPA。
- 0D 只写死 4 个核心隔室：右心–肺循环–左心–主动脉根部；调通 IDR、CO、盐水冲刷三个变量。不做 1D 动脉树、不做肝脏双血供隔室。
- 成像标定：首选 PCCT-CdTe 与 EID 的 HU 标定曲线，厂家能谱数据结合文献起步；逆向框架留多条件入口（探测器/采集/能量积分/重建核/窗值），目标独立于厂家之外的对比剂评估。
- CO：贝叶斯渐进式三层输入 L1（异速生长公式兜底先验）/ L2（LVOT VTI×瓣口面积×心率，缺 VTI 时 LVEF 结合心率修正；E/A 或 2D PC-MRI 频谱修正肺阻力与团注展宽）/ L3（扫描前 15 秒 Test Bolus / Bolus Tracking 上升支反拟合 CO 与 PTT）。

## 0D 硬性要求（不可省）
- 对比剂不是被动标量：变黏度/变密度分层必须做。
- 压降：Hagen–Poiseuille 摩擦 + 局部损失 ΔP_minor = K·ρv²/2（导管与延长管分开参数化，各自 r、L）。
- 注射器限流：分段硬截断，≤300 psi 恒流，超限按 ΔP=300 psi 反解截断流率；废弃 200 psi 软衰减公式。
- 血容量：用 LBW（去脂体重）或 BSA，不用 TBW 直算；契约 A 补 co_source（measured / estimated_from_demographics / test_bolus_calibrated）。
- 黏度是温度的函数（20°C 与 37°C 分开），不得用单一常数；盐水冲刷段黏度 0.7 mPa·s，Re 破万时 Poiseuille 失效、切湍流模型。
- ImagingCondition 标定须带噪声惩罚因子 / CNR 软约束（逆向优化不得无脑选 40 keV）；预留 patient_attenuation_factor(weight/Dw, detector_type) 接口。
- 窗宽窗位从 imaging 拆出，单列 display / EvaluationCondition（物理层与显示层分开）。
- 对比剂浓度档 300/320/350/370/400，参数以厂家说明书为准；目录正文以欧版为主值、美版写括号，实现时二选一并记录。

## 交付物
1. 0D Web 版：可操作团注演示（协议/患者滑杆 → AIF 与 ROI 双曲线 TEC、峰值/达峰/平台/碘量指标 + 按目标反推协议），压降、有效流率、时长、达峰自洽。
2. 微信小程序：只搭架子（页面结构 + 与 Web 版同源的 0D 计算模块），不接账号、不阻塞 Web 版。
3. P1 预留：跨厂家四曲线对比演示（EID 120 kVp、EID 80 kVp、PCCT CdTe 70 keV、PCCT 深硅 70 keV）做到任务与交付物里，不在本阶段实现。

## 验证框架（用户最重要的一条，全套走）
verify-loop（先写失败测试再修）、属性测试、差分测试、diff 触发清单更新 lint 规则、影子走查、端到端冒烟、门控隔离。Hagen–Poiseuille 解析值单测钉住 23.9 psi（20G、32 mm 导管段）；局部损失单测钉住 20G@5 mL/s 约 19 psi、22G 约 66 psi。

## 待定（不阻塞 P0，先留待定）
- 代理模型路线：FNO 与 GNN 二选一，未定。
- 美版 vs 欧版数值：目录以欧版为主值，实现时二选一并记录（Omnipaque 350 的 20°C 黏度欧版 23.3 vs 美版 20.4，差约 14%）。
- 40 格待核实（Optiray 12 格、Iomeron 9 格、Xenetix 6 格、Isovue 6 格等）：配置里留空位、不填插值；Optiray 的 20°C 黏度补查到之前不得用 25°C 值代入。
- 40 keV 噪声/CNR 未在演示模拟器中数值建模，留待 P0 正式实现。

## 执行约束
- 全部工作在 mini 上完成，经 Herdr 派活；绝不动 default / focused 会话，只用专用 session。
- 不改设计文档 artifact 本身；改动只在开发仓库里，提交前按 verify-loop 走。
