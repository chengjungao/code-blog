/**
 * 自由搭建 · 画布点选自检
 *
 * 自由搭建能不能用，全看一件事：鼠标指到一件器材，raycast 能不能解析回那件 handle。
 * 这里用与 scene3d.js 完全相同的相机参数，把器材中心投影回屏幕坐标，
 * 再按页面里的 toPointer → raycaster → findByObject 同一条路径反查，
 * 确认每件器材都点得到。
 *
 * 另外顺带守住一条容易复发的 CSS 回归：
 * 画布上的浮层容器必须 pointer-events: none，否则透明盒子也会吞掉点击。
 *
 * 运行：node scripts/lab-pick-check.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import * as THREE from 'three'
import { createFreeWorld } from '../src/lab/free/world.js'

const results = []
const check = (name, ok, detail) => results.push({ name, ok, detail })

/** 与 scene3d.js 的 kit 保持同样的三个工厂 */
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
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.8, 0.75), new THREE.MeshStandardMaterial())
    group.add(body)
    root.add(group)
    return group
  }
  return { root, box, ball, cart }
}

/** 与 scene3d.js 一致：PerspectiveCamera(40) + 斜视机位 */
const VIEW = { width: 913, height: 520, fov: 40, position: [8.2, 6.2, 11], target: [0, 1.4, 0] }

function makeCamera({ width, height, fov, position, target }) {
  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 200)
  camera.position.set(...position)
  camera.lookAt(new THREE.Vector3(...target))
  camera.updateMatrixWorld(true)
  return camera
}

/** 复刻页面里的 toPointer：像素坐标 → NDC */
function toPointer(camera, raycaster, clientX, clientY, { width, height }, rect = { left: 0, top: 0 }) {
  const pointer = new THREE.Vector2(
    ((clientX - rect.left) / width) * 2 - 1,
    -((clientY - rect.top) / height) * 2 + 1
  )
  raycaster.setFromCamera(pointer, camera)
}

/* ---------------------------------------------- 1. 每件器材都点得到 */

{
  const partIds = ['block', 'ball', 'cart', 'weight', 'board', 'incline', 'arc', 'table', 'stand', 'beam', 'wall', 'conveyor', 'pulley']

  for (const id of partIds) {
    // 一件一件单独验，排除互相遮挡：要回答的是「这件器材能不能被点到」
    const root = new THREE.Group()
    const world = createFreeWorld({ kit: makeKit(), root })
    const camera = makeCamera(VIEW)
    const raycaster = new THREE.Raycaster()

    const handle = world.addPart(id, id === 'pulley' ? { x: 0, y: 2.2, z: 0 } : { x: 0, z: 0 })
    if (!handle) {
      check(`点选：${id} 能放进场`, false, 'addPart 返回 null')
      continue
    }
    world.sync()
    root.updateMatrixWorld(true)
    const meshes = world.handles.map(item => item.mesh).filter(Boolean)

    // 器材常是空心/细杆结构（桌面、悬挂横梁），包围盒中心往往不落在几何上。
    // 所以直接取各网格的顶点（顶点必然在几何表面上）投影回屏幕再反查，
    // 这样量的就是「用户点在这件器材的表面上，能不能选中它」。
    const points = []
    handle.mesh.updateMatrixWorld(true)
    handle.mesh.traverse(node => {
      if (!node.isMesh) return
      const position = node.geometry?.attributes?.position
      if (!position) return
      const step = Math.max(1, Math.floor(position.count / 24))
      for (let i = 0; i < position.count; i += step) {
        points.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld))
      }
    })

    let hits = 0
    let samples = 0
    for (const point of points) {
      const ndc = point.clone().project(camera)
      if (ndc.x < -1 || ndc.x > 1 || ndc.y < -1 || ndc.y > 1 || ndc.z > 1) continue
      samples++
      const clientX = (ndc.x * 0.5 + 0.5) * VIEW.width
      const clientY = (-ndc.y * 0.5 + 0.5) * VIEW.height
      toPointer(camera, raycaster, clientX, clientY, VIEW)
      const found = raycaster.intersectObjects(meshes, true)
      if (found.length && world.findByObject(found[0].object) === handle) hits++
    }
    check(
      `点选：${handle.label} 点得到`,
      hits > 0,
      `${hits}/${samples} 个表面采样点命中（子网格也能认回本件）`
    )
    world.clear()
  }
}

/* ------------------------------------ 2. 空白处的点击不应该误选到器材 */

{
  const world = createFreeWorld({ kit: makeKit(), root: new THREE.Group() })
  const camera = makeCamera(VIEW)
  const raycaster = new THREE.Raycaster()
  world.addPart('block', { x: 0, z: 0 })
  world.sync()
  const meshes = world.handles.map(item => item.mesh).filter(Boolean)

  // 左上角天上是空的
  toPointer(camera, raycaster, 8, 8, VIEW)
  const hits = raycaster.intersectObjects(meshes, true)
  check('点选：点空白处不会误选', hits.length === 0, `命中 ${hits.length} 个物体`)
  world.clear()
}

/* -------------------------------- 3. 浮层容器不能吞掉画布点击（CSS 回归） */

{
  const file = path.resolve(import.meta.dirname, '../src/views/MechanicsLab.vue')
  const css = fs.readFileSync(file, 'utf8')
  const rule = sel => {
    const index = css.indexOf(`\n${sel} {`)
    return index < 0 ? '' : css.slice(index, css.indexOf('}', index) + 1)
  }

  const host = rule('.free-tools')
  check(
    '浮层：.free-tools 容器本身 pointer-events: none',
    /pointer-events:\s*none/.test(host),
    host ? '已设置' : '没找到 .free-tools 规则'
  )
  for (const sel of ['.free-row', '.drawer', '.link-bar']) {
    const body = rule(sel)
    check(`浮层：${sel} 重新打开 pointer-events`, /pointer-events:\s*auto/.test(body), body ? '已设置' : '没找到规则')
  }
}

/* ------------------------------------------------------------------ 汇总 */

const failed = results.filter(item => !item.ok)
for (const item of results) {
  console.log(`${item.ok ? '  ok  ' : ' FAIL '} ${item.name} —— ${item.detail}`)
}
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) process.exit(1)
