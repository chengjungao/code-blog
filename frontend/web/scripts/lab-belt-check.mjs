/**
 * 自由搭建「传送带带长 / 倾角」的自检
 *
 * 这两项以前是写死的（3.6 m、水平），导致网上最常见的「倾斜传送带」题目摆不出来。
 * 这里按课本判据逐条对账：
 *   - 改带长：碰撞体与几何一起变，站在带上的物块重新贴面（不悬空、不掉下去）
 *   - 倾角 θ：带速必须沿带面斜着走，物块才会被「送上去」而不是被水平推
 *   - μ > tanθ 时物块加速到与带共速，a = g(μcosθ − sinθ)
 *   - μ < tanθ 且带子静止时物块下滑，a = g(sinθ − μcosθ)
 *   - 存方案再读回，带长与倾角都得原样回来
 *
 * 运行：node scripts/lab-belt-check.mjs
 */

import * as THREE from 'three'
import { createFreeWorld } from '../src/lab/free/world.js'

const G = 9.8
const results = []
const check = (name, ok, detail) => results.push({ name, ok, detail })
const near = (a, b, tol) => Math.abs(a - b) <= tol
const deg = d => (d * Math.PI) / 180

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

/* --------------------------------------------------- 1. 带长改了，碰撞体跟着改 */
{
  const world = worldOf()
  const belt = world.addPart('conveyor', { x: 0, z: 0 })
  const half = () => belt.body.shapes[0].halfExtents?.x ?? NaN
  check('默认带长 3.6 m：碰撞体半长 1.8', near(half(), 1.8, 0.01), `半长 ${half().toFixed(3)} m`)

  world.setLength(belt, 8)
  check('拉到 8 m：碰撞体同步变长（不是只改了画面）', near(half(), 4, 0.01), `半长 ${half().toFixed(3)} m`)

  world.setLength(belt, 2.4)
  check('缩到 2.4 m：碰撞体同步变短', near(half(), 1.2, 0.01), `半长 ${half().toFixed(3)} m`)
  world.clear()
}

/* --------------------------------------- 2. 带长变了，站在带上的物块重新贴面 */
{
  const world = worldOf()
  const belt = world.addPart('conveyor', { x: 0, z: 0 })
  const block = world.addPart('block', { x: 0, y: 1.6, z: 0 })
  world.placeOn(block, belt)
  const yBefore = block.body.position.y
  run(world, 0.5)
  const ySettled = block.body.position.y
  check('物块贴到带面上（y ≈ 带面高 0.32 + 半高 0.31）', near(ySettled, 0.63, 0.04), `y = ${ySettled.toFixed(3)} m`)

  world.setLength(belt, 7)
  run(world, 0.4)
  const yAfter = block.body.position.y
  check('改带长后物块仍在带面上（不掉到地上）', near(yAfter, ySettled, 0.05), `${ySettled.toFixed(3)} → ${yAfter.toFixed(3)} m`)
  check('改带长前后高度一致（带面高度不随长度变）', near(yBefore, yAfter, 0.06), `${yBefore.toFixed(3)} → ${yAfter.toFixed(3)} m`)
  world.clear()
}

/* ------------------------------- 3. 倾斜传送带：μ > tanθ，物块被送上坡并共速 */
{
  const world = worldOf()
  const theta = deg(37)
  const mu = 0.9
  world.setFriction(mu)
  const belt = world.addPart('conveyor', { x: 0, z: 0 })
  world.setLength(belt, 6.4)
  world.setAngle(belt, 37)
  world.setBeltSpeed(belt, 2)

  // 带子左低右高，低端在 x ≈ -2.56：物块放低端外侧，placeOn 会按法线贴到带面上
  const block = world.addPart('block', { x: -2.2, y: 1.2, z: 0 })
  world.placeOn(block, belt)
  const startY = block.body.position.y

  // 沿带面方向（向上为正）的分速度：v∥ = vx·cosθ + vy·sinθ
  const along = () => block.body.velocity.x * Math.cos(theta) + block.body.velocity.y * Math.sin(theta)

  run(world, 0.5)
  const aTheory = G * (mu * Math.cos(theta) - Math.sin(theta))
  // 0.5 s 内包含启动瞬态，用 0.25–0.5 s 之间的速度差算实测加速度更干净
  const v1 = along()
  run(world, 0.5)
  const v2 = along()
  const aMeasured = (v2 - v1) / 0.5
  check(
    '37° 带、μ=0.9：沿带上滑 a = g(μcosθ − sinθ)',
    near(aMeasured, aTheory, 0.3),
    `实测 ${aMeasured.toFixed(2)} m/s²（理论 ${aTheory.toFixed(2)}）`
  )
  check('物块确实是「往坡上」走的（y 升高）', block.body.position.y > startY + 0.12, `y ${startY.toFixed(2)} → ${block.body.position.y.toFixed(2)} m`)

  run(world, 3.0)
  check('加速到带速后与带共速（之后不再加速）', near(along(), 2, 0.15), `v∥ = ${along().toFixed(2)} m/s（带速 2.0）`)
  world.clear()
}

/* --------------------------- 4. 倾斜传送带：μ < tanθ 且带子静止，物块自己滑下来 */
{
  const world = worldOf()
  const theta = deg(37)
  const mu = 0.2 // tan37° ≈ 0.75，摩擦不够
  world.setFriction(mu)
  const belt = world.addPart('conveyor', { x: 0, z: 0 })
  world.setLength(belt, 6.4)
  world.setAngle(belt, 37)
  world.setBeltSpeed(belt, 0)

  // 高端在 x ≈ +2.56，物块放高端，松手应该自己滑下来
  const block = world.addPart('block', { x: 2.0, y: 1.6, z: 0 })
  world.placeOn(block, belt)
  const startY = block.body.position.y
  run(world, 0.5)
  const v1 = block.body.velocity.x * Math.cos(theta) + block.body.velocity.y * Math.sin(theta)
  run(world, 0.40)
  const v2 = block.body.velocity.x * Math.cos(theta) + block.body.velocity.y * Math.sin(theta)
  const aMeasured = (v2 - v1) / 0.40
  const aTheory = -G * (Math.sin(theta) - mu * Math.cos(theta))
  check(
    '37° 静止带、μ=0.2：沿带下滑 a = −g(sinθ − μcosθ)',
    near(aMeasured, aTheory, 0.3),
    `实测 ${aMeasured.toFixed(2)} m/s²（理论 ${aTheory.toFixed(2)}）`
  )
  check('物块确实往下滑（y 降低）', block.body.position.y < startY - 0.1, `y ${startY.toFixed(2)} → ${block.body.position.y.toFixed(2)} m`)
  world.clear()
}

/* -------------------------------- 5. 带速方向：倾角 0 时不该有竖直分量 */
{
  const world = worldOf()
  const belt = world.addPart('conveyor', { x: 0, z: 0 })
  world.setAngle(belt, 0)
  world.setBeltSpeed(belt, 2.5)
  run(world, 0.2)
  const v = belt.body.velocity
  check('水平带：带速只有 x 分量', near(v.y, 0, 0.02) && near(v.x, 2.5, 0.02), `v = (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`)

  world.setAngle(belt, 30)
  run(world, 0.2)
  const t = deg(30)
  check(
    '倾角 30°：带速沿带面斜向上（vx、vy 都有）',
    near(v.x, 2.5 * Math.cos(t), 0.05) && near(v.y, 2.5 * Math.sin(t), 0.05),
    `v = (${v.x.toFixed(2)}, ${v.y.toFixed(2)})，应为 (${(2.5 * Math.cos(t)).toFixed(2)}, ${(2.5 * Math.sin(t)).toFixed(2)})`
  )
  world.clear()
}

/* --------------------------------------- 6. 存方案：带长、倾角、带速都要回来 */
{
  const world = worldOf()
  const belt = world.addPart('conveyor', { x: 0.4, z: 0 })
  world.setLength(belt, 5.2)
  world.setAngle(belt, 24)
  world.setBeltSpeed(belt, 3.1)
  const block = world.addPart('block', { x: -1.2, y: 1.8, z: 0 })
  world.placeOn(block, belt)
  const saved = world.snapshot()

  const world2 = worldOf()
  const out = world2.restore(saved)
  const belt2 = world2.handles.find(h => h.partId === 'conveyor')
  check('读回：器材件数一致', out.count === 2, `${out.count} 件`)
  check('读回：带长 5.2 m', near(belt2.opts.length ?? 0, 5.2, 0.01), `${belt2.opts.length}`)
  check('读回：倾角 24°', near(belt2.opts.angle ?? 0, 24, 0.01), `${belt2.opts.angle}°`)
  check('读回：带速 3.1 m/s', near(belt2.beltSpeed ?? 0, 3.1, 0.01), `${belt2.beltSpeed} m/s`)
  check(
    '读回：碰撞体半长与保存值一致',
    near(belt2.body.shapes[0].halfExtents?.x ?? 0, 2.6, 0.01),
    `半长 ${belt2.body.shapes[0].halfExtents?.x.toFixed(2)} m`
  )
  const block2 = world2.handles.find(h => h.partId === 'block')
  check(
    '读回：带上的物块仍在原来那一档高度（没掉到地上）',
    near(block2.body.position.y, block.body.position.y, 0.1) && block2.body.position.y > 0.5,
    `y = ${block2.body.position.y.toFixed(2)} m（原 ${block.body.position.y.toFixed(2)}）`
  )
  world.clear()
  world2.clear()
}

/* ------------------------------------------------------------------ 汇总 */
const passed = results.filter(r => r.ok).length
for (const r of results) console.log(`${r.ok ? '  ✓' : '  ✗'} ${r.name}${r.detail ? ` — ${r.detail}` : ''}`)
console.log(`\n传送带长度/倾角自检：${passed}/${results.length} 通过`)
if (passed !== results.length) process.exitCode = 1
