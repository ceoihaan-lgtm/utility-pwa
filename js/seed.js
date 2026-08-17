// 初始数据:来自《租房水电费.xlsx》的历史记录(每月 15 日抄表)
// month 为月份;electric 为当月电表读数(度);water 为当月水表读数(吨)
window.SEED = {
  settings: {
    electricPrice: 1.2,      // 电价:元/度
    waterPrice: 4,           // 水价:元/吨
    periodDay: 15,           // 抄表日:账期为上月该日~本月该日(1~28)
    initElectric: 11484.9,   // 初始电表读数(2024-07 之前)
    initWater: 264,          // 初始水表读数(2024-07 之前)
    template: '房东你好,这是2楼({periodShort})的水电费:\n\n电:{electric} - {prevElectric} = {electricUsage}度 × {electricPrice}元 = {electricCost}元\n水:{water} - {prevWater} = {waterUsage}吨 × {waterPrice}元 = {waterCost}元\n\n合计:{total}元'
  },
  records: [
    { month: '2024-07', electric: 11838.5, water: 271 },
    { month: '2024-08', electric: 12181.9, water: 276.5 },
    { month: '2024-09', electric: 12413.6, water: 283 },
    { month: '2024-10', electric: 12588.4, water: 289 },
    { month: '2024-11', electric: 12726.2, water: 295 },
    { month: '2024-12', electric: 12849.8, water: 301 },
    { month: '2025-01', electric: 13002, water: 307 },
    { month: '2025-02', electric: 13138.7, water: 312 },
    { month: '2025-03', electric: 13277.7, water: 317 },
    { month: '2025-04', electric: 13432, water: 323 },
    { month: '2025-05', electric: 13569, water: 329 },
    { month: '2025-06', electric: 13791.1, water: 335 },
    { month: '2025-07', electric: 14134.6, water: 340 },
    { month: '2025-08', electric: 14575.1, water: 345 },
    { month: '2025-09', electric: 14992.6, water: 351 },
    { month: '2025-10', electric: 15346.1, water: 357 },
    { month: '2025-11', electric: 15521.2, water: 363 },
    { month: '2025-12', electric: 15680.2, water: 370 },
    { month: '2026-01', electric: 15875.4, water: 377 },
    { month: '2026-02', electric: 16055.8, water: 384 },
    { month: '2026-03', electric: 16217.4, water: 389 },
    { month: '2026-04', electric: 16393, water: 395 },
    { month: '2026-05', electric: 16571.2, water: 401 },
    { month: '2026-06', electric: 17155.6, water: 407 },
    { month: '2026-07', electric: 17495.5, water: 412 },
    { month: '2026-08', electric: 17848.7, water: 418 }
  ]
}
