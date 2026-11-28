/**
 * 自由搭建「真实受力 / 初速度 / 摩擦可调」的数值对账
 *
 * 判断依据全部是课本公式：N = mg、f = μN、f = mg·sinθ、T = mg、平抛 x = v₀t。
 * 引擎报出来的每个牛顿都要能对上账，否则受力箭头就是画着好看而已。
 *
 * 运行：node scripts/lab-force-check.mjs
 */

import * as THREE from 'three'
import { createFreeWorld } from '../src/lab/free/world.js'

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
    cart: () => { const g = new THREE.Group(); root.add(g); return g }
  }
}

const worldOf = () => createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
const DT = 1 / 60
function run(world, seconds) {
  for (let i = 0; i < Math.round(seconds / DT); i++) world.step(DT)
}
const forceById = (list, id) => list.find(item => item.id === id)

/* ------------------------------------------------- 1. 平地上的支持力与摩擦 */

{
  const world = worldOf()
  const block = world.addPart('block', { x: 0, y: 0.4, z: 0 })
  world.select(block) // 选中即观察：每子步唤醒，接触力才有真值
  run(world, 2)
  const normal = forceById(world.forcesOf(block), 'normal')
  check('静止物块：N = mg', normal && near(normal.mag, 2 * G, 0.4), `N = ${normal?.mag.toFixed(2)} N（mg = ${(2 * G).toFixed(1)}）`)

  // 箭头长度按重力归一到 1 m：二力平衡时两根箭头必须一样长
  const arrows = world.forceArrows(block)
  const arrowOf = id => arrows.find(item => item.id === id)
  check(
    '受力箭头：二力平衡时支持力与重力等长',
    arrowOf('normal') && near(arrowOf('normal').length, arrowOf('gravity').length, 0.02),
    `N 箭头 ${arrowOf('normal')?.length.toFixed(3)} m / mg 箭头 ${arrowOf('gravity')?.length.toFixed(3)} m`
  )

  world.applyForce(0, 6) // 低于 μmg = 7.84，推不动
  run(world, 1.5)
  const still = forceById(world.forcesOf(block), 'friction')
  check('静止物块：f 正好抵住 6 N 的外力', still && near(still.mag, 6, 0.4), `f = ${still?.mag.toFixed(2)} N`)
  check('摩擦力方向与外力相反', still && still.dir[2] < -0.6, `f 方向 z = ${still?.dir[2].toFixed(2)}（外力沿 +z）`)

  world.applyForce(0, 20) // 超过上限，开始滑动
  run(world, 1)
  const sliding = forceById(world.forcesOf(block), 'friction')
  const upLimit = 0.4 * 2 * G
  check('滑动摩擦：f = μmg', sliding && near(sliding.mag, upLimit, 0.8), `f = ${sliding?.mag.toFixed(2)} N（μmg = ${upLimit.toFixed(2)}）`)
  world.clear()
}

/* ------------------------------------------------------- 2. 斜面上的分解 */

for (const deg of [15, 20]) {
  const world = worldOf()
  const incline = world.addPart('incline', { x: 0, z: 0 })
  world.setAngle(incline, deg)
  const block = world.addPart('block', { x: 0, y: 1.6, z: 0 })
  world.placeOn(block, incline)
  world.select(block)
  run(world, 2)
  const theta = (deg * Math.PI) / 180
  const normal = forceById(world.forcesOf(block), 'normal')
  const friction = forceById(world.forcesOf(block), 'friction')
  check(
    `${deg}° 斜面静止：N = mg·cosθ`,
    normal && near(normal.mag, 2 * G * Math.cos(theta), 0.6),
    `N = ${normal?.mag.toFixed(2)} N（理论 ${(2 * G * Math.cos(theta)).toFixed(2)}）`
  )
  check(
    `${deg}° 斜面静止：f = mg·sinθ`,
    friction && near(friction.mag, 2 * G * Math.sin(theta), 0.6),
    `f = ${friction?.mag.toFixed(2)} N（理论 ${(2 * G * Math.sin(theta)).toFixed(2)}）`
  )
  const arrows = world.forceArrows(block)
  const normalArrow = arrows.find(item => item.id === 'normal')
  check(
    `${deg}° 斜面：支持力箭头按 cosθ 缩短`,
    normalArrow && near(normalArrow.length, Math.cos(theta), 0.03),
    `箭头长 ${normalArrow?.length.toFixed(3)} m（cos${deg}° = ${Math.cos(theta).toFixed(3)}）`
  )
  world.clear()
}

/* ------------------------------------------- 3. 临界角 tanθ = μ（μ=0.4 → 21.8°） */

{
  const slideAt = deg => {
    const world = worldOf()
    const incline = world.addPart('incline', { x: 0, z: 0 })
    world.setAngle(incline, deg)
    const block = world.addPart('block', { x: 0, y: 1.6, z: 0 })
    world.placeOn(block, incline)
    world.select(block)
    const y0 = block.body.position.y
    run(world, 1.2)
    const drop = y0 - block.body.position.y
    world.clear()
    return drop
  }
  const hold = slideAt(20)
  const slide = slideAt(26)
  check('20° < 临界角：物块站得住', hold < 0.06, `下滑 ${hold.toFixed(3)} m`)
  check('26° > 临界角：物块下滑', slide > 0.25, `下滑 ${slide.toFixed(3)} m`)
}

/* --------------------------------------------------- 4. 绳吊物体：T = mg */

{
  const world = worldOf()
  const stand = world.addPart('stand', { x: 0, z: 0 })
  const weight = world.addPart('weight', { x: 1.0, y: 1.6, z: 0 })
  world.connect('rope', stand, weight)
  world.select(weight)
  run(world, 2)
  const tension = forceById(world.forcesOf(weight), 'tension')
  check('绳吊砝码：T = mg', tension && near(tension.mag, 0.5 * G, 1.2), `T = ${tension?.mag.toFixed(2)} N（mg = ${(0.5 * G).toFixed(1)}）`)
  check('绳拉力方向朝上', tension && tension.dir[1] > 0.7, `T 方向 y = ${tension?.dir[1].toFixed(2)}`)
  const tensionArrow = world.forceArrows(weight).find(item => item.id === 'tension')
  check(
    '受力箭头：绳拉力与重力等长（T = mg）',
    tensionArrow && near(tensionArrow.length, 1, 0.12),
    `T 箭头 ${tensionArrow?.length.toFixed(3)} m（mg 箭头 1.000）`
  )
  world.clear()
}

/* --------------------------------------------------------- 5. 摩擦系数可调 */

{
  const pushWith = (mu, force) => {
    const world = worldOf()
    world.setFriction(mu)
    const block = world.addPart('block', { x: 0, y: 0.4, z: 0 })
    world.select(block)
    run(world, 0.6)
    world.applyForce(0, force)
    const z0 = block.body.position.z
    run(world, 1.2)
    const moved = block.body.position.z - z0
    world.clear()
    return moved
  }
  const slippery = pushWith(0.1, 6)
  const sticky = pushWith(0.8, 12)
  check('μ = 0.1：6 N 就能推动', slippery > 0.3, `Δz = ${slippery.toFixed(2)} m`)
  check('μ = 0.8：12 N 推不动', sticky < 0.08, `Δz = ${sticky.toFixed(3)} m`)

  const world = worldOf()
  const before = world.friction
  world.setFriction(0.65)
  check('摩擦系数能读回设置值', near(world.friction, 0.65, 1e-6), `${before} → ${world.friction}`)
  world.clear()
}

/* --------------------------------------------------------- 6. 初速度与重放 */

{
  const world = worldOf()
  // 空中水平抛出：从 3 m 高、3 m/s 水平，球心落到 0.34 m 时着地
  const ball = world.addPart('ball', { x: 0, y: 3, z: 0 })
  world.select(ball)
  world.setLaunch(ball, 3, 0)
  check('初速度立即生效', near(ball.body.velocity.x, 3, 0.05), `vx = ${ball.body.velocity.x.toFixed(2)} m/s`)

  const x0 = ball.body.position.x
  run(world, 0.2)
  const vx = ball.body.velocity.x
  check('水平方向不受力：vx 保持不变', near(vx, 3, 0.15), `0.2 s 后 vx = ${vx.toFixed(2)} m/s`)
  check('水平位移 x = v₀t', near(ball.body.position.x - x0, 0.6, 0.08), `Δx = ${(ball.body.position.x - x0).toFixed(3)} m`)

  let landedX = null
  for (let i = 0; i < 300 && landedX === null; i++) {
    world.step(DT)
    if (ball.body.position.y <= 0.36) landedX = ball.body.position.x
  }
  const tFall = Math.sqrt((2 * (3 - 0.34)) / G)
  const range = x0 + 3 * tFall
  check(
    '平抛水平射程 x = v₀·√(2h/g)',
    landedX !== null && near(landedX, range, 0.2),
    `x = ${landedX?.toFixed(2)} m（理论 ${range.toFixed(2)}，落地耗时 ${tFall.toFixed(2)} s）`
  )

  // 重置后自动再抛一次
  world.reset()
  check('重置：回到起点并重新获得初速度', near(ball.body.velocity.x, 3, 0.05) && near(ball.body.position.x, x0, 0.02), `vx = ${ball.body.velocity.x.toFixed(2)}，x = ${ball.body.position.x.toFixed(2)}`)
  world.clear()
}

/* ------------------------------------------------ 6.5 物理时间与画面时间对齐 */

{
  const world = worldOf()
  const ball = world.addPart('ball', { x: 0, y: 5, z: 0 })
  const y0 = ball.body.position.y
  run(world, 0.5)
  const drop = y0 - ball.body.position.y
  // 每帧必须跑满 round(dt / 固定步长) 个子步，否则物理会比画面慢
  check('自由落体：0.5 s 下落 ½gt² = 1.23 m', near(drop, 0.5 * G * 0.25, 0.12), `下落 ${drop.toFixed(3)} m`)
  world.clear()
}

/* ------------------------------------------------ 7. 斜面改倾角，物块跟着走 */
{
  const world = worldOf()
  const incline = world.addPart('incline', { x: 0, z: 0 })
  world.setAngle(incline, 15)
  const block = world.addPart('block', { x: 0, y: 1.6, z: 0 })
  world.placeOn(block, incline)
  world.select(block)
  run(world, 1)

  /** 物块中心换到斜面局部坐标：局部 y 应等于「板半厚 + 物块半高」 */
  const localY = () => {
    const q = incline.body.quaternion
    const inv = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert()
    return new THREE.Vector3(block.body.position.x - incline.body.position.x, block.body.position.y - incline.body.position.y, block.body.position.z - incline.body.position.z).applyQuaternion(inv).y
  }
  const want = 0.08 + 0.31
  const y15 = localY()
  check('15° 时物块贴在斜面表面', Math.abs(y15 - want) < 0.05, `局部 y = ${y15.toFixed(3)}（应为 ${want.toFixed(2)}）`)

  world.setAngle(incline, 35)
  const y35 = localY()
  // 倾角一变，物块必须重新贴到新姿态的表面上，而不是留在旧位置穿模/悬空
  check('改倾角后物块重新贴面（不悬空、不穿模）', Math.abs(y35 - want) < 0.06, `局部 y = ${y35.toFixed(3)}（应为 ${want.toFixed(2)}）`)
  world.clear()
}

/* ------------------------------------------------------------------ 汇总 */

const failed = results.filter(item => !item.ok)
for (const item of results) console.log(`${item.ok ? '  ok  ' : ' FAIL '} ${item.name} —— ${item.detail}`)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) process.exit(1)
