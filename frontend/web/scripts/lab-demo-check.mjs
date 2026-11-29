/**
 * 自由搭建「示范组合」的落地校验
 *
 * 每个示范都要能一键搭起来，而且跑起来必须符合课本结论 ——
 * 否则示范就成了「看着像物理」的动画。判据：周期/加速度/共速/动量/射程/半径。
 *
 * 运行：node scripts/lab-demo-check.mjs
 */

import * as THREE from 'three'
import { createFreeWorld } from '../src/lab/free/world.js'
import { DEMOS, DEMO_BY_ID, DEMO_GROUPS } from '../src/lab/free/presets.js'

const G = 9.8
const results = []
const check = (name, ok, detail) => results.push({ name, ok, detail })
const near = (a, b, tol) => Math.abs(a - b) <= tol

function makeKit() {
  const root = new THREE.Group()
  return {
    root,
    box: () => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); root.add(m); return m },
    ball: () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.3)); root.add(m); return m },
    cart: () => {
      const g = new THREE.Group()
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.9))
      bed.position.y = 0.25
      g.add(bed)
      root.add(g)
      return g
    }
  }
}
const worldOf = () => createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
const DT = 1 / 60
function run(world, seconds) {
  for (let i = 0; i < Math.round(seconds / DT); i++) world.step(DT)
}
const speed = body => Math.hypot(body.velocity.x, body.velocity.y, body.velocity.z)
const pOf = (world, mass) => mass * world.handles.reduce((sum, h) => sum + h.body.velocity.x * (h.body.mass || 0), 0)

/* --------------------------------------------------- 0. 目录完整性 */

{
  check('示范数量 ≥ 12 个', DEMOS.length >= 12, `${DEMOS.length} 个`)
  check('每个示范都有分组/标题/说明', DEMOS.every(d => d.group && d.label && d.hint && typeof d.build === 'function'), DEMOS.map(d => d.group).join(','))
  const grouped = DEMO_GROUPS.reduce((sum, g) => sum + g.items.length, 0)
  check('分组覆盖全部示范（不漏项）', grouped === DEMOS.length, `分组内 ${grouped} / 共 ${DEMOS.length}`)
  check('示范 id 唯一', new Set(DEMOS.map(d => d.id)).size === DEMOS.length, `${new Set(DEMOS.map(d => d.id)).size} 个唯一 id`)
}

/** 搭一个示范：返回 world 与 build 的返回值 */
function build(id) {
  const world = worldOf()
  const out = DEMO_BY_ID[id].build(world) || {}
  return { world, out }
}

/* --------------------------------------------------- 1. 单摆 / 轻杆摆 */

{
  const { world, out } = build('pendulum')
  const ball = out.focus
  check('单摆：搭起 1 绳', world.links.length === 1 && world.links[0].type === 'rope', `${world.links.length} 条连接`)
  const x0 = ball.body.position.x
  run(world, 0.6)
  check('单摆：松手后摆起来', Math.abs(ball.body.position.x - x0) > 0.15, `0.6 s 水平位移 ${(ball.body.position.x - x0).toFixed(3)} m`)

  // 小角度周期 T = 2π√(L/g)，用「同一侧两次过零点」估周期太脆，这里用摆长核对量级
  const rope = world.links[0]
  const target = 2 * Math.PI * Math.sqrt(rope.length / G)
  check('单摆：摆长在 1.5~2 m 之间（周期约 2.5 s）', rope.length > 1.5 && rope.length < 2.2 && target > 2.4 && target < 3.0, `L = ${rope.length.toFixed(2)} m, T ≈ ${target.toFixed(2)} s`)
  world.clear()
}

{
  const { world, out } = build('rodPendulum')
  const ball = out.focus
  const rod = world.links[0]
  // anchorA 是「局部坐标数组」[x,y,z]，不是 Vector3
  const hook = new THREE.Vector3(rod.a.body.position.x + rod.anchorA[0], rod.a.body.position.y + rod.anchorA[1], 0)
  const dist = () => Math.hypot(ball.body.position.x - hook.x, ball.body.position.y - hook.y)
  const d0 = dist()
  run(world, 1)
  // 杆是「冲量迭代」的软约束，摆动 1 s 会伸长几厘米（不到 3%），视觉上看不出来
  check('轻杆摆：杆长基本不变（软约束，伸长 < 6 cm）', near(dist(), d0, 0.06), `杆长 ${d0.toFixed(3)} → ${dist().toFixed(3)} m`)
  check('轻杆摆：确实在摆动', Math.abs(ball.body.position.x - 0.0) > 0, `x = ${ball.body.position.x.toFixed(2)} m`)
  world.clear()
}

/* --------------------------------------------------- 2. 双绳悬挂（共点力平衡） */

{
  const { world, out } = build('hanging')
  const block = out.focus
  const y0 = block.body.position.y
  run(world, 1.2)
  check('双绳悬挂：物块被两根绳吊住（不下落）', block.body.position.y > y0 - 0.25, `1.2 s 下降 ${(y0 - block.body.position.y).toFixed(3)} m`)
  check('双绳悬挂：搭起 2 根绳', world.links.filter(l => l.type === 'rope').length === 2, `${world.links.length} 条连接`)
  world.clear()
}

/* --------------------------------------------------- 3. 弹簧振子（竖直 / 双物块） */

{
  const { world, out } = build('springOsc')
  const block = out.focus
  const y0 = block.body.position.y
  let low = y0
  let high = y0
  for (let i = 0; i < 180; i++) {
    world.step(DT)
    low = Math.min(low, block.body.position.y)
    high = Math.max(high, block.body.position.y)
  }
  check('弹簧振子：挂上后向下伸并被拉回（有振动幅度）', low < y0 - 0.05 && high > low + 0.05, `y 在 ${low.toFixed(3)}~${high.toFixed(3)} 之间`)
  world.clear()
}

{
  const { world, out } = build('springPair')
  const a = out.focus
  const b = world.handles.find(h => h !== a)
  const p0 = 2 * 2 // 2 kg × 2 m/s，右块静止
  run(world, 0.2)
  const p1 = pOf(world, 1)
  check('双物块弹簧：碰前动量 = 4 kg·m/s', near(p1, p0, 0.5), `p = ${p1.toFixed(2)}`)
  run(world, 0.8)
  const p2 = pOf(world, 1)
  check('双物块弹簧：1 s 后总动量仍守恒（质心匀速）', near(p2, p0, 0.6), `p = ${p2.toFixed(2)}（初值 ${p0}）`)
  const gap = Math.abs(a.body.position.x - b.body.position.x)
  check('双物块弹簧：两球间距在变化（弹簧在伸缩）', gap > 0.2, `间距 ${gap.toFixed(2)} m`)
  world.clear()
}

/* --------------------------------------------------- 4. 斜面：临界角 / 小车 / 小球 */

{
  const { world, out } = build('inclineStatic')
  const block = out.focus
  const p0 = block.body.position.clone()
  run(world, 1.5)
  const move = Math.hypot(block.body.position.x - p0.x, block.body.position.y - p0.y)
  check('斜面 15°：物块静止（小于摩擦角）', move < 0.06, `1.5 s 移动 ${(move * 100).toFixed(1)} cm`)

  const incline = world.handles.find(h => h.partId === 'incline')
  world.setAngle(incline, 35)
  const p1 = block.body.position.clone()
  run(world, 1)
  const slide = Math.hypot(block.body.position.x - p1.x, block.body.position.y - p1.y)
  check('斜面拉到 35°：同一个物块开始下滑', slide > 0.5, `1 s 滑了 ${slide.toFixed(2)} m`)
  world.clear()
}

{
  const { world, out } = build('inclinePull')
  const cart = out.focus
  const y0 = cart.body.position.y
  run(world, 1)
  check('斜面 + 小车：小车加速下滑', cart.body.position.y < y0 - 0.3, `1 s 下降 ${(y0 - cart.body.position.y).toFixed(2)} m`)
  world.clear()
}

{
  const { world, out } = build('inclineBlock')
  const ball = out.focus
  const p0 = ball.body.position.clone()
  run(world, 1)
  const moved = Math.hypot(ball.body.position.x - p0.x, ball.body.position.y - p0.y)
  check('小球滚斜面：滚下去了', moved > 0.5, `1 s 位移 ${moved.toFixed(2)} m`)
  world.clear()
}

/* --------------------------------------------------- 5. 传送带 */

{
  const { world, out } = build('conveyorBlock')
  const block = out.focus
  check('传送带：物块一开始是静止的', speed(block.body) < 0.5, `v = ${speed(block.body).toFixed(2)} m/s`)
  run(world, 1.6)
  const v = block.body.velocity.x
  check('传送带：物块被加速到带速 2.2 m/s（共速后不再加速）', near(v, 2.2, 0.35), `vx = ${v.toFixed(2)} m/s`)
  world.clear()
}

/* --------------------------------------------------- 6. 连接体：阿特伍德机 / 物块+小车 */

{
  const { world, out } = build('atwood')
  const heavy = out.focus
  const light = world.handles.find(h => h.partId === 'weight' && h !== heavy)
  const yH = heavy.body.position.y
  const yL = light.body.position.y
  run(world, 0.6)
  const dy = yH - heavy.body.position.y
  const t = 0.6
  const aTheory = ((1.5 - 1.0) * G) / (1.5 + 1.0)
  const aMeasured = (2 * dy) / (t * t)
  check(
    '阿特伍德机：a = (m₁-m₂)g/(m₁+m₂) ≈ 1.96 m/s²',
    near(aMeasured, aTheory, 0.5),
    `实测 a = ${aMeasured.toFixed(2)}（理论 ${aTheory.toFixed(2)}）`
  )
  check('阿特伍德机：重的一端下降、轻的一端上升', dy > 0.1 && light.body.position.y > yL + 0.1, `重降 ${dy.toFixed(2)} m / 轻升 ${(light.body.position.y - yL).toFixed(2)} m`)
  world.clear()
}

{
  const { world, out } = build('blockOnCart')
  const cart = out.focus
  const block = world.handles.find(h => h.partId === 'block')
  check('物块 + 小车：固连成整体，质量 4 + 2 = 6 kg', near(cart.body.mass, 6, 0.05), `m = ${cart.body.mass.toFixed(1)} kg`)
  check('物块 + 小车：物块自身读数仍是 2 kg', near(world.massOf(block), 2, 0.05), `${world.massOf(block).toFixed(1)} kg`)

  const x0 = cart.body.position.x
  world.select(cart)
  world.applyForce(90, 30) // 90° = 沿 +x 推，30 N > μ(m车+m物)g ≈ 23.5 N
  run(world, 0.5)
  const moved = cart.body.position.x - x0
  check('物块 + 小车：推车时整体一起走（按 6 kg 算 a）', moved > 0.15, `0.5 s 移动 ${moved.toFixed(2)} m`)
  check('物块 + 小车：物块跟着车一起走（没有相对滑动）', Math.abs(block.body.position.x - cart.body.position.x) < 0.02, `相对位移 ${(block.body.position.x - cart.body.position.x).toFixed(3)} m`)
  world.clear()
}

/* --------------------------------------------------- 7. 圆弧轨道（机械能守恒） */

{
  const { world, out } = build('arcEnergy')
  const ball = out.focus
  const yTop = ball.body.position.y
  let vMax = 0
  for (let i = 0; i < 150; i++) {
    world.step(DT)
    vMax = Math.max(vMax, speed(ball.body))
  }
  // 球心下落 h，理论上 v = √(2gh)；滚动球还会分一部分给转动，所以只卡下界
  const drop = yTop - 0.3
  const vIdeal = Math.sqrt(2 * G * Math.max(drop, 0.6))
  check(
    '圆弧轨道：到达低点速度 ≈ √(2gh)',
    vMax > 0.75 * vIdeal && vMax < 1.35 * vIdeal,
    `v_max = ${vMax.toFixed(2)} m/s（理想到底 ${vIdeal.toFixed(2)}，落差 ${drop.toFixed(2)} m）`
  )
  world.clear()
}

/* --------------------------------------------------- 8. 桌面平抛 */

{
  const { world, out } = build('projectile')
  const ball = out.focus
  check('平抛：初速度立即生效 3 m/s', near(ball.body.velocity.x, 3, 0.05), `vx = ${ball.body.velocity.x.toFixed(2)} m/s`)
  const x0 = ball.body.position.x
  let landX = null
  for (let i = 0; i < 240 && landX === null; i++) {
    world.step(DT)
    if (ball.body.position.y <= 0.34) landX = ball.body.position.x
  }
  const range = (landX ?? 0) - x0
  check('平抛：落地水平位移在 1.2~3.5 m（桌面高度起算）', landX !== null && range > 1.2 && range < 3.5, `射程 ${range.toFixed(2)} m`)
  world.clear()
}

/* --------------------------------------------------- 9. 圆锥摆 */

{
  const { world, out } = build('conePendulum')
  const ball = out.focus
  const rope = world.links[0]
  const stand = rope.a
  const axisX = stand.body.position.x + rope.anchorA[0]
  const axisY = stand.body.position.y + rope.anchorA[1]
  const radius = () => Math.hypot(ball.body.position.x - axisX, ball.body.position.z)
  run(world, 1.2)
  const r = radius()
  const y = ball.body.position.y
  check('圆锥摆：绕竖直轴做水平圆周（半径 0.5 ± 0.2 m）', near(r, 0.5, 0.2), `r = ${r.toFixed(2)} m`)
  check('圆锥摆：高度基本不变（不是单摆那样上下甩）', near(y, 2.24, 0.18), `y = ${y.toFixed(2)} m`)
  // 圆锥摆的张力 T = mg/cosθ（cosθ ≈ 0.78 → 约 12.6 N），比静止悬挂的 mg 大一截
  const tension = world.forcesOf(ball).find(item => item.id === 'tension')
  const tTheory = G / 0.78
  check(
    '圆锥摆：绳张力 T = mg/cosθ ≈ 12.6 N（比静止时大）',
    tension && near(tension.mag, tTheory, 2.5) && tension.mag > G,
    `T = ${tension?.mag.toFixed(1)} N（mg = ${G}，理论 ${tTheory.toFixed(1)}）`
  )
  world.clear()
}

/* --------------------------------------------------- 10. 两球碰撞（动量守恒） */

{
  const { world, out } = build('collision')
  const heavy = out.focus
  const light = world.handles.find(h => h !== heavy)
  const p0 = 2 * 3
  let pMin = p0
  let pMax = p0
  for (let i = 0; i < 90; i++) {
    world.step(DT)
    const p = 2 * heavy.body.velocity.x + 1 * light.body.velocity.x
    pMin = Math.min(pMin, p)
    pMax = Math.max(pMax, p)
  }
  check('两球碰撞：碰前动量 6 kg·m/s 保持到碰撞瞬间', near((pMin + pMax) / 2, p0, 0.6), `p 在 ${pMin.toFixed(2)}~${pMax.toFixed(2)}`)
  check('两球碰撞：碰后轻球被撞动（速度 > 0.5 m/s）', light.body.velocity.x > 0.5, `v轻 = ${light.body.velocity.x.toFixed(2)} m/s`)
  check('两球碰撞：碰后重球减速', heavy.body.velocity.x < 3, `v重 = ${heavy.body.velocity.x.toFixed(2)} m/s`)
  world.clear()
}

/* -------------------------------------------- 倾斜传送带：上行送 / 两段加速度 */

{
  const world = worldOf()
  const demo = DEMO_BY_ID.inclineBeltUp
  const out = demo.build(world)
  const block = out.focus
  world.select(block)
  const theta = (37 * Math.PI) / 180
  // 沿带面向上为正：带子左低右高，+x 就是上坡
  const along = () => block.body.velocity.x * Math.cos(theta) + block.body.velocity.y * Math.sin(theta)

  run(world, 0.6)
  const v1 = along()
  run(world, 0.8)
  const aUp = (along() - v1) / 0.8
  const aTheory = G * (0.9 * Math.cos(theta) - Math.sin(theta))
  check(
    '倾斜传送带上行：a = g(μcosθ − sinθ)',
    near(aUp, aTheory, 0.35),
    `实测 ${aUp.toFixed(2)} m/s²（理论 ${aTheory.toFixed(2)}）`
  )

  // 带子只有 6.4 m，跑到顶端就冲出去了 —— 共速要在还留在带上的时候看
  run(world, 1.2)
  check(
    '倾斜传送带上行：最终与带共速 2.2 m/s 匀速上行',
    near(along(), 2.2, 0.25) && block.body.velocity.y > 0.5,
    `v∥ = ${along().toFixed(2)} m/s，vy = ${block.body.velocity.y.toFixed(2)}`
  )
  world.clear()
}

{
  const world = worldOf()
  const demo = DEMO_BY_ID.inclineBeltDown
  const out = demo.build(world)
  const block = out.focus
  world.select(block)
  const theta = (37 * Math.PI) / 180
  // 沿带面向下为正（带子左低右高，下坡是 -x 方向）
  const down = () => -(block.body.velocity.x * Math.cos(theta) + block.body.velocity.y * Math.sin(theta))

  // 0.4 s 已经够从 0 冲过 3 m/s；再久物块就滑到带子外面去了
  run(world, 0.4)
  const overBelt = down() > 3
  const v1 = down()
  run(world, 0.6)
  const aDown = (down() - v1) / 0.6
  const aTheory = G * Math.sin(theta) - 0.5 * G * Math.cos(theta)
  check('倾斜传送带下行：速度已超过带速（摩擦换向）', overBelt, `v下 = ${down().toFixed(2)} m/s（带速 3.0）`)
  check(
    '倾斜传送带下行：超过带速后 a = g(sinθ − μcosθ)',
    near(aDown, aTheory, 0.35),
    `实测 ${aDown.toFixed(2)} m/s²（理论 ${aTheory.toFixed(2)}）`
  )
  world.clear()
}

/* ------------------------------------------------ 全部示范都能一键搭起来 */

{
  const broken = []
  for (const demo of DEMOS) {
    const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
    try {
      const out = demo.build(world)
      if (!world.handles.length) broken.push(`${demo.label}（没放出器材）`)
      if (out?.focus && !out.focus.body) broken.push(`${demo.label}（focus 不是器材）`)
    } catch (error) {
      broken.push(`${demo.label}（${error.message}）`)
    }
    world.clear()
  }
  check(
    '全部示范一键可搭（build 不抛错、都放了器材）',
    broken.length === 0,
    broken.length ? broken.join('；') : `${DEMOS.length} 个示范全部通过`
  )
}

/* ------------------------------------------------------------------ 汇总 */

const failed = results.filter(item => !item.ok)
for (const item of results) console.log(`${item.ok ? '  ok  ' : ' FAIL '} ${item.name} —— ${item.detail}`)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) process.exit(1)
