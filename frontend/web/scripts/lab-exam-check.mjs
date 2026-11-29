/**
 * 用两道课本原题验收「自由搭建」
 *
 * 目的不是再写一套物理，而是证明：把题面数据照原样摆进自由搭建，跑出来的过程与
 * 标准答案对得上。搭建步骤与手动操作一一对应（放器材 → 调 μ/倾角 → 贴合 → 设 v₀）。
 *
 * 运行：node scripts/lab-exam-check.mjs
 */

import * as THREE from 'three'
import { createFreeWorld } from '../src/lab/free/world.js'

const G = 9.8
const DT = 1 / 60
const results = []
const check = (name, ok, detail) => results.push({ name, ok, detail })
const near = (a, b, tol) => Math.abs(a - b) <= tol
/** 相对误差 */
const rel = (a, b) => Math.abs(a - b) / Math.abs(b)

function makeKit() {
  const root = new THREE.Group()
  return {
    root,
    box: () => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); root.add(m); return m },
    ball: () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.3)); root.add(m); return m },
    cart: () => { const g = new THREE.Group(); root.add(g); return g }
  }
}
const worldOf = () => createFreeWorld({ kit: makeKit(), root: new THREE.Group() })

console.log('='.repeat(72))
console.log('题 1（水平传送带）')
console.log('  水平传送带长 L = 2.6 m，以 v = 2.0 m/s 匀速向右运行。将一物块无初速轻放在左端，')
console.log('  物块与带面动摩擦因数 μ = 0.20，g 取 10 m/s²。求物块从左端到右端的时间。')
console.log('  标准解法：a = μg = 2 m/s²；共速 t₁ = v/a = 1 s、位移 x₁ = ½at₁² = 1 m；')
console.log('            剩 1.6 m 匀速 t₂ = 0.8 s；t = 1.8 s（相对位移 Δx = vt₁ − x₁ = 1 m）')
console.log('='.repeat(72))

const belt = { L: 2.6, v: 2.0, mu: 0.2 }
{
  const world = worldOf()

  /* ---- 搭建（与手动操作同一套接口） ---- */
  world.setFriction(belt.mu)                                        // 左侧 μ 滑块
  const conveyor = world.addPart('conveyor', { x: 0, y: 0, z: 0 })  // ＋器材 → 传送带
  world.setBeltSpeed(conveyor, belt.v)                              // 带速 2 m/s
  const block = world.addPart('block', { x: -belt.L / 2, y: 0.7, z: 0 }) // ＋器材 → 物块放到左端
  world.placeOn(block, conveyor)                                    // 拖到带上：自动贴带面
  world.select(block)

  const x0 = block.body.position.x
  const startY = block.body.position.y
  console.log(`搭建完成：物块落在带面 y = ${startY.toFixed(3)} m，起点 x = ${x0.toFixed(2)} m`)

  /* ---- 放手：逐帧记录 ---- */
  let t = 0
  let tMatch = null
  let xMatch = null
  let aFit = null
  let vBefore = 0
  let arrived = null
  const vSamples = []
  for (let i = 0; i < 600 && arrived === null; i++) {
    world.step(DT)
    t += DT
    const vx = block.body.velocity.x
    vSamples.push({ t, vx })
    if (tMatch === null && vx >= belt.v - 0.02) {
      tMatch = t
      xMatch = block.body.position.x - x0
    }
    if (t < 0.6 && t > 0.1) aFit = (vx - vBefore) / DT
    vBefore = vx
    if (block.body.position.x - x0 >= belt.L) arrived = t
  }

  const aTheory = belt.mu * G
  const t1Theory = belt.v / aTheory
  const x1Theory = 0.5 * aTheory * t1Theory * t1Theory
  const totalTheory = t1Theory + (belt.L - x1Theory) / belt.v
  const dxSlip = belt.v * tMatch - xMatch

  check('轻放瞬间即受滑动摩擦（v₀ = 0，随后匀加速）', vSamples[2].vx > 0.02, `0.03 s 时 vx = ${vSamples[2].vx.toFixed(3)} m/s`)
  check(
    '加速度 a = μg',
    aFit && rel(aFit, aTheory) < 0.06,
    `实测 ${aFit?.toFixed(2)} m/s²（μg = ${aTheory.toFixed(2)}，相对误差 ${(rel(aFit, aTheory) * 100).toFixed(1)}%）`
  )
  check(
    '共速时刻 t₁ = v/a',
    tMatch && near(tMatch, t1Theory, t1Theory * 0.06),
    `实测 ${tMatch?.toFixed(2)} s（理论 ${t1Theory.toFixed(2)}）`
  )
  check(
    '共速时位移 x₁ = ½at₁²',
    xMatch !== null && near(xMatch, x1Theory, x1Theory * 0.08),
    `实测 ${xMatch?.toFixed(2)} m（理论 ${x1Theory.toFixed(2)}）`
  )
  const vAfter = vSamples.filter(s => s.t > tMatch + 0.4).map(s => s.vx)
  const vMax = Math.max(...vAfter)
  const vMin = Math.min(...vAfter)
  check(
    '共速后摩擦力消失：物块与带同速匀速',
    vMax - vMin < 0.08 && Math.abs(vMax - belt.v) < 0.08,
    `共速后 vx ∈ [${vMin.toFixed(2)}, ${vMax.toFixed(2)}] m/s（带速 ${belt.v}）`
  )
  check(
    '全程时间 t = t₁ + t₂',
    arrived && near(arrived, totalTheory, totalTheory * 0.08),
    `实测 ${arrived?.toFixed(2)} s（理论 ${totalTheory.toFixed(2)}，含 g=9.8 与 g=10 的差别后约 1.81 s）`
  )
  check(
    '相对位移 Δx = v·t₁ − x₁（摩擦生热用）',
    near(dxSlip, x1Theory, x1Theory * 0.15),
    `实测 ${dxSlip.toFixed(2)} m（理论 ${x1Theory.toFixed(2)}）`
  )
  world.clear()
}

console.log('\n' + '='.repeat(72))
console.log('题 2（斜面上滑再返回）')
console.log('  斜面倾角 θ = 37°，物块以 v₀ = 4 m/s 沿斜面向上滑出，物块与斜面间 μ = 0.5，')
console.log('  g 取 10 m/s²。求上滑的最大距离、返回出发点的时间。')
console.log('  标准解法：上滑 a₁ = g(sinθ+μcosθ) = 10 m/s²，s = v₀²/2a₁ = 0.8 m，t₁ = 0.4 s；')
console.log('            下滑 a₂ = g(sinθ−μcosθ) = 2 m/s²，t₂ = √(2s/a₂) = 0.89 s，总 1.29 s，')
console.log('            返回速度 v = 1.79 m/s')
console.log('='.repeat(72))

{
  const world = worldOf()
  const theta = (37 * Math.PI) / 180
  const MU = 0.5
  const V0 = 4

  /* ---- 搭建 ---- */
  world.setFriction(MU)
  const incline = world.addPart('incline', { x: 0, z: 0 })
  world.setAngle(incline, 37)                                   // 倾角滑块 → 37°
  const block = world.addPart('block', { x: 2.2, y: 2.2, z: 0 }) // 物块放到斜面低端上方
  world.placeOn(block, incline)                                 // 拖到斜面上：贴面并跟着倾斜
  world.setLaunch(block, V0, 143)                               // 初速度 4 m/s、143° = 沿斜面向上
  world.select(block)

  /* ---- 沿斜面方向的坐标：局部 +x 指向斜面低端，向上取负 ---- */
  const up = new THREE.Vector3(-Math.cos(theta), Math.sin(theta), 0) // 沿斜面向上
  const rel_ = new THREE.Vector3()
  const sUp = () => {
    const p = block.body.position
    const o = incline.body.position
    rel_.set(p.x - o.x, p.y - o.y, p.z - o.z)
    return rel_.dot(up)
  }
  const vUp = () => {
    const v = block.body.velocity
    return v.x * up.x + v.y * up.y + v.z * up.z
  }

  const s0 = sUp()
  const v0 = vUp()
  check('初速度沿斜面向上为 4 m/s', near(v0, V0, 0.15), `实测 ${v0.toFixed(2)} m/s`)

  let t = 0
  let sMax = 0
  let tMax = 0
  let tReturn = null
  let vReturn = null
  let aUp = null
  let aDown = null
  let vPrev = vUp()
  let phase = 'up'
  for (let i = 0; i < 600; i++) {
    world.step(DT)
    t += DT
    const v = vUp()
    const s = sUp() - s0
    if (s > sMax) {
      sMax = s
      tMax = t
    }
    const acc = (v - vPrev) / DT
    if (phase === 'up' && t > 0.08 && t < 0.3) aUp = acc
    if (phase === 'down' && t > tMax + 0.15 && t < tMax + 0.5) aDown = acc
    if (phase === 'up' && v < 0) phase = 'down'
    if (phase === 'down' && tReturn === null && s <= 0) {
      tReturn = t
      vReturn = Math.abs(v)
      break
    }
    vPrev = v
  }

  const sTheory = (V0 * V0) / (2 * G * (Math.sin(theta) + MU * Math.cos(theta)))
  const aUpTheory = G * (Math.sin(theta) + MU * Math.cos(theta))
  const aDownTheory = G * (Math.sin(theta) - MU * Math.cos(theta))
  const tReturnTheory = V0 / aUpTheory + Math.sqrt((2 * sTheory) / aDownTheory)
  const vReturnTheory = Math.sqrt(2 * aDownTheory * sTheory)

  check(
    '上滑加速度 a₁ = g(sinθ+μcosθ)',
    // v 向上取正，减速阶段加速度是负的，比大小用绝对值
    aUp && rel(Math.abs(aUp), aUpTheory) < 0.08,
    `实测 ${Math.abs(aUp ?? 0).toFixed(2)} m/s²（理论 ${aUpTheory.toFixed(2)}）`
  )
  check(
    '最大上滑距离 s = v₀²/2a₁',
    near(sMax, sTheory, sTheory * 0.08),
    `实测 ${sMax.toFixed(3)} m（理论 ${sTheory.toFixed(3)}）`
  )
  check(
    '下滑加速度 a₂ = g(sinθ−μcosθ)（比上滑小得多）',
    aDown && rel(Math.abs(aDown), aDownTheory) < 0.1 && Math.abs(aDown) < Math.abs(aUp) * 0.45,
    `实测 ${Math.abs(aDown ?? 0).toFixed(2)} m/s²（理论 ${aDownTheory.toFixed(2)}）`
  )
  check(
    '返回到出发点的时间',
    tReturn && near(tReturn, tReturnTheory, tReturnTheory * 0.08),
    `实测 ${tReturn?.toFixed(2)} s（理论 ${tReturnTheory.toFixed(2)}，g=10 时为 1.29 s）`
  )
  check(
    '返回时速度 v = √(2a₂s)',
    vReturn && near(vReturn, vReturnTheory, vReturnTheory * 0.12),
    `实测 ${vReturn?.toFixed(2)} m/s（理论 ${vReturnTheory.toFixed(2)}）`
  )
  world.clear()
}

/* ------------------------------------------------------------------ 汇总 */

console.log('\n' + '='.repeat(72))
const failed = results.filter(item => !item.ok)
for (const item of results) console.log(`${item.ok ? '  ok  ' : ' FAIL '} ${item.name} —— ${item.detail}`)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) process.exit(1)
