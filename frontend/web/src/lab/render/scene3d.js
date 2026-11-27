/**
 * 力学实验室 · 渲染层
 *
 * 职责：把 three.js 环境、材质、几何工厂（kit）、受力箭头池、轨迹缓冲、相机控制封起来。
 * 场景层只通过 kit 建物体，不直接碰 renderer / camera。
 *
 * 与旧实现的关键差别：
 *   - 受力箭头用固定池（ArrowHelper 复用），不再每帧 new/GC
 *   - 轨迹用预分配 BufferGeometry + setDrawRange，不再每帧重建
 *   - 相机支持预设机位与聚焦物体，做插值过渡
 *   - 清场时从父节点摘除并释放 geometry/material/texture
 */

import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const BG = '#eef4f1'

const PRESETS = {
  iso: { position: [8.2, 6.2, 11], target: [0, 1.4, 0] },
  front: { position: [0, 2.4, 14], target: [0, 1.8, 0] },
  side: { position: [14, 2.4, 0.01], target: [0, 1.8, 0] },
  top: { position: [0, 15, 0.01], target: [0, 0, 0] }
}

const TRAIL_CAPACITY = 240

export function createScene3D(host) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(BG)

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200)
  camera.position.set(...PRESETS.iso.position)

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  host.appendChild(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 3
  controls.maxDistance = 26
  controls.maxPolarAngle = Math.PI * 0.495
  controls.target.set(...PRESETS.iso.target)

  // 光照：半球光保底，主光投影
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aafa5, 2.1))
  const key = new THREE.DirectionalLight(0xffffff, 1.9)
  key.position.set(-5, 11, 7)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.left = -12
  key.shadow.camera.right = 12
  key.shadow.camera.top = 12
  key.shadow.camera.bottom = -12
  scene.add(key)
  const fill = new THREE.DirectionalLight(0xffffff, 0.45)
  fill.position.set(8, 6, -8)
  scene.add(fill)

  const root = new THREE.Group()
  const forceLayer = new THREE.Group()
  scene.add(root, forceLayer)

  /* ------------------------------------------------------------ 材质与几何 */

  const material = (color, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, ...extra })

  const kit = {
    root,
    /** 地面 + 网格（每个场景都可复用，重复调用只建一次） */
    ground() {
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(22, 16), material('#f2f6f4', { roughness: 0.95 }))
      ground.rotation.x = -Math.PI / 2
      ground.receiveShadow = true
      root.add(ground)
      const grid = new THREE.GridHelper(16, 16, 0xc6d4cd, 0xe4ebe7)
      grid.position.y = 0.002
      root.add(grid)
      return ground
    },
    track(y = 0.22, length = 7) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(length, 0.14, 1.2), material('#b5c7bf'))
      track.position.y = y
      track.castShadow = true
      track.receiveShadow = true
      track.userData.label = '轨道'
      root.add(track)
      return track
    },
    box(w, h, d, color, label) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color))
      mesh.castShadow = true
      mesh.receiveShadow = true
      if (label) mesh.userData.label = label
      root.add(mesh)
      return mesh
    },
    block(color = '#0f766e', label = '物块') {
      return kit.box(0.82, 0.62, 0.7, color, label)
    },
    ball(color = '#df8d57', label = '小球', radius = 0.34) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 28, 18), material(color, { roughness: 0.4 }))
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.label = label
      root.add(mesh)
      return mesh
    },
    cart(color = '#317b96', label = '小车') {
      const group = new THREE.Group()
      group.userData.label = label
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, 0.75), material(color))
      body.castShadow = true
      body.receiveShadow = true
      group.add(body)
      for (const x of [-0.36, 0.36]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 20), material('#32443f'))
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(x, -0.23, 0)
        wheel.castShadow = true
        group.add(wheel)
      }
      root.add(group)
      return group
    },
    cylinder(radius, height, color, label) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 24), material(color))
      mesh.castShadow = true
      mesh.receiveShadow = true
      if (label) mesh.userData.label = label
      root.add(mesh)
      return mesh
    },
    torus(radius, tube, color, label) {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 14, 48), material(color))
      mesh.castShadow = true
      if (label) mesh.userData.label = label
      root.add(mesh)
      return mesh
    },
    line(points = [], color = '#3c6c63') {
      const geometry = new THREE.BufferGeometry().setFromPoints(points.length ? points : [new THREE.Vector3(), new THREE.Vector3()])
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }))
      root.add(line)
      return line
    }
  }

  /* -------------------------------------------------------------- 箭头池 */

  class ArrowPool {
    constructor(size = 14) {
      this.items = []
      for (let i = 0; i < size; i++) {
        const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 1, 0xdf654f, 0.16, 0.09)
        arrow.visible = false
        arrow.line.material.transparent = true
        arrow.cone.material.transparent = true
        forceLayer.add(arrow)
        this.items.push(arrow)
      }
      this.used = 0
    }
    begin() {
      this.used = 0
    }
    add(origin, direction, length, color) {
      const arrow = this.items[this.used]
      if (!arrow) return
      const dir = new THREE.Vector3(...direction)
      if (dir.lengthSq() < 1e-8) return
      dir.normalize()
      arrow.position.copy(origin)
      arrow.setDirection(dir)
      arrow.setLength(Math.max(0.25, length), 0.16, 0.09)
      arrow.setColor(new THREE.Color(color))
      arrow.visible = true
      this.used++
    }
    end() {
      for (let i = this.used; i < this.items.length; i++) this.items[i].visible = false
    }
    hideAll() {
      for (const arrow of this.items) arrow.visible = false
    }
  }

  const arrows = new ArrowPool()

  /* -------------------------------------------------------------- 轨迹缓冲 */

  const trailPositions = new Float32Array(TRAIL_CAPACITY * 3)
  const trailGeometry = new THREE.BufferGeometry()
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3))
  trailGeometry.setDrawRange(0, 0)
  const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: 0x79b8ac }))
  trail.frustumCulled = false
  trail.visible = false
  scene.add(trail)
  let trailCount = 0

  /* ------------------------------------------------------------ 公共接口 */

  let cameraGoal = null
  let targetGoal = null

  const api = {
    scene,
    camera,
    renderer,
    controls,
    kit,

    beginScene() {
      // 彻底释放：从父节点摘除 + 释放几何/材质/贴图
      for (const child of [...root.children]) {
        root.remove(child)
        child.traverse?.(node => {
          node.geometry?.dispose?.()
          const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : []
          materials.forEach(m => {
            m.map?.dispose?.()
            m.dispose?.()
          })
        })
      }
      arrows.hideAll()
      api.clearTrail()
    },

    /** 画受力箭头；origin 为物体中心，forces 由物理层给出 */
    drawForces(forces, origin) {
      arrows.begin()
      if (origin) {
        for (const item of forces || []) {
          arrows.add(origin, item.dir, item.length ?? 0.8, item.color)
        }
      }
      arrows.end()
    },

    clearForces() {
      arrows.hideAll()
    },

    /** 追加一个轨迹点（世界坐标），超出容量时环形覆盖 */
    pushTrail(point) {
      if (trailCount >= TRAIL_CAPACITY) {
        trailPositions.copyWithin(0, 3)
        trailCount = TRAIL_CAPACITY - 1
      }
      trailPositions[trailCount * 3] = point.x
      trailPositions[trailCount * 3 + 1] = point.y
      trailPositions[trailCount * 3 + 2] = point.z
      trailCount++
      trailGeometry.attributes.position.needsUpdate = true
      trailGeometry.setDrawRange(0, trailCount)
      trail.visible = true
    },

    clearTrail() {
      trailCount = 0
      trailGeometry.setDrawRange(0, 0)
      trail.visible = false
    },

    /** 相机预设机位（插值过渡，不硬跳） */
    applyPreset(name) {
      const preset = PRESETS[name] || PRESETS.iso
      cameraGoal = new THREE.Vector3(...preset.position)
      targetGoal = new THREE.Vector3(...preset.target)
    },

    /** 聚焦到某个点：保持当前视角方向，只平移观察中心 */
    focusOn(point) {
      const offset = new THREE.Vector3().subVectors(camera.position, controls.target)
      targetGoal = point.clone()
      cameraGoal = point.clone().add(offset)
    },

    /** 每帧推进相机插值 */
    tickCamera() {
      if (targetGoal) {
        controls.target.lerp(targetGoal, 0.12)
        if (controls.target.distanceTo(targetGoal) < 0.01) {
          controls.target.copy(targetGoal)
          targetGoal = null
        }
      }
      if (cameraGoal) {
        camera.position.lerp(cameraGoal, 0.12)
        if (camera.position.distanceTo(cameraGoal) < 0.02) {
          camera.position.copy(cameraGoal)
          cameraGoal = null
        }
      }
      controls.update()
    },

    resize() {
      const width = host.clientWidth || 1
      const height = host.clientHeight || 1
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    },

    render() {
      renderer.render(scene, camera)
    },

    dispose() {
      api.beginScene()
      trailGeometry.dispose()
      trail.material.dispose()
      controls.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }

  api.resize()
  return api
}
