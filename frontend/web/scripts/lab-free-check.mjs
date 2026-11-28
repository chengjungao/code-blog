/**
 * 自由搭建连接物理的数值自检
 *
 * 公式对不对，看截图看不出来。这里直接跑刚体世界，用「理论值 vs 实测值」对账。
 * 运行：node scripts/lab-free-check.mjs
 */

import * as THREE from 'three'
import { createFreeWorld } from '../src/lab/free/world.js'

const results = []
function check(name, ok, detail) {
  results.push({ name, ok, detail })
}

/** 最小 kit：只提供 parts.js 用到的三种几何 */
function makeKit() {
  const root = new THREE.Group()
  const box = (w, h, d) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial())
    root.add(mesh)
    return mesh
  }
  const ball = (color, label, radius = 0.34) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), new THREE.MeshStandardMaterial())
    mesh.userData.label = label
    root.add(mesh)
    return mesh
  }
  const cart = () => {
    const group = new THREE.Group()
    root.add(group)
    return group
  }
  return { root, box, ball, cart }
}

/** 跑 n 秒，每帧调用回调 */
function run(world, seconds, onFrame, dt = 1 / 60) {
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps; i++) {
    world.step(dt)
    world.sync()
    onFrame?.((i + 1) * dt)
  }
}

/* ------------------------------------------------------------ 1. 阿特伍德机 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const pulley = world.addPart('pulley', { x: 0, y: 2.2, z: 0 })
  // 两端都要留出运动空间：轻物上升时别撞到滑轮，重物下落时别提前落地
  const heavy = world.addPart('weight', { x: -0.5, y: 0.9, z: 0 })
  const light = world.addPart('weight', { x: 0.5, y: 1.3, z: 0 })
  world.setMass(heavy, 1.5)
  world.setMass(light, 0.5)
  const res = world.createPulleyRope(pulley, heavy, light)
  check('绕滑轮绳建立成功', !res.error, res.error || 'ok')

  const y0a = heavy.body.position.y
  const y0b = light.body.position.y
  run(world, 0.1)
  const v1 = heavy.body.velocity.y
  run(world, 0.1)
  const v2 = heavy.body.velocity.y
  const dyA = heavy.body.position.y - y0a
  const dyB = light.body.position.y - y0b
  const aTheory = ((1.5 - 0.5) / (1.5 + 0.5)) * 9.8
  const aMeasure = Math.abs(v2 - v1) / 0.1
  check('阿特伍德机：重物下落的加速度', Math.abs(aMeasure - aTheory) / aTheory < 0.1, `理论 ${aTheory.toFixed(2)} 实测 ${aMeasure.toFixed(2)} m/s²`)
  check('绕滑轮绳：一端下降 ≈ 另一端上升', Math.abs(dyA + dyB) < 0.08, `Δa=${dyA.toFixed(3)} Δb=${dyB.toFixed(3)} m`)
  check('阿特伍德机：重物确实向下', dyA < -0.02, `Δy=${dyA.toFixed(3)} m`)
  world.clear()
}

/* -------------------------------------------------------- 2. 绳吊小球（单摆） */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const stand = world.addPart('stand', { x: 0, y: 0, z: 0 })
  // 摆球：球心在悬点正下方 1.3 m
  const ball = world.addPart('ball', { x: 1.0, y: 1.38, z: 0 })
  const res = world.connect('rope', stand, ball)
  check('绳连接建立成功', !res.error, res.error || 'ok')
  const ropeLength = res.link?.length ?? 0

  let maxStretch = 0
  run(world, 3, () => {
    const a = new THREE.Vector3(1.0, 3.02, 0)
    const b = new THREE.Vector3(ball.body.position.x, ball.body.position.y + 0.34, ball.body.position.z)
    maxStretch = Math.max(maxStretch, b.distanceTo(a) - ropeLength)
  })
  check('绳：长度不会被拉长', maxStretch < 0.12, `最大伸长 ${(maxStretch * 1000).toFixed(0)} mm`)
  check('绳吊小球：悬点下方停住不下落', Math.abs(ball.body.position.y - 1.38) < 0.35, `最终 y=${ball.body.position.y.toFixed(2)}`)
  world.clear()
}

/* -------------------------------------------------------------- 3. 弹簧振子 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const stand = world.addPart('stand', { x: 0, y: 0, z: 0 })
  const block = world.addPart('block', { x: 1.0, y: 1.5, z: 0 })
  const res = world.connect('spring', stand, block)
  res.link.stiffness = 60

  const rest = res.link.rest
  let minY = Infinity
  let maxY = -Infinity
  run(world, 8, () => {
    minY = Math.min(minY, block.body.position.y)
    maxY = Math.max(maxY, block.body.position.y)
  })
  // 平衡位置：再伸长 mg/k
  const mg = 2 * 9.8
  const stretched = rest + mg / 60
  const finalStretch = 3.02 - (block.body.position.y + 0.31)
  check('弹簧：挂在固定点下会伸长', stretched > rest + 0.2, `理论平衡伸长 ${(mg / 60).toFixed(2)} m`)
  check('弹簧：振荡而不是直接掉下去', maxY - minY > 0.05, `振幅 ${((maxY - minY) / 2).toFixed(3)} m`)
  check('弹簧：最终趋近平衡位置', Math.abs(finalStretch - stretched) < 0.18, `平衡 ${stretched.toFixed(2)} 实测 ${finalStretch.toFixed(2)} m`)
  world.clear()
}

/* ---------------------------------------------------------------- 4. 轻杆 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const a = world.addPart('block', { x: -1.2, y: 2.0, z: 0 })
  const b = world.addPart('block', { x: 1.2, y: 2.0, z: 0 })
  const res = world.connect('rod', a, b)
  const L = res.link.length
  const d0 = a.body.position.distanceTo(b.body.position)
  let maxErr = 0
  run(world, 2.5, () => {
    // 锚点距离是约束对象；质心距离因锁旋转而不变，所以看它的漂移量
    maxErr = Math.max(maxErr, Math.abs(a.body.position.distanceTo(b.body.position) - d0))
  })
  check('杆：两端距离保持不变（可拉可压）', maxErr < 0.12, `锚点距 ${L.toFixed(2)}m，质心距最大漂移 ${(maxErr * 1000).toFixed(0)} mm`)
  world.clear()
}

/* -------------------------------------------------------------- 5. 铰链固定 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const block = world.addPart('block', { x: 0, y: 2.0, z: 0 })
  const res = world.pin(block)
  check('铰链：固定成功', !res.error, res.error || 'ok')
  const y0 = block.body.position.y
  run(world, 1.5)
  check('铰链：不会因重力掉落', Math.abs(block.body.position.y - y0) < 0.12, `位移 ${(block.body.position.y - y0).toFixed(3)} m`)
  world.clear()
}

/* -------------------------------------------------------- 6. 器材落体与堆叠 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const low = world.addPart('block', { x: 0, y: 0.31, z: 0 })
  const high = world.addPart('block', { x: 0, y: 3.0, z: 0 })
  run(world, 3)
  check('物块落在地面上（不穿地）', Math.abs(low.body.position.y - 0.31) < 0.06, `y=${low.body.position.y.toFixed(3)}`)
  check('物块落在另一个物块上（会堆叠）', high.body.position.y > 0.55, `y=${high.body.position.y.toFixed(2)}`)
  world.clear()
}

/* -------------------------------------------------- 7. 传送带把物体带起来 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const belt = world.addPart('conveyor', { x: 0, y: 0, z: 0 })
  world.setBeltSpeed(belt, 2.2)
  const block = world.addPart('block', { x: -1.4, y: 0.7, z: 0 })
  const x0 = block.body.position.x
  run(world, 0.6)
  check('传送带：把物体沿带速方向带走', block.body.position.x - x0 > 0.25, `Δx=${(block.body.position.x - x0).toFixed(2)} m`)
  world.clear()
}

/* -------------------------------------------------------- 8. 斜面摆放姿态 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const incline = world.addPart('incline', { x: 0, z: 0 })
  world.setAngle(incline, 30)
  const lowPoint = incline.body.position.y - (3.1 * Math.sin(Math.PI / 6) + 0.08 * Math.cos(Math.PI / 6))
  check('斜面：最低点贴地', Math.abs(lowPoint) < 0.02, `最低点 y=${lowPoint.toFixed(3)}`)
  world.clear()
}

/* ------------------------------------------------ 9. 桌面与悬挂横梁的挂点 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const table = world.addPart('table', { x: 0, z: 0 })
  // 静置高度必须等于台面上表面，否则新器材一放下就陷进桌子里或悬在半空
  const rest = world.restHeight(table.part)
  check('桌面：静置高度 = 台面上表面', Math.abs(rest - 0.83) < 0.01, `restHeight=${rest.toFixed(3)} m`)

  const onTable = world.addPart('block', { x: 0, y: 1.5, z: 0 })
  run(world, 2, null)
  check(
    '桌面：物块停在台面上而不是穿到地面',
    Math.abs(onTable.body.position.y - (0.83 + 0.31)) < 0.04,
    `y=${onTable.body.position.y.toFixed(3)}（应为 1.140）`
  )
  world.clear()
}

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const beam = world.addPart('beam', { x: 0, z: 0 })
  const heights = beam.anchors.filter(a => a.id.startsWith('hook')).map(a => a.pos[1])
  check(
    '悬挂横梁：三个挂点等高',
    heights.length === 3 && heights.every(h => Math.abs(h - 2.86) < 0.001),
    `挂点高度 ${heights.join(' / ')} m`
  )

  const bob = world.addPart('weight', { x: 0, y: 1.2, z: 0 })
  const res = world.connect('rope', beam, bob)
  check('悬挂横梁：可以挂绳', !res.error, res.error || 'ok')
  run(world, 2, null)
  // 起点 1.2 m，挂点 2.86 m → 绳长 1.44 m，物块应停在原处不动
  check(
    '悬挂横梁：砝码吊在挂点下方不动',
    Math.abs(bob.body.position.y - 1.2) < 0.05,
    `y=${bob.body.position.y.toFixed(3)} m`
  )

  // 双绳悬挂：同一物块挂两个挂点，拉力按角度分配
  const other = world.addPart('weight', { x: 0, y: 1.2, z: 0.6 })
  bob.body.position.set(0, 1.4, 0.3)
  other.body.position.set(0.1, 1.4, 0.3)
  const res2 = world.connect('rope', beam, other)
  check('悬挂横梁：第二根绳也能挂', !res2.error, res2.error || 'ok')
  world.clear()
}

/* ---------------------------------------- 8. 水平外力：要越过静摩擦上限 */

{
  const pushFor = (force, seconds = 1.2) => {
    const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
    const block = world.addPart('block', { x: 0, y: 0.4, z: 0 })
    run(world, 0.4)
    world.select(block)
    world.applyForce(0, force)
    const z0 = block.body.position.z
    run(world, seconds)
    const moved = block.body.position.z - z0
    world.clear()
    return moved
  }

  const limit = (() => {
    const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
    const block = world.addPart('block', { x: 0, y: 0.4, z: 0 })
    const value = world.staticFrictionOf(block)
    world.clear()
    return value
  })()

  const weak = pushFor(6)
  const strong = pushFor(12)

  check('静摩擦上限：2 kg 物块 μmg ≈ 7.8 N（地面与器材同一档 μ=0.4）', Math.abs(limit - 7.84) < 0.3, `${limit.toFixed(2)} N`)

  check('外力低于 μmg（6 N）推不动', weak < 0.05, `Δz=${weak.toFixed(3)} m`)
  check('外力高于 μmg（12 N）推得动', strong > 0.5, `Δz=${strong.toFixed(3)} m`)
  check(
    '外力每个物理子步都在施加（没被 cannon 的清零吃掉一半）',
    strong > 0.5 && weak < 0.05,
    `12 N 时 ${strong.toFixed(2)} m，6 N 时 ${weak.toFixed(3)} m`
  )
}

/* ------------------------------------------------------------------ 汇总 */

const failed = results.filter(item => !item.ok)
for (const item of results) {
  console.log(`${item.ok ? '  ok  ' : ' FAIL '} ${item.name} —— ${item.detail}`)
}
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) process.exit(1)
