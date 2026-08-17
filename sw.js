// 租房水电费 PWA — Service Worker
// 作用:把整个应用缓存到手机里,添加到主屏幕后无网也能打开。
// 更新方式:以后改动代码时,把 CACHE_NAME 的版本号加 1(如 v2、v3),推送后用户下次打开自动用上新版。
var CACHE_NAME = 'utility-pwa-v1'

var APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/seed.js',
  './js/store.js',
  './js/app.js',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icons/bolt.svg',
  './icons/bolt-w.svg',
  './icons/chart.svg',
  './icons/chart-w.svg',
  './icons/drop.svg',
  './icons/home.svg',
  './icons/home-w.svg',
  './icons/plus.svg',
  './icons/plus-w.svg',
  './icons/share.svg',
  './icons/sliders.svg',
  './icons/sliders-w.svg'
]

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL)
    }).then(function () {
      // 新版缓存就绪后立即接管,不等旧版退出
      return self.skipWaiting()
    })
  )
})

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key !== CACHE_NAME
      }).map(function (key) {
        return caches.delete(key)
      }))
    }).then(function () {
      return self.clients.claim()
    })
  )
})

self.addEventListener('fetch', function (event) {
  var request = event.request
  if (request.method !== 'GET') return

  // 页面跳转:联网优先(保证每月打开时能拿到最新版),断网时用缓存
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(function (response) {
        var copy = response.clone()
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(request, copy)
        })
        return response
      }).catch(function () {
        return caches.match(request).then(function (cached) {
          return cached || caches.match('./index.html')
        })
      })
    )
    return
  }

  // 静态资源(样式/脚本/图标):缓存优先,缓存没有再联网取
  if (new URL(request.url).origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then(function (cached) {
        if (cached) return cached
        return fetch(request).then(function (response) {
          var copy = response.clone()
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(request, copy)
          })
          return response
        })
      })
    )
  }
})
