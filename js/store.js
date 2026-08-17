// 核心模块:数据存取 + 用量/费用计算 + 房东话术生成 + 备份导入导出
// 逻辑与微信小程序版 utils/store.js 完全一致,仅存储层由 wx.setStorageSync 换为 localStorage
// 备份格式保持 app:'utility-miniapp',两端备份文件可互相导入导出
window.Store = (function () {
  const seed = window.SEED

  const KEY_RECORDS = 'utility_records'
  const KEY_SETTINGS = 'utility_settings'

  // ---------- localStorage 封装(对齐 wx.getStorageSync 的语义:无数据返回空) ----------
  function lsGet(key) {
    try {
      const v = localStorage.getItem(key)
      return v === null ? '' : JSON.parse(v)
    } catch (e) {
      return ''
    }
  }

  function lsSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch (e) { /* 存储满时静默失败,与小程序行为一致 */ }
  }

  // ---------- 数值处理 ----------
  function round2(n) { return Math.round(n * 100) / 100 }
  function round1(n) { return Math.round(n * 10) / 10 }

  // "2026-08" -> "2026年8月"
  function monthLabel(month) {
    const [y, m] = month.split('-')
    return y + '年' + parseInt(m, 10) + '月'
  }

  // 某年某月的天数
  function daysInMonth(y, m) {
    return new Date(y, m, 0).getDate()
  }

  // "2026-08" -> "2026年7月15日~8月15日"(日期号取设置里的抄表日,默认 15)
  // 账期规则:上月抄表日至本月抄表日,非自然月;抄表日超过当月天数时取月末(如 31 日遇 2 月取 28/29 日)
  function periodLabel(month) {
    const day = getSettings().periodDay || 15
    const [y, m] = month.split('-').map(Number)
    const [py, pm] = addMonth(month, -1).split('-').map(Number)
    const startDay = Math.min(day, daysInMonth(py, pm))
    const endDay = Math.min(day, daysInMonth(y, m))
    if (py === y) return y + '年' + pm + '月' + startDay + '日~' + m + '月' + endDay + '日'
    return py + '年' + pm + '月' + startDay + '日~' + y + '年' + m + '月' + endDay + '日'
  }

  // "2026-08" -> "2026年07.15-08.15"(跨年时 "2025.12.15-2026.01.15"),话术模板用
  function periodShort(month) {
    const day = getSettings().periodDay || 15
    const [y, m] = month.split('-').map(Number)
    const [py, pm] = addMonth(month, -1).split('-').map(Number)
    const cur = String(m).padStart(2, '0') + '.' + String(Math.min(day, daysInMonth(y, m))).padStart(2, '0')
    const prev = String(pm).padStart(2, '0') + '.' + String(Math.min(day, daysInMonth(py, pm))).padStart(2, '0')
    if (py === y) return y + '年' + prev + '-' + cur
    return py + '.' + prev + '-' + y + '.' + cur
  }

  // 记一笔页的账期提示:用当前所选月份举例,抄表日与小月兜底均为实时值
  // 例:"抄表日是每月 20 号,选 8 月即代表 2026年7月20日~8月20日"
  function periodHint(month) {
    const day = getSettings().periodDay || 15
    const m = parseInt(month.split('-')[1], 10)
    return '抄表日是每月 ' + day + ' 号,选 ' + m + ' 月即代表 ' + periodLabel(month)
  }

  // 月份加减 n 个月
  function addMonth(month, n) {
    let [y, m] = month.split('-').map(Number)
    const idx = (y * 12 + m - 1) + n
    const ny = Math.floor(idx / 12)
    const nm = (idx % 12) + 1
    return ny + '-' + String(nm).padStart(2, '0')
  }

  // ---------- 初始化与存取 ----------
  function ensureInit() {
    if (!lsGet(KEY_SETTINGS)) {
      lsSet(KEY_SETTINGS, seed.settings)
    }
    if (!lsGet(KEY_RECORDS)) {
      lsSet(KEY_RECORDS, seed.records)
    }
  }

  function getSettings() {
    let s = lsGet(KEY_SETTINGS)
    if (!s || s.electricPrice === undefined) return seed.settings
    // 旧数据兼容:补充后期新增的抄表日字段
    if (s.periodDay === undefined) s.periodDay = 15
    // 模板版本迁移:历史默认模板统一升级为当前默认;含"{month}月"的更旧版本做兼容替换
    const legacyDefaults = [
      '房东你好,本期({period})水电费如下:\n电:{electricUsage}度 × {electricPrice}元 = {electricCost}元\n水:{waterUsage}吨 × {waterPrice}元 = {waterCost}元\n合计:{total}元,麻烦查收~',
      '房东你好,2楼{periodShort}水电费:电{prevElectric}-{electric}={electricUsage}*{electricPrice}={electricCost},水{prevWater}-{water}={waterUsage}*{waterPrice}={waterCost},合计{total}',
      '房东你好,这是2楼({periodShort})的水电费:\n\n电:{prevElectric} - {electric} = {electricUsage}度 × {electricPrice}元 = {electricCost}元\n水:{prevWater} - {water} = {waterUsage}吨 × {waterPrice}元 = {waterCost}元\n\n合计:{total}元'
    ]
    if (legacyDefaults.indexOf(s.template) >= 0) {
      s.template = seed.settings.template
      saveSettings(s)
    } else if (s.template && s.template.indexOf('{month}月') >= 0) {
      s.template = s.template.split('{month}月').join('{period}')
      saveSettings(s)
    }
    return s
  }

  function saveSettings(s) {
    lsSet(KEY_SETTINGS, s)
  }

  function getRecords() {
    const list = lsGet(KEY_RECORDS)
    if (!Array.isArray(list) || list.length === 0) return seed.records.slice()
    return list.slice().sort((a, b) => (a.month < b.month ? -1 : 1)) // 按月份升序
  }

  function saveRecords(list) {
    const sorted = list.slice().sort((a, b) => (a.month < b.month ? -1 : 1))
    lsSet(KEY_RECORDS, sorted)
  }

  // ---------- 计算 ----------
  // 对全部记录计算用量与费用,返回升序列表
  // 每条: {...原记录, prevElectric, prevWater, electricUsage, electricCost,
  //        waterUsage, waterCost, total, label}
  function computeAll() {
    const s = getSettings()
    const list = getRecords()
    let prevElectric = s.initElectric
    let prevWater = s.initWater
    return list.map(r => {
      const electricUsage = round1(r.electric - prevElectric)
      const waterUsage = round1(r.water - prevWater)
      const item = {
        month: r.month,
        label: monthLabel(r.month),
        period: periodLabel(r.month),
        periodShort: periodShort(r.month),
        electric: r.electric,
        water: r.water,
        prevElectric: prevElectric,
        prevWater: prevWater,
        electricUsage: electricUsage,
        electricCost: round2(electricUsage * s.electricPrice),
        waterUsage: waterUsage,
        waterCost: round2(waterUsage * s.waterPrice),
        total: round2(electricUsage * s.electricPrice + waterUsage * s.waterPrice)
      }
      prevElectric = r.electric
      prevWater = r.water
      return item
    })
  }

  // 历史平均用量(用于异常波动判断),没有足够记录时返回 null
  function averageUsage() {
    const all = computeAll()
    if (all.length < 3) return null
    const e = all.reduce((sum, r) => sum + r.electricUsage, 0) / all.length
    const w = all.reduce((sum, r) => sum + r.waterUsage, 0) / all.length
    return { electric: round1(e), water: round1(w) }
  }

  // 取指定月份之前的最近一条读数(用于"记一笔"实时预览)
  // excludeMonth: 编辑某月时,取该月之前一条,而非最新一条
  function getPrevReadings(excludeMonth) {
    const s = getSettings()
    const list = getRecords().filter(r => r.month < (excludeMonth || '9999-99'))
    if (list.length === 0) {
      return { month: '(初始)', electric: s.initElectric, water: s.initWater }
    }
    const last = list[list.length - 1]
    return { month: periodLabel(last.month), electric: last.electric, water: last.water }
  }

  // ---------- 房东话术 ----------
  // 占位符 <-> 中文标签 对照表(编辑界面只给用户看【中文】,内部仍存 {key},用户无需理解占位符)
  const TOKENS = [
    ['periodShort', '账期简写'],
    ['period', '账期全称'],
    ['month', '月份'],
    ['prevElectric', '上期电表'],
    ['electric', '本期电表'],
    ['electricUsage', '用电量'],
    ['electricPrice', '电价'],
    ['electricCost', '电费'],
    ['prevWater', '上期水表'],
    ['water', '本期水表'],
    ['waterUsage', '用水量'],
    ['waterPrice', '水价'],
    ['waterCost', '水费'],
    ['total', '合计']
  ]

  // 内部模板 -> 编辑界面文字:{electricCost} -> 【电费】
  function tplToTokens(tpl) {
    return TOKENS.reduce((t, p) => t.split('{' + p[0] + '}').join('【' + p[1] + '】'), tpl || '')
  }

  // 编辑界面文字 -> 内部模板:【电费】 -> {electricCost}
  function tokensToTpl(text) {
    return TOKENS.reduce((t, p) => t.split('【' + p[1] + '】').join('{' + p[0] + '}'), text || '')
  }

  // 可插入的中文标签列表(话术编辑弹窗用)
  function tokenLabels() {
    return TOKENS.map(p => p[1])
  }

  // 出厂默认话术模板
  function defaultTemplate() {
    return seed.settings.template
  }

  function buildMessage(item, template) {
    const s = getSettings()
    const tpl = template || s.template
    const map = {
      month: parseInt(item.month.split('-')[1], 10),
      period: item.period || periodLabel(item.month),
      periodShort: periodShort(item.month),
      prevElectric: item.prevElectric,
      electric: item.electric,
      prevWater: item.prevWater,
      water: item.water,
      electricUsage: item.electricUsage,
      electricPrice: s.electricPrice,
      electricCost: item.electricCost,
      waterUsage: item.waterUsage,
      waterPrice: s.waterPrice,
      waterCost: item.waterCost,
      total: item.total
    }
    return tpl.replace(/\{(\w+)\}/g, (m, key) =>
      map[key] !== undefined ? map[key] : m)
  }

  // ---------- 备份:导出 / 导入 ----------
  function exportText() {
    const data = {
      app: 'utility-miniapp', // 保持与小程序版一致,两端备份可互通
      version: 1,
      exportedAt: new Date().toISOString().slice(0, 10),
      settings: getSettings(),
      records: getRecords()
    }
    return JSON.stringify(data)
  }

  // 解析导入文本,失败返回 null,成功返回数据对象
  function parseImportText(text) {
    try {
      const data = JSON.parse(text)
      if (data.app !== 'utility-miniapp' || !Array.isArray(data.records)) return null
      for (const r of data.records) {
        if (!/^\d{4}-\d{2}$/.test(r.month)) return null
        if (typeof r.electric !== 'number' || typeof r.water !== 'number') return null
      }
      return data
    } catch (e) {
      return null
    }
  }

  function importData(data) {
    if (data.settings) saveSettings(data.settings)
    saveRecords(data.records)
  }

  return {
    round1: round1,
    round2: round2,
    monthLabel: monthLabel,
    periodLabel: periodLabel,
    periodShort: periodShort,
    periodHint: periodHint,
    addMonth: addMonth,
    ensureInit: ensureInit,
    getSettings: getSettings,
    saveSettings: saveSettings,
    getRecords: getRecords,
    saveRecords: saveRecords,
    computeAll: computeAll,
    averageUsage: averageUsage,
    getPrevReadings: getPrevReadings,
    buildMessage: buildMessage,
    tplToTokens: tplToTokens,
    tokensToTpl: tokensToTpl,
    tokenLabels: tokenLabels,
    defaultTemplate: defaultTemplate,
    exportText: exportText,
    parseImportText: parseImportText,
    importData: importData
  }
})()
