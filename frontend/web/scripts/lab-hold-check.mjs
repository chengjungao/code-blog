/**
 * 自由搭建「摆放模式（受力 0）」的数值对账
 *
 * 摆放阶段重力必须是 0：器材要能悬在原地、斜面上不下滑、固连件不散架，
 * 点「开始受力」之后才按 ½gt²、mg·sinθ 这些课本公式动起来。
 *
 * 运行：node scripts/lab-hold-check.mjs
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
    // 小车要给一块真几何：贴合走的是对 mesh 打射线，空 Group 打不到东西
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

/* ------------------------------------------------ 1. 悬空的器材在摆放模式下不掉 */

{
  const world = worldOf()
  const ball = world.addPart('ball', { x: 0, y: 3, z: 0 })
  world.setGravity(false)
  check('关重力后 world.gravity 清零', world.gravityOn === false, `gravityOn = ${world.gravityOn}`)

  const y0 = ball.body.position.y
  run(world, 1)
  // 零重力 + 没有支撑，1 s 后必须停在原地：这是「先摆稳」的前提
  check('悬空小球在摆放模式下 1 s 内不掉', near(ball.body.position.y, y0, 0.002), `Δy = ${((ball.body.position.y - y0) * 1000).toFixed(1)} mm`)

  // 摆放模式受力就是 0：面板上不该还挂着一个 mg
  check('摆放模式下受力为空（重力项被关掉）', world.forcesOf(ball).length === 0, `受力条目 ${world.forcesOf(ball).length} 个`)
  check('摆放模式下受力箭头为空', world.forceArrows(ball).length === 0, `箭头 ${world.forceArrows(ball).length} 根`)

  // 放手：自由落体 0.5 s 应落下 ½gt²
  world.setGravity(true)
  run(world, 0.5)
  const drop = y0 - ball.body.position.y
  const theory = 0.5 * G * 0.25
  check('点开始受力后自由落体 h = ½gt²', near(drop, theory, 0.1), `下落 ${drop.toFixed(2)} m（理论 ${theory.toFixed(2)}）`)
  check('放手后重力项恢复', world.forcesOf(ball).some(item => item.id === 'gravity'), '受力面板重新出现 mg')
  world.clear()
}

/* ------------------------------------------------ 2. 冻结时正在下落的器材当场停住 */

{
  const world = worldOf()
  const ball = world.addPart('ball', { x: 0, y: 3, z: 0 })
  run(world, 0.3)
  const fallSpeed = Math.abs(ball.body.velocity.y)
  world.setGravity(false)
  const yHold = ball.body.position.y
  run(world, 0.5)
  check('冻结时残余速度被清零', near(ball.body.velocity.y, 0, 1e-6) && fallSpeed > 2, `冻结前 v = ${fallSpeed.toFixed(2)} m/s → 之后 ${ball.body.velocity.y.toFixed(3)}`)
  check('冻结后位置不再变化', near(ball.body.position.y, yHold, 0.002), `Δy = ${((ball.body.position.y - yHold) * 1000).toFixed(1)} mm`)
  world.clear()
}

/* ------------------------------------------------ 3. 斜面上的物块：摆放时站得住，放手才滑 */

{
  const world = worldOf()
  const incline = world.addPart('incline', { x: 0, z: 0 })
  world.setAngle(incline, 35) // 35° > arctan(0.4)≈22°，现实中一定下滑
  world.setGravity(false)
  const block = world.addPart('block', { x: 0, y: 1.9, z: 0 })
  world.placeOn(block, incline)
  const x0 = block.body.position.x
  const y0 = block.body.position.y
  run(world, 1)
  const shift = Math.hypot(block.body.position.x - x0, block.body.position.y - y0)
  check('35° 斜面：摆放模式下物块不滑', shift < 0.003, `1 s 位移 ${(shift * 1000).toFixed(1)} mm`)

  world.setGravity(true)
  run(world, 1)
  const slide = Math.hypot(block.body.position.x - x0, block.body.position.y - y0)
  check('35° 斜面：放手后按 tanθ>μ 下滑', slide > 0.6, `1 s 下滑 ${slide.toFixed(2)} m`)
  world.clear()
}

/* ------------------------------------------------ 4. 物块固连在小车上：摆放不散，放手一起走 */

{
  const world = worldOf()
  world.setGravity(false)
  const cart = world.addPart('cart', { x: -2.6, y: 0.3, z: 0 })
  const cargo = world.addPart('block', { x: -2.6, y: 1.2, z: 0 })
  world.placeOn(cargo, cart)
  world.weld(cargo, cart)
  const rel0 = {
    x: cargo.body.position.x - cart.body.position.x,
    y: cargo.body.position.y - cart.body.position.y
  }
  run(world, 1)
  const rel1 = {
    x: cargo.body.position.x - cart.body.position.x,
    y: cargo.body.position.y - cart.body.position.y
  }
  check(
    '摆放模式：固连件与小车相对位置不变',
    near(rel1.x, rel0.x, 0.003) && near(rel1.y, rel0.y, 0.003),
    `Δ = (${((rel1.x - rel0.x) * 1000).toFixed(1)}, ${((rel1.y - rel0.y) * 1000).toFixed(1)}) mm`
  )

  // 放手后整体 6 kg，F = 30 N 超过 μmg ≈ 23.5 N，应该一起加速
  world.setGravity(true)
  world.select(cart)
  world.applyForce(0, 30)
  run(world, 0.5)
  const vCart = cart.body.velocity.z
  const vCargo = cargo.body.velocity.z
  check('放手后物块跟着小车一起动（固连没被冻结破坏）', near(vCart, vCargo, 1e-6) && vCart > 0.5, `v车 = ${vCart.toFixed(2)} / v货 = ${vCargo.toFixed(2)} m/s`)
  const rel2 = cargo.body.position.y - cart.body.position.y
  check('运动中物块仍贴在车身上', near(rel2, rel1.y, 0.01), `相对高度 ${rel2.toFixed(3)} m（摆放时 ${rel1.y.toFixed(3)}）`)
  world.clear()
}

/* ------------------------------------------------ 5. 摆放模式下加器材不落地 */

{
  const world = worldOf()
  world.setGravity(false)
  // 从 4 m 高加进来，摆放模式就该待在 4 m
  const block = world.addPart('block', { x: 0, y: 4, z: 0 })
  run(world, 1)
  check('摆放模式下新加的器材留在摆放高度', near(block.body.position.y, 4, 0.02), `y = ${block.body.position.y.toFixed(2)} m`)
  world.clear()
}

/* ------------------------------------------------------------------ 汇总 */

const failed = results.filter(item => !item.ok)
for (const item of results) console.log(`${item.ok ? '  ok  ' : ' FAIL '} ${item.name} —— ${item.detail}`)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) process.exit(1)
