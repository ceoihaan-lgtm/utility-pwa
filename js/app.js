// 应用入口:把小程序五个页面(首页/记一笔/历史/全部明细/设置)移植为单页应用
// 页面结构与交互逻辑与小程序版逐一对应:
//   Tab 页  = 首页 / 历史 / 设置(底部胶囊 TabBar 切换)
//   推入页  = 记一笔 / 全部明细(对应 wx.navigateTo,带返回导航栏)
(function () {
  'use strict'

  var Store = window.Store

  // ---------- 基础工具 ----------
  function $(sel) { return document.querySelector(sel) }

  function esc(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }

  // ---------- 轻提示(对应 wx.showToast) ----------
  var toastTimer = null
  function toast(title, icon) {
    var box = $('#toast')
    var iconEl = $('#toast-icon')
    $('#toast-text').textContent = title
    if (icon === 'success') iconEl.classList.remove('hidden')
    else iconEl.classList.add('hidden')
    box.classList.remove('hidden')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(function () { box.classList.add('hidden') }, 1600)
  }

  // ---------- 确认弹窗(对应 wx.showModal),返回 Promise<boolean> ----------
  function showModal(opts) {
    return new Promise(function (resolve) {
      var root = $('#modal-root')
      var confirmText = opts.confirmText || '确定'
      var cancelText = opts.cancelText || '取消'
      var showCancel = opts.showCancel !== false
      root.innerHTML =
        '<div class="mask" id="modal-mask">' +
          '<div class="dialog wx-dialog">' +
            '<div class="wx-dialog-title">' + esc(opts.title || '') + '</div>' +
            '<div class="wx-dialog-content">' + esc(opts.content || '') + '</div>' +
            '<div class="wx-dialog-btns">' +
              (showCancel ? '<button class="wx-btn wx-btn-cancel" id="modal-cancel">' + esc(cancelText) + '</button>' : '') +
              '<button class="wx-btn wx-btn-confirm' + (opts.danger ? ' wx-btn-danger' : '') + '" id="modal-confirm">' + esc(confirmText) + '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      function close(v) { root.innerHTML = ''; resolve(v) }
      $('#modal-confirm').onclick = function () { close(true) }
      var cancelBtn = $('#modal-cancel')
      if (cancelBtn) cancelBtn.onclick = function () { close(false) }
      $('#modal-mask').addEventListener('click', function (e) {
        if (e.target.id === 'modal-mask') close(false)
      })
    })
  }

  // ---------- 剪贴板(对应 wx.setClipboardData) ----------
  function fallbackCopy(text) {
    var ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.setSelectionRange(0, ta.value.length)
    var ok = false
    try { ok = document.execCommand('copy') } catch (e) { ok = false }
    document.body.removeChild(ta)
    return ok
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { resolve(true) },
          function () { resolve(fallbackCopy(text)) }
        )
      } else {
        resolve(fallbackCopy(text))
      }
    })
  }

  // ---------- 导航 ----------
  var TABS = [
    { key: 'home', text: '首页', icon: 'home' },
    { key: 'history', text: '历史', icon: 'chart' },
    { key: 'settings', text: '设置', icon: 'sliders' }
  ]

  var state = {
    currentTab: 'home',
    pushScreen: null,     // null | 'add' | 'records'
    historyYear: '',      // 历史页当前年份视图
    slideMonth: ''        // 明细页左滑展开的记录月份
  }

  function renderTabbar() {
    var html = ''
    TABS.forEach(function (t, i) {
      var active = state.currentTab === t.key
      html += '<div class="tab-item" data-i="' + i + '">' +
        '<div class="tab-icon' + (active ? ' tab-active' : '') + '">' +
        '<img src="icons/' + (active ? t.icon + '-w' : t.icon) + '.svg"></div>' +
        '<div class="tab-text' + (active ? ' tab-text-active' : '') + '">' + t.text + '</div>' +
        '</div>'
    })
    var bar = $('#tabbar')
    bar.innerHTML = html
    Array.prototype.forEach.call(bar.querySelectorAll('.tab-item'), function (item) {
      item.addEventListener('click', function () {
        showTab(TABS[parseInt(item.getAttribute('data-i'), 10)].key)
      })
    })
  }

  function showTab(key) {
    state.currentTab = key
    state.pushScreen = null
    $('#push-screen').classList.add('hidden')
    $('#tab-screen').classList.remove('hidden')
    $('#tabbar').classList.remove('hidden')
    renderTabbar()
    if (key === 'home') renderHome()
    else if (key === 'history') renderHistory()
    else renderSettings()
    window.scrollTo(0, 0)
  }

  function openPush(title) {
    state.pushScreen = title
    $('#tab-screen').classList.add('hidden')
    $('#tabbar').classList.add('hidden')
    $('#push-screen').classList.remove('hidden')
    $('#nav-title').textContent = title === 'add' ? '记一笔' : '全部明细'
    window.scrollTo(0, 0)
  }

  function backToTab() {
    showTab(state.currentTab)
  }

  // ================================================================
  // 首页(对应 pages/index)
  // ================================================================
  var homeCache = { latest: null, message: '' }

  function renderHome() {
    Store.ensureInit()
    var periodDay = Store.getSettings().periodDay || 15
    var all = Store.computeAll()
    var html = ''

    // 顶部品牌栏:品牌胶囊 + 白色圆形"记一笔"按钮
    html += '<div class="top-bar">' +
      '<div class="brand">' +
        '<div class="brand-badge"><img src="icons/bolt-w.svg"></div>' +
        '<div><div class="brand-title">租房水电费</div><div class="brand-sub">抄表记账</div></div>' +
      '</div>' +
      '<button class="icon-btn" id="btn-add"><img src="icons/plus.svg"></button>' +
      '</div>'

    if (all.length === 0) {
      homeCache.latest = null
      homeCache.message = ''
      html += '<div class="page-head">' +
        '<div class="head-sub">还没有记录</div>' +
        '<div class="head-main">开始记一笔吧</div>' +
        '<div class="head-tip">每月 ' + esc(periodDay) + ' 号抄表后,点右上角 + 记录</div>' +
        '</div>'
    } else {
      var latest = all[all.length - 1]
      homeCache.latest = latest
      homeCache.message = Store.buildMessage(latest)

      // 大标题区:本期合计(右侧分享按钮)
      html += '<div class="page-head">' +
        '<div class="head-sub">' + esc(latest.period) + '</div>' +
        '<div class="head-main-row">' +
          '<div class="head-main">合计 ¥' + esc(latest.total) + '</div>' +
          '<button class="head-share" id="btn-share"><img src="icons/share.svg"></button>' +
        '</div>' +
        '</div>'

      // 用电 / 用水 双色用量卡
      html += '<div class="card usage-card"><div class="usage-row">' +
        '<div class="usage">' +
          '<div class="usage-icon-wrap usage-elec"><img src="icons/bolt.svg"></div>' +
          '<div class="usage-num">' + esc(latest.electricUsage) + '<span class="usage-unit"> 度</span></div>' +
          '<div class="usage-cost">电费 ¥' + esc(latest.electricCost) + '</div>' +
        '</div>' +
        '<div class="usage">' +
          '<div class="usage-icon-wrap usage-water"><img src="icons/drop.svg"></div>' +
          '<div class="usage-num">' + esc(latest.waterUsage) + '<span class="usage-unit"> 吨</span></div>' +
          '<div class="usage-cost">水费 ¥' + esc(latest.waterCost) + '</div>' +
        '</div>' +
        '</div>' +
        '<div class="stat-detail">电表 ' + esc(latest.prevElectric) + ' → ' + esc(latest.electric) +
        ' · 水表 ' + esc(latest.prevWater) + ' → ' + esc(latest.water) + '</div></div>'

      // 房东话术卡
      html += '<div class="card">' +
        '<div class="card-title">发给房东的话(已自动生成)</div>' +
        '<div class="msg-box">' + esc(homeCache.message) + '</div>' +
        '<div class="action-row"><button class="btn-primary" id="btn-copy">一键复制</button></div>' +
        '</div>'
    }

    $('#tab-screen').innerHTML = html

    $('#btn-add').addEventListener('click', function () { openAdd(null) })
    var shareBtn = $('#btn-share')
    if (shareBtn) shareBtn.addEventListener('click', shareFee)
    var copyBtn = $('#btn-copy')
    if (copyBtn) copyBtn.addEventListener('click', function () {
      if (!homeCache.message) return
      copyText(homeCache.message).then(function () {
        toast('已复制,去粘贴给房东吧')
      })
    })
  }

  // 合计旁的分享按钮:复制精简版费用文字
  function shareFee() {
    var l = homeCache.latest
    if (!l) { toast('还没有记录'); return }
    var text = l.label + '(' + l.periodShort + ')水电费:合计¥' + l.total +
      '(电¥' + l.electricCost + '、水¥' + l.waterCost + ')'
    copyText(text).then(function () {
      toast('已复制,去粘贴发送吧')
    })
  }

  // ================================================================
  // 记一笔 / 修改记录(对应 pages/add)
  // ================================================================
  var addState = {}

  function openAdd(editMonth) {
    Store.ensureInit()
    var records = Store.getRecords()
    var month = ''
    var editing = false

    if (editMonth) {
      var rec = null
      for (var i = 0; i < records.length; i++) {
        if (records[i].month === editMonth) { rec = records[i]; break }
      }
      if (rec) {
        month = editMonth
        editing = true
      }
    }

    if (!month) {
      // 新增:默认当前月份;若已有记录则顺延到下一个月
      var now = new Date()
      month = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0')
      if (records.length > 0) {
        var lastMonth = records[records.length - 1].month
        if (month <= lastMonth) month = Store.addMonth(lastMonth, 1)
      }
    }

    addState = {
      month: month,
      editing: editing,
      electric: editing ? String(rec.electric) : '',
      water: editing ? String(rec.water) : ''
    }

    openPush('add')
    renderAdd()
  }

  function renderAdd() {
    var month = addState.month
    var prev = Store.getPrevReadings(month)
    var html = ''

    html += '<div class="card">' +
      '<div class="card-title">' + (addState.editing ? '修改记录' : '记一笔') + '</div>' +

      '<div class="form-row">' +
        '<span class="form-label">账期</span>' +
        '<div class="picker-value picker-period" id="period-picker">' +
          esc(Store.periodLabel(month)) + ' ▾</div>' +
      '</div>' +
      '<div class="hint period-line">' + esc(Store.periodHint(month)) + '</div>' +

      '<div class="form-row">' +
        '<span class="form-label">电表读数</span>' +
        '<input class="form-input" id="inp-electric" inputmode="decimal" placeholder="请输入" value="' + esc(addState.electric) + '">' +
      '</div>' +

      '<div class="form-row">' +
        '<span class="form-label">水表读数</span>' +
        '<input class="form-input" id="inp-water" inputmode="decimal" placeholder="请输入" value="' + esc(addState.water) + '">' +
      '</div>' +

      '<div class="hint prev-line">上期表数:电 ' + esc(prev.electric) + ' 度、水 ' + esc(prev.water) + ' 吨</div>' +
      '</div>'

    html += renderAddPreview()

    html += '<button class="btn-primary save-btn" id="btn-save">' +
      (addState.editing ? '保存修改' : '保存') + '</button>'
    if (addState.editing) {
      html += '<button class="btn-danger-plain save-btn" id="btn-remove">删除这条记录</button>'
    }

    // 系统月份选择器(隐藏,点账期行触发)
    html += '<input type="month" class="month-input" id="inp-month" value="' + esc(month) + '">'

    $('#push-content').innerHTML = html

    $('#period-picker').addEventListener('click', function () {
      var mi = $('#inp-month')
      try { if (mi.showPicker) { mi.showPicker(); return } } catch (e) { /* 旧系统兜底 */ }
      mi.focus()
      mi.click()
    })
    $('#inp-month').addEventListener('change', function (e) {
      if (!e.target.value) return
      addState.month = e.target.value
      renderAdd()
    })
    $('#inp-electric').addEventListener('input', function (e) {
      addState.electric = e.target.value
      refreshAddPreview()
    })
    $('#inp-water').addEventListener('input', function (e) {
      addState.water = e.target.value
      refreshAddPreview()
    })
    $('#btn-save').addEventListener('click', saveAdd)
    var removeBtn = $('#btn-remove')
    if (removeBtn) removeBtn.addEventListener('click', removeAdd)
  }

  // 实时预览用量与费用
  function renderAddPreview() {
    var prev = Store.getPrevReadings(addState.month)
    var s = Store.getSettings()
    var e = parseFloat(addState.electric)
    var w = parseFloat(addState.water)
    if (addState.electric === '' || addState.water === '' || isNaN(e) || isNaN(w)) return ''
    var p = {
      electricUsage: Store.round1(e - prev.electric),
      electricCost: Store.round2((e - prev.electric) * s.electricPrice),
      waterUsage: Store.round1(w - prev.water),
      waterCost: Store.round2((w - prev.water) * s.waterPrice),
      total: Store.round2((e - prev.electric) * s.electricPrice + (w - prev.water) * s.waterPrice)
    }
    return '<div class="card">' +
      '<div class="card-title">自动计算结果</div>' +
      '<div class="result-grid">' +
        '<div class="result-item"><div class="result-num num-elec">' + esc(p.electricUsage) + ' 度</div><div class="result-label">用电量</div></div>' +
        '<div class="result-item"><div class="result-num num-elec">¥' + esc(p.electricCost) + '</div><div class="result-label">电费</div></div>' +
        '<div class="result-item"><div class="result-num num-water">' + esc(p.waterUsage) + ' 吨</div><div class="result-label">用水量</div></div>' +
        '<div class="result-item"><div class="result-num num-water">¥' + esc(p.waterCost) + '</div><div class="result-label">水费</div></div>' +
      '</div>' +
      '<div class="result-total">合计:¥' + esc(p.total) + '</div>' +
      '</div>'
  }

  function refreshAddPreview() {
    var grid = document.querySelectorAll('#push-content .card')[1]
    var old = grid && grid.querySelector('.result-grid') ? grid : null
    var html = renderAddPreview()
    if (old) {
      if (html) old.outerHTML = html
      else old.parentNode.removeChild(old)
    } else if (html) {
      var firstCard = document.querySelector('#push-content .card')
      if (firstCard) firstCard.insertAdjacentHTML('afterend', html)
    }
  }

  // 保存:先校验,再处理重复月份与异常波动
  function saveAdd() {
    var month = addState.month
    var e = parseFloat(addState.electric)
    var w = parseFloat(addState.water)
    if (!month) return toast('请选择账期')
    if (addState.electric === '' || isNaN(e)) return toast('请输入电表读数')
    if (addState.water === '' || isNaN(w)) return toast('请输入水表读数')

    var records = Store.getRecords()
    var exists = null
    for (var i = 0; i < records.length; i++) {
      if (records[i].month === month) { exists = records[i]; break }
    }

    // 该月已有记录:询问是覆盖还是放弃
    if (exists && !addState.editing) {
      showModal({
        title: '该账期已有记录',
        content: Store.periodLabel(month) + ' 已记录过,要用本次输入覆盖它吗?'
      }).then(function (ok) {
        if (ok) { addState.editing = true; doSaveAdd() }
      })
      return
    }

    // 防呆:读数不能小于上一期
    var prev = Store.getPrevReadings(month)
    var warns = []
    if (e < prev.electric) return toast('电表读数小于上期(' + prev.electric + '),请核对')
    if (w < prev.water) return toast('水表读数小于上期(' + prev.water + '),请核对')

    // 异常波动提醒(超过历史平均 3 倍)
    var avg = Store.averageUsage()
    if (avg) {
      if (e - prev.electric > avg.electric * 3) warns.push('用电量 ' + Store.round1(e - prev.electric) + ' 度,约为历史平均的 3 倍以上')
      if (w - prev.water > avg.water * 3) warns.push('用水量 ' + Store.round1(w - prev.water) + ' 吨,约为历史平均的 3 倍以上')
    }
    if (warns.length > 0) {
      showModal({
        title: '数字看起来有点大',
        content: warns.join(';') + '。确认没抄错吗?',
        confirmText: '没错,保存',
        cancelText: '再看看'
      }).then(function (ok) {
        if (ok) doSaveAdd()
      })
      return
    }
    doSaveAdd()
  }

  function doSaveAdd() {
    var e = parseFloat(addState.electric)
    var w = parseFloat(addState.water)
    var records = Store.getRecords()
    if (addState.editing) {
      var idx = -1
      for (var i = 0; i < records.length; i++) {
        if (records[i].month === addState.month) { idx = i; break }
      }
      if (idx >= 0) records[idx] = { month: addState.month, electric: e, water: w }
    } else {
      records.push({ month: addState.month, electric: e, water: w })
    }
    Store.saveRecords(records)
    toast('已保存', 'success')
    setTimeout(backToTab, 600)
  }

  // 删除当前编辑的记录
  function removeAdd() {
    if (!addState.editing) return
    showModal({
      title: '删除记录',
      content: '确定删除 ' + Store.periodLabel(addState.month) + ' 的记录吗?删除后无法恢复。',
      confirmText: '删除',
      danger: true
    }).then(function (ok) {
      if (ok) {
        var records = Store.getRecords().filter(function (r) {
          return r.month !== addState.month
        })
        Store.saveRecords(records)
        toast('已删除', 'success')
        setTimeout(backToTab, 600)
      }
    })
  }

  // ================================================================
  // 历史页(对应 pages/history)
  // ================================================================
  function renderHistory() {
    Store.ensureInit()
    var all = Store.computeAll()
    var html = '<div class="page-title">历史</div>'

    if (all.length === 0) {
      html += '<div class="card"><div class="hint" style="text-align:center">还没有任何记录</div></div>'
      $('#tab-screen').innerHTML = html
      return
    }

    var years = ['全部']
    var seen = {}
    all.forEach(function (r) {
      var y = r.month.slice(0, 4)
      if (!seen[y]) { seen[y] = true; years.push(y) }
    })
    years = ['全部'].concat(years.slice(1).sort().reverse())

    var year = state.historyYear
    if (!year || years.indexOf(year) < 0) year = years[0]
    state.historyYear = year

    // 汇总卡 + 年份切换
    var list = all.filter(function (r) {
      return year === '全部' || r.month.slice(0, 4) === year
    })
    var totalElectric = Store.round2(list.reduce(function (s, r) { return s + r.electricCost }, 0))
    var totalWater = Store.round2(list.reduce(function (s, r) { return s + r.waterCost }, 0))
    var grand = Store.round2(totalElectric + totalWater)

    var options = years.map(function (y) {
      return '<option value="' + esc(y) + '"' + (y === year ? ' selected' : '') + '>' +
        (y === '全部' ? '全部年份' : y + '年') + '</option>'
    }).join('')

    html += '<div class="card">' +
      '<div class="year-bar">' +
        '<span class="card-title" style="margin-bottom:0">' +
          (year === '全部' ? '全部年份汇总' : year + '年汇总') + '</span>' +
        '<select class="year-switch" id="year-select">' + options + '</select>' +
      '</div>' +
      '<div class="summary">' +
        '<div class="summary-item"><div class="summary-num num-elec">¥' + esc(totalElectric) + '</div>' +
          '<div class="summary-label"><span class="dot dot-elec"></span>电费</div></div>' +
        '<div class="summary-item"><div class="summary-num num-water">¥' + esc(totalWater) + '</div>' +
          '<div class="summary-label"><span class="dot dot-water"></span>水费</div></div>' +
        '<div class="summary-item"><div class="summary-num">¥' + esc(grand) + '</div>' +
          '<div class="summary-label">合计(' + list.length + '期)</div></div>' +
      '</div>' +
      '</div>'

    // 近 12 个月趋势柱状图(下段电费粉 + 上段水费紫)
    var recent = all.slice(-12)
    var max = Math.max.apply(null, recent.map(function (r) { return r.total }).concat([1]))
    var barsHtml = recent.map(function (r) {
      var waterRatio = r.total > 0 ? Math.round(r.waterCost / r.total * 100) : 0
      var heightPct = Math.max(6, Math.round(r.total / max * 100))
      return '<div class="bar-col">' +
        '<div class="stack" style="height:' + heightPct + '%">' +
          '<div class="seg seg-water" style="height:' + waterRatio + '%"></div>' +
          '<div class="seg seg-elec" style="height:' + (100 - waterRatio) + '%"></div>' +
        '</div>' +
        '<div class="bar-label">' + parseInt(r.month.split('-')[1], 10) + '月</div>' +
        '</div>'
    }).join('')

    html += '<div class="card chart-card">' +
      '<div class="card-title">近 12 个月费用趋势</div>' +
      '<div class="chart">' + barsHtml + '</div>' +
      '<div class="legend">' +
        '<div class="legend-item"><span class="dot dot-elec"></span>电费</div>' +
        '<div class="legend-item"><span class="dot dot-water"></span>水费</div>' +
      '</div>' +
      '</div>'

    // 最新 5 条明细(all 为升序,取末尾 5 条后倒序成新→旧)
    var latestFive = all.slice(-5).slice().reverse()
    html += '<div class="card">' +
      '<div class="brief-head">' +
        '<span class="card-title" style="margin-bottom:0">账期明细</span>' +
        '<span class="brief-more" id="btn-records">查看全部(' + all.length + '期) ›</span>' +
      '</div>' +
      latestFive.map(function (r) {
        return '<div class="brief-rec">' +
          '<div class="brief-row"><span class="brief-period">' + esc(r.period) + '</span>' +
          '<span class="brief-total">¥' + esc(r.total) + '</span></div>' +
          '<div class="brief-detail">电 ' + esc(r.electricUsage) + ' 度 ¥' + esc(r.electricCost) +
          ' · 水 ' + esc(r.waterUsage) + ' 吨 ¥' + esc(r.waterCost) + '</div>' +
          '</div>'
      }).join('') +
      '</div>'

    $('#tab-screen').innerHTML = html

    $('#year-select').addEventListener('change', function (e) {
      state.historyYear = e.target.value
      renderHistory()
    })
    $('#btn-records').addEventListener('click', openRecords)
  }

  // ================================================================
  // 全部明细页(对应 pages/records)
  // ================================================================
  function openRecords() {
    openPush('records')
    state.slideMonth = ''
    renderRecords()
  }

  function renderRecords() {
    Store.ensureInit()
    var all = Store.computeAll()
    var html = '<div class="page-title">全部明细</div>'

    // 按年份分组(倒序)
    var byYear = {}
    all.forEach(function (r) {
      var y = r.month.slice(0, 4)
      ;(byYear[y] = byYear[y] || []).push(r)
    })

    var years = Object.keys(byYear).sort().reverse()
    years.forEach(function (y) {
      var recs = byYear[y].slice().reverse() // 该年记录(倒序)
      var totalElectric = Store.round2(recs.reduce(function (s, r) { return s + r.electricCost }, 0))
      var totalWater = Store.round2(recs.reduce(function (s, r) { return s + r.waterCost }, 0))

      // 该年 1~12 月堆叠柱状图:下段电费(深色) + 上段水费(浅色),柱高为月合计
      var max = Math.max.apply(null, recs.map(function (r) { return r.total }).concat([1]))
      var byMonth = {}
      recs.forEach(function (r) { byMonth[parseInt(r.month.split('-')[1], 10)] = r })
      var barsHtml = ''
      for (var m = 1; m <= 12; m++) {
        var r = byMonth[m]
        if (r) {
          var totalPct = Math.max(6, Math.round(r.total / max * 100))
          var waterRatio = r.total > 0 ? Math.round(r.waterCost / r.total * 100) : 0
          barsHtml += '<div class="bar-col">' +
            '<div class="stack" style="height:' + totalPct + '%">' +
              '<div class="seg seg-water" style="height:' + waterRatio + '%"></div>' +
              '<div class="seg seg-elec" style="height:' + (100 - waterRatio) + '%"></div>' +
            '</div>' +
            '<div class="bar-label">' + m + '月</div></div>'
        } else {
          barsHtml += '<div class="bar-col"><div class="bar-base"></div>' +
            '<div class="bar-label">' + m + '月</div></div>' // 无记录的月份留空位对齐
        }
      }

      html += '<div class="card">' +
        '<div class="g-head"><span class="g-title">' + y + '年</span>' +
        '<span class="g-total">' + recs.length + '期 · 合计¥' + Store.round2(totalElectric + totalWater) + '</span></div>' +
        '<div class="chart">' + barsHtml + '</div>' +
        '<div class="legend">' +
          '<div class="legend-item"><span class="dot dot-elec"></span>电费 ¥' + esc(totalElectric) + '</div>' +
          '<div class="legend-item"><span class="dot dot-water"></span>水费 ¥' + esc(totalWater) + '</div>' +
        '</div>'

      // 该年全部明细(新→旧),左滑可编辑 / 删除
      recs.forEach(function (item) {
        html += '<div class="rec-wrap">' +
          '<div class="rec-swipe">' +
            '<div class="swipe-btn" data-month="' + esc(item.month) + '">编辑</div>' +
            '<div class="swipe-btn swipe-btn-danger" data-month="' + esc(item.month) + '">删除</div>' +
          '</div>' +
          '<div class="rec' + (state.slideMonth === item.month ? ' rec-open' : '') + '" data-month="' + esc(item.month) + '">' +
            '<div class="rec-head"><span class="rec-period-main">' + esc(item.period) + '</span>' +
            '<span class="rec-total">¥' + esc(item.total) + '</span></div>' +
            '<div class="rec-body"><div>电 ' + esc(item.electricUsage) + ' 度 · ¥' + esc(item.electricCost) + '</div>' +
            '<div>水 ' + esc(item.waterUsage) + ' 吨 · ¥' + esc(item.waterCost) + '</div></div>' +
          '</div>' +
          '</div>'
      })
      html += '</div>'
    })

    if (all.length === 0) {
      html += '<div class="card"><div class="hint" style="text-align:center">还没有任何记录,去首页记一笔吧</div></div>'
    }

    $('#push-content').innerHTML = html

    // 左滑展开 / 右滑或轻点收起某条记录的操作按钮
    Array.prototype.forEach.call(document.querySelectorAll('#push-content .rec'), function (rec) {
      var sx = 0, sy = 0
      rec.addEventListener('touchstart', function (e) {
        sx = e.touches[0].clientX
        sy = e.touches[0].clientY
      })
      rec.addEventListener('touchend', function (e) {
        var dx = e.changedTouches[0].clientX - sx
        var dy = e.changedTouches[0].clientY - sy
        var month = rec.getAttribute('data-month')
        if (Math.abs(dx) < Math.abs(dy)) return // 以垂直滑动为主,交给页面滚动
        var changed = false
        if (dx < -40) {
          if (state.slideMonth !== month) { state.slideMonth = month; changed = true }
        } else if (dx > 40) {
          if (state.slideMonth === month) { state.slideMonth = ''; changed = true }
        } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && state.slideMonth) {
          // 轻点任意记录,收起已展开的操作按钮
          state.slideMonth = ''
          changed = true
        }
        if (changed) renderRecords()
      })
    })

    Array.prototype.forEach.call(document.querySelectorAll('#push-content .swipe-btn'), function (btn) {
      btn.addEventListener('click', function () {
        var month = btn.getAttribute('data-month')
        if (btn.classList.contains('swipe-btn-danger')) removeRecord(month)
        else { state.slideMonth = ''; openAdd(month) }
      })
    })
  }

  function removeRecord(month) {
    showModal({
      title: '删除记录',
      content: '确定删除 ' + Store.periodLabel(month) + ' 的记录吗?删除后无法恢复。',
      confirmText: '删除',
      danger: true
    }).then(function (ok) {
      if (ok) {
        Store.saveRecords(Store.getRecords().filter(function (r) { return r.month !== month }))
        toast('已删除', 'success')
        renderRecords()
      }
    })
  }

  // ================================================================
  // 设置页(对应 pages/settings)
  // ================================================================
  var settingsCache = {}

  function renderSettings() {
    Store.ensureInit()
    var s = Store.getSettings()
    settingsCache.template = s.template

    var fields = [
      ['electricPrice', '电价(元/度)', 'decimal'],
      ['waterPrice', '水价(元/吨)', 'decimal'],
      ['periodDay', '抄表日(每月几号,1~31)', 'number'],
      ['initElectric', '初始电表读数(建表前的电表数)', 'decimal'],
      ['initWater', '初始水表读数(建表前的水表数)', 'decimal']
    ]

    var html = '<div class="page-title">设置</div>'

    html += '<div class="card"><div class="card-title">单价与初始读数</div>'
    fields.forEach(function (f) {
      html += '<div class="field">' +
        '<label class="field-label">' + f[1] + '</label>' +
        '<input class="field-input" inputmode="' + f[2] + '" data-key="' + f[0] + '" value="' + esc(String(s[f[0]])) + '">' +
        '</div>'
    })
    html += '<div class="hint">修改后点击其他位置即自动保存,费用按新单价重算;抄表日决定每个账期的起止日期(如 15 表示上月15日~本月15日;设 30/31 遇到小月会自动按当月最后一天算)</div></div>'

    html += '<div class="card">' +
      '<div class="card-title">话术模板</div>' +
      '<div class="tpl-preview" id="tpl-preview">' + esc(buildPreview(settingsCache.template)) + '</div>' +
      '<div class="tpl-hint" id="tpl-edit">点击上方文字即可修改说法</div>' +
      '</div>'

    html += '<div class="card">' +
      '<div class="card-title">备份与恢复</div>' +
      '<div class="backup-step">' +
        '<div class="step-tag">① 备份</div>' +
        '<div class="step-text">点下面按钮生成备份,可保存到"文件"或发送到微信"文件传输助手"存着(建议每 2~3 个月一次)</div>' +
        '<button class="btn-primary" id="btn-export">备份全部数据</button>' +
      '</div>' +
      '<div class="backup-step">' +
        '<div class="step-tag">② 恢复</div>' +
        '<div class="step-text">换手机或数据丢失时用:点下面按钮,选中以前备份的那个文件,一键找回全部记录(与微信小程序版的备份文件通用)</div>' +
        '<button class="btn-danger-plain" id="btn-import">恢复数据</button>' +
        '<div class="link-default restore-link" id="btn-paste-restore">备份时存的是文字而不是文件?点此粘贴恢复</div>' +
      '</div>' +
      '</div>'

    $('#tab-screen').innerHTML = html

    Array.prototype.forEach.call(document.querySelectorAll('#tab-screen .field-input'), function (inp) {
      inp.addEventListener('input', function () {
        settingsCache[inp.getAttribute('data-key')] = inp.value
      })
      inp.addEventListener('blur', function () {
        onFieldBlur(inp.getAttribute('data-key'))
      })
    })
    $('#tpl-preview').addEventListener('click', openTplEditor)
    $('#tpl-edit').addEventListener('click', openTplEditor)
    $('#btn-export').addEventListener('click', exportData)
    $('#btn-import').addEventListener('click', function () { $('#import-file').click() })
    $('#btn-paste-restore').addEventListener('click', openPasteRestore)
  }

  // 某个输入框失去焦点时:校验该项,正确则自动保存全部设置
  function onFieldBlur(key) {
    var num = parseFloat(settingsCache[key])
    var s = Store.getSettings()
    var valid
    if (key === 'electricPrice' || key === 'waterPrice') {
      // 单价必须大于 0
      valid = !isNaN(num) && num > 0
    } else if (key === 'periodDay') {
      // 抄表日必须是 1~31 的整数;小月没有该日时账期自动取月末
      valid = !isNaN(num) && num >= 1 && num <= 31 && num % 1 === 0
    } else {
      // 初始读数只要是数字即可
      valid = !isNaN(num)
    }
    if (!valid) {
      toast('这项填得不对,已恢复原值')
      settingsCache[key] = String(s[key])
      var inp = document.querySelector('#tab-screen .field-input[data-key="' + key + '"]')
      if (inp) inp.value = String(s[key])
      return
    }
    if (persistSettings()) {
      toast('已自动保存,费用已重算')
    }
  }

  // 把当前设置写入存储,返回是否有变化
  function persistSettings(template) {
    var s = {
      electricPrice: parseFloat(settingsCache.electricPrice),
      waterPrice: parseFloat(settingsCache.waterPrice),
      periodDay: parseInt(settingsCache.periodDay, 10),
      initElectric: parseFloat(settingsCache.initElectric),
      initWater: parseFloat(settingsCache.initWater),
      template: template || settingsCache.template
    }
    var old = Store.getSettings()
    var changed = JSON.stringify(s) !== JSON.stringify(old)
    Store.saveSettings(s)
    return changed
  }

  // 生成话术示例效果:有记录用最新一期,没有就用一条样例数据,让用户只看到成品
  function buildPreview(template) {
    var all = Store.computeAll()
    var item = all[all.length - 1]
    if (!item) {
      var d = new Date()
      item = {
        month: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'),
        electric: 1052, water: 63, prevElectric: 900, prevWater: 55,
        electricUsage: 152, electricCost: 182.4, waterUsage: 8, waterCost: 32, total: 214.4
      }
    }
    return Store.buildMessage(item, template)
  }

  // ---------- 话术模板编辑弹窗:内部占位符转成【中文标签】再给用户编辑 ----------
  var tplState = { text: '', cursor: 0 }

  function openTplEditor() {
    tplState.text = Store.tplToTokens(settingsCache.template)
    tplState.cursor = tplState.text.length

    var tokensHtml = Store.tokenLabels().map(function (t) {
      return '<span class="token-tag" data-label="' + esc(t) + '">' + esc(t) + '</span>'
    }).join('')

    var root = $('#modal-root')
    root.innerHTML =
      '<div class="mask" id="tpl-mask">' +
        '<div class="dialog">' +
          '<div class="dialog-title">修改发给房东的话</div>' +
          '<textarea class="tpl-area dialog-area" id="tpl-area"></textarea>' +
          '<div class="hint dialog-hint">【】里的内容每期会自动换成真实数据,其余文字想怎么改都行</div>' +
          '<div class="token-row">' + tokensHtml + '</div>' +
          '<div class="link-default" id="tpl-reset">恢复默认说法</div>' +
          '<div class="dialog-btns">' +
            '<button class="btn-plain dialog-btn" id="tpl-cancel">取消</button>' +
            '<button class="btn-primary dialog-btn" id="tpl-ok">确定</button>' +
          '</div>' +
        '</div>' +
      '</div>'

    var area = $('#tpl-area')
    area.value = tplState.text
    var trackCursor = function () { tplState.cursor = area.selectionStart }
    area.addEventListener('input', function () {
      tplState.text = area.value
      trackCursor()
    })
    area.addEventListener('click', trackCursor)
    area.addEventListener('keyup', trackCursor)

    // 点击标签:在光标处插入【xx】
    Array.prototype.forEach.call(root.querySelectorAll('.token-tag'), function (tag) {
      tag.addEventListener('click', function () {
        var text = tplState.text
        var pos = Math.min(tplState.cursor === undefined ? text.length : tplState.cursor, text.length)
        var insert = '【' + tag.getAttribute('data-label') + '】'
        tplState.text = text.slice(0, pos) + insert + text.slice(pos)
        tplState.cursor = pos + insert.length
        area.value = tplState.text
        area.focus()
        try { area.setSelectionRange(tplState.cursor, tplState.cursor) } catch (e) { /* 忽略 */ }
      })
    })

    // 弹窗内:一键填回默认模板(只改弹窗里的临时内容,还需点"确定")
    $('#tpl-reset').addEventListener('click', function () {
      tplState.text = Store.tplToTokens(Store.defaultTemplate())
      tplState.cursor = tplState.text.length
      area.value = tplState.text
    })
    $('#tpl-cancel').addEventListener('click', function () { root.innerHTML = '' })
    $('#tpl-mask').addEventListener('click', function (e) {
      if (e.target.id === 'tpl-mask') root.innerHTML = ''
    })
    $('#tpl-ok').addEventListener('click', function () {
      var text = tplState.text
      if (!text.trim()) { toast('话术不能为空'); return }
      var tpl = Store.tokensToTpl(text) // 【中文标签】转回内部占位符存起来
      settingsCache.template = tpl
      root.innerHTML = ''
      persistSettings(tpl)
      var preview = $('#tpl-preview')
      if (preview) preview.textContent = buildPreview(tpl)
      toast('已保存', 'success')
    })
  }

  // ---------- 备份:App 内走原生分享面板(iOS 壳提供),PWA/浏览器走 Web Share API,再退回复制文字 ----------
  function backupStamp() {
    var d = new Date()
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')
  }

  function exportData() {
    var text = Store.exportText()
    var filename = '水电费备份-' + backupStamp() + '.json'
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.shareBackup) {
      // iOS 壳:写入文件并弹出系统分享面板
      window.webkit.messageHandlers.shareBackup.postMessage({ text: text, filename: filename })
      return
    }
    // PWA/手机浏览器:用 Web Share API 直接分享备份文件(可存"文件"或发微信)
    if (navigator.share && navigator.canShare) {
      var file = new File([text], filename, { type: 'application/json' })
      if (navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: '水电费备份' }).catch(function () {})
        return
      }
    }
    // 兜底:复制备份文字
    copyText(text).then(function () {
      showModal({
        title: '已复制备份文字',
        content: '当前环境不支持生成文件,已改为复制文字。请粘贴到备忘录或微信"文件传输助手"发送给自己保存。',
        showCancel: false
      })
    })
  }

  // ---------- 恢复:从备份文件找回 ----------
  function bindImportFile() {
    $('#import-file').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0]
      e.target.value = ''
      if (!file) return
      var reader = new FileReader()
      reader.onload = function () {
        confirmRestore(String(reader.result))
      }
      reader.onerror = function () { toast('文件读取失败,请重试') }
      reader.readAsText(file)
    })
  }

  function confirmRestore(text) {
    var data = Store.parseImportText(text)
    if (!data) { toast('这个文件不是有效的水电费备份'); return }
    showModal({
      title: '确认恢复',
      content: '将从备份找回 ' + data.records.length + ' 期记录,并覆盖当前全部数据,确定吗?',
      confirmText: '覆盖恢复',
      danger: true
    }).then(function (ok) {
      if (ok) {
        Store.importData(data)
        toast('恢复成功', 'success')
        renderSettings()
      }
    })
  }

  // 粘贴文字恢复弹窗(备份的文字版兜底)
  function openPasteRestore() {
    var root = $('#modal-root')
    root.innerHTML =
      '<div class="mask" id="paste-mask">' +
        '<div class="dialog">' +
          '<div class="dialog-title">粘贴文字恢复</div>' +
          '<textarea class="tpl-area dialog-area" id="paste-area" placeholder="把当时复制的那段备份文字整段粘贴到这里"></textarea>' +
          '<div class="dialog-btns">' +
            '<button class="btn-plain dialog-btn" id="paste-cancel">取消</button>' +
            '<button class="btn-primary dialog-btn" id="paste-ok">恢复</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    $('#paste-cancel').addEventListener('click', function () { root.innerHTML = '' })
    $('#paste-mask').addEventListener('click', function (e) {
      if (e.target.id === 'paste-mask') root.innerHTML = ''
    })
    $('#paste-ok').addEventListener('click', function () {
      var text = $('#paste-area').value.trim()
      if (!text) { toast('请先粘贴备份文字'); return }
      var data = Store.parseImportText(text)
      if (!data) { toast('这段文字不是有效的备份,请检查是否完整复制'); return }
      showModal({
        title: '确认恢复',
        content: '将从备份找回 ' + data.records.length + ' 期记录,并覆盖当前全部数据,确定吗?',
        confirmText: '覆盖恢复',
        danger: true
      }).then(function (ok) {
        if (ok) {
          Store.importData(data)
          root.innerHTML = ''
          toast('恢复成功', 'success')
          renderSettings()
        }
      })
    })
  }

  // ---------- 启动 ----------
  function init() {
    Store.ensureInit()
    $('#nav-back').addEventListener('click', backToTab)
    bindImportFile()
    showTab('home')
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()
