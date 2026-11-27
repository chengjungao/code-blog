<template>
  <div class="lab-page">
    <header class="lab-heading">
      <router-link to="/portfolio" class="back-link">← 返回作品集</router-link>
      <span class="page-kicker">INTERACTIVE PHYSICS LAB</span>
      <h1>高中力学实验室</h1>
      <p>选一个经典模型，调参数、看受力、读数据；也可以进自由搭建模式，把器材丢进场地看它们真实地落、撞、堆。</p>
    </header>

    <section class="scene-library">
      <div class="library-head">
        <div>
          <span class="page-kicker">SCENE LIBRARY</span>
          <h2>场景库</h2>
        </div>
        <p>13 个模型覆盖运动、相互作用、能量、曲线运动、振动与动量。</p>
      </div>
      <div class="scene-cards">
        <button
          v-for="item in SCENES"
          :key="item.id"
          class="scene-card"
          :class="{ active: item.id === sceneId }"
          @click="loadScene(item.id)"
        >
          <span class="scene-icon">{{ item.icon }}</span>
          <span class="scene-meta"><b>{{ item.title }}</b><small>{{ item.topic }}</small></span>
        </button>
      </div>
    </section>

    <section class="workbench">
      <div class="stage-card">
        <div ref="host" class="scene-host" :aria-label="scene.title + '三维模拟场景'"></div>

        <div class="stage-top">
          <span class="stage-badge"><i :class="{ live: playing && !finished }"></i>{{ statusText }}</span>
          <div class="view-tools">
            <button
              v-for="preset in viewPresets"
              :key="preset.key"
              :class="{ on: activePreset === preset.key }"
              @click="setPreset(preset.key)"
            >{{ preset.label }}</button>
            <button @click="focusAnchor" title="把视角对准当前研究对象">聚焦</button>
          </div>
        </div>

        <div v-if="isFree" class="palette">
          <span>器材库</span>
          <button v-for="kind in freeKinds" :key="kind.id" @click="addFree(kind.id)">{{ kind.label }}</button>
          <button class="ghost" @click="undoFree">撤销</button>
          <button class="ghost" @click="clearFree">清空</button>
        </div>

        <div class="playbar">
          <button class="primary" @click="togglePlay">{{ playLabel }}</button>
          <button @click="stepOnce">单步</button>
          <div class="speed">
            <button v-for="rate in [0.25, 0.5, 1, 2]" :key="rate" :class="{ on: speed === rate }" @click="speed = rate">{{ rate }}×</button>
          </div>
          <button @click="resetSim">重置</button>
          <label><input v-model="showForces" type="checkbox" /> 受力</label>
          <label><input v-model="showTrail" type="checkbox" /> 轨迹</label>
        </div>
      </div>

      <aside class="side">
        <section class="panel">
          <div class="panel-title"><span>{{ scene.title }}参数</span><span class="hint">实时推演</span></div>
          <label v-for="control in controls" :key="control.key" class="slider">
            <span>{{ control.label }} <b>{{ formatParamValue(control, params[control.key]) }}{{ control.unit }}</b></span>
            <input v-model.number="params[control.key]" type="range" :min="control.min" :max="control.max" :step="control.step" />
          </label>
        </section>

        <section class="panel">
          <div class="panel-title"><span>实时读数</span><span class="hint">t = {{ timeLabel }} s</span></div>
          <div v-if="readings.length" class="readouts">
            <div v-for="row in readings" :key="row.label">
              <small>{{ row.label }}</small>
              <strong>{{ row.value }}<em>{{ row.unit }}</em></strong>
            </div>
          </div>
          <p v-else class="empty">自由搭建模式无固定模型读数，可用下方数据表记录选取器材的运动。</p>
        </section>

        <section class="panel">
          <div class="panel-title">
            <span>实验数据</span>
            <span class="row-actions">
              <button :disabled="!readings.length" @click="record">记录</button>
              <button :disabled="!records.length" @click="exportCsv">导出</button>
              <button :disabled="!records.length" @click="clearRecords">清空</button>
            </span>
          </div>
          <p v-if="!records.length" class="empty">暂停后点「记录」，把当前时刻的读数存成一行数据，最多 20 行。</p>
          <div v-else class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th>t/s</th><th v-for="name in recordColumns" :key="name">{{ name }}</th></tr>
              </thead>
              <tbody>
                <tr v-for="(row, index) in records" :key="index">
                  <td>{{ row.t }}</td>
                  <td v-for="name in recordColumns" :key="name">{{ row.map[name] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </aside>
    </section>

    <section class="analysis">
      <div class="section-heading">
        <div><span class="page-kicker">FORCE & MOTION</span><h2>受力与模型说明</h2></div>
        <p>{{ scene.description }}</p>
      </div>
      <div class="analysis-grid">
        <div class="info-card">
          <h3>当前研究对象受力</h3>
          <div class="force-list">
            <span v-for="item in resolvedForces" :key="item.name">
              <i :style="{ background: item.color }"></i>
              <span>{{ item.name }}<small>{{ item.note }}</small></span>
            </span>
          </div>
          <p class="model-note">{{ result.assumption }}</p>
        </div>
        <div class="info-card">
          <h3>{{ result.equationTitle }}</h3>
          <p v-for="equation in result.equations" :key="equation" class="equation">{{ equation }}</p>
          <p class="equation highlight">{{ result.conclusion }}</p>
          <div class="result-grid">
            <div v-for="item in result.cards" :key="item.label">
              <small>{{ item.label }}</small>
              <strong>{{ item.value }} <em>{{ item.unit }}</em></strong>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import * as THREE from 'three'
import { SCENES, SCENE_BY_ID, DEFAULT_PARAMS } from '../lab/scenes/index.js'
import { createScene3D } from '../lab/render/scene3d.js'
import { createFreeWorld } from '../lab/physics/freeWorld.js'
import { CONTROLS, formatParamValue } from '../lab/controls.js'
import { setPageMeta } from '../utils/seo'

const STEP = 1 / 60

const host = ref(null)
const sceneId = ref('incline')
const playing = ref(true)
const finished = ref(false)
const speed = ref(1)
const showForces = ref(true)
const showTrail = ref(true)
const activePreset = ref('iso')
const readings = shallowRef([])
const timeLabel = ref('0.00')
const records = ref([])
const selectedLabel = ref('')

const params = reactive({ ...DEFAULT_PARAMS })

// three.js 对象不放进响应式系统，避免 Proxy 拖慢渲染循环
let s3d = null
let world = null
let handles = null
let currentState = null
let tau = 0
let frameId = 0
let lastTs = 0
let lastShown = 0
let trailAnchor = new THREE.Vector3(1e9, 0, 0)
let freeCount = 0

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const dragPoint = new THREE.Vector3()

const viewPresets = [
  { key: 'iso', label: '斜视' },
  { key: 'front', label: '正视' },
  { key: 'top', label: '俯视' },
  { key: 'side', label: '侧视' }
]

const freeKinds = [
  { id: 'block', label: '＋ 物块' },
  { id: 'ball', label: '＋ 小球' },
  { id: 'cart', label: '＋ 小车' },
  { id: 'spring', label: '＋ 弹簧' },
  { id: 'pulley', label: '＋ 滑轮' }
]

/** 每个场景「研究对象」在 handles 里的键，用于画受力箭头、轨迹与聚焦 */
const ANCHOR_KEY = {
  cart: 'cart', incline: 'block', energy: 'ball', fall: 'ball', projectile: 'ball',
  spring: 'block', pendulum: 'ball', pulley: 'left', collision: 'first',
  circular: 'ball', conveyor: 'cart', board: 'block'
}

/** 自由搭建没有固定公式，给一份说明型结论，避免右侧与下方出现空白 */
const FREE_RESULT = {
  summary: '自由搭建：器材受真实重力，会落地、堆叠、碰撞。',
  motion: '拖动器材摆位，松手后恢复动力学；选中器材后可用「水平外力」推动它。',
  equationTitle: '自由搭建',
  equations: ['拖动 = 运动学跟随（不受力）', '松手 = 恢复动力学（受重力与碰撞）', '选中 + 外力 = 牛顿第二定律'],
  conclusion: '物块 2 kg · 小球 1 kg · 小车 4 kg',
  cards: [],
  forces: [],
  assumption: '使用 cannon-es 刚体引擎：重力 9.8 m/s²、接触摩擦与弹性碰撞；弹簧、滑轮在自由模式中是静态摆件。'
}

const scene = computed(() => SCENE_BY_ID[sceneId.value])
const isFree = computed(() => sceneId.value === 'free')
const controls = computed(() => scene.value.params.map(key => CONTROLS[key]))

const result = computed(() => {
  const current = scene.value
  if (!current.model) return FREE_RESULT
  return current.model.compute(params)
})

/** 受力可能是静态数组，也可能是 (params, state) => 数组（弹簧弹力方向随位移变） */
const resolvedForces = computed(() => {
  if (isFree.value) {
    const theta = (params.direction * Math.PI) / 180
    return [
      { name: '外力 F', color: '#df8d57', note: '沿施力方向，作用在选中器材上', dir: [Math.sin(theta), 0, Math.cos(theta)], length: Math.min(1.2, 0.3 + params.force / 30) },
      { name: '重力 mg', color: '#df654f', note: '竖直向下', dir: [0, -1, 0], length: 0.8 }
    ]
  }
  const raw = result.value.forces
  const list = typeof raw === 'function' ? raw(params, currentState) : raw || []
  return list
})

const statusText = computed(() => {
  if (isFree.value) return playing.value ? '物理运行中' : '已暂停'
  if (finished.value) return '已到达终点'
  return playing.value ? '模拟运行中' : '实验已暂停'
})

const playLabel = computed(() => {
  if (finished.value) return '↻ 重播'
  return playing.value ? 'Ⅱ 暂停' : '▶ 播放'
})

const recordColumns = computed(() => {
  const row = records.value[0]
  return row ? Object.keys(row.map) : []
})

/* ------------------------------------------------------------------ 场景装载 */

function loadScene(id) {
  const next = SCENE_BY_ID[id]
  if (!next || !s3d) return
  sceneId.value = id
  s3d.beginScene()
  world?.clear()
  world = null
  handles = null
  freeCount = 0
  selectedLabel.value = ''

  if (id === 'free') world = createFreeWorld()
  handles = next.mount(s3d.kit, params)
  next.refresh?.(handles, params)

  resetClock()
  s3d.applyPreset('iso')
  activePreset.value = 'iso'
  if (next.model) applyState(0)
  else readings.value = []
}

function resetClock() {
  tau = 0
  finished.value = false
  lastShown = -1
  s3d.clearTrail()
  trailAnchor.set(1e9, 0, 0)
  timeLabel.value = '0.00'
}

function applyState(time) {
  const current = scene.value
  if (!current.model || !handles) return
  currentState = current.model.state(params, time)
  current.update(handles, params, time, currentState)
  readings.value = current.model.readouts(params, currentState)
}

/* ------------------------------------------------------------------ 播放控制 */

function togglePlay() {
  if (finished.value) {
    resetClock()
    playing.value = true
    applyState(0)
    return
  }
  playing.value = !playing.value
}

function stepOnce() {
  if (isFree.value || !scene.value.model) return
  playing.value = false
  const duration = scene.value.model.duration(params)
  tau = Math.min(duration, tau + STEP)
  finished.value = tau >= duration
  applyState(tau)
  timeLabel.value = tau.toFixed(2)
}

function resetSim() {
  resetClock()
  if (isFree.value) {
    world?.reset()
    playing.value = true
    return
  }
  applyState(0)
  playing.value = true
}

function setPreset(key) {
  activePreset.value = key
  s3d?.applyPreset(key)
}

function anchorObject() {
  if (isFree.value) return world?.selected?.mesh || null
  const key = ANCHOR_KEY[sceneId.value]
  return key ? handles?.[key] || null : null
}

function focusAnchor() {
  const anchor = anchorObject()
  if (anchor) s3d?.focusOn(anchor.position.clone())
}

/* ------------------------------------------------------------ 自由搭建操作 */

function addFree(kind) {
  if (!isFree.value || !world) return
  const slot = freeCount++
  const x = ((slot % 4) - 1.5) * 1.7
  const z = (Math.floor(slot / 4) % 3 - 1) * 1.6
  let mesh
  if (kind === 'block') mesh = s3d.kit.block('#0f766e', '自由物块')
  else if (kind === 'ball') mesh = s3d.kit.ball('#df8d57', '自由小球')
  else if (kind === 'cart') mesh = s3d.kit.cart('#317b96', '自由小车')
  else if (kind === 'pulley') mesh = s3d.kit.torus(0.45, 0.07, '#d0954b', '自由滑轮')
  else if (kind === 'spring') mesh = s3d.kit.line([new THREE.Vector3(-0.7, 0, 0), new THREE.Vector3(0.7, 0, 0)], '#df8d57')
  if (!mesh) return
  const handle = world.add(mesh, kind, { x, y: kind === 'pulley' ? 1.6 : kind === 'ball' ? 1.2 : 1.1, z })
  world.select(handle)
  selectedLabel.value = mesh.userData.label || '器材'
  if (!playing.value) playing.value = true
}

function undoFree() {
  world?.removeLast()
}

function clearFree() {
  world?.clear()
  freeCount = 0
  selectedLabel.value = ''
}

/* ------------------------------------------------------------------ 数据记录 */

function record() {
  if (!readings.value.length) return
  const map = {}
  for (const row of readings.value) map[row.label] = `${row.value}${row.unit}`
  records.value.push({ t: timeLabel.value, map })
  if (records.value.length > 20) records.value.shift()
}

function clearRecords() {
  records.value = []
}

function exportCsv() {
  if (!records.value.length) return
  const columns = recordColumns.value
  const lines = [['t/s', ...columns].join(',')]
  for (const row of records.value) {
    lines.push([row.t, ...columns.map(name => `"${row.map[name] ?? ''}"`)].join(','))
  }
  const blob = new Blob([`\ufeff${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `力学实验-${scene.value.title}.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}

/* ------------------------------------------------------------------ 渲染循环 */

function advance(dt) {
  const current = scene.value

  if (isFree.value) {
    if (!world) return
    if (playing.value) {
      world.step(Math.min(dt, 0.05) * speed.value)
      world.sync()
      const selected = world.selected
      if (selected && params.force > 0 && selected.body.mass > 0) {
        world.applyForce(params.direction, params.force)
      }
    }
    return
  }

  if (!current.model) return
  const duration = current.model.duration(params)
  if (playing.value && !finished.value) {
    tau += dt * speed.value
    if (tau >= duration) {
      tau = duration
      finished.value = true
      playing.value = false
    }
    applyState(tau)
  }

  if (tau - lastShown > 0.06 || lastShown < 0) {
    lastShown = tau
    timeLabel.value = tau.toFixed(2)
  }
}

function renderFrame() {
  if (!s3d) return
  const current = scene.value
  const anchor = anchorObject()

  if (showForces.value) s3d.drawForces(resolvedForces.value, anchor?.position)
  else s3d.clearForces()

  // 轨迹只对解析场景有意义；自由搭建有真实物理，轨迹会糊成一团
  if (showTrail.value && !isFree.value && anchor) {
    if (trailAnchor.distanceTo(anchor.position) > 0.05) {
      s3d.pushTrail(anchor.position)
      trailAnchor.copy(anchor.position)
    }
  }

  s3d.tickCamera()
  s3d.render()
}

function tick(timestamp) {
  frameId = requestAnimationFrame(tick)
  const dt = Math.min(0.05, (timestamp - lastTs) / 1000 || 0)
  lastTs = timestamp
  advance(dt)
  renderFrame()
}

/* ------------------------------------------------------------------ 拖拽交互 */

function toPointer(event) {
  const rect = s3d.renderer.domElement.getBoundingClientRect()
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(pointer, s3d.camera)
}

function onPointerDown(event) {
  if (!isFree.value || !world) return
  toPointer(event)
  const meshes = world.handles.map(item => item.mesh).filter(Boolean)
  const hits = raycaster.intersectObjects(meshes, true)
  if (!hits.length) return
  const handle = world.findByObject(hits[0].object)
  if (!handle) return
  world.beginDrag(handle)
  selectedLabel.value = handle.mesh.userData.label || '器材'
  dragPlane.constant = -handle.body.position.y
  s3d.controls.enabled = false
  s3d.renderer.domElement.setPointerCapture(event.pointerId)
}

function onPointerMove(event) {
  if (!world?.dragging) return
  toPointer(event)
  if (raycaster.ray.intersectPlane(dragPlane, dragPoint)) world.dragTo(dragPoint)
}

function onPointerUp() {
  if (!world) return
  world.endDrag()
  if (s3d) s3d.controls.enabled = true
}

/* ------------------------------------------------------------------ 生命周期 */

const onResize = () => s3d?.resize()

onMounted(() => {
  setPageMeta({
    title: '高中力学实验室',
    description: '交互式高中物理力学场景库：受力分析、公式推导与实时运动模拟，自由搭建支持真实刚体碰撞。',
    url: `${window.location.origin}/mechanics`
  })
  s3d = createScene3D(host.value)
  loadScene(sceneId.value)
  const canvas = s3d.renderer.domElement
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  window.addEventListener('resize', onResize)
  frameId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frameId)
  window.removeEventListener('resize', onResize)
  const canvas = s3d?.renderer.domElement
  if (canvas) {
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointercancel', onPointerUp)
  }
  world?.clear()
  world = null
  s3d?.dispose()
  s3d = null
})

// 参数一变就回到初态重新推演：调角度/质量时看到的是「从初始条件出发」的过程
watch(
  params,
  () => {
    const current = scene.value
    if (!current.model || !handles) return
    current.refresh?.(handles, params)
    resetClock()
    applyState(0)
  },
  { deep: true }
)
</script>

<style scoped>
.lab-page { max-width: 1240px; margin: 0 auto; padding-bottom: 72px; }
.lab-heading { padding: 8px 0 26px; }
.back-link { display: inline-block; margin-bottom: 18px; color: var(--color-subtle); font-size: 14px; font-weight: 700; }
.lab-heading h1 { margin-top: 7px; font-size: clamp(32px, 4vw, 44px); line-height: 1.2; letter-spacing: -1px; }
.lab-heading > p { max-width: 720px; margin-top: 10px; color: var(--color-subtle); }

.scene-library { padding: 20px; border: 1px solid var(--color-border); border-radius: 12px; background: #fff; }
.library-head, .section-heading { display: flex; align-items: end; justify-content: space-between; gap: 22px; }
.library-head h2, .section-heading h2 { margin-top: 4px; font-size: 24px; }
.library-head p, .section-heading > p { max-width: 560px; color: var(--color-subtle); font-size: 13px; }
.scene-cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; margin-top: 16px; }
.scene-card { display: flex; align-items: center; gap: 9px; min-height: 56px; padding: 9px; border: 1px solid #e2e9e5; border-radius: 8px; background: #fff; color: #31413b; text-align: left; cursor: pointer; transition: border-color .18s, background .18s; }
.scene-card:hover { border-color: #9ec9c1; background: #f6fbf9; }
.scene-card.active { border-color: var(--color-accent); background: #edf8f5; box-shadow: 0 0 0 1px var(--color-accent) inset; }
.scene-meta b, .scene-meta small { display: block; }
.scene-meta b { font-size: 13px; }
.scene-meta small { margin-top: 2px; color: #7b8b85; font-size: 10px; }
.scene-icon { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 7px; background: #eaf2ef; color: #236c60; font-size: 16px; flex: none; }

.workbench { display: grid; grid-template-columns: minmax(0, 1.5fr) 372px; gap: 18px; margin-top: 18px; align-items: start; }
.stage-card { position: relative; border: 1px solid var(--color-border); border-radius: 12px; background: #fff; overflow: hidden; }
.scene-host { height: 520px; }
.scene-host :deep(canvas) { display: block; width: 100%; height: 100%; outline: none; touch-action: none; }

.stage-top { position: absolute; top: 13px; left: 13px; right: 13px; display: flex; align-items: start; justify-content: space-between; gap: 10px; pointer-events: none; }
.stage-badge { display: inline-flex; align-items: center; padding: 7px 11px; border-radius: 99px; background: #fffffff2; color: #53645e; font-size: 12px; font-weight: 750; box-shadow: 0 4px 14px #16231f12; }
.stage-badge i { width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: #b3c2bc; }
.stage-badge i.live { background: #2f9e7f; box-shadow: 0 0 0 3px #2f9e7f26; }
.view-tools { display: flex; gap: 4px; pointer-events: auto; }
.view-tools button { height: 30px; padding: 0 9px; border: 1px solid #dbe6e0; border-radius: 7px; background: #fffffff2; color: #4a5d57; font-size: 11px; font-weight: 750; cursor: pointer; }
.view-tools button:hover { border-color: #9ec9c1; }
.view-tools button.on { border-color: var(--color-accent); color: var(--color-accent); background: #edf8f5; }

.palette { position: absolute; top: 56px; right: 13px; display: flex; flex-wrap: wrap; align-items: center; gap: 5px; max-width: 330px; padding: 8px; border: 1px solid #dbe6e0; border-radius: 9px; background: #ffffffF2; box-shadow: 0 6px 18px #16231f14; }
.palette span { margin-right: 2px; color: #65766f; font-size: 11px; font-weight: 800; }
.palette button { height: 28px; padding: 0 8px; border: 1px solid #d5e1da; border-radius: 6px; background: #fff; color: #2d433c; font-size: 11px; font-weight: 750; cursor: pointer; }
.palette button:hover { border-color: var(--color-accent); color: var(--color-accent); }
.palette button.ghost { color: #7b8b85; }

.playbar { position: absolute; bottom: 12px; left: 12px; right: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px; border: 1px solid #e2e9e5; border-radius: 9px; background: #ffffffF2; box-shadow: 0 6px 18px #16231f10; }
.playbar button { height: 30px; padding: 0 10px; border: 1px solid #d5e1da; border-radius: 6px; background: #fff; color: #2d433c; font-size: 11px; font-weight: 750; cursor: pointer; }
.playbar button:hover { border-color: #9ec9c1; }
.playbar button.primary { border-color: var(--color-accent); background: var(--color-accent); color: #fff; }
.playbar .speed { display: flex; gap: 2px; padding: 2px; border: 1px solid #e2e9e5; border-radius: 7px; background: #f6faf8; }
.playbar .speed button { height: 24px; padding: 0 7px; border: none; background: transparent; color: #6c7d77; }
.playbar .speed button.on { background: #fff; color: var(--color-accent); box-shadow: 0 1px 4px #16231f14; }
.playbar label { display: flex; align-items: center; gap: 5px; margin-left: 2px; color: #4a5d57; font-size: 11px; font-weight: 700; cursor: pointer; }

.side { display: grid; gap: 14px; }
.panel { padding: 14px; border: 1px solid var(--color-border); border-radius: 12px; background: #fff; }
.panel-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; font-size: 13px; font-weight: 800; color: var(--color-ink-soft); }
.hint { color: var(--color-muted); font-size: 11px; font-weight: 700; }
.row-actions { display: flex; gap: 4px; }
.row-actions button { height: 24px; padding: 0 8px; border: 1px solid #dbe6e0; border-radius: 5px; background: #fff; color: #4a5d57; font-size: 11px; font-weight: 700; cursor: pointer; }
.row-actions button:disabled { opacity: .45; cursor: not-allowed; }

.slider { display: block; margin-bottom: 13px; }
.slider:last-child { margin-bottom: 0; }
.slider > span { display: flex; align-items: center; justify-content: space-between; color: var(--color-subtle); font-size: 12px; }
.slider b { color: var(--color-accent); font-size: 13px; }
.slider input[type='range'] { width: 100%; margin-top: 6px; accent-color: var(--color-accent); }

.readouts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.readouts div { padding: 9px 10px; border-radius: 8px; background: #f4f8f6; }
.readouts small { display: block; color: #7b8b85; font-size: 10px; }
.readouts strong { display: block; margin-top: 2px; color: #176c60; font-size: 16px; font-variant-numeric: tabular-nums; }
.readouts em { margin-left: 3px; color: #6c7d77; font-size: 10px; font-style: normal; font-weight: 600; }

.empty { color: #8a9791; font-size: 11.5px; line-height: 1.6; }
.table-scroll { max-height: 168px; overflow: auto; }
.data-table { width: 100%; border-collapse: collapse; font-size: 11px; font-variant-numeric: tabular-nums; }
.data-table th, .data-table td { padding: 5px 6px; border-bottom: 1px solid #eef2f0; text-align: right; white-space: nowrap; }
.data-table th { position: sticky; top: 0; background: #fff; color: #6c7d77; font-weight: 700; text-align: right; }
.data-table td:first-child, .data-table th:first-child { text-align: left; color: #4a5d57; }

.analysis { margin-top: 22px; }
.section-heading { align-items: end; }
.analysis-grid { display: grid; grid-template-columns: 1fr 1.15fr; gap: 16px; margin-top: 14px; }
.info-card { padding: 16px; border: 1px solid var(--color-border); border-radius: 12px; background: #fff; }
.info-card h3 { font-size: 14px; color: var(--color-ink-soft); }
.force-list { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; margin-top: 12px; }
.force-list > span { display: flex; align-items: start; gap: 7px; color: #365049; font-size: 12px; }
.force-list i { width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; flex: none; }
.force-list small { display: block; color: #88948f; font-size: 10px; }
.model-note { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #e2e9e5; color: #7b8b85; font-size: 11px; line-height: 1.6; }

.equation { margin-top: 7px; padding: 7px 10px; border-radius: 7px; background: #f4f8f6; color: #2d433c; font-size: 13px; font-family: 'SFMono-Regular', Consolas, monospace; }
.equation.highlight { background: #eaf6f2; color: #0f6b60; font-weight: 700; }
.result-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
.result-grid div { padding: 8px 10px; border: 1px solid #eef2f0; border-radius: 8px; }
.result-grid small { display: block; color: #7b8b85; font-size: 10px; }
.result-grid strong { display: block; margin-top: 2px; color: #176c60; font-size: 15px; font-variant-numeric: tabular-nums; }
.result-grid em { margin-left: 3px; color: #6c7d77; font-size: 10px; font-style: normal; font-weight: 600; }

@media (max-width: 1080px) {
  .workbench { grid-template-columns: 1fr; }
  .scene-cards { grid-template-columns: repeat(3, 1fr); }
  .analysis-grid { grid-template-columns: 1fr; }
}
@media (max-width: 720px) {
  .scene-cards { grid-template-columns: repeat(2, 1fr); }
  .scene-host { height: 380px; }
  .palette { position: static; margin: 0 12px 8px; max-width: none; }
  .library-head, .section-heading { flex-direction: column; align-items: start; gap: 8px; }
  .force-list { grid-template-columns: 1fr; }
}
</style>
