# 对比剂参数目录（0D 模型用）

> 用途：血流动力学沙盒 0D 模型（Hagen–Poiseuille 压降、局部损失 ΔP_minor、TDC）的对比剂物理参数输入。
> 搜集日期：2026-11-30。只做搜集和核对，不写代码。
> 原则：全部以厂家说明书（IFU / SmPC / FDA Prescribing Information）或厂家官网参数表为准，次选同行评审文献；查不到的格子留空标「待核实」，不用同类药插值填充。

## 使用约定（必读）

- **单位**：黏度 mPa·s（= cP，数值相同）；密度 g/mL；渗透压分两列——渗透浓度 Osmolality（mOsm/kg H₂O，蒸气压法实测）与渗透压 Osmolarity（mOsm/L，由渗透浓度换算）；碘含量 mg I/mL。
- **温度必须区分**：黏度、密度凡有温度下标的都按该温度记录。**Optiray（ioversol）的 FDA 说明书只给 25°C 黏度，不给 20°C**——25°C 的值只写在备注里，绝不能当 20°C 用。
- **密度 vs 比重**：凡说明书只给 Specific Gravity（比重）未给密度的，密度格记「比重 @37°C = x」，不自行换算成密度；密度 @20°C 记待核实。
- **美版 / 欧版数值差异**：同一产品 FDA 说明书与欧盟 SmPC 的个别数值不同（约 1–10%），已在「差异登记」一节逐条列出。正文表格以**欧盟 SmPC 为主值**（与用户在国内的临床场景更近、且多数量值成套），美版数值写在同一格的括号里或备注中。0D 正式实现时须在配置里二选一、并记录选用了哪一版。
- **不纳入 v1 的档位**：各药 300 mg I/mL 以下的低浓度档（240/250/270 等）只在附表里列出，不计入 v1 的 300–400 档统计；MR 钆剂只作对照，**MR 不是 v1 首发**。
- **黏度选用建议（给后续开发）**：体内流动用 37°C 黏度；注射器/导管段若按室温建模用 20°C（或 25°C 注明）黏度；盐水冲刷段黏度取 0.7 mPa·s（设计文档 §08.5 已定，非本表范围）。

## 总览：覆盖范围

| # | 通用名 | 商品名 | 厂家 | 类型 | 浓度档（mg I/mL） | 在 300–400 档内的档数 |
|---|---|---|---|---|---|---|
| 1 | Iopromide | Ultravist 优维显 | Bayer 拜耳 | 非离子单体，低渗 | 240 / **300 / 370** | 2 |
| 2 | Iohexol | Omnipaque 欧乃派克 | GE HealthCare | 非离子单体，低渗 | 240 / **300 / 350** | 2 |
| 3 | Iopamidol | Isovue 碘帕醇 | Bracco | 非离子单体，低渗 | 200 / 250 / **300 / 370** | 2 |
| 4 | Iodixanol | Visipaque 威视派克 | GE HealthCare | 非离子二聚体，等渗 | 270 / **320** | 1 |
| 5 | Ioversol | Optiray 欧苏 | Guerbet（原 Mallinckrodt） | 非离子单体，低渗 | 240 / **300 / 320 / 350** | 3 |
| 6 | Iomeprol | Iomeron 碘美普尔 | Bracco | 非离子单体，低渗 | 150 / 200 / 250 / **300 / 350 / 400** | 3 |
| 7 | Iobitridol | Xenetix | Guerbet | 非离子单体，低渗 | 250 / **300 / 350** | 2 |
| 8 | Ioxaglate | Hexabrix 六溴合剂 | Guerbet（原 Mallinckrodt） | **离子型二聚体，低渗** | **320** | 1 |
| — | **合计（碘剂）** | | | | | **16 个浓度档** |
| M1 | Gadobutrol | Gadovist / Gadavist | Bayer | 钆剂，大环非离子 | 1.0 mmol/mL | 对照 |
| M2 | Gadoterate | Dotarem | Guerbet | 钆剂，大环离子型 | 0.5 mmol/mL | 对照 |
| M3 | Gadopentetate | Magnevist | Bayer | 钆剂，线性离子型 | 0.5 mmol/mL | 对照 |
| M4 | Gadoxetate | Primovist / Eovist | Bayer | 钆剂，线性离子型，肝特异 | 0.25 mmol/mL | 对照 |

碘剂共 **8 种、16 个在档浓度（300–400 mg I/mL）**；MR 对照 **4 种**。全目录共 **12 种药**。

---

## 1. Iopromide — Ultravist 优维显（Bayer）

分子量 791.12；碘含量 48.12%。每 mL：300 档含 iopromide 623.4 mg；370 档含 768.86 mg。

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 @37°C (mOsm/kg) | 渗透压 @37°C (mOsm/L) |
|---|---|---|---|---|---|---|
| 240 | 4.9 | 2.8 | 1.263 | 1.255 | 480 | 待核实 |
| **300** | **8.9**（美版 9.2） | **4.7**（美版 4.9） | **1.328**（美版 1.330） | **1.322** | **590**（美版 607） | **428**（美版 428） |
| **370** | **22.0** | **10.0** | **1.409** | **1.399** | **770**（美版 774） | **496** |

- 来源：Bayer Ultravist SmPC（HPRA，2020-10-14，PA1410-011-002/004）；美国 FDA Prescribing Information（DailyMed，2023-05 修订）作交叉核对。
- 备注：240 档的渗透压未在 SmPC 中列出，记待核实；渗透浓度 0.59/0.77 Osm/kg 已换算为 590/770 mOsm/kg。

## 2. Iohexol — Omnipaque 欧乃派克（GE HealthCare）

分子量 821.14；碘含量 46.36%。每 mL：300 档含 iohexol 647 mg；350 档含 755 mg。

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 (mOsm/kg) | 渗透压 (mOsm/L) |
|---|---|---|---|---|---|---|
| 240 | 5.6（欧版；美版 5.8） | 3.3（欧版；美版 3.4） | 待核实 | 待核实 | 510（欧版；美版 520） | 391（美版） |
| **300** | **11.6**（欧版；美版 11.8） | **6.1**（欧版；美版 6.3） | 待核实 | 比重 @37°C = **1.349** | **640**（欧版；美版 672） | **465**（美版；欧版未列） |
| **350** | **23.3**（欧版；美版 20.4） | **10.6**（欧版；美版 10.4） | 待核实 | 比重 @37°C = **1.406** | **780**（欧版；美版 844） | **541**（美版；欧版未列） |

- 来源：GE Omnipaque SmPC（EU，2025-02 修订，0.51/0.64/0.78 Osm/kg 表）；美国 FDA Prescribing Information（DailyMed，2025-03-17；FDA label Ref ID 4031778）。
- 备注：欧版只给渗透浓度（Osm/kg），不给渗透压（Osm/L）与密度；美版只给比重 @37°C，不给密度 @20°C。**350 档 20°C 黏度美版 20.4 与欧版 23.3 差异较大（~14%）**，见差异登记，0D 实现时必须二选一并记录。

## 3. Iopamidol — Isovue 碘帕醇（Bracco）

分子量 777.09；碘含量约 49%。每 mL：300 档含 iopamidol 612 mg；370 档含 755 mg。

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 @37°C (mOsm/kg) | 渗透压 (mOsm/L) |
|---|---|---|---|---|---|---|
| 200 | 3.3 | 2.0 | 待核实 | 比重 @37°C = 1.227 | 413 | 待核实 |
| 250 | 5.1 | 3.0 | 待核实 | 比重 @37°C = 1.281 | 524 | 待核实 |
| **300** | **8.8** | **4.7** | **1.335** | **1.328**（美版比重 @37°C = 1.339） | **616** | ≈**440**（推导估算 ±5% 非厂家实测） |
| **370** | **20.9** | **9.4** | **1.415** | **1.405**（美版比重 @37°C = 1.405） | **796** | ≈**516**（推导估算 ±5% 非厂家实测） |

- 来源：Iopamiro EU SmPC（2023-03 修订 Israel MoH 镜像）§3 理化表给 300/370 档密度 @20°C 与 @37°C：https://mohpublic.z6.web.core.windows.net/IsraelDrugs/Rishum01_8_175282023.pdf 。Bracco Isovue FDA Prescribing Information（DailyMed Table 5，2024-12 修订；另 FDA label NDA 020327）给比重 @37°C 与渗透浓度。
- 备注：EU 密度为主值。300 档 EU 密度 @37°C 1.328 与美版比重 @37°C 1.339 是不同量，均保留且不互换（见 D9）；370 档两者数值同为 1.405。渗透压 ≈440/516 是按附录的含水量方法由渗透浓度推导的估算值（±5%），不是厂家实测值；不得以 SmPC 的 atm 列作 van't Hoff 换算。

## 4. Iodixanol — Visipaque 威视派克（GE HealthCare）

非离子二聚体，六碘；分子量 1550.20；碘含量 49.1%。每 mL：270 档含 iodixanol 550 mg；320 档含 652 mg。等渗（加电解质调至与血液等渗）。

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 @37°C (mOsm/kg) | 渗透压 (mOsm/L) |
|---|---|---|---|---|---|---|
| 270 | 11.3（欧版；美版 12.7） | 5.8（欧版；美版 6.3） | 1.314（美版；欧版未列） | 1.303（美版；欧版未列） | 290 | 待核实 |
| **320** | **25.4**（欧版；美版 26.6） | **11.4**（欧版；美版 11.8） | **1.369**（美版；欧版未列） | **1.356**（美版；欧版未列） | **290** | 待核实 |

- 来源：GE Visipaque SmPC（eMC，2026-09-17 修订，HPRA PA0735-009-007）；美国 FDA Prescribing Information（DailyMed，2025-08 修订，Table 4）。
- 备注：欧版 SmPC 不列密度与渗透压，密度值取自美版 FDA 表；注意美版表头列序为 320 在前、270 在后，密度随浓度升高而增大（1.314→1.369 @20°C），与物理直觉一致。渗透压两版均未列，记待核实。

## 5. Ioversol — Optiray 欧苏（Guerbet；原 Mallinckrodt）

分子量 807.11（ioversol）。每 mL：300 档含 ioversol 636 mg；320 档含 678 mg；350 档含 741 mg。

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 (mOsm/kg) | 渗透压 (mOsm/L) |
|---|---|---|---|---|---|---|
| 240 | 待核实 | 3.0 | 待核实 | 比重 @37°C = 1.281 | 502 | 待核实 |
| **300** | 待核实（仅有 25°C 值 8.2，见备注） | **5.5** | 待核实 | 比重 @37°C = **1.352** | **645**（美版 651） | 待核实 |
| **320** | 待核实（仅有 25°C 值 9.9，见备注） | **5.8** | 待核实 | 比重 @37°C = **1.371** | **700**（美版 702） | 待核实 |
| **350** | 待核实（仅有 25°C 值 14.3，见备注） | **9.0** | 待核实 | 比重 @37°C = **1.405** | **780**（美版 792） | 待核实 |

- 来源：Guerbet Optiray EU SmPC（300/320/350，§2 理化表，渗透浓度主值 645/700/780）：https://docetp.mpa.se/LMF/Optiray%20300%20mg%20I%20per%20ml%20solution%20for%20injection%20or%20infusion%2C%20multidose%20container%20ENG%20SmPC_09001bee82ef2cdb.pdf 。Guerbet Optiray FDA Prescribing Information（DailyMed，2023-02 修订；FDA label Ref ID 4940525）作美国值交叉核对。
- 备注：EU SmPC 渗透浓度为主值 美版数值保留在括号中。**FDA 说明书的黏度温度点是 25°C 不是 20°C**（300/320/350 档 25°C 值分别为 8.2 / 9.9 / 14.3 mPa·s）。20°C 黏度、密度 @20°C、渗透压三列记待核实，须从 Guerbet 欧洲 SmPC 或厂家参数表补查，不得把 25°C 值当 20°C 用。

## 6. Iomeprol — Iomeron 碘美普尔（Bracco）

分子量 777.09；碘含量 49%。每 mL：300 档含 iomeprol 612.4 mg；350 档含 714.4 mg；400 档含 816.5 mg。**唯一有 400 档的碘剂。**

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 @37°C (mOsm/kg) | 渗透压 (mOsm/L) |
|---|---|---|---|---|---|---|
| 150 | 2.0 ± 0.2 | 1.4 ± 0.1 | 待核实 | 待核实 | 301 ± 14 | 待核实 |
| 200 | 3.1 ± 0.2 | 2.0 ± 0.2 | 待核实 | 待核实 | 362 ± 17 | 待核实 |
| 250 | 4.9 ± 0.4 | 2.9 ± 0.3 | 待核实 | 待核实 | 435 ± 20 | 待核实 |
| **300** | **8.1 ± 0.7** | **4.5 ± 0.4** | **1.334**（美版 d20/4） | 待核实 | **521 ± 24** | 待核实 |
| **350** | **14.5 ± 1.1** | **7.5 ± 0.6** | **1.390**（美版 d20/4） | 待核实 | **618 ± 29** | 待核实 |
| **400** | **27.5 ± 2.3** | **12.6 ± 1.1** | **1.446**（美版 d20/4） | 待核实 | **726 ± 34** | 待核实 |

- 来源：Bracco Iomeron SmPC（Core SPC，2023-11 修订；Bracco 官网 Swissmedic SPC）。密度 @20°C 来自 FDA IOMERVU (iomeprol) Prescribing Information（2024-11，NDA 216017）§11 Table 6：https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/216017s000,216017s000lbl.pdf 。
- 备注：SmPC 给的是均值 ±95% 置信区间（x ± s·t95），已按此记录。EU SmPC 不列密度；300/350/400 档的密度 @20°C 是美版独有的 d20/4 值，按目录惯例明确记为美国标签值。厂家文件未给密度 @37°C，不插值且仍记待核实；渗透压也仍待核实。

## 7. Iobitridol — Xenetix（Guerbet）

分子量 835.18。每 mL：300 档含 iobitridol 658.1 mg；350 档含 767.8 mg。

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 (mOsm/kg) | 渗透压 (mOsm/L) |
|---|---|---|---|---|---|---|
| 250 | 6 | 4 | 待核实 | 待核实 | 585 | 待核实 |
| **300** | **11** | **6** | 待核实 | 待核实 | **695** | 待核实 |
| **350** | **21** | **10** | 待核实 | 待核实 | **915** | 待核实 |

- 来源：Guerbet Xenetix SmPC（EU，2023 修订；马来西亚 NPRA 备案版同表）。
- 备注：SmPC 不列密度与渗透压，两列待核实。个别二手文献表把 350 档 37°C 黏度写成 11.4，以 SmPC 的 10.0 为准（见差异登记）。

## 8. Ioxaglate — Hexabrix 六溴合剂（Guerbet；原 Mallinckrodt）

**离子型二聚体**（唯一离子型），每分子 6 个碘、解离成 2 个离子（碘/粒子比 3:1）。每 mL 含 ioxaglate meglumine 393 mg + ioxaglate sodium 196 mg，合 320 mg 有机结合碘。

| 浓度 mg I/mL | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 20°C (g/mL) | 密度 37°C (g/mL) | 渗透浓度 (mOsm/kg) | 渗透压 (mOsm/L) |
|---|---|---|---|---|---|---|
| **320** | **15.7** | **7.5** | 待核实 | 待核实 | **~600** | **~460** |

- 来源：Mallinckrodt Hexabrix FDA Prescribing Information（2017-03 修订，Ref ID 4080513；Drugs.com 转录同表）。
- 备注：密度两列待核实。**注意一个二手文献错误**：Insights into Imaging 综述表（van der Molen et al. 2013, Table 1）把 Hexabrix 黏度写成 7.5 @20°C / 2.2 @37°C，与 FDA 说明书（15.7 / 7.5）直接冲突——以 FDA 说明书为准，该综述表值不得使用。

---

## 附：MR 钆对比剂（对照用，MR 不是 v1 首发）

MR 钆剂没有碘含量，浓度单位是 mmol/mL；黏度、密度、渗透压的物理意义与碘剂相同，可直接对比——钆剂黏度普遍低于同档碘剂（37°C 仅 1.2–5.0 mPa·s），这是 MR 团注压降远小于 CT 的原因之一。

| 药（商品名） | 浓度 | 黏度 20°C (mPa·s) | 黏度 37°C (mPa·s) | 密度 (g/mL) | 渗透浓度 @37°C (mOsm/kg) | 渗透压 @37°C (mOsm/L) | 备注 |
|---|---|---|---|---|---|---|---|
| Gadobutrol（Gadovist 欧洲 / Gadavist 美国，Bayer） | 1.0 mmol/mL（604.72 mg/mL，含 Gd 157.25 mg/mL） | 待核实 | **4.96** | 1.30 @37°C | **1603** | **1117** | 大环非离子；20°C 黏度说明书未列 |
| Gadoterate（Dotarem，Guerbet） | 0.5 mmol/mL（376.9 mg gadoterate meglumine/mL） | **3.4**（美版；欧版 3.2） | **2.4**（美版；欧版 2.0） | 1.1753 @20°C | **1350** | ≈**1077**（推导估算 ±5% 非厂家实测） | 大环离子型；美/欧版黏度有差异 |
| Gadopentetate（Magnevist，Bayer） | 0.5 mmol/mL（469.01 mg/mL） | **4.9** | **2.9** | 1.195 @25°C | **1960** | **1440**（UK SmPC @37°C） | 线性离子型；UK SmPC 同表密度为 1.210 @20°C / 1.195 @37°C 不与 25°C 点混用 |
| Gadoxetate（Primovist 欧洲 / Eovist 美国，Bayer） | 0.25 mmol/mL（181.43 mg/mL） | 待核实 | **1.19** | 1.0881 @37°C | **688** | 待核实 | 线性离子型，肝细胞特异（Gd-EOB-DTPA）；0D 肝脏隔室后续才用 |

- 来源：Gadobutrol — Bayer Gadavist FDA PI（DailyMed，2025-03）/ Gadovist SmPC（HPRA，2025-11）；Gadoterate — Guerbet Dotarem FDA PI（DailyMed，2025-03）/ Dotarem SmPC（EU）；Gadopentetate — Bayer Magnevist UK SmPC（理化表 @37°C 渗透压 1440）：https://imedi.co.uk/magnevist-injection?doc=2 及 FDA label（FDA，2010）；Gadoxetate — Bayer Primovist SmPC（HPRA，2026-03）/ Eovist FDA label（2025-03）。
- 推导估算规则：只在有已说明的方法时填写。渗透压（mOsm/L）≈渗透浓度（mOsm/kg H₂O）×每升溶液含水 kg 数 含水 kg/L≈（密度×1000−溶质 mg/mL）/1000。该方法对两个已知厂家渗透压低估 2.6–4.0% 因此 Dotarem 与 Isovue 的推导值均标 ±5% 且绝不作为厂家实测值。SmPC 的 atm 列不得以 van't Hoff π/RT 换算 因为该式给出的是渗透浓度而不是渗透压。

---

## 差异登记（美版 vs 欧版 / 二手文献冲突）

| # | 位置 | 冲突内容 | 处理 |
|---|---|---|---|
| D1 | Ultravist 300 | 20°C 黏度：欧版 8.9 vs 美版 9.2；37°C：4.7 vs 4.9；渗透浓度：590 vs 607 | 正文用欧版，美版写括号 |
| D2 | Omnipaque 350 | 20°C 黏度：欧版 23.3 vs 美版 20.4（差 ~14%）；渗透浓度：780 vs 844 | 正文用欧版；0D 实现必须二选一并记录 |
| D3 | Omnipaque 300 | 20°C 黏度：欧版 11.6 vs 美版 11.8；渗透浓度：640 vs 672 | 同上 |
| D4 | Visipaque 270/320 | 黏度：欧版 11.3/5.8、25.4/11.4 vs 美版 12.7/6.3、26.6/11.8 | 正文用欧版，美版写括号；密度取美版 |
| D5 | Gadoterate | 黏度：欧版 3.2/2.0 vs 美版 3.4/2.4 | 正文用美版（表头已注），欧版写括号 |
| D6 | Hexabrix | 综述表（Insights into Imaging 2013）写 7.5 @20°C / 2.2 @37°C，与 FDA 说明书 15.7 / 7.5 冲突 | 以 FDA 说明书为准，综述值禁用 |
| D7 | Xenetix 350 | 个别二手表把 37°C 黏度写成 11.4，SmPC 为 10.0 | 以 SmPC 为准 |
| D8 | Optiray | FDA 说明书黏度温度点为 25°C，不是 20°C | 20°C 格记待核实，25°C 值只放备注 |
| D9 | Isovue 300 | EU Iopamiro SmPC 密度 @37°C 1.328 g/mL vs US Isovue label 比重 @37°C 1.339 | 不同量不换算不覆盖；正文以 EU 密度为主值 美版比重作为标签替代输入并列记录 |
| D10 | Optiray 320 / 350 | Guerbet 宣传册 *OptiRAY — Optimized Safety…*（2018 p.4）把 9.9 / 14.3 标为 20°C 黏度 实为 SmPC/FDA 的 25°C 值 | 宣传册禁用于补 20°C 黏度；20°C 格继续待核实，25°C 值只在备注中保留 |

## 已核实 / 待核实汇总

统计口径：只计 16 个在档碘剂浓度档（300–400 mg I/mL）；每档 6 个格（黏度 20°C、黏度 37°C、密度 20°C、密度 37°C、渗透浓度、渗透压），共 96 格。

- **厂家实测已核实：63 格。**其中黏度 37°C 16/16 全齐（0D 体内流动主输入已齐）；黏度 20°C 13/16（缺 Optiray 3 档）；渗透浓度 16/16 全齐；渗透压厂家实测 5/16；密度 20°C 8/16；密度 37°C 5/16（只给比重的档不计为密度已核实）。另有 Isovue 300/370 的推导渗透压估算值 各标注 ±5% 且不计入厂家实测格数。
- **待核实：33 格**，明细如下（按药）：
  - Omnipaque：密度 @20°C ×2、密度 @37°C ×2（只有比重 @37°C）= 4 格。
  - Isovue：渗透压 ×2（当前为推导估算 非厂家实测）= 2 格。
  - Visipaque：渗透压 ×1 = 1 格。
  - Optiray：黏度 @20°C ×3、密度 @20°C ×3、密度 @37°C ×3（只有比重 @37°C）、渗透压 ×3 = 12 格。
  - Iomeron：密度 @37°C ×3、渗透压 ×3 = 6 格。
  - Xenetix：密度 @20°C ×2、密度 @37°C ×2、渗透压 ×2 = 6 格。
  - Hexabrix：密度 @20°C、密度 @37°C = 2 格。
  - Ultravist：0 格待核实（在档 300/370 六格全齐）。
- **0D 实现可先行**：37°C 黏度与渗透浓度全齐，密度缺失的档可用比重 @37°C 或同药已核实的密度档先行建模，但须在配置里标注「密度待核实」；**Optiray 的 20°C 黏度在补查到之前不得用 25°C 值代入 20°C 计算**。
- **下一步补查清单**：(1) Iomeron / Xenetix / Hexabrix 的密度（Bracco、Guerbet 厂家参数表）；(2) Optiray 20°C 黏度与密度（Guerbet 欧洲 SmPC）；(3) 各药渗透压（Osm/L）缺失档（多为欧版 SmPC 不列，需厂家参数表或按渗透浓度换算——换算须注明方法，不得直接当实测值写）。

## 来源清单

1. Bayer — Ultravist SmPC（HPRA，2020-10-14）：https://assets.hpra.ie/products/Human/27909/Licence_PA1410-011-004_14102020105756.pdf ；Ultravist 300 SmPC：https://assets.hpra.ie/products/Human/27907/Licence_PA1410-011-002_14102020105756.pdf ；美国 FDA PI（DailyMed）：https://dailymed.nlm.nih.gov/dailymed/getFile.cfm?setid=df917c3a-59a2-4ed1-8470-8a5394c73325&type=pdf
2. GE HealthCare — Omnipaque SmPC（EU，2025-02）：https://storepsicrm.blob.core.windows.net/shared/936b6ebd26c3dd1836e5__311-1_53.pdf ；美国 FDA PI（DailyMed，2025-03-17）：https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=442aed6e-6242-4a96-90aa-d988b62d55e8
3. Bracco — Isovue FDA Prescribing Information（DailyMed，2024-12）：https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=ae8c18c9-3e7d-4515-b980-120025a88fc1&version=18 ；Iopamiro EU SmPC（2023-03 Israel MoH 镜像）：https://mohpublic.z6.web.core.windows.net/IsraelDrugs/Rishum01_8_175282023.pdf
4. GE HealthCare — Visipaque SmPC（eMC，2026-09-17）：https://www.medicines.org.uk/emc/product/14804/smpc ；美国 FDA PI（DailyMed，2025-08）：https://dailymed.nlm.nih.gov/dailymed/getFile.cfm?setid=e9d87b8c-7695-4c0f-8e81-000dedb5f66d&type=pdf
5. Guerbet — Optiray EU SmPC（300）：https://docetp.mpa.se/LMF/Optiray%20300%20mg%20I%20per%20ml%20solution%20for%20injection%20or%20infusion%2C%20multidose%20container%20ENG%20SmPC_09001bee82ef2cdb.pdf ；FDA Prescribing Information（DailyMed，2023-02）：https://dailymed.nlm.nih.gov/dailymed/getFile.cfm?setid=549d38db-d4ed-4708-8f76-7cdaa157063f&type=pdf
6. Bracco — Iomeron SmPC（Core SPC，2023-11）：https://mohpublic.z6.web.core.windows.net/IsraelDrugs/Rishum01_11_532388423.pdf ；Bracco 官网 Swissmedic SPC：https://BRACCO.COM/sites/default/files/2022-10/ch-en-2020-08-24-spc-iomeron.pdf ；FDA IOMERVU label（2024-11 NDA 216017）：https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/216017s000,216017s000lbl.pdf
7. Guerbet — Xenetix SmPC（EU）：https://storepsicrm.blob.core.windows.net/shared/87cca7072e7bfda2875d__204-2_48.pdf
8. Mallinckrodt / Guerbet — Hexabrix FDA Prescribing Information（2017-03）：https://www.accessdata.fda.gov/drugsatfda_docs/label/2017/018905s025lbl.pdf
9. Bayer — Gadavist FDA PI（DailyMed，2025-03）：https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=3c5101a0-0c7e-4078-8dc3-a57beb9a0e92&version=24 ；Gadovist SmPC（HPRA，2025-11）：https://assets.hpra.ie/products/Human/27920/Licence_PA1410-018-002_06112025105055.pdf
10. Guerbet — Dotarem FDA PI（DailyMed，2025-03）：https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=82b83e61-6af8-4225-aa39-8cbf206f65b0&version=16
11. Bayer — Magnevist UK SmPC：https://imedi.co.uk/magnevist-injection?doc=2 ；FDA label：https://www.accessdata.fda.gov/drugsatfda_docs/label/2010/021037s023lbl.pdf
12. Bayer — Primovist SmPC（HPRA，2026-03）：https://assets.hpra.ie/products/Human/27926/Licence_PA1410-021-002_23032026110840.pdf
13. 文献（次选，仅用于交叉核对与冲突登记）：van der Molen AJ et al. Contrast-induced nephropathy: pharmacology, pathophysiology and prevention. Insights Imaging 2013. https://pmc.ncbi.nlm.nih.gov/articles/PMC3846935/ —— 其中 Hexabrix 黏度表值与 FDA 说明书冲突，已按 D6 处理，不采用。

## 给 0D 开发的备注（不写代码，仅作输入说明）

- 0D 压降计算（Hagen–Poiseuille + ΔP_minor）需要的输入是**黏度（按温度）与密度**：黏度 37°C 已全齐，密度缺失档见上节汇总，开发时先用已核实值，待核实格在配置里留空位、不填插值。
- 黏度随温度变化大（以 Ultravist 370 为例：22.0 @20°C → 10.0 @37°C），模型里黏度必须是温度的函数，不得用单一常数。
- Iodixanol（Visipaque）黏度显著高于同碘含量单体（320 档 37°C 11.4 vs Iopromide 370 档 10.0、Iomeprol 400 档 12.6），且为等渗——0D 分层/黏度模块须按药区分，不得共用一条黏度曲线。
- Hexabrix 为离子型二聚体，渗透浓度 600、黏度 37°C 7.5——离子型解离粒子数不同，渗透压换算不得套用非离子单体的系数。
- MR 钆剂行仅供对照：Gd-EOB-DTPA（Primovist）的肝细胞摄取隔室属于后续 0D 肝脏扩展，不在 v1 的 4 隔室（右心–肺循环–左心–主动脉根部）内。
