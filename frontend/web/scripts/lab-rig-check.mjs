/**
 * 自由搭建「方案保存 / 读回」的自检
 *
 * 判据很硬：存一遍、清空、再读回来，每一件器材的位置与朝向必须分毫不差，
 * 每一条连接（固连/绳/铰链/绕滑轮）都得在，而且读回来之后物理还得照课本跑 ——
 * 否则「保存」只是存了个摆设。
 *
 * 运行：node scripts/lab-rig-check.mjs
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

/** 搭一个有代表性的「复杂」台子：斜面 + 上面物块、小车 + 固连物块、绳吊砝码、铰链小球 */
function buildRig(world) {
  const incline = world.addPart('incline', { x: 0, z: 0 })
  world.setAngle(incline, 30)
  const block = world.addPart('block', { x: 0.6, y: 2.2, z: 0 })
  world.placeOn(block, incline)

  const cart = world.addPart('cart', { x: -2.6, y: 0.3, z: 0 })
  const cargo = world.addPart('block', { x: -2.6, y: 1.2, z: 0 })
  world.weld(cargo, cart)

  const stand = world.addPart('stand', { x: 2.4, z: 0 })
  const weight = world.addPart('weight', { x: 3.2, y: 1.9, z: 0 })
  world.connect('rope', stand, weight)

  const bob = world.addPart('ball', { x: -0.4, y: 2.6, z: 1.6 })
  world.pin(bob)

  world.setMass(incline, 3)
  world.setMass(block, 2)
  world.setFriction(0.3)
  world.select(block)
  return { incline, block, cart, cargo, stand, weight, bob }
}

/* ------------------------------------------------- 1. 存一遍 → 清空 → 读回 */

{
  const world = worldOf()
  buildRig(world)
  run(world, 0.5) // 让物块在 30° 斜面上滑一段：存的是「已经动过的」状态

  const before = world.handles.map(handle => ({
    partId: handle.partId,
    pos: handle.body.position.clone(),
    quat: handle.body.quaternion.clone(),
    mass: world.massOf(handle)
  }))
  const linkTypes = world.links.map(link => link.type).sort().join(',')
  const snapText = JSON.stringify(world.snapshot())

  check('方案能 JSON 序列化', typeof snapText === 'string' && snapText.length > 100, `${snapText.length} 字符`)
  check(
    '存的内容不含 [object Object]（存的是数值不是对象引用）',
    !snapText.includes('[object'),
    snapText.slice(0, 60) + '…'
  )

  world.clear()
  check('清空后场地是空的', world.handles.length === 0 && world.links.length === 0, `${world.handles.length} 件器材`)

  const out = world.restore(JSON.parse(snapText))
  check('读回成功', !out.error, out.error || `读回 ${out.count} 件器材`)

  const after = world.handles
  check('器材数量一致', after.length === before.length, `存 ${before.length} 件 / 读 ${after.length} 件`)
  const sameOrder = after.every((handle, i) => handle.partId === before[i].partId)
  check('器材种类与顺序一致', sameOrder, after.map(handle => handle.partId).join(' / '))

  const worst = after.reduce((max, handle, i) => {
    const d = Math.hypot(
      handle.body.position.x - before[i].pos.x,
      handle.body.position.y - before[i].pos.y,
      handle.body.position.z - before[i].pos.z
    )
    return Math.max(max, d)
  }, 0)
  check('每件器材的位置完全复原（< 1 mm）', worst < 1e-3, `最大偏差 ${(worst * 1000).toFixed(3)} mm`)

  const worstQuat = after.reduce((max, handle, i) => {
    const q = before[i].quat
    // 四元数 q 与 -q 是同一个朝向，取两种符号里较小的差
    const d1 = Math.abs(handle.body.quaternion.x - q.x) + Math.abs(handle.body.quaternion.y - q.y) + Math.abs(handle.body.quaternion.z - q.z) + Math.abs(handle.body.quaternion.w - q.w)
    const d2 = Math.abs(handle.body.quaternion.x + q.x) + Math.abs(handle.body.quaternion.y + q.y) + Math.abs(handle.body.quaternion.z + q.z) + Math.abs(handle.body.quaternion.w + q.w)
    return Math.max(max, Math.min(d1, d2))
  }, 0)
  check('每件器材的朝向完全复原', worstQuat < 1e-3, `最大偏差 ${worstQuat.toExponential(1)}`)

  check('连接全部复原', world.links.map(link => link.type).sort().join(',') === linkTypes, world.links.map(link => link.type).join(' / '))
  check('摩擦系数一起存了', near(world.friction, 0.3, 1e-6), `μ = ${world.friction}`)

  const massOk = after.every((handle, i) => near(world.massOf(handle), before[i].mass, 0.02))
  check('每件器材的质量复原（含固连件）', massOk, after.map(handle => `${handle.label}=${world.massOf(handle).toFixed(1)}kg`).join(' / '))

  // 固连不只是画一条线：质量得真的并回主机，整体法才算得对
  const cart = after.find(handle => handle.partId === 'cart')
  check('固连后整体质量并回主机（4 + 2 = 6 kg）', near(cart.body.mass, 6, 0.05), `小车 body.mass = ${cart.body.mass.toFixed(2)} kg`)

  /* ------------------------------- 2. 读回来之后物理还得对 */
  const block = after.find(handle => handle.partId === 'block' && handle.body.type === 1)
  const yBefore = block.body.position.y
  run(world, 1)
  check('读回后斜面依然让物块下滑（30° > 临界角）', block.body.position.y < yBefore - 0.15, `1 s 下落 ${(yBefore - block.body.position.y).toFixed(3)} m`)

  const weight = after.find(handle => handle.partId === 'weight')
  world.select(weight)
  run(world, 1)
  const tension = world.forcesOf(weight).find(item => item.id === 'tension')
  check('读回后绳张力依然 = mg', tension && near(tension.mag, 0.5 * G, 1.2), `T = ${tension?.mag.toFixed(2)} N（mg = ${(0.5 * G).toFixed(1)}）`)

  // 重置要回到「保存时的摆法」，不是加器材时的默认位置
  world.reset()
  const resetBlock = block.body.position.clone()
  check('重置回到保存时的摆法', near(resetBlock.y, yBefore, 0.02), `y = ${resetBlock.y.toFixed(3)}（保存时 ${yBefore.toFixed(3)}）`)

  world.clear()
}

/* ------------------------------------------------- 3. 空方案与坏数据 */

{
  const world = worldOf()
  const out = world.restore({ nope: 1 })
  check('坏数据不会崩，只报错', !!out.error, out.error)

  const empty = world.snapshot()
  world.addPart('block', { x: 0, y: 1, z: 0 })
  world.restore(empty)
  check('读回空方案等于清空场地', world.handles.length === 0, `${world.handles.length} 件器材`)
  world.clear()
}

/* ------------------------------------------------------------------ 汇总 */

const failed = results.filter(item => !item.ok)
for (const item of results) console.log(`${item.ok ? '  ok  ' : ' FAIL '} ${item.name} —— ${item.detail}`)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) process.exit(1)
