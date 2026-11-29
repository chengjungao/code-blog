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
        <p>{{ SCENES.length }} 个模型覆盖运动、相互作用、能量、曲线运动、振动与动量。</p>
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

        <div v-if="isFree" class="free-tools">
          <div class="free-row">
            <button
              class="tool hold"
              :class="{ on: holdMode }"
              :title="holdMode ? '重力已关，器材悬在原地。点这里恢复重力，开始按真实受力运动' : '回到摆放模式：关掉重力，器材停在原处不再掉落'"
              @click="toggleHold"
            >{{ holdMode ? '⚖ 受力 0 → 放手' : '⚖ 受力开 → 冻结' }}</button>
            <button class="tool" :class="{ on: drawerOpen }" @click="drawerOpen = !drawerOpen">＋ 器材</button>
            <button class="tool" :class="{ on: linkMode }" @click="toggleLinkMode">{{ linkMode ? '✓ 结束连接' : '连接器材' }}</button>
            <button class="tool" @click="undoFree">撤销</button>
            <button class="tool" @click="clearFree">清空</button>
            <button class="tool" @click="saveRig">保存方案</button>
            <button class="tool" :disabled="!rigMeta" @click="loadRig">读取{{ rigMeta ? `（${rigMeta.count} 件）` : '' }}</button>
          </div>

          <p v-if="holdMode" class="hold-note">
            摆放模式：受力已置 0，器材悬在原地不会掉、不会滑。先摆位、贴合、固连，摆稳了点「开始受力」。
          </p>

          <div v-if="drawerOpen" class="drawer">
            <div v-for="group in PART_GROUPS" :key="group.key" class="drawer-group">
              <div class="drawer-head"><b>{{ group.label }}</b><small>{{ group.hint }}</small></div>
              <div class="drawer-items">
                <button v-for="id in group.items" :key="id" @click="addPart(id)">{{ PARTS[id].label }}</button>
              </div>
            </div>
            <p class="drawer-note">点器材放进场地；拖到别的器材上会贴上去。「连接器材」里选贴合/固连/绳杆弹簧。</p>
          </div>

          <div v-if="linkMode" class="link-bar">
            <div class="link-picks">
              <button
                v-for="tool in LINK_TOOLS"
                :key="tool.id"
                :class="{ on: linkTool === tool.id }"
                @click="pickTool(tool.id)"
              >{{ tool.label }}</button>
            </div>
            <p v-if="linkTip" class="link-tip">{{ linkTip }}</p>
          </div>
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
          <div class="panel-title">
            <span>{{ isFree ? '搭建参数' : scene.title + '参数' }}</span>
            <span class="hint">{{ isFree ? '选中器材后可调' : '实时推演' }}</span>
          </div>

          <template v-if="isFree">
            <p v-if="!selectedHandle" class="empty">点器材改质量；拖动摆位置——拖到斜面、桌面、小车上会直接贴上去。想让两件一起动，用「固连」。</p>
            <template v-else>
              <div class="selected-head">
                <b>{{ selectedHandle.label }}</b>
                <button @click="deleteSelected">删除</button>
              </div>
              <label v-for="item in selectedEditable" :key="item.key" class="slider">
                <span>{{ item.label }} <b>{{ selectedValue(item) }}{{ item.unit }}</b></span>
                <input
                  type="range"
                  :min="item.min"
                  :max="item.max"
                  :step="item.step"
                  :value="selectedValue(item)"
                  @input="onSelectedParam(item, $event)"
                />
              </label>
              <p v-if="!selectedEditable.length" class="empty">这件器材没有可调参数。</p>
              <p v-else-if="selectedHandle?.partId === 'conveyor'" class="fric-note">
                带子左低右高：带速为正 = 往坡上送，为负 = 往坡下送。倾角一改，带上的物块会自动重新贴面。
              </p>

              <div v-if="canLaunch" class="launch-box">
                <div class="launch-head">
                  <b>初速度</b>
                  <button class="mini" @click="fireSelected">{{ holdMode ? '装填' : '发射' }}</button>
                </div>
                <label class="slider">
                  <span>v₀ <b>{{ launchSpeed }} m/s</b></span>
                  <input v-model.number="launchSpeed" type="range" min="0" max="10" step="0.5" />
                </label>
                <label class="slider">
                  <span>仰角 <b>{{ launchAngle }}°</b></span>
                  <input v-model.number="launchAngle" type="range" min="-180" max="180" step="5" />
                </label>
                <p class="fric-note">
                  沿 +x 方向抛出，0° 为水平、180° 为 −x、90° 竖直向上。<b>重置</b>会用同一个初速度再抛一次。
                  <template v-if="holdMode">摆放模式下先「装填」，点「开始受力」才真正射出。</template>
                </p>
              </div>
            </template>
            <label class="slider">
              <span>水平外力 F <b>{{ params.force }} N</b></span>
              <input v-model.number="params.force" type="range" min="0" max="120" step="2" :disabled="holdMode" />
            </label>
            <p v-if="holdMode" class="fric-note">摆放模式下物理暂停，外力不生效；点「开始受力」后再调。</p>
            <p v-else-if="selectedHandle && staticLimit > 0" class="fric-note">
              静摩擦上限 μmg ≈ {{ staticLimit }} N{{ params.force <= staticLimit ? '，当前 F 推不动它' : '' }}
            </p>
            <label class="slider">
              <span>施力方向 <b>{{ params.direction }}°</b></span>
              <input v-model.number="params.direction" type="range" min="0" max="360" step="5" />
            </label>
            <label class="slider">
              <span>摩擦系数 μ <b>{{ muValue.toFixed(2) }}</b></span>
              <input :value="muValue" type="range" min="0" max="0.9" step="0.05" @input="onFriction" />
            </label>
            <p class="fric-note">
              地面与器材之间同一档 μ：斜面下滑临界角 arctan μ ≈ {{ criticalAngle }}°，μ = 0 即光滑水平面。平地推物块要 F > μmg。
            </p>
          </template>

          <template v-else>
            <label v-for="control in controls" :key="control.key" class="slider">
              <span>{{ control.label }} <b>{{ formatParamValue(control, params[control.key]) }}{{ control.unit }}</b></span>
              <input v-model.number="params[control.key]" type="range" :min="control.min" :max="control.max" :step="control.step" />
            </label>
          </template>
        </section>

        <section v-if="isFree" class="panel">
          <div class="panel-title"><span>连接关系</span><span class="hint">{{ linkRows.length }} 处</span></div>
          <p v-if="!linkRows.length" class="empty">还没有连接。点「连接器材」选一种方式，再依次点两个器材。</p>
          <ul v-else class="link-list">
            <li v-for="row in linkRows" :key="row.id">
              <i :style="{ background: row.color }"></i>
              <span>{{ row.text }}</span>
              <button @click="removeLinkById(row.id)">断开</button>
            </li>
          </ul>
          <div class="demo-strip">
            <span>示范组合</span>
            <template v-for="group in DEMO_GROUPS" :key="group.key">
              <em class="demo-group">{{ group.label }}</em>
              <button v-for="demo in group.items" :key="demo.id" :title="demo.hint" @click="loadDemo(demo.id)">{{ demo.label }}</button>
            </template>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>实时读数</span><span class="hint">t = {{ timeLabel }} s</span></div>
          <div v-if="readings.length" class="readouts">
            <div v-for="row in readings" :key="row.label">
              <small>{{ row.label }}</small>
              <strong>{{ row.value }}<em>{{ row.unit }}</em></strong>
            </div>
          </div>
          <p v-else class="empty">{{ isFree ? '选一个器材，这里显示它的速度、加速度与动能。' : '当前场景没有读数。' }}</p>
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
          <p v-if="!shownForces.length" class="empty">
            {{ isFree && holdMode ? '摆放模式：受力已置 0。点「开始受力」后，这里会列出引擎实测的每一个力。' : '选一件器材，这里会列出它此刻受到的每一个力（引擎实测值）。' }}
          </p>
          <div class="force-list">
            <span v-for="item in shownForces" :key="item.name">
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
import { createFreeWorld } from '../lab/free/world.js'
import { PARTS, PART_GROUPS, LINK_TOOLS, LINK_BY_ID } from '../lab/free/parts.js'
import { DEMO_GROUPS, DEMO_BY_ID } from '../lab/free/presets.js'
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
/** 摆放模式：重力关着，器材悬在原地不会掉，先摆稳再「开始受力」 */
const holdMode = ref(false)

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
let freeClock = 0
let lastFreeReadout = 0

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const dragPoint = new THREE.Vector3()
const guideFrom = new THREE.Vector3()
const guideTo = new THREE.Vector3()
const camDir = new THREE.Vector3()

const viewPresets = [
  { key: 'iso', label: '斜视' },
  { key: 'front', label: '正视' },
  { key: 'top', label: '俯视' },
  { key: 'side', label: '侧视' }
]

/* ---------------------------------------------------------- 自由搭建的状态 */

const drawerOpen = ref(false)
const linkMode = ref(false)
const linkTool = ref(null)
const linkPending = shallowRef(null)
const linkTip = ref('')
const selectedHandle = shallowRef(null)
/** 连接列表的快照：world.links 是普通数组，靠这里同步给模板 */
const linkRows = ref([])
/** 选中器材的真实受力（每 120 ms 与读数一起刷新） */
const forceRows = ref([])
/** 给器材的初速度：speed 沿 +x，angle 为仰角 */
const launchSpeed = ref(3)
const launchAngle = ref(0)
const muValue = ref(0.4)

const linkToolMeta = computed(() => (linkTool.value ? LINK_BY_ID[linkTool.value] : null))

const selectedEditable = computed(() => selectedHandle.value?.part?.editable || [])

/** 只有会动的器材能发射：静置装置固然不行，固连件的质量也已经并进主机了 */
const canLaunch = computed(() => {
  const handle = selectedHandle.value
  return !!handle && !handle.part?.static && handle.body.mass > 0
})

/** 静摩擦上限 μmg：外力低于它，物体根本推不动 */
const staticLimit = computed(() => {
  const handle = selectedHandle.value
  const mu = muValue.value // 读一下 μ，滑块一动这个上限就跟着重算
  if (!world || !handle || !mu) return 0
  return Math.round((world.staticFrictionOf?.(handle) ?? 0) * 10) / 10
})

/** 每个场景「研究对象」在 handles 里的键，用于画受力箭头、轨迹与聚焦 */
const ANCHOR_KEY = {
  cart: 'cart', incline: 'block', energy: 'ball', fall: 'ball', projectile: 'ball',
  spring: 'block', pendulum: 'ball', pulley: 'left', collision: 'first',
  circular: 'ball', conveyor: 'cart', board: 'block',
  forces: 'origin', friction: 'block', elevator: 'block', loop: 'ball'
}

/** 自由搭建没有固定公式，给一份说明型结论，避免右侧与下方出现空白 */
const FREE_RESULT = {
  summary: '自由搭建：先摆器材（受力 0，怎么摆都不掉），点「开始受力」后受真实重力，会落地、堆叠、碰撞；器材之间可以贴合、固连，也可以用绳、杆、弹簧、铰链连起来。',
  motion: '摆放模式下器材悬在原地：拖动摆位、拖到别的器材上会贴到那一面、固连、连绳都不会被重力打扰。点「开始受力」放手；选中器材可以施加水平外力、设定初速度，并直接看它的受力图。',
  equationTitle: '搭建与连接',
  equations: [
    '摆放模式：重力置 0，器材静止不动；点「开始受力」恢复 g = 9.8 m/s²',
    '受力：重力、支持力、摩擦力、绳张力都是引擎当步的实测值，可逐项对 N = mg、f = μN 核',
    '贴合：底面贴到另一件器材的表面上，斜面会让物块跟着倾斜',
    '斜面：tanθ > μ 时下滑（临界角 arctan μ，随左侧滑块实时变化），小球则一直滚下',
    '传送带：带长、倾角、带速都可调（带速为负 = 反向/向下送）；带子倾斜时带速沿带面走',
    '传送带上的物块：带纹相对滑动时 f = μN 会把它加速到与带共速，共速后摩擦力消失（μ < tanθ 时永远追不上，一直滑）',
    '初速度：选中器材设 v₀ 与仰角，重置后用同一初速度再抛一次',
    '固连：贴合后质量合并成一个整体，加速度按整体算',
    '外力：F 要超过静摩擦上限 μmg 才推得动',
    '绳：只能拉不能推，两端距离 ≤ 绳长',
    '杆：可拉可压，两端距离 = 杆长',
    '弹簧：F = kx，可伸长可压缩',
    '绕滑轮绳：一端上升多少，另一端就下降多少'
  ],
  conclusion: '物块 2 kg · 小球 1 kg · 小车 4 kg · 砝码 0.5 kg',
  cards: [],
  forces: [],
  assumption: '刚体引擎 cannon-es：重力 9.8 m/s²。连接按锚点求解（绳/杆/弹簧作用在连接点上），器材按质点处理，与高中受力分析的画法一致。'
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
  // 自由搭建不用公式推，受力全部来自引擎实测（见 forceRows）
  if (isFree.value) return []
  const raw = result.value.forces
  const list = typeof raw === 'function' ? raw(params, currentState) : raw || []
  return list
})

/** 下方「受力」卡片：解析场景用公式给的图，自由搭建用引擎实测的真值 */
const shownForces = computed(() => (isFree.value ? forceRows.value : resolvedForces.value))

/** 斜面下滑的临界角 arctan μ：26° 配 μ=0.4 正好能演「差一点就滑」 */
const criticalAngle = computed(() => Math.round((Math.atan(muValue.value) * 180) / Math.PI))

const statusText = computed(() => {
  if (isFree.value) {
    if (holdMode.value) return '摆放模式 · 受力 0'
    return playing.value ? '物理运行中' : '已暂停'
  }
  if (finished.value) return '已到达终点'
  return playing.value ? '模拟运行中' : '实验已暂停'
})

const playLabel = computed(() => {
  // 自由搭建在摆放模式下，播放键就是「放手」
  if (isFree.value && holdMode.value) return '▶ 开始受力'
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
  selectedHandle.value = null
  drawerOpen.value = false
  linkMode.value = false
  linkTool.value = null
  linkPending.value = null
  linkTip.value = ''
  linkRows.value = []
  holdMode.value = false

  if (id === 'free') {
    world = createFreeWorld({ kit: s3d.kit, root: s3d.kit.root })
    // 换场景不丢用户调好的摩擦系数
    world.setFriction(muValue.value)
    // 一进场地先别掉：关重力摆位，摆稳了点「开始受力」
    world.setGravity(false)
    holdMode.value = true
    playing.value = false
  }
  handles = next.mount(s3d.kit, params)
  next.refresh?.(handles, params)

  resetClock()
  // 平面矢量类场景（力的合成、竖直圆周）正视才看得清，其余用斜视
  const view = next.defaultView || 'iso'
  s3d.applyPreset(view)
  activePreset.value = view
  if (next.model) applyState(0)
  else readings.value = []
}

function resetClock() {
  tau = 0
  freeClock = 0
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
  // 自由搭建的摆放模式下，播放键就是「放手」：开重力，一切按真实受力来
  if (isFree.value && holdMode.value) {
    startGravity()
    return
  }
  if (finished.value) {
    resetClock()
    playing.value = true
    applyState(0)
    return
  }
  playing.value = !playing.value
}

/** 放手：重力恢复，器材开始按真实受力运动 */
function startGravity() {
  if (!world) return
  holdMode.value = false
  world.setGravity(true)
  playing.value = true
  if (linkTip.value.includes('受力 0')) linkTip.value = ''
}

/** 冻结：回到摆放模式，器材悬在原地不再动，可以继续摆 */
function holdStill() {
  if (!world) return
  holdMode.value = true
  world.setGravity(false)
  playing.value = false
}

function toggleHold() {
  if (!isFree.value) return
  if (holdMode.value) startGravity()
  else holdStill()
}

function stepOnce() {
  if (isFree.value) {
    if (!world) return
    // 摆放模式下单步 = 放手后走一帧，用来卡在「刚开始动」的瞬间看受力
    if (holdMode.value) {
      holdMode.value = false
      world.setGravity(true)
    }
    playing.value = false
    world.applyForce(params.direction, params.force)
    world.step(STEP * speed.value)
    freeClock += STEP * speed.value
    timeLabel.value = freeClock.toFixed(2)
    world.sync()
    if (selectedHandle.value) {
      readings.value = world.readout(selectedHandle.value)
      forceRows.value = forceRowsOf(selectedHandle.value)
    }
    return
  }
  if (!scene.value.model) return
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
    // 摆放模式下重置完还是停着；已经受力的话重新跑
    playing.value = !holdMode.value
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

function addPart(partId) {
  if (!isFree.value || !world) return
  const part = PARTS[partId]
  if (!part) return
  const slot = freeCount++
  const at = { x: ((slot % 4) - 1.5) * 2.2, z: (Math.floor(slot / 4) % 3 - 1) * 2.2 }
  if (!part.static) {
    // 从「静置高度」稍微抬高一点放下，而不是从 2.6 m 砸下来弹得到处滚；
    // 摆放模式下不用抬高，直接贴着台面放
    at.y = (world.sitHeight?.(part) ?? 0) + (holdMode.value ? 0 : 0.02)
  } else if (partId === 'pulley') {
    at.y = 2.2
  }

  const handle = world.addPart(partId, at)
  if (!handle) return
  world.select(handle)
  selectHandle(handle)
  // 摆放模式下加器材不会让场地开始跑，可以一件件慢慢加
  if (!holdMode.value && !playing.value) playing.value = true
}

function selectHandle(handle) {
  selectedHandle.value = handle
  selectedLabel.value = handle?.label || ''
  readings.value = handle ? world?.readout(handle) || [] : []
  forceRows.value = forceRowsOf(handle)
  // 换了器材，把初速度滑块调回它自己的设定
  if (handle?.launch) {
    launchSpeed.value = handle.launch.speed
    launchAngle.value = handle.launch.angle
  }
}

/** 引擎实测的受力 → 卡片行（名字 + 数值 + 颜色） */
function forceRowsOf(handle) {
  if (!world || !handle) return []
  const list = world.forcesOf?.(handle) || []
  return list.map(item => ({ name: item.name, color: item.color, note: `${item.mag.toFixed(1)} N` }))
}

/** 把当前 v₀ 与仰角给选中器材；重置时会自动再发一次 */
function fireSelected() {
  if (!selectedHandle.value || !world) return
  world.setLaunch(selectedHandle.value, launchSpeed.value, launchAngle.value)
  // 摆放模式下先装填好，等「开始受力」再飞，眼球能跟上
  if (holdMode.value) linkTip.value = `已装填 v₀ = ${launchSpeed.value.toFixed(1)} m/s、仰角 ${launchAngle.value}°，点「开始受力」发射`
  else playing.value = true
  selectHandle(selectedHandle.value)
}

function onFriction(event) {
  muValue.value = Number(event.target.value)
  world?.setFriction?.(muValue.value)
  if (selectedHandle.value) selectHandle(selectedHandle.value)
}

function selectedValue(item) {
  const handle = selectedHandle.value
  if (!handle) return 0
  if (item.key === 'mass') return Math.round((world?.massOf?.(handle) ?? handle.body.mass) * 10) / 10
  if (item.key === 'angle') return handle.opts.angle ?? 0
  if (item.key === 'length') return Math.round((handle.opts.length ?? 3.6) * 10) / 10
  if (item.key === 'beltSpeed') return Math.round((handle.beltSpeed ?? 2.2) * 10) / 10
  return item.min ?? 0
}

function onSelectedParam(item, event) {
  const handle = selectedHandle.value
  if (!handle || !world) return
  const value = Number(event.target.value)
  if (item.key === 'mass') world.setMass(handle, value)
  else if (item.key === 'angle') world.setAngle(handle, value)
  else if (item.key === 'length') world.setLength(handle, value)
  else if (item.key === 'beltSpeed') world.setBeltSpeed(handle, value)
  selectHandle(handle)
}

function deleteSelected() {
  if (!selectedHandle.value || !world) return
  world.remove(selectedHandle.value)
  selectHandle(null)
  refreshLinks()
}

function undoFree() {
  const list = world?.handles || []
  const last = list[list.length - 1]
  if (!last || !world) return
  world.remove(last)
  if (selectedHandle.value === last) selectHandle(null)
  refreshLinks()
}

function clearFree() {
  world?.clear()
  freeCount = 0
  selectHandle(null)
  linkRows.value = []
  linkPending.value = null
  // 清空就是重新搭：回到受力 0，新加的器材不会一放上来就掉
  resetClock()
  holdStill()
}

/* --------------------------------------------------------- 方案保存/读取 */

/** 存本机浏览器：老师把台子搭好存一次，下次上课点「读取」就回来了 */
const RIG_KEY = 'mechanics-lab/free-rig'
const rigMeta = ref(readRigMeta())

function readRigMeta() {
  if (typeof localStorage === 'undefined') return null
  try {
    const snap = JSON.parse(localStorage.getItem(RIG_KEY) || 'null')
    return snap?.parts ? { count: snap.parts.length, links: snap.links?.length || 0 } : null
  } catch {
    return null
  }
}

function saveRig() {
  if (!world?.snapshot) return
  const snap = world.snapshot()
  if (!snap.parts.length) {
    linkTip.value = '场地还是空的，先放几件器材再存'
    return
  }
  try {
    localStorage.setItem(RIG_KEY, JSON.stringify(snap))
    rigMeta.value = { count: snap.parts.length, links: snap.links.length }
    linkTip.value = `已存下 ${snap.parts.length} 件器材、${snap.links.length} 条连接（就在这台机器的浏览器里）`
  } catch {
    linkTip.value = '保存失败：浏览器不允许写本地存储'
  }
}

function loadRig() {
  if (!world?.restore) return
  let snap = null
  try {
    snap = JSON.parse(localStorage.getItem(RIG_KEY) || 'null')
  } catch {
    snap = null
  }
  if (!snap) {
    linkTip.value = '本机还没有保存过方案'
    return
  }
  const out = world.restore(snap)
  if (out.error) {
    linkTip.value = out.error
    return
  }
  freeCount = 0
  selectHandle(null)
  refreshLinks()
  muValue.value = world.friction
  // 读回也先停在摆放模式：看清装置再放手，跟示范一个节奏
  resetClock()
  holdStill()
  linkTip.value = `读回 ${out.count} 件器材（受力 0），点「开始受力」放手`
}

function loadDemo(id) {
  const demo = DEMO_BY_ID[id]
  if (!demo || !world) return
  world.clear()
  freeCount = 0
  linkRows.value = []
  const out = demo.build(world)
  // 有的示范为了看清动量守恒会把 μ 调到 0（光滑面），滑块要如实反映
  muValue.value = world.friction
  refreshLinks()
  const target = out?.focus
  if (target) {
    world.select(target)
    selectHandle(target)
  }
  // 先摆好、受力 0：看清装置再放手，否则物块还没看清就从斜面上滑走了
  resetClock()
  holdStill()
  // 把这张示范的说明摆到台面上，不用去猜悬停提示
  linkTip.value = `${demo.label}：${demo.hint}（已摆好，点「开始受力」放手）`
}

/* ------------------------------------------------------------ 连接交互 */

function toggleLinkMode() {
  linkMode.value = !linkMode.value
  linkPending.value = null
  if (!linkMode.value) linkTool.value = null
  world?.highlight(null)
  world?.clearGuide()
  linkTip.value = linkMode.value ? '先选一种连接方式' : ''
}

function pickTool(id) {
  linkTool.value = id
  linkPending.value = null
  world?.highlight(null)
  world?.clearGuide()
  linkTip.value =
    id === 'hinge' ? '点一个器材，把它钉在当前位置当转轴'
      : id === 'pulleyRope' ? '先点定滑轮，再点两端的物体'
        : id === 'place' ? '先点要放上去的器材，再点托住它的面（斜面、桌面、小车…）'
          : id === 'weld' ? '先点要固连的器材，再点承载它的器材：之后两件一起动'
            : '依次点两个器材即可连接'
}

function refreshLinks() {
  linkRows.value = (world?.links || []).map(link => ({
    id: link.id,
    color: LINK_BY_ID[link.type]?.color || '#8a9a94',
    text: link.type === 'pulleyRope'
      ? `绕滑轮：${link.a.label} ↔ ${link.b.label}`
      : link.type === 'weld'
        ? `固连：${link.b.label} ↔ ${link.a.label}`
        : `${LINK_BY_ID[link.type].label}：${link.a.label} ↔ ${link.b?.label || '转轴'}`
  }))
}

function removeLinkById(id) {
  const link = world?.links.find(item => item.id === id)
  world?.removeLink(link)
  refreshLinks()
}

/** 连接模式下的点击：收集端点，凑够就建约束 */
function handleLinkClick(handle) {
  if (!world) return
  if (!linkTool.value) {
    linkTip.value = '先在上方选一种连接方式'
    return
  }

  // 铰链：点一下就把器材钉在当前位置
  if (linkTool.value === 'hinge') {
    const result = world.pin(handle)
    linkTip.value = result.error || `${handle.label} 已固定在当前位置`
    if (!result.error) refreshLinks()
    return
  }

  // 贴合 / 固连：先点被放的器材，再点托住它的那件
  if (linkTool.value === 'place' || linkTool.value === 'weld') {
    const pending = linkPending.value
    if (!pending) {
      if (handle.part.static) {
        linkTip.value = '先点要放上去的器材（物块、小球、小车…）'
        return
      }
      linkPending.value = handle
      world.highlight(handle)
      linkTip.value = `已选 ${handle.label}，再点它要放上去的器材`
      return
    }
    if (pending === handle) {
      linkTip.value = '换一件器材作为支撑面'
      return
    }
    const result = linkTool.value === 'weld'
      ? world.weld(pending, handle)
      : world.placeOn(pending, handle)
    if (result.error) {
      linkTip.value = result.error
      return
    }
    linkTip.value = linkTool.value === 'weld'
      ? `${pending.label} 已固连在 ${handle.label} 上，作为整体运动`
      : `${pending.label} 已放到 ${handle.label} 上`
    linkPending.value = null
    world.highlight(null)
    world.clearGuide()
    refreshLinks()
    return
  }
  if (linkTool.value === 'pulleyRope') {
    const pending = linkPending.value
    if (!pending) {
      if (handle.partId !== 'pulley') {
        linkTip.value = '第一步请点一个定滑轮'
        return
      }
      linkPending.value = { pulley: handle }
      world.highlight(handle)
      linkTip.value = '滑轮已选，点第一个物体'
      return
    }
    if (!pending.a) {
      if (handle === pending.pulley || handle.part.static) {
        linkTip.value = '请点一个会动的物体'
        return
      }
      linkPending.value = { ...pending, a: handle }
      world.highlight(handle)
      linkTip.value = '再点第二个物体（另一端）'
      return
    }
    if (handle === pending.a || handle === pending.pulley) {
      linkTip.value = '换一个物体作为另一端'
      return
    }
    const result = world.createPulleyRope(pending.pulley, pending.a, handle)
    linkTip.value = result.error || '连接完成'
    linkPending.value = null
    world.highlight(null)
    world.clearGuide()
    refreshLinks()
    return
  }

  const pending = linkPending.value
  if (!pending) {
    linkPending.value = handle
    world.highlight(handle)
    linkTip.value = `已选 ${handle.label}，再点另一个器材`
    return
  }
  if (pending === handle) {
    linkTip.value = '换一个器材，不能连自己'
    return
  }
  const result = world.connect(linkTool.value, pending, handle)
  linkTip.value = result.error || '连接完成'
  linkPending.value = null
  world.highlight(null)
  world.clearGuide()
  refreshLinks()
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
    // 摆放模式只同步画面：重力关着、物理也不步进，器材就定在你放的位置
    if (playing.value && !holdMode.value) {
      // 外力先登记再步进：world 自己在每个物理子步施加，避免被 cannon 的清零吃掉一半
      if (world.selected) world.applyForce(params.direction, params.force)
      world.step(Math.min(dt, 0.05) * speed.value)
      freeClock += Math.min(dt, 0.05) * speed.value
      timeLabel.value = freeClock.toFixed(2)
    }
    // 暂停时也要同步：拖拽是外部直接改刚体位姿，不同步画面就不跟手
    world.sync()
    // 读数节流，避免每帧触发一次响应式更新
    const now = performance.now()
    if (selectedHandle.value && now - lastFreeReadout > 120) {
      lastFreeReadout = now
      readings.value = world.readout(selectedHandle.value)
      forceRows.value = forceRowsOf(selectedHandle.value)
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

  if (!showForces.value) {
    s3d.clearForces()
  } else if (isFree.value) {
    // 自由搭建画的是引擎当步的真实受力，不是示意图
    const holder = world?.forceAnchor?.(selectedHandle.value)
    if (holder) s3d.drawForces(world.forceArrows(holder), holder.mesh?.position)
    else s3d.clearForces()
  } else {
    s3d.drawForces(resolvedForces.value, anchor?.position)
  }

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
  try {
    advance(dt)
    renderFrame()
  } catch (error) {
    // 一帧出错不该让整个画面静默卡死：停掉循环并把异常抛给全局错误层
    cancelAnimationFrame(frameId)
    frameId = 0
    throw error
  }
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
  if (!hits.length) {
    if (linkMode.value) {
      linkPending.value = null
      world.highlight(null)
      world.clearGuide()
    }
    return
  }
  const handle = world.findByObject(hits[0].object)
  if (!handle) return

  // 连接模式下点击只用来选端点，不拖动器材
  if (linkMode.value) {
    handleLinkClick(handle)
    return
  }

  world.beginDrag(handle)
  selectHandle(handle)
  dragPlane.constant = -handle.body.position.y
  s3d.controls.enabled = false
  s3d.renderer.domElement.setPointerCapture(event.pointerId)
}

function onPointerMove(event) {
  if (!world) return
  if (world.dragging) {
    toPointer(event)
    // 先看指针是否落在别的器材上：落在哪就贴到哪，这是「物块放到斜面/小车上」的主路径
    const others = world.handles.filter(item => item !== world.dragging).map(item => item.mesh).filter(Boolean)
    const hits = others.length ? raycaster.intersectObjects(others, true) : []
    const target = hits.length ? world.findByObject(hits[0].object) : null
    if (target) {
      world.hover(target)
      s3d.renderer.domElement.style.cursor = 'copy'
      if (world.dragOnto(hits[0])) return
    } else {
      world.hover(null)
    }
    // 没落到器材上：在抓取高度的水平面里平移
    if (raycaster.ray.intersectPlane(dragPlane, dragPoint)) world.dragTo(dragPoint)
    return
  }
  if (!isFree.value) return

  // 悬停反馈：让用户先看清「会点到谁」，再决定按不按下去。
  // 场景一复杂，没有悬停描边就等于盲点。
  toPointer(event)
  const meshes = world.handles.map(item => item.mesh).filter(Boolean)
  const hits = raycaster.intersectObjects(meshes, true)
  const handle = hits.length ? world.findByObject(hits[0].object) : null
  world.hover(handle)
  s3d.renderer.domElement.style.cursor = handle ? (linkMode.value ? 'pointer' : 'grab') : 'default'
  updateGuide()
}

/** 已选第一个端点时，从它的锚点拉一条虚线跟着光标走 */
function updateGuide() {
  if (!world) return
  const pending = linkPending.value
  const origin = pending?.body ? pending : pending?.a || pending?.pulley || null
  if (!linkMode.value || !origin?.body) {
    world.clearGuide()
    return
  }
  const p = origin.body.position
  guideFrom.set(p.x, p.y, p.z)
  // 用一个过起点、正对相机的平面接住光标，虚线就落在屏幕平面上
  s3d.camera.getWorldDirection(camDir)
  dragPlane.setFromNormalAndCoplanarPoint(camDir, guideFrom)
  if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return
  guideTo.set(dragPoint.x, dragPoint.y, dragPoint.z)
  world.setGuide(guideFrom, guideTo)
}

function onPointerUp() {
  if (!world) return
  const wasDragging = !!world.dragging
  world.endDrag()
  if (s3d) {
    s3d.controls.enabled = true
    s3d.renderer.domElement.style.cursor = ''
  }
  // 拖动固连件会顺手拆掉固连，列表要跟着更新
  if (wasDragging) refreshLinks()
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

/* 浮层容器本身不吃指针：透明盒子也是命中目标，会挡住半个画布的点击 */
.free-tools { position: absolute; top: 52px; left: 13px; z-index: 6; display: flex; flex-direction: column; gap: 7px; width: 344px; max-width: calc(100% - 26px); pointer-events: none; }
.free-row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding: 7px; border: 1px solid #dbe6e0; border-radius: 9px; background: #ffffffF2; box-shadow: 0 6px 18px #16231f14; pointer-events: auto; }
.tool { height: 28px; padding: 0 9px; border: 1px solid #d5e1da; border-radius: 6px; background: #fff; color: #2d433c; font-size: 11px; font-weight: 750; cursor: pointer; }
.tool:hover { border-color: var(--color-accent); color: var(--color-accent); }
.tool.on { border-color: var(--color-accent); background: var(--color-accent); color: #fff; }
/* 摆放模式用琥珀色：表示「还没开始」，和运行中的绿色状态区分开 */
.tool.hold.on { border-color: #c08a2c; background: #c08a2c; color: #fff; }
.tool.hold.on:hover { border-color: #a9761f; color: #fff; }
.hold-note { margin: 0; padding: 6px 9px; border: 1px solid #ebd6a8; border-radius: 7px; background: #fdf7e9; color: #8a6412; font-size: 10.5px; line-height: 1.5; pointer-events: auto; }
.drawer { display: flex; flex-direction: column; gap: 9px; padding: 10px; border: 1px solid #dbe6e0; border-radius: 10px; background: #ffffffF7; box-shadow: 0 10px 26px #16231f1f; max-height: 322px; overflow: auto; pointer-events: auto; }
.drawer-group { display: flex; flex-direction: column; gap: 6px; }
.drawer-head { display: flex; align-items: baseline; gap: 6px; }
.drawer-head b { color: #2d433c; font-size: 11.5px; }
.drawer-head small { color: #7b8b85; font-size: 10px; }
.drawer-items { display: flex; flex-wrap: wrap; gap: 5px; }
.drawer-items button { height: 27px; padding: 0 10px; border: 1px solid #d5e1da; border-radius: 6px; background: #fbfdfc; color: #2d433c; font-size: 11px; font-weight: 700; cursor: pointer; }
.drawer-items button:hover { border-color: var(--color-accent); color: var(--color-accent); background: #fff; }
.drawer-note { margin: 0; color: #7b8b85; font-size: 10px; line-height: 1.4; }
.link-bar { display: flex; flex-direction: column; gap: 5px; padding: 8px; border: 1px solid #e6dcc4; border-radius: 9px; background: #fffdf6F5; box-shadow: 0 6px 18px #16231f12; pointer-events: auto; }
.link-picks { display: flex; flex-wrap: wrap; gap: 5px; }
.link-picks button { height: 26px; padding: 0 9px; border: 1px solid #e0d6bd; border-radius: 6px; background: #fff; color: #5c5340; font-size: 11px; font-weight: 700; cursor: pointer; }
.link-picks button:hover { border-color: #d7a33d; }
.link-picks button.on { border-color: #e0a83c; background: #fdf1d8; color: #8a6412; }
.link-tip { margin: 0; color: #8a6412; font-size: 10.5px; line-height: 1.35; }
.selected-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 5px; }
.selected-head b { color: #23413a; font-size: 12px; }
.selected-head button { height: 22px; padding: 0 7px; border: 1px solid #e7cdc8; border-radius: 5px; background: #fff; color: #b3443a; font-size: 10.5px; font-weight: 700; cursor: pointer; }
.link-list { display: flex; flex-direction: column; gap: 5px; margin: 0; padding: 0; list-style: none; }
.link-list li { display: flex; align-items: center; gap: 6px; padding: 5px 7px; border: 1px solid #e4ece8; border-radius: 6px; background: #fbfdfc; font-size: 11px; color: #33473f; }
.link-list i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.link-list span { flex: 1; }
.link-list button { height: 20px; padding: 0 6px; border: 1px solid #e7cdc8; border-radius: 5px; background: #fff; color: #b3443a; font-size: 10px; font-weight: 700; cursor: pointer; }
.demo-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; max-height: 118px; overflow-y: auto; margin-top: 10px; padding: 9px 2px 0 0; border-top: 1px dashed #e2e9e5; }
.demo-strip span { color: #7b8b85; font-size: 10px; font-weight: 800; }
.demo-group { margin: 0 1px 0 3px; padding: 1px 5px; border-radius: 4px; background: #eef4f1; color: #6d8880; font-size: 9.5px; font-style: normal; font-weight: 800; letter-spacing: .02em; }
.demo-strip button { height: 23px; padding: 0 8px; border: 1px solid #d5e1da; border-radius: 5px; background: #fff; color: #3c5a51; font-size: 10.5px; font-weight: 700; cursor: pointer; }
.demo-strip button:hover { border-color: var(--color-accent); color: var(--color-accent); }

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
.fric-note { margin: -1px 0 7px; color: #9a7a4e; font-size: 11px; line-height: 1.5; }
.launch-box { margin-top: 12px; padding: 9px 10px 10px; border: 1px dashed #cddcd5; border-radius: 9px; background: #f7fbf9; }
.launch-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.launch-head b { color: #23413a; font-size: 12px; }
.launch-head .mini { height: 22px; padding: 0 10px; border: 0; border-radius: 5px; background: #2f7d6a; color: #fff; font-size: 10.5px; font-weight: 700; cursor: pointer; }
.launch-head .mini:hover { background: #256352; }
.launch-box .fric-note { margin: 4px 0 0; }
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
  .free-tools { position: static; width: auto; max-width: none; margin: 0 12px 8px; pointer-events: auto; }
  /* 播放条在窄屏同样回到文档流。
     absolute 时它被钉在卡片底部（bottom: 12px），而自由搭建那排按钮已经改成 static 排在画布下方，
     两者会在卡片底部叠在一起——就是「+ 器材 / 连接器材 / 撤销 / 清空」被播放条压住的那一幕。
     回到文档流后按 DOM 顺序排在 free-tools 之后，卡片高度自然撑开，互不遮挡。 */
  .playbar { position: static; margin: 10px 12px 12px; }
  .drawer { max-height: 260px; }
  .library-head, .section-heading { flex-direction: column; align-items: start; gap: 8px; }
  .force-list { grid-template-columns: 1fr; }
}
</style>
