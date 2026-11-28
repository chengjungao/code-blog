/**
 * 自由搭建「器材组合」的数值自检：贴合到表面 / 固连成整体。
 *
 * 组合这块最容易「看着像对的、其实错位」：物块浮在斜面上面 3 cm、
 * 小车悬空 12 cm、固连之后加速度按一件算……都不用截图能看出来。
 * 这里全部用几何量与理论值对账。
 *
 * 运行：node scripts/lab-place-check.mjs
 */

import * as THREE from 'three'
import { createFreeWorld } from '../src/lab/free/world.js'

const results = []
function check(name, ok, detail) {
  results.push({ name, ok, detail })
}

/** 最小 kit，但几何尺寸必须和 parts.js 一致 —— 射线读的是几何，尺寸不对就全错 */
function makeKit() {
  const root = new THREE.Group()
  const box = (w, h, d) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial())
    root.add(mesh)
    return mesh
  }
  const ball = (color, label, radius = 0.34) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), new THREE.MeshStandardMaterial())
    mesh.userData.label = label
    root.add(mesh)
    return mesh
  }
  /** 与 scene3d.js 的 kit.cart 同尺寸：车身 1.15×0.32×0.75，轮心 y=-0.23 半径 0.17 */
  const cart = () => {
    const group = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, 0.75), new THREE.MeshStandardMaterial())
    group.add(body)
    for (const x of [-0.36, 0.36]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 16), new THREE.MeshStandardMaterial())
      wheel.rotation.z = Math.PI / 2
      wheel.position.set(x, -0.23, 0)
      group.add(wheel)
    }
    root.add(group)
    return group
  }
  return { root, box, ball, cart }
}

function run(world, seconds, onFrame, dt = 1 / 60) {
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps; i++) {
    world.step(dt)
    world.sync()
    onFrame?.((i + 1) * dt)
  }
}

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z

/* ------------------------------------------------ 1. 物块放到斜面上 */

{
  const root = new THREE.Group()
  const world = createFreeWorld({ kit: makeKit(), root })
  const incline = world.addPart('incline', { x: -1.2, z: 0 })
  world.setAngle(incline, 30)
  const block = world.addPart('block', { x: 0.6, y: 1.0, z: 0 })

  const res = world.placeOn(block, incline)
  check('贴合：物块放到斜面成功', !res.error, res.error || 'ok')

  const theta = (30 * Math.PI) / 180
  const normal = new THREE.Vector3(Math.sin(theta), Math.cos(theta), 0)
  const centre = incline.body.position
  // 斜面上表面的中心点：质心 + 0.08 × 法线（板厚一半）
  const surface = new THREE.Vector3(centre.x, centre.y, centre.z).addScaledVector(normal, 0.08)

  const bp = block.body.position
  const gap = dot(new THREE.Vector3(bp.x - surface.x, bp.y - surface.y, bp.z - surface.z), normal)
  check(
    '贴合：物块底面正好贴在斜面上（间距 = 半高 0.31）',
    Math.abs(gap - 0.31) < 0.012,
    `沿法线距离 ${gap.toFixed(4)} m，理论 0.310`
  )

  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(
    new THREE.Quaternion(block.body.quaternion.x, block.body.quaternion.y, block.body.quaternion.z, block.body.quaternion.w)
  )
  check(
    '贴合：物块跟着斜面倾斜 30°',
    up.distanceTo(normal) < 0.02,
    `物块上方向 (${up.x.toFixed(2)}, ${up.y.toFixed(2)}, ${up.z.toFixed(2)})，斜面法线 (${normal.x.toFixed(2)}, ${normal.y.toFixed(2)}, ${normal.z.toFixed(2)})`
  )

  const x0 = bp.x
  const y0 = bp.y
  run(world, 0.8)
  const dx = block.body.position.x - x0
  const dy = block.body.position.y - y0
  // 30° 斜面、μ≈0.4：tan30 = 0.58 > 0.4，物块本来就该下滑（课本的 tanθ > μ 判据）
  check(
    '贴合：30° 斜面 μ≈0.4 时物块下滑（tanθ > μ）',
    Math.hypot(dx, dy) > 0.1 && dy < -0.05,
    `Δx=${dx.toFixed(3)} Δy=${dy.toFixed(3)} m`
  )
  check(
    '下滑过程中没有陷进斜面',
    Math.abs(
      dot(
        new THREE.Vector3(
          block.body.position.x - surface.x,
          block.body.position.y - surface.y,
          block.body.position.z - surface.z
        ),
        normal
      ) - 0.31
    ) < 0.05,
    '沿法线偏差 < 5 cm'
  )
  world.clear()
}

/* ---------------------------- 1a-2. 斜面倾角扫过临界角 arctan(μ) 才滑 */

{
  const slideAt = angle => {
    const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
    const incline = world.addPart('incline', { x: 0, z: 0 })
    world.setAngle(incline, angle)
    const block = world.addPart('block', { x: 0, y: 1.4, z: 0 })
    world.placeOn(block, incline)
    const p0 = block.body.position.clone()
    run(world, 1.0)
    const moved = Math.hypot(block.body.position.x - p0.x, block.body.position.y - p0.y)
    world.clear()
    return moved
  }
  const hold15 = slideAt(15)
  const slip30 = slideAt(30)

  check('临界角以下（15°）物块站得住', hold15 < 0.05, `位移 ${hold15.toFixed(3)} m`)
  check('临界角以上（30°）物块确实下滑', slip30 > 0.4, `位移 ${slip30.toFixed(3)} m`)
  check(
    '摩擦已标定到真实量级（不是旧版「焊死」行为）',
    hold15 < 0.05 && slip30 > 0.4 && slip30 > hold15 * 8,
    `15° 时 ${hold15.toFixed(3)} m，30° 时 ${slip30.toFixed(3)} m`
  )
}

/* ---------------------------------- 1b. 小球放到斜面上（单接触点，会滚下来） */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const incline = world.addPart('incline', { x: 0, z: 0 })
  world.setAngle(incline, 30)
  const ball = world.addPart('ball', { x: 0, y: 1.4, z: 0 })
  const res = world.placeOn(ball, incline)
  check('贴合：小球放到斜面成功', !res.error, res.error || 'ok')

  const theta = (30 * Math.PI) / 180
  const normal = new THREE.Vector3(Math.sin(theta), Math.cos(theta), 0)
  const centre = new THREE.Vector3(incline.body.position.x, incline.body.position.y, incline.body.position.z)
  const surface = centre.clone().addScaledVector(normal, 0.08)
  const gap = dot(new THREE.Vector3(ball.body.position.x, ball.body.position.y, ball.body.position.z).sub(surface), normal)
  check('贴合：小球球心距斜面 = 半径 0.34', Math.abs(gap - 0.34) < 0.02, `沿法线距离 ${gap.toFixed(3)} m`)

  const p0 = ball.body.position.clone()
  run(world, 1.0)
  const moved = Math.hypot(ball.body.position.x - p0.x, ball.body.position.y - p0.y)
  check('小球沿斜面滚下去了（单接触点摩擦正常）', moved > 0.3, `1 s 位移 ${moved.toFixed(2)} m`)
  check('小球滚动时没有穿模', ball.body.position.y > 0.1, `y=${ball.body.position.y.toFixed(2)} m`)
  world.clear()
}

/* ------------------------------------------------ 2. 物块放到桌面上 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const table = world.addPart('table', { x: 0, y: 0, z: 0 })
  const block = world.addPart('block', { x: 0.2, y: 1.6, z: 0 })
  const res = world.placeOn(block, table)
  check('贴合：物块放到桌面成功', !res.error, res.error || 'ok')
  check(
    '贴合：桌面高度 0.83 + 半高 0.31',
    Math.abs(block.body.position.y - (0.83 + 0.31)) < 0.012,
    `y=${block.body.position.y.toFixed(3)} m，理论 1.140`
  )
  run(world, 0.6)
  check(
    '放在桌面上不会掉下去',
    Math.abs(block.body.position.y - (0.83 + 0.31)) < 0.02,
    `1 s 后 y=${block.body.position.y.toFixed(3)} m`
  )
  world.clear()
}

/* ------------------------------------------- 3. 物块放到小车上（承重点） */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const cart = world.addPart('cart', { x: -1.0, y: 0.42, z: 0 })
  run(world, 0.8)

  const cartY = cart.body.position.y
  check('小车：车轮落地，质心高度 0.40 m', Math.abs(cartY - 0.4) < 0.02, `y=${cartY.toFixed(3)} m`)

  // 车床上表面必须等于视觉车身顶面：以前一块 0.8 m 高的碰撞盒 + offsetY 补偿，
  // 结果小车悬空 12 cm、物块放上去浮着 —— 这条断言就是防它回潮
  const probe = new THREE.Raycaster(new THREE.Vector3(-1.0, 8, 0), new THREE.Vector3(0, -1, 0))
  cart.mesh.updateWorldMatrix(true, true)
  const hits = probe.intersectObject(cart.mesh, true)
  const bedWorld = hits.length ? hits[0].point.y : NaN
  check(
    '小车：视觉车身顶面 = 物理床面（不再悬空/下陷）',
    Math.abs(bedWorld - (cartY + 0.16)) < 0.01,
    `视觉 ${bedWorld.toFixed(3)} m，物理 ${(cartY + 0.16).toFixed(3)} m`
  )

  const block = world.addPart('block', { x: -1.0, y: 1.0, z: 0 })
  const res = world.placeOn(block, cart)
  check('贴合：物块放到小车上成功', !res.error, res.error || 'ok')
  check(
    '贴合：物块落在车床上（床面 + 半高）',
    Math.abs(block.body.position.y - (cartY + 0.16 + 0.31)) < 0.015,
    `y=${block.body.position.y.toFixed(3)} m，理论 ${(cartY + 0.16 + 0.31).toFixed(3)}`
  )

  run(world, 1.0)
  check(
    '物块在小车上站稳（1 s 后仍在床上）',
    Math.abs(block.body.position.y - (cart.body.position.y + 0.47)) < 0.02,
    `物块 ${block.body.position.y.toFixed(3)} m / 车 ${cart.body.position.y.toFixed(3)} m`
  )
  world.clear()
}

/* --------------------------------------------- 4. 物块叠物块（动态承载） */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const lower = world.addPart('block', { x: 0, y: 0.4, z: 0 })
  run(world, 0.6)
  const upper = world.addPart('block', { x: 0, y: 1.2, z: 0 })
  const res = world.placeOn(upper, lower)
  check('贴合：物块叠到另一个物块上', !res.error, res.error || 'ok')
  check(
    '叠放：上块质心 = 下块顶面 + 半高',
    Math.abs(upper.body.position.y - (lower.body.position.y + 0.62)) < 0.015,
    `上 ${upper.body.position.y.toFixed(3)} / 下 ${lower.body.position.y.toFixed(3)}`
  )
  world.clear()
}

/* ------------------------------------------------------- 5. 固连成整体 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const cart = world.addPart('cart', { x: 0, y: 0.42, z: 0 })
  const block = world.addPart('block', { x: 0, y: 1.2, z: 0 })
  run(world, 0.5)

  const res = world.weld(block, cart)
  check('固连：物块与小车固连成功', !res.error, res.error || 'ok')
  check('固连：质量合并到承载件（4 + 2 = 6 kg）', Math.abs(cart.body.mass - 6) < 1e-6, `m车=${cart.body.mass.toFixed(2)} kg`)
  check('固连：被固连件质量读数仍是 2 kg', Math.abs(world.massOf(block) - 2) < 1e-6, `m物=${world.massOf(block).toFixed(2)} kg`)
  check('固连：承载件的质量读数仍是它自己的 4 kg', Math.abs(world.massOf(cart) - 4) < 1e-6, `m车读数=${world.massOf(cart).toFixed(2)} kg`)

  const gap0 = block.body.position.y - cart.body.position.y
  run(world, 0.6)
  check('固连：静止时不下坠、不漂移', Math.abs(block.body.position.y - cart.body.position.y - gap0) < 1e-4, `相对高度 ${(block.body.position.y - cart.body.position.y).toFixed(4)} m`)

  // 给整体一个持续的推力：物块必须与小车同步位移（刚性），而不是被甩下来。
  // 推力取大一点：cannon 的粘性很强（2 kg 物块启动门槛实测 ~25 N），小力根本推不动
  const z0 = cart.body.position.z
  const bz0 = block.body.position.z
  world.select(cart)
  run(world, 0.6, () => world.applyForce(0, 200))
  const dz = cart.body.position.z - z0
  const bdz = block.body.position.z - bz0
  check('固连：一起运动（位移差 < 1 mm）', Math.abs(dz - bdz) < 1e-3, `车 Δz=${dz.toFixed(3)}，物块 Δz=${bdz.toFixed(3)}`)
  check('固连：整体确实被推动了', dz > 0.2, `Δz=${dz.toFixed(3)} m`)

  // 断开后要能恢复成独立刚体
  world.removeLink(world.links[0])
  check('断开固连：质量还回物块', Math.abs(block.body.mass - 2) < 1e-6 && Math.abs(cart.body.mass - 4) < 1e-6, `m物=${block.body.mass} m车=${cart.body.mass}`)
  check('断开固连：物块恢复动力学', block.body.type === 1, `type=${block.body.type}`)
  world.clear()
}

/* ------------------------------------------------------ 6. 边界与错误路径 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const incline = world.addPart('incline', { x: 0, z: 0 })
  const block = world.addPart('block', { x: 0, y: 1.0, z: 0 })

  check('贴合：静置装置不能当被放的那件', !!world.placeOn(incline, block).error, world.placeOn(incline, block).error)
  check('贴合：不能放在自己身上', !!world.placeOn(block, block).error, world.placeOn(block, block).error)
  check('固连：静置装置不需要固连', !!world.weld(block, incline).error, world.weld(block, incline).error)
  check('连接：贴合/固连不走普通 connect 入口', !!world.connect('place', block, incline).error, world.connect('place', block, incline).error)
  check('落地高度：小车 0.40 m / 物块 0.31 m / 小球 0.34 m', Math.abs(world.sitHeight(block.part) - 0.31) < 1e-6 && Math.abs(world.sitHeight(world.addPart('ball', { x: 3, y: 1, z: 0 }).part) - 0.34) < 1e-6, 'sitHeight 与半高一致')
  world.clear()
}

/* ------------------------------------------------------------------ 汇总 */

const passed = results.filter(item => item.ok).length
for (const item of results) {
  console.log(`${item.ok ? '  ✓' : '  ✗'} ${item.name}\n      ${item.detail}`)
}
console.log(`\n${passed}/${results.length} 通过`)
if (passed !== results.length) process.exitCode = 1
