import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './styles/index.css'

const app = createApp(App)
app.use(router)

// 开发态错误覆盖层：把运行时异常直接摊在页面上，省得去翻控制台（生产不生效）
if (import.meta.env.DEV) {
  const show = (label, detail) => {
    let box = document.getElementById('dev-error')
    if (!box) {
      box = document.createElement('pre')
      box.id = 'dev-error'
      box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;max-height:45vh;overflow:auto;z-index:99999;margin:0;padding:12px;border-radius:10px;background:#2b1216;color:#ffd9de;font:12px/1.5 Consolas,monospace;white-space:pre-wrap'
      document.body.appendChild(box)
    }
    box.textContent += `\n[${label}] ${detail}`
  }
  app.config.errorHandler = (err, instance, info) => {
    show(info, err?.stack || String(err))
    console.error(err)
  }
  window.addEventListener('error', event => show('window', event.error?.stack || event.message))
  window.addEventListener('unhandledrejection', event => show('promise', event.reason?.stack || String(event.reason)))
}

app.mount('#app')
