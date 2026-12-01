/*
 * Shared bilingual dictionary (Chinese default, English secondary).
 *
 * Platform-neutral ESM, so the web app and the WeChat Mini Program scaffold can
 * import the same strings. Every user-visible string in the web UI lives here;
 * no locale may define a key the other lacks (enforced by test/i18n.test.js).
 */

export const LOCALES = Object.freeze(["zh", "en"]);
export const DEFAULT_LOCALE = "zh";

const zh = {
  "app.title": "Flowline · 0D 沙盒",
  "app.brandName": "Flowline",
  "app.brandSub": "0D 血流动力学沙盒",
  "app.status": "研究原型 · 不可用于临床",

  "hero.kicker": "外周静脉注射 → 主动脉 / 肺动脉强化",
  "hero.titleLine1": "四个隔室，一次团注。",
  "hero.titleLine2": "每一条约束都看得见。",
  "hero.lede": "面向 CCTA 与 CTPA 的研究用 0D 模拟器。对比剂物性随目录药名与温度变化；压力对导管段与延长管段分别计算，再按 300 psi 硬截断。",
  "hero.scopeTitle": "模型边界",
  "hero.scopeCompartments": "右心 · 肺循环 · 左心 · 主动脉根部",
  "hero.scopeDisclaimer": "不是个体化预测，也不是临床协议生成器。",

  "workbench.aria": "仿真工作台",
  "controls.heading": "协议输入",
  "controls.reset": "重置",
  "controls.study": "检查",
  "controls.scenario": "场景",
  "controls.scenarioCcta": "CCTA · 主动脉根部",
  "controls.scenarioCtpa": "CTPA · 肺动脉",
  "controls.imaging": "成像条件",
  "controls.contrastInjection": "对比剂与注射",
  "controls.agent": "对比剂（欧版目录主值）",
  "controls.temperature": "温度",
  "controls.temperatureRange": "20–37 °C",
  "controls.catheter": "导管",
  "controls.catheter18G": "18G · 0.95 mm",
  "controls.catheter20G": "20G · 0.75 mm",
  "controls.catheter22G": "22G · 0.55 mm",
  "controls.catheter24G": "24G · 0.40 mm",
  "controls.rate": "流率",
  "controls.rateUnit": "mL/s",
  "controls.contrast": "对比剂",
  "controls.volumeUnit": "mL",
  "controls.saline": "盐水冲刷",
  "controls.patientState": "患者状态",
  "controls.sex": "性别",
  "controls.sexMale": "男",
  "controls.sexFemale": "女",
  "controls.coSource": "CO 来源",
  "controls.coSourceEstimated": "由人口学估算",
  "controls.coSourceMeasured": "实测",
  "controls.coSourceTestBolus": "Test Bolus 校准",
  "controls.height": "身高",
  "controls.heightUnit": "cm",
  "controls.weight": "体重",
  "controls.weightUnit": "kg",
  "controls.age": "年龄",
  "controls.ageUnit": "岁",
  "controls.co": "心输出量 CO",
  "controls.coUnit": "L/min",
  "controls.cbvBasis": "血容量基准",
  "controls.cbvLbw": "去脂体重（LBW）",
  "controls.cbvBsa": "体表面积（BSA）",
  "controls.optimize": "求最低碘量候选协议",

  "locale.group": "语言",
  "locale.zhLabel": "中文",
  "locale.enLabel": "English",
  "locale.zhAria": "切换到中文",
  "locale.enAria": "切换到英文",

  "calibration.note": "{hu} HU/(mgI/mL) · 噪声惩罚 {penalty} · CNR 参考 ≥ {cnr}。标定值为示意占位，须以体模/文献标定替换。",

  "outputs.kicker": "输出曲线",
  "outputs.heading": "强化随时间变化",
  "outputs.legendAif": "主动脉入口",
  "outputs.chartAria": "主动脉与目标 ROI 强化曲线",
  "outputs.phaseBlood": "血液 / 再循环",
  "phase.contrast": "对比剂 · {duration} s",
  "phase.saline": "盐水 · {duration} s",

  "chart.axisY": "强化 (HU)",
  "chart.tickSeconds": "{value}s",
  "chart.targetLabel": "{value} HU 目标",
  "chart.peakLabel": "{hu} HU · {time} s",

  "metric.roiPeak": "ROI 峰值",
  "metric.roiPeakHelper": "{label} · 目标 {target} HU",
  "metric.timeToPeak": "达峰时间",
  "metric.timeToPeakHelper": "自注射起",
  "metric.targetWindow": "目标窗口",
  "metric.targetWindowHelper": "≥ {target} HU",
  "metric.totalIodine": "总碘量",
  "metric.totalIodineHelper": "仅对比剂段",
  "metric.effectiveRate": "对比剂有效流率",
  "metric.rateClamped": "压力限流",
  "metric.rateConstant": "恒流",
  "metric.systemPressure": "系统总压",
  "metric.systemPressureHelper": "导管 {catheter} · 延长管 {extension} · 局部损失 {minor}",
  "metric.cnrProxy": "CNR 代理值",
  "metric.cnrHelper": "参考 ≥ {reference}",
  "metric.coCbv": "CO / CBV",
  "metric.coCbvHelper": "{source} · {cbv} mL（{basis}）",

  "property.heading": "变物性状态",
  "property.contrastViscosity": "对比剂 μ：{value} mPa·s @ {temp}°C",
  "property.contrastDensity": "对比剂 ρ：{value} kg/m³",
  "property.salineViscosity": "盐水 μ：0.70 mPa·s → {regime}",
  "property.phaseClamped": "对比剂段：300 psi 硬截断",
  "property.phaseBelow": "对比剂段：未达压力上限",
  "property.explainer": "对比剂按温度相关的黏度与密度状态输运，不是被动标量。",

  "contract.heading": "契约 A 快照",

  "candidate.kicker": "逆向预览",
  "candidate.heading": "最低目标函数候选",
  "candidate.copy": "{rate} mL/s × {volume} mL；{iodine} gI；峰值 {peak} HU；目标窗口 {window} s。评分已含成像噪声/CNR 软约束。",
  "candidate.apply": "采用该候选",

  "method.pressureTitle": "压力门",
  "method.pressureBodyBefore": "层流段摩擦用 Hagen–Poiseuille，局部损失用 ",
  "method.pressureTerm": "Kρv²/2",
  "method.pressureBodyAfter": "。导管与 1.2 m 延长管按两段分别计算；盐水在高雷诺数下切换到 Blasius 分支。",
  "method.limitTitle": "硬限流",
  "method.limitBody": "300 psi 以下注射器保持设定流率；超过上限则求解压力限流流率——不存在上限前的软衰减。",
  "method.calibrationTitle": "标定护栏",
  "method.calibrationBody": "HU 以声明的成像条件为条件。每条条件带噪声惩罚与 CNR 软约束；窗宽窗位单独归入显示条件。",

  "p1.kicker": "P1 · 跨厂家 / 跨条件",
  "p1.heading": "同一浓度曲线，四种成像条件",
  "p1.lede": "固定同一套注射协议与患者，得到同一条浓度曲线，再经四条成像条件换算为 HU——四曲线的差异只来自成像链，与协议无关。",
  "p1.geometryLabel": "局部混合几何",
  "p1.geometryNone": "仅 0D（主动脉根部入口）",
  "p1.geo.straight": "直管",
  "p1.geo.bifurcation": "分叉",
  "p1.geo.stenosis_50": "狭窄 50%",
  "p1.geo.stenosis_75": "狭窄 75%",
  "p1.geo.aneurysm": "动脉瘤",
  "p1.condition.eid_120": "EID · 120 kVp",
  "p1.condition.eid_80": "EID · 80 kVp",
  "p1.condition.pcct_cdte_70": "PCCT CdTe · 70 keV",
  "p1.condition.pcct_deep_silicon_70": "PCCT 深硅 · 70 keV",
  "p1.chartAria": "同一浓度曲线在四种成像条件下的虚拟强化曲线",
  "p1.axisY": "虚拟强化 (HU)",
  "p1.stage0d": "阶段：仅 0D",
  "p1.stageMixed": "阶段：0D → 3D 局部混合（{geometry}）",
  "p1.tableHeading": "条件对比表",
  "p1.colCondition": "成像条件",
  "p1.colSlope": "HU/(mgI/mL)",
  "p1.colPeakHu": "峰值 HU",
  "p1.colPeakTime": "达峰 (s)",
  "p1.colCnr": "CNR 代理",
  "p1.colNoise": "噪声惩罚",
  "p1.placeholder": "标定值为示意占位，非已验证结果；HU 曲线用于条件间比较，不得作为临床预测。",

  "footer.text": "Flowline P0 · 仅用目录已核实物性 · 待核实格保持留空 · 不可用于临床",

  "mp.flag": "研究用脚手架 · 无 AppID · 无账号",
  "mp.title": "Flowline 0D",
  "mp.copy": "该小程序外壳与 Web 版共用同一 0D 引擎，不提供临床建议。",
  "mp.previewPeak": "预览峰值：{peak} HU @ {time} s"
};

const en = {
  "app.title": "Flowline · 0D Sandbox",
  "app.brandName": "Flowline",
  "app.brandSub": "0D hemodynamics sandbox",
  "app.status": "Research prototype · not for clinical use",

  "hero.kicker": "Peripheral injection → aortic / pulmonary enhancement",
  "hero.titleLine1": "Four chambers. One bolus.",
  "hero.titleLine2": "Every constraint visible.",
  "hero.lede": "A research-only 0D simulator for CCTA and CTPA. Contrast properties vary by cataloged agent and temperature; pressure is computed separately for the catheter and extension tube, then hard-clamped at 300 psi.",
  "hero.scopeTitle": "Model boundary",
  "hero.scopeCompartments": "Right heart · pulmonary circulation · left heart · aortic root",
  "hero.scopeDisclaimer": "Not a patient-specific prediction or clinical protocol generator.",

  "workbench.aria": "Simulation workbench",
  "controls.heading": "Protocol inputs",
  "controls.reset": "Reset",
  "controls.study": "Study",
  "controls.scenario": "Scenario",
  "controls.scenarioCcta": "CCTA · aortic root",
  "controls.scenarioCtpa": "CTPA · pulmonary artery",
  "controls.imaging": "Imaging condition",
  "controls.contrastInjection": "Contrast & injection",
  "controls.agent": "Agent (EU-primary catalog)",
  "controls.temperature": "Temperature",
  "controls.temperatureRange": "20–37 °C",
  "controls.catheter": "Catheter",
  "controls.catheter18G": "18G · 0.95 mm",
  "controls.catheter20G": "20G · 0.75 mm",
  "controls.catheter22G": "22G · 0.55 mm",
  "controls.catheter24G": "24G · 0.40 mm",
  "controls.rate": "Rate",
  "controls.rateUnit": "mL/s",
  "controls.contrast": "Contrast",
  "controls.volumeUnit": "mL",
  "controls.saline": "Saline flush",
  "controls.patientState": "Patient state",
  "controls.sex": "Sex",
  "controls.sexMale": "Male",
  "controls.sexFemale": "Female",
  "controls.coSource": "CO source",
  "controls.coSourceEstimated": "Estimated (demographics)",
  "controls.coSourceMeasured": "Measured",
  "controls.coSourceTestBolus": "Test-bolus calibrated",
  "controls.height": "Height",
  "controls.heightUnit": "cm",
  "controls.weight": "Weight",
  "controls.weightUnit": "kg",
  "controls.age": "Age",
  "controls.ageUnit": "years",
  "controls.co": "CO",
  "controls.coUnit": "L/min",
  "controls.cbvBasis": "CBV basis",
  "controls.cbvLbw": "Lean body weight (LBW)",
  "controls.cbvBsa": "Body surface area (BSA)",
  "controls.optimize": "Find lowest-iodine candidate",

  "locale.group": "Language",
  "locale.zhLabel": "中文",
  "locale.enLabel": "English",
  "locale.zhAria": "Switch to Chinese",
  "locale.enAria": "Switch to English",

  "calibration.note": "{hu} HU/(mgI/mL) · noise penalty {penalty} · CNR reference ≥ {cnr}. Calibration values are illustrative placeholders; replace with phantom/literature calibration.",

  "outputs.kicker": "Output trace",
  "outputs.heading": "Enhancement over time",
  "outputs.legendAif": "Aortic input",
  "outputs.chartAria": "Aortic and target ROI enhancement curves",
  "outputs.phaseBlood": "Blood / recirculation",
  "phase.contrast": "contrast · {duration} s",
  "phase.saline": "saline · {duration} s",

  "chart.axisY": "enhancement (HU)",
  "chart.tickSeconds": "{value}s",
  "chart.targetLabel": "{value} HU target",
  "chart.peakLabel": "{hu} HU · {time} s",

  "metric.roiPeak": "ROI peak",
  "metric.roiPeakHelper": "{label} · target {target} HU",
  "metric.timeToPeak": "Time to peak",
  "metric.timeToPeakHelper": "from injection start",
  "metric.targetWindow": "Target window",
  "metric.targetWindowHelper": "≥ {target} HU",
  "metric.totalIodine": "Total iodine",
  "metric.totalIodineHelper": "contrast phase only",
  "metric.effectiveRate": "Effective contrast rate",
  "metric.rateClamped": "pressure-clamped",
  "metric.rateConstant": "constant-flow",
  "metric.systemPressure": "System pressure",
  "metric.systemPressureHelper": "catheter {catheter} · extension {extension} · minor {minor}",
  "metric.cnrProxy": "CNR proxy",
  "metric.cnrHelper": "reference ≥ {reference}",
  "metric.coCbv": "CO / CBV",
  "metric.coCbvHelper": "{source} · {cbv} mL ({basis})",

  "property.heading": "Variable-property state",
  "property.contrastViscosity": "contrast μ: {value} mPa·s @ {temp}°C",
  "property.contrastDensity": "contrast ρ: {value} kg/m³",
  "property.salineViscosity": "saline μ: 0.70 mPa·s → {regime}",
  "property.phaseClamped": "contrast phase: 300 psi hard-clamped",
  "property.phaseBelow": "contrast phase: below pressure limit",
  "property.explainer": "Contrast is routed as a temperature-dependent viscosity and density state. It is not a passive scalar.",

  "contract.heading": "Contract A snapshot",

  "candidate.kicker": "Inverse preview",
  "candidate.heading": "Lowest-objective candidate",
  "candidate.copy": "{rate} mL/s × {volume} mL; {iodine} gI; peak {peak} HU; target window {window} s. The score includes the imaging noise/CNR soft constraint.",
  "candidate.apply": "Use this candidate",

  "method.pressureTitle": "Pressure gate",
  "method.pressureBodyBefore": "Friction uses Hagen–Poiseuille in the laminar branch. Local loss uses ",
  "method.pressureTerm": "Kρv²/2",
  "method.pressureBodyAfter": ". Catheter and 1.2 m extension tube are computed as separate segments. Saline switches to a Blasius branch at high Reynolds number.",
  "method.limitTitle": "Hard limit",
  "method.limitBody": "Below 300 psi the injector holds the requested rate. Above the limit, the engine solves the pressure-clamped rate—there is no pre-limit soft derating.",
  "method.calibrationTitle": "Calibration guard",
  "method.calibrationBody": "HU is conditional on the declared imaging condition. Each condition carries a noise penalty and CNR soft constraint. Window width and level are held separately in the display condition.",

  "p1.kicker": "P1 · cross-vendor / cross-condition",
  "p1.heading": "One concentration curve, four imaging conditions",
  "p1.lede": "One fixed protocol and one fixed patient yield a single concentration curve, converted into HU under four imaging conditions—so the differences between the four curves come only from the imaging chain, not the protocol.",
  "p1.geometryLabel": "Local-mixing geometry",
  "p1.geometryNone": "0D only (aortic-root inlet)",
  "p1.geo.straight": "Straight tube",
  "p1.geo.bifurcation": "Bifurcation",
  "p1.geo.stenosis_50": "Stenosis 50%",
  "p1.geo.stenosis_75": "Stenosis 75%",
  "p1.geo.aneurysm": "Aneurysm",
  "p1.condition.eid_120": "EID · 120 kVp",
  "p1.condition.eid_80": "EID · 80 kVp",
  "p1.condition.pcct_cdte_70": "PCCT CdTe · 70 keV",
  "p1.condition.pcct_deep_silicon_70": "PCCT deep-silicon · 70 keV",
  "p1.chartAria": "Virtual enhancement curves for one concentration curve under four imaging conditions",
  "p1.axisY": "virtual enhancement (HU)",
  "p1.stage0d": "Stage: 0D only",
  "p1.stageMixed": "Stage: 0D → 3D local mixing ({geometry})",
  "p1.tableHeading": "Condition comparison",
  "p1.colCondition": "Imaging condition",
  "p1.colSlope": "HU/(mgI/mL)",
  "p1.colPeakHu": "Peak HU",
  "p1.colPeakTime": "Time to peak (s)",
  "p1.colCnr": "CNR proxy",
  "p1.colNoise": "Noise penalty",
  "p1.placeholder": "Calibration values are illustrative placeholders, not validated. The HU curves compare conditions; they are not a clinical prediction.",

  "footer.text": "Flowline P0 · catalog-backed properties only · unverified catalog cells remain empty · no clinical use",

  "mp.flag": "Research-only scaffold · no AppID · no account",
  "mp.title": "Flowline 0D",
  "mp.copy": "This Mini Program shell shares the Web 0D engine. It does not provide clinical recommendations.",
  "mp.previewPeak": "Preview peak: {peak} HU at {time} s"
};

export const DICTIONARY = Object.freeze({ zh: Object.freeze(zh), en: Object.freeze(en) });

export function listKeys() {
  const keys = new Set();
  for (const locale of LOCALES) for (const key of Object.keys(DICTIONARY[locale])) keys.add(key);
  return [...keys].sort();
}

export function isLocale(locale) { return LOCALES.includes(locale); }

/**
 * Translate a key. Unmatched {placeholders} are left intact so a partially
 * supplied template is visible rather than silently blanked.
 */
export function t(locale, key, params = {}) {
  if (!isLocale(locale)) throw new Error(`Unknown locale: ${locale}`);
  const template = DICTIONARY[locale][key];
  if (typeof template !== "string") throw new Error(`Missing i18n key: ${key}`);
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match);
}

export function createTranslator(locale) {
  if (!isLocale(locale)) throw new Error(`Unknown locale: ${locale}`);
  return (key, params) => t(locale, key, params);
}
