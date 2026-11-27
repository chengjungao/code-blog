/**
 * 力学实验室 · 自由搭建物理世界（cannon-es）
 *
 * 教学场景用解析模型（可解释、可对公式），自由搭建用真实刚体：
 * 有重力、会落地、能堆叠、能互相碰撞。拖拽时切成运动学跟随，松手恢复动力学。
 */

import * as CANNON from 'cannon-es'
import { G } from './models.js'

const SIZE = {
  block: { half: [0.41, 0.31, 0.35], mass: 2 },
  ball: { radius: 0.34, mass: 1 },
  cart: { half: [0.575, 0.33, 0.375], mass: 4, visualOffsetY: 0.07 },
  // 弹簧与滑轮在自由模式下是静态摆件：没有连接关系，不参与动力学
  spring: { static: true },
  pulley: { static: true }
}

export function createFreeWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) })
  world.allowSleep = true
  world.solver.iterations = 12

  const bodyMaterial = new CANNON.Material('body')
  const groundMaterial = new CANNON.Material('ground')
  world.addContactMaterial(new CANNON.ContactMaterial(bodyMaterial, groundMaterial, { friction: 0.4, restitution: 0.2 }))
  world.addContactMaterial(new CANNON.ContactMaterial(bodyMaterial, bodyMaterial, { friction: 0.35, restitution: 0.25 }))

  const ground = new CANNON.Body({ mass: 0, material: groundMaterial, shape: new CANNON.Plane() })
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
  world.addBody(ground)

  // 四周围栏（隐形），避免器材被推飞出场后找不回来
  const walls = [
    { normal: new CANNON.Vec3(1, 0, 0), point: new CANNON.Vec3(-7.5, 0, 0) },
    { normal: new CANNON.Vec3(-1, 0, 0), point: new CANNON.Vec3(7.5, 0, 0) },
    { normal: new CANNON.Vec3(0, 0, 1), point: new CANNON.Vec3(0, 0, -5.5) },
    { normal: new CANNON.Vec3(0, 0, -1), point: new CANNON.Vec3(0, 0, 5.5) }
  ]
  for (const wall of walls) {
    const body = new CANNON.Body({ mass: 0, material: groundMaterial, shape: new CANNON.Plane() })
    body.quaternion.setFromVectors(new CANNON.Vec3(0, 0, 1), wall.normal)
    body.position.copy(wall.point)
    world.addBody(body)
  }

  /** 每个 handle 记录 three 对象、刚体与视觉偏移 */
  let handles = []
  let selected = null
  let dragging = null

  const api = {
    world,

    add(mesh, kind, position) {
      const spec = SIZE[kind] || SIZE.block
      let body
      if (spec.static) {
        body = new CANNON.Body({ mass: 0, material: bodyMaterial, type: CANNON.Body.STATIC })
        if (kind === 'pulley') body.addShape(new CANNON.Box(new CANNON.Vec3(0.45, 0.45, 0.45)))
        else body.addShape(new CANNON.Box(new CANNON.Vec3(0.7, 0.06, 0.06)))
      } else if (kind === 'ball') {
        body = new CANNON.Body({ mass: spec.mass, material: bodyMaterial, shape: new CANNON.Sphere(spec.radius) })
      } else {
        const [hx, hy, hz] = spec.half
        body = new CANNON.Body({ mass: spec.mass, material: bodyMaterial, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) })
      }
      const y = position?.y ?? (kind === 'ball' ? spec.radius : spec.half ? spec.half[1] : 0.5)
      body.position.set(position?.x ?? 0, y, position?.z ?? 0)
      body.linearDamping = 0.02
      body.angularDamping = 0.08
      body.allowSleep = true
      body.sleepSpeedLimit = 0.12
      body.sleepTimeLimit = 0.6
      world.addBody(body)

      const handle = { kind, mesh, body, offsetY: spec.visualOffsetY || 0, spawn: body.position.clone() }
      handles.push(handle)
      api.sync(handle)
      return handle
    },

    /** 拖拽开始：切运动学，关闭重力影响，避免和别的物体互相推挤 */
    beginDrag(handle) {
      if (!handle) return
      dragging = handle
      handle.body.type = CANNON.Body.KINEMATIC
      handle.body.velocity.setZero()
      handle.body.angularVelocity.setZero()
      handle.body.wakeUp()
      selected = handle
    },

    dragTo(point) {
      if (!dragging) return
      dragging.body.position.set(point.x, Math.max(dragging.body.position.y, 0.25), point.z)
      dragging.body.velocity.setZero()
      dragging.body.angularVelocity.setZero()
    },

    endDrag() {
      if (!dragging) return
      dragging.body.type = CANNON.Body.DYNAMIC
      dragging.body.velocity.setZero()
      dragging.body.angularVelocity.setZero()
      dragging.body.sleepState = CANNON.Body.AWAKE
      dragging = null
    },

    select(handle) {
      selected = handle
    },

    get selected() {
      return selected
    },

    get dragging() {
      return dragging
    },

    /** 对选中物体持续施加水平力（角度按 deg，绕 y 轴） */
    applyForce(directionDeg, magnitude) {
      if (!selected || selected.body.mass === 0) return
      const theta = (directionDeg * Math.PI) / 180
      selected.body.wakeUp()
      selected.body.applyForce(
        new CANNON.Vec3(Math.sin(theta) * magnitude, 0, Math.cos(theta) * magnitude),
        new CANNON.Vec3(0, 0, 0)
      )
    },

    step(dt) {
      // 固定步长 + 最多 3 次子步，保证不同帧率下行为一致
      world.step(1 / 120, dt, 3)
    },

    sync(handle) {
      const list = handle ? [handle] : handles
      for (const item of list) {
        const { body, mesh, offsetY } = item
        if (!mesh) continue
        mesh.position.set(body.position.x, body.position.y + offsetY, body.position.z)
        mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
      }
    },

    /** 找出与 three 对象对应的 handle（射线命中子网格时向上找 Group） */
    findByObject(object) {
      let node = object
      while (node) {
        const found = handles.find(h => h.mesh === node)
        if (found) return found
        node = node.parent
      }
      return null
    },

    removeLast() {
      const handle = handles.pop()
      if (!handle) return
      world.removeBody(handle.body)
      handle.mesh?.parent?.remove(handle.mesh)
      handle.mesh?.traverse?.(node => {
        node.geometry?.dispose?.()
        node.material?.dispose?.()
      })
      if (selected === handle) selected = null
    },

    /** 回到摆放时的位置与姿态，速度清零 */
    reset() {
      for (const handle of handles) {
        handle.body.position.copy(handle.spawn)
        handle.body.quaternion.set(0, 0, 0, 1)
        handle.body.velocity.setZero()
        handle.body.angularVelocity.setZero()
        handle.body.wakeUp()
      }
      api.sync()
    },

    clear() {
      for (const handle of handles) {
        world.removeBody(handle.body)
        handle.mesh?.parent?.remove(handle.mesh)
        handle.mesh?.traverse?.(node => {
          node.geometry?.dispose?.()
          node.material?.dispose?.()
        })
      }
      handles = []
      selected = null
      dragging = null
    },

    get handles() {
      return handles
    }
  }

  return api
}
