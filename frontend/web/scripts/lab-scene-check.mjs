/**
 * 场景层冒烟测试：对每个场景跑 mount → refresh → update，任何异常都会暴露出来。
 * 这类错误在浏览器里表现为「场景白屏」，靠截图很难定位，所以在这里提前拦住。
 */
import * as THREE from 'three'
import { SCENES, DEFAULT_PARAMS } from '../src/lab/scenes/index.js'

function makeKit() {
  const root = new THREE.Group()
  const mat = () => new THREE.MeshStandardMaterial()
  const add = obj => { root.add(obj); return obj }
  return {
    root,
    ground: () => add(new THREE.Mesh(new THREE.PlaneGeometry(22, 16), mat())),
    track: () => add(new THREE.Mesh(new THREE.BoxGeometry(6, 0.14, 1.2), mat())),
    box: (w, h, d) => add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat())),
    block: () => add(new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.62, 0.7), mat())),
    ball: () => add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), mat())),
    cart: () => add(new THREE.Group()),
    cylinder: (r, h) => add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), mat())),
    torus: (r, t) => add(new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 24), mat())),
    line: (points = []) => add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.length ? points : [new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial()))
  }
}

const bad = []
for (const scene of SCENES) {
  const kit = makeKit()
  const params = { ...DEFAULT_PARAMS }
  try {
    const handles = scene.mount(kit, params) || {}
    scene.refresh?.(handles, params)
    if (scene.model) {
      for (const t of [0, 0.3, 1.2, 2.6]) {
        const st = scene.model.state(params, t)
        scene.update(handles, params, t, st)
      }
    } else {
      scene.update?.()
    }
    if (kit.root.children.length === 0) bad.push(`${scene.id}: 场景没有任何几何`)
  } catch (error) {
    bad.push(`${scene.id}: ${error.message}`)
  }
}

if (bad.length) {
  for (const item of bad) console.log(' FAIL ', item)
  process.exit(1)
}
console.log(`  ok   ${SCENES.length} 个场景的 mount/refresh/update 全部通过`)
