/**
 * 力学实验室 · 自由搭建的物理世界
 *
 * 两件事：
 *   1. cannon-es 刚体世界：器材有质量、受重力、会落地堆叠碰撞
 *   2. 连接约束：绳 / 杆 / 弹簧 / 铰链 / 绕滑轮绳
 *
 * 连接为什么自己解而不用 cannon 的 constraint：
 *   cannon 的 DistanceConstraint 只能约束「质心到质心」，而教学场景必须连在「锚点」上
 *   （球顶挂绳、物块侧面拉绳、滑轮轴心跨绳）。自己按锚点解，画面与物理才是一条线。
 *   代价是不计角动量交换（把器材当质点处理），这在高中受力分析里正好是标准做法。
 */

import * as CANNON from 'cannon-es'
import * as THREE from 'three'
import { G } from '../physics/models.js'
import { PARTS } from './parts.js'

const UP = new THREE.Vector3(0, 1, 0)
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

const _pa = new CANNON.Vec3()
const _pb = new CANNON.Vec3()
const _n = new CANNON.Vec3()
const _tmp = new CANNON.Vec3()

/** 局部锚点 → 世界坐标 */
function anchorWorld(body, local, out) {
  out.set(local[0], local[1], local[2])
  body.quaternion.vmult(out, out)
  out.vadd(body.position, out)
  return out
}

function invMassOf(body) {
  return body.type === CANNON.Body.DYNAMIC && body.mass > 0 ? 1 / body.mass : 0
}

export function createFreeWorld({ kit, root, onEvent }) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) })
  world.allowSleep = true
  world.solver.iterations = 14
  world.broadphase = new CANNON.SAPBroadphase(world)

  const bodyMaterial = new CANNON.Material('body')
  const groundMaterial = new CANNON.Material('ground')
  world.addContactMaterial(new CANNON.ContactMaterial(bodyMaterial, groundMaterial, { friction: 0.4, restitution: 0.2 }))
  world.addContactMaterial(new CANNON.ContactMaterial(bodyMaterial, bodyMaterial, { friction: 0.35, restitution: 0.25 }))

  const ground = new CANNON.Body({ mass: 0, material: groundMaterial, shape: new CANNON.Plane() })
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
  world.addBody(ground)

  // 隐形围栏，防止器材被推飞出场后找不回来
  const walls = [
    { normal: new CANNON.Vec3(1, 0, 0), point: new CANNON.Vec3(-8, 0, 0) },
    { normal: new CANNON.Vec3(-1, 0, 0), point: new CANNON.Vec3(8, 0, 0) },
    { normal: new CANNON.Vec3(0, 0, 1), point: new CANNON.Vec3(0, 0, -6) },
    { normal: new CANNON.Vec3(0, 0, -1), point: new CANNON.Vec3(0, 0, 6) }
  ]
  for (const wall of walls) {
    const body = new CANNON.Body({ mass: 0, material: groundMaterial, shape: new CANNON.Plane() })
    body.quaternion.setFromVectors(new CANNON.Vec3(0, 0, 1), wall.normal)
    body.position.copy(wall.point)
    world.addBody(body)
  }

  // 弹簧力必须每个物理子步都施一次：cannon 在子步结束会把 force 清零，
  // 只在外部 step 前施加的话，1/60 帧里的第二个子步就没有弹力了（弹力会凭空减半）。
  world.addEventListener('preStep', () => {
    for (const link of links) {
      if (link.type === 'spring') applySpring(link)
    }
    for (const belt of handles) {
      if (belt.partId !== 'conveyor' || !belt.body) continue
      belt.body.velocity.set(belt.beltSpeed ?? 2.2, 0, 0)
    }
  })

  let handles = []
  let links = []
  let selected = null
  let dragging = null
  let nextId = 1
  let highlight = null
  let hoverBox = null
  let hovered = null
  let guide = null
  let lastStep = 1 / 120

  /** 器材的「静置高度」：所有碰撞形状里最高的那个顶面，器材就从这个高度落到地面 */
  function restHeight(part) {
    if (!part?.shapes) return 0
    let top = 0
    for (const item of part.shapes({ ...(part.opts || {}) })) {
      const base = item.offset ? item.offset[1] : 0
      const half = item.half
        ? item.half[1]
        : item.radius ?? (item.height ? item.height / 2 : 0)
      top = Math.max(top, base + half)
    }
    return top
  }

  /* ------------------------------------------------------------ 形状构造 */

  function toQuat(euler) {
    const q = new CANNON.Quaternion()
    if (euler) q.setFromEuler(euler.x || 0, euler.y || 0, euler.z || 0)
    return q
  }

  function buildShapes(body, list) {
    for (const item of list) {
      let shape
      if (item.type === 'box') shape = new CANNON.Box(new CANNON.Vec3(...item.half))
      else if (item.type === 'sphere') shape = new CANNON.Sphere(item.radius)
      else if (item.type === 'cylinder') shape = new CANNON.Cylinder(item.radius, item.radius, item.height, 16)
      else continue
      const offset = item.offset ? new CANNON.Vec3(...item.offset) : new CANNON.Vec3()
      const quat = item.euler ? toQuat(item.euler) : new CANNON.Quaternion()
      body.addShape(shape, offset, quat)
    }
  }

  /* ---------------------------------------------------------- 连接的可视化 */

  function makeRopeMesh(color) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 7),
      new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05 })
    )
    mesh.userData.isLink = true
    root.add(mesh)
    return mesh
  }

  function makeSpringMesh(color) {
    const count = 56
    const positions = new Float32Array(count * 3)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }))
    line.userData.isLink = true
    line.frustumCulled = false
    root.add(line)
    return line
  }

  /** 绕滑轮的绳是两段可见线（物 → 轮 → 物） */
  function makePulleyRopeMesh(color) {
    const group = new THREE.Group()
    group.userData.isLink = true
    for (let i = 0; i < 2; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, 1, 7),
        new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05 })
      )
      group.add(seg)
    }
    root.add(group)
    return group
  }

  function makeHingeMarker(color) {
    const group = new THREE.Group()
    group.userData.isLink = true
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }))
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 24), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }))
    group.add(pin, ring)
    root.add(group)
    return group
  }

  /** 连接引导线：选好第一个器材后，从它连一条虚线到光标，告诉用户「再点这里」 */
  function makeGuide() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    const line = new THREE.Line(
      geometry,
      new THREE.LineDashedMaterial({ color: 0xe0a83c, dashSize: 0.14, gapSize: 0.1, transparent: true, opacity: 0.95 })
    )
    line.userData.isLink = true
    line.frustumCulled = false
    line.visible = false
    root.add(line)
    return line
  }

  /* -------------------------------------------------------------- 器材管理 */

  function spawnPose(part, opts, at = {}) {
    const pose = part.pose?.(opts) || { position: {}, euler: {} }
    return {
      position: {
        x: at.x ?? pose.position?.x ?? 0,
        y: at.y ?? pose.position?.y ?? 0,
        z: at.z ?? pose.position?.z ?? 0
      },
      euler: pose.euler || { x: 0, y: 0, z: 0 }
    }
  }

  const api = {
    world,

    addPart(partId, at = {}) {
      const part = PARTS[partId]
      if (!part) return null
      const opts = { ...(part.opts || {}) }
      const mesh = part.build(kit, opts)
      // kit 里现成的几何会自己挂到 root；自定义 build 的（支架/滑轮/斜面…）得在这里补挂
      if (mesh && !mesh.parent) root.add(mesh)

      const body = new CANNON.Body({
        mass: part.static ? 0 : part.mass,
        material: bodyMaterial,
        type: part.static ? CANNON.Body.STATIC : CANNON.Body.DYNAMIC
      })
      buildShapes(body, part.shapes(opts))

      const pose = spawnPose(part, opts, at)
      body.position.set(pose.position.x ?? 0, pose.position.y ?? 0, pose.position.z ?? 0)
      body.quaternion.setFromEuler(pose.euler.x || 0, pose.euler.y || 0, pose.euler.z || 0)
      // 传送带：做成「表面以带速运动的板」，摩擦自然带动物体，
      // 每步把位置钉回原处，所以只有速度没有位移
      if (partId === 'conveyor') {
        body.type = CANNON.Body.KINEMATIC
        body.angularFactor.setZero()
      }
      body.linearDamping = 0.02
      body.angularDamping = 0.1
      body.allowSleep = true
      body.sleepSpeedLimit = 0.1
      body.sleepTimeLimit = 0.5
      world.addBody(body)

      const handle = {
        id: nextId++,
        partId,
        part,
        label: part.label,
        opts,
        mesh,
        body,
        offsetY: part.offsetY || 0,
        anchors: part.anchors(opts),
        beltSpeed: part.beltSpeed,
        spawn: { position: body.position.clone(), quaternion: body.quaternion.clone() },
        lastVelocity: new CANNON.Vec3(),
        accel: new CANNON.Vec3()
      }
      handles.push(handle)
      api.sync(handle)
      return handle
    },

    remove(handle) {
      if (!handle) return
      // 连带删除挂在它身上的连接
      for (const link of links.filter(l => l.a === handle || l.b === handle || l.pulley === handle)) api.removeLink(link)
      world.removeBody(handle.body)
      handle.mesh?.parent?.remove(handle.mesh)
      disposeTree(handle.mesh)
      handles = handles.filter(item => item !== handle)
      if (selected === handle) selected = null
      if (hovered === handle) api.hover(null)
    },

    /* ---------------------------------------------------------- 连接管理 */

    /**
     * 建立连接。a、b 是器材 handle，tool 见 LINK_TOOLS。
     * 锚点自动取「距离最近的一对」，用户不用关心锚点名。
     */
    connect(tool, a, b) {
      if (!a || !b) return { error: '需要两个器材' }
      if (a === b) return { error: '同一个器材不能连接自己' }

      if (tool === 'pulleyRope') {
        return { error: '绕滑轮绳需要先指定滑轮' }
      }

      const pair = nearestAnchors(a, b)
      if (!pair) return { error: '器材没有可用的连接点' }
      if (pair.d < 0.18) return { error: '两个器材挨得太近，先分开一点' }

      if (tool === 'hinge') {
        return createHinge(a, b, pair)
      }

      const link = {
        id: nextId++,
        type: tool,
        a,
        b,
        anchorA: pair.aa.pos,
        anchorB: pair.bb.pos,
        length: pair.d,
        stiffness: 45,
        rest: pair.d,
        mesh: tool === 'spring' ? makeSpringMesh('#df8d57') : makeRopeMesh(tool === 'rod' ? '#7c8f99' : '#b4794a'),
        radius: tool === 'rod' ? 0.045 : tool === 'spring' ? 0.03 : 0.018
      }
      links.push(link)
      api.syncLink(link)
      syncRotationLock()
      return { link }
    },

    /** 铰链：把器材钉在当前位置当转轴（绕质心转动，不落不滑） */
    pin(handle) {
      if (!handle) return { error: '没点到器材' }
      if (handle.part.static) return { error: '静置装置本来就是固定的' }
      const exists = links.some(item => item.type === 'hinge' && item.a === handle)
      if (exists) return { error: `${handle.label} 已经固定过了` }

      const anchorBody = new CANNON.Body({ mass: 0, shape: new CANNON.Sphere(0.06) })
      anchorBody.position.copy(handle.body.position)
      world.addBody(anchorBody)
      const constraint = new CANNON.PointToPointConstraint(
        handle.body,
        new CANNON.Vec3(0, 0, 0),
        anchorBody,
        new CANNON.Vec3()
      )
      world.addConstraint(constraint)

      const link = {
        id: nextId++,
        type: 'hinge',
        a: handle,
        b: null,
        anchorA: [0, 0, 0],
        anchorB: null,
        anchorWorld: anchorBody.position.clone(),
        mesh: makeHingeMarker('#e0a83c'),
        radius: 0.05,
        constraint,
        anchorBody
      }
      links.push(link)
      api.syncLink(link)
      syncRotationLock()
      return { link }
    },

    createPulleyRope(pulley, a, b) {
      if (!pulley || !a || !b) return { error: '需要滑轮和两个物体' }
      if (a === b) return { error: '两端不能是同一个物体' }
      if (a === pulley || b === pulley) return { error: '滑轮不能作为绳端' }
      const anchor = pulley.anchors.find(item => item.id === 'axle') || pulley.anchors[0]
      const pa = anchorWorld(a.body, nearestAnchorTo(a, pulley).pos, new CANNON.Vec3())
      const pb = anchorWorld(b.body, nearestAnchorTo(b, pulley).pos, new CANNON.Vec3())
      const axle = anchorWorld(pulley.body, anchor.pos, new CANNON.Vec3())
      const length = 2 * axle.y - pa.y - pb.y
      if (length < 0.4) return { error: '两端物体太高，绳长不足，先放低一点' }

      const link = {
        id: nextId++,
        type: 'pulleyRope',
        a,
        b,
        pulley,
        anchorA: nearestAnchorTo(a, pulley).pos,
        anchorB: nearestAnchorTo(b, pulley).pos,
        pulleyAnchor: anchor.pos,
        length,
        mesh: makePulleyRopeMesh('#3f7f8f'),
        radius: 0.018
      }
      links.push(link)
      api.syncLink(link)
      syncRotationLock()
      return { link }
    },

    removeLink(link) {
      if (!link) return
      if (link.constraint) world.removeConstraint(link.constraint)
      if (link.anchorBody) world.removeBody(link.anchorBody)
      link.mesh?.parent?.remove(link.mesh)
      disposeTree(link.mesh)
      links = links.filter(item => item !== link)
      syncRotationLock()
    },

    get links() {
      return links
    },

    /* -------------------------------------------------------------- 交互 */

    beginDrag(handle) {
      if (!handle) return
      dragging = handle
      handle.body.type = CANNON.Body.KINEMATIC
      handle.body.velocity.setZero()
      handle.body.angularVelocity.setZero()
      handle.body.wakeUp()
      selected = handle
      api.highlight(handle)
    },

    dragTo(point) {
      if (!dragging) return
      dragging.body.position.set(point.x, Math.max(dragging.body.position.y, 0.25), point.z)
      dragging.body.velocity.setZero()
      dragging.body.angularVelocity.setZero()
    },

    endDrag() {
      if (!dragging) return
      if (dragging.body.mass > 0) dragging.body.type = CANNON.Body.DYNAMIC
      dragging.body.velocity.setZero()
      dragging.body.angularVelocity.setZero()
      dragging.body.sleepState = CANNON.Body.AWAKE
      // 拖拽结束后的位置就是新的复位点
      dragging.spawn.position.copy(dragging.body.position)
      dragging.spawn.quaternion.copy(dragging.body.quaternion)
      dragging = null
    },

    select(handle) {
      selected = handle
      api.highlight(handle)
    },

    /** 高亮框：连接模式下选中第一个器材时给个明确的视觉反馈 */
    highlight(handle) {
      if (highlight) {
        highlight.parent?.remove(highlight)
        highlight.geometry?.dispose?.()
        highlight.material?.dispose?.()
        highlight = null
      }
      if (!handle?.mesh) return
      highlight = new THREE.BoxHelper(handle.mesh, 0xe0a83c)
      highlight.userData.isHighlight = true
      root.add(highlight)
    },

    /** 悬停框：鼠标扫过器材时给一层浅色描边，否则复杂场景里根本不知道会点到谁 */
    hover(handle) {
      if (hovered === handle) return
      hovered = handle
      if (hoverBox) {
        hoverBox.parent?.remove(hoverBox)
        hoverBox.geometry?.dispose?.()
        hoverBox.material?.dispose?.()
        hoverBox = null
      }
      if (!handle?.mesh) return
      hoverBox = new THREE.BoxHelper(handle.mesh, 0x6fa89b)
      hoverBox.userData.isHighlight = true
      hoverBox.material.transparent = true
      hoverBox.material.opacity = 0.7
      root.add(hoverBox)
    },

    /** 连接引导虚线：from / to 为世界坐标，传 null 收起 */
    setGuide(from, to) {
      if (!from || !to) {
        if (guide) guide.visible = false
        return
      }
      if (!guide) guide = makeGuide()
      const attr = guide.geometry.attributes.position
      attr.array[0] = from.x
      attr.array[1] = from.y
      attr.array[2] = from.z
      attr.array[3] = to.x
      attr.array[4] = to.y
      attr.array[5] = to.z
      attr.needsUpdate = true
      guide.geometry.computeBoundingSphere()
      guide.computeLineDistances()
      guide.visible = true
    },

    clearGuide() {
      if (guide) guide.visible = false
    },

    restHeight,

    get selected() {
      return selected
    },

    get dragging() {
      return dragging
    },

    get handles() {
      return handles
    },

    findByObject(object) {
      let node = object
      while (node) {
        const found = handles.find(item => item.mesh === node)
        if (found) return found
        node = node.parent
      }
      return null
    },

    /** 选中器材施加水平外力（方向 deg，绕 y 轴；0° 指向 +z） */
    applyForce(directionDeg, magnitude) {
      if (!selected || selected.body.mass === 0) return
      const theta = (directionDeg * Math.PI) / 180
      selected.body.wakeUp()
      selected.body.applyForce(
        new CANNON.Vec3(Math.sin(theta) * magnitude, 0, Math.cos(theta) * magnitude),
        new CANNON.Vec3(0, 0, 0)
      )
    },

    setMass(handle, mass) {
      if (!handle || handle.body.mass === 0) return
      handle.body.mass = Math.max(0.1, mass)
      handle.body.updateMassProperties()
      handle.body.wakeUp()
    },

    /** 斜面角度这类几何参数：形状与姿态一起改，body 引用不变，连接不会断 */
    setAngle(handle, angle) {
      if (!handle || handle.partId !== 'incline') return
      handle.opts.angle = angle
      const shapes = handle.part.shapes(handle.opts)
      handle.body.shapes.length = 0
      handle.body.shapeOffsets.length = 0
      handle.body.shapeOrientations.length = 0
      buildShapes(handle.body, shapes)
      handle.body.updateBoundingRadius()
      handle.body.updateMassProperties()
      const theta = (angle * Math.PI) / 180
      const halfL = 3.1
      const halfT = 0.08
      handle.body.quaternion.setFromEuler(0, 0, -theta)
      handle.body.position.y = halfL * Math.sin(theta) + halfT * Math.cos(theta)
      handle.body.aabbNeedsUpdate = true
      const group = handle.mesh
      if (group) group.rotation.z = -theta
      api.sync(handle)
    },

    setBeltSpeed(handle, speed) {
      if (handle) handle.beltSpeed = speed
    },

    /* ---------------------------------------------------------- 约束求解 */

    step(dt) {
      const h = clamp(dt, 1 / 240, 0.05)
      lastStep = h

      // 绳/杆/滑轮绳用冲量：先改速度再让 cannon 积分，不会与接触求解打架
      for (let pass = 0; pass < 3; pass++) {
        for (const link of links) {
          if (link.type === 'rope' || link.type === 'rod') solveDistance(link, h, true)
          else if (link.type === 'pulleyRope') solvePulleyRope(link, h, true)
        }
      }

      world.step(1 / 120, h, 4)
      holdBelts()

      // 再解一遍（不带偏置）：抹掉刚被重力积进去的相对速度，
      // 否则读数会一步一跳，加速度也会被启动瞬态拉低
      for (let pass = 0; pass < 2; pass++) {
        for (const link of links) {
          if (link.type === 'rope' || link.type === 'rod') solveDistance(link, h, false)
          else if (link.type === 'pulleyRope') solvePulleyRope(link, h, false)
        }
      }

      // 位置兜底：只修残余误差的一小部分，避免把物体从支撑面上拽下来
      for (const link of links) correctPosition(link)

      for (const handle of handles) {
        const v = handle.body.velocity
        if (handle.body.type !== CANNON.Body.DYNAMIC) {
          handle.lastVelocity.setZero()
          handle.accel.setZero()
          continue
        }
        const ax = (v.x - handle.lastVelocity.x) / h
        const ay = (v.y - handle.lastVelocity.y) / h
        const az = (v.z - handle.lastVelocity.z) / h
        // 落地/撞击那一帧的速度突变不是「加速度」，跳过并做平滑，
        // 否则读数会在碰撞瞬间跳到几十 m/s²，看着像算错了
        if (Math.hypot(ax, ay, az) < 60) {
          handle.accel.set(
            handle.accel.x + (ax - handle.accel.x) * 0.3,
            handle.accel.y + (ay - handle.accel.y) * 0.3,
            handle.accel.z + (az - handle.accel.z) * 0.3
          )
        }
        handle.lastVelocity.copy(v)
      }
    },

    /** 每帧把刚体位姿抄给 three 对象，并更新连接线 */
    sync(handle) {
      const list = handle ? [handle] : handles
      for (const item of list) {
        const { body, mesh, offsetY } = item
        if (!mesh) continue
        mesh.position.set(body.position.x, body.position.y + offsetY, body.position.z)
        mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
      }
      for (const link of links) api.syncLink(link)
      highlight?.update?.()
      hoverBox?.update?.()
    },

    syncLink(link) {
      if (!link.mesh) return
      if (link.type === 'pulleyRope') return syncPulleyRope(link)
      if (link.type === 'hinge') {
        if (link.mesh && link.anchorWorld) link.mesh.position.set(link.anchorWorld.x, link.anchorWorld.y, link.anchorWorld.z)
        return
      }
      anchorWorld(link.a.body, link.anchorA, _pa)
      anchorWorld(link.b.body, link.anchorB, _pb)
      const from = new THREE.Vector3(_pa.x, _pa.y, _pa.z)
      const to = new THREE.Vector3(_pb.x, _pb.y, _pb.z)
      if (link.type === 'spring') {
        const len = Math.max(0.08, from.distanceTo(to))
        const dir = new THREE.Vector3().subVectors(to, from).normalize()
        link.mesh.position.copy(from)
        link.mesh.quaternion.setFromUnitVectors(UP, dir)
        const positions = link.mesh.geometry.attributes.position.array
        const count = positions.length / 3
        const turns = 9
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1)
          const angle = t * turns * Math.PI * 2
          const coil = Math.sin(Math.PI * t) // 两端收窄，看起来像挂在锚点上
          positions[i * 3] = Math.cos(angle) * 0.075 * coil
          positions[i * 3 + 1] = t * len
          positions[i * 3 + 2] = Math.sin(angle) * 0.075 * coil
        }
        link.mesh.geometry.attributes.position.needsUpdate = true
        link.mesh.geometry.computeBoundingSphere()
        return
      }
      // 绳与杆：一根细圆柱，scale.y 拉成两端距离
      const dir = new THREE.Vector3().subVectors(to, from)
      const len = Math.max(1e-3, dir.length())
      link.mesh.position.copy(from).addScaledVector(dir, 0.5)
      link.mesh.scale.set(link.radius, len, link.radius)
      link.mesh.quaternion.setFromUnitVectors(UP, dir.normalize())
    },

    /* -------------------------------------------------------------- 数据 */

    /** 选中器材的运动读数，自由搭建也能记数据 */
    readout(handle) {
      const item = handle || selected
      if (!item) return []
      const v = item.body.velocity
      const speed = Math.hypot(v.x, v.y, v.z)
      const accel = Math.hypot(item.accel.x, item.accel.y, item.accel.z)
      const mass = item.body.mass
      const rows = [
        { label: '速度 v', value: speed.toFixed(2), unit: 'm/s' },
        { label: '加速度 a', value: accel.toFixed(2), unit: 'm/s²' },
        { label: '高度 h', value: Math.max(0, item.body.position.y - item.offsetY).toFixed(2), unit: 'm' }
      ]
      if (mass > 0) {
        rows.push({ label: '动能 Ek', value: (0.5 * mass * speed * speed).toFixed(2), unit: 'J' })
        rows.push({ label: '质量 m', value: mass.toFixed(1), unit: 'kg' })
      }
      if (item.partId === 'incline') rows.push({ label: '倾角 θ', value: String(item.opts.angle ?? 30), unit: '°' })
      if (item.partId === 'conveyor') rows.push({ label: '带速', value: (item.beltSpeed ?? 2.2).toFixed(1), unit: 'm/s' })
      return rows
    },

    reset() {
      for (const handle of handles) {
        handle.body.position.copy(handle.spawn.position)
        handle.body.quaternion.copy(handle.spawn.quaternion)
        handle.body.velocity.setZero()
        handle.body.angularVelocity.setZero()
        handle.body.wakeUp()
        handle.lastVelocity.setZero()
        handle.accel.setZero()
      }
      api.sync()
    },

    clear() {
      for (const link of [...links]) api.removeLink(link)
      for (const handle of handles) {
        world.removeBody(handle.body)
        handle.mesh?.parent?.remove(handle.mesh)
        disposeTree(handle.mesh)
      }
      handles = []
      links = []
      selected = null
      dragging = null
      api.highlight(null)
      api.hover(null)
      api.clearGuide()
      syncRotationLock()
    }
  }

  /* -------------------------------------------------------------- 内部实现 */

  function disposeTree(object) {
    if (!object) return
    object.traverse?.(node => {
      node.geometry?.dispose?.()
      const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : []
      materials.forEach(m => {
        m.map?.dispose?.()
        m.dispose?.()
      })
    })
  }

  /**
   * 被连接的物体锁住旋转。
   * 约束是按锚点解的，物体一旦自由翻滚，锚点就会绕着质心转，绳长看着就对不上；
   * 高中受力图里物体本来就是质点，锁住旋转反而更接近课堂上的画法。
   */
  function syncRotationLock() {
    const linked = new Set()
    for (const link of links) {
      if (link.a) linked.add(link.a)
      if (link.b) linked.add(link.b)
    }
    for (const handle of handles) {
      if (handle.partId === 'conveyor') continue
      if (handle.body.type !== CANNON.Body.DYNAMIC) continue
      const lock = linked.has(handle)
      if (handle.body.fixedRotation === lock) continue
      handle.body.fixedRotation = lock
      handle.body.updateMassProperties()
      if (lock) handle.body.angularVelocity.setZero()
      handle.body.aabbNeedsUpdate = true
    }
  }

  function nearestAnchorTo(handle, target) {
    let best = handle.anchors[0]
    let bestD = Infinity
    const targetPos = target.body.position
    for (const anchor of handle.anchors) {
      anchorWorld(handle.body, anchor.pos, _tmp)
      const d = _tmp.distanceSquared(targetPos)
      if (d < bestD) {
        bestD = d
        best = anchor
      }
    }
    return best
  }

  /** 自动挑最近的一对锚点：连到球顶、物块侧面、小车挂钩，都靠这一步 */
  function nearestAnchors(a, b) {
    let best = null
    for (const aa of a.anchors) {
      for (const bb of b.anchors) {
        anchorWorld(a.body, aa.pos, _pa)
        anchorWorld(b.body, bb.pos, _pb)
        const d = _pa.distanceTo(_pb)
        if (!best || d < best.d) best = { aa, bb, d }
      }
    }
    return best
  }

  function createHinge(a, b, pair) {
    // 一端是静置装置 → 铰接在它的锚点上；两端都能动 → 铰接在两点中点（悬空支点）
    const staticSide = a.part.static ? a : b.part.static ? b : null
    const moving = staticSide === a ? b : a
    const link = {
      id: nextId++,
      type: 'hinge',
      a: moving,
      b: staticSide || null,
      anchorA: staticSide === a ? pair.bb.pos : pair.aa.pos,
      anchorB: staticSide ? (staticSide === a ? pair.aa.pos : pair.bb.pos) : null,
      anchorWorld: staticSide
        ? anchorWorld(staticSide.body, staticSide === a ? pair.aa.pos : pair.bb.pos, new CANNON.Vec3())
        : anchorWorld(a.body, pair.aa.pos, new CANNON.Vec3()),
      mesh: makeHingeMarker('#e0a83c'),
      radius: 0.05
    }
    if (staticSide) {
      const pivotB = new CANNON.Vec3(...link.anchorB)
      const pivotA = new CANNON.Vec3(...link.anchorA)
      link.constraint = new CANNON.PointToPointConstraint(moving.body, pivotA, staticSide.body, pivotB)
    } else {
      // 悬空铰链 = 钉在当前位置的转轴，用一个静态锚点体承载
      const anchorBody = new CANNON.Body({ mass: 0, shape: new CANNON.Sphere(0.06) })
      anchorBody.position.copy(link.anchorWorld)
      world.addBody(anchorBody)
      link.anchorBody = anchorBody
      link.constraint = new CANNON.PointToPointConstraint(moving.body, new CANNON.Vec3(...link.anchorA), anchorBody, new CANNON.Vec3())
    }
    world.addConstraint(link.constraint)
    links.push(link)
    api.syncLink(link)
    return { link }
  }

  function applySpring(link) {
    anchorWorld(link.a.body, link.anchorA, _pa)
    anchorWorld(link.b.body, link.anchorB, _pb)
    _n.set(_pb.x - _pa.x, _pb.y - _pa.y, _pb.z - _pa.z)
    const dist = _n.length()
    if (dist < 1e-4) return
    _n.scale(1 / dist, _n)
    // 弹性力 + 沿弹簧方向的阻尼（理想弹簧会永远振荡，实物会停下来）
    const dvx = link.b.body.velocity.x - link.a.body.velocity.x
    const dvy = link.b.body.velocity.y - link.a.body.velocity.y
    const dvz = link.b.body.velocity.z - link.a.body.velocity.z
    const relV = _n.x * dvx + _n.y * dvy + _n.z * dvz
    const force = link.stiffness * (dist - link.rest) + (link.damping ?? 4) * relV
    const mag = clamp(force, -260, 260)
    if (invMassOf(link.a.body) > 0) {
      link.a.body.wakeUp()
      link.a.body.applyForce(new CANNON.Vec3(_n.x * mag, _n.y * mag, _n.z * mag), new CANNON.Vec3())
    }
    if (invMassOf(link.b.body) > 0) {
      link.b.body.wakeUp()
      link.b.body.applyForce(new CANNON.Vec3(-_n.x * mag, -_n.y * mag, -_n.z * mag), new CANNON.Vec3())
    }
  }

  function solveDistance(link, h, withBias = true) {
    anchorWorld(link.a.body, link.anchorA, _pa)
    anchorWorld(link.b.body, link.anchorB, _pb)
    _n.set(_pb.x - _pa.x, _pb.y - _pa.y, _pb.z - _pa.z)
    const dist = _n.length()
    if (dist < 1e-5) return
    _n.scale(1 / dist, _n)

    const invA = invMassOf(link.a.body)
    const invB = invMassOf(link.b.body)
    const invSum = invA + invB
    if (invSum < 1e-9) return

    const err = dist - link.length
    // 绳只能拉：距离小于绳长时完全自由
    if (link.type === 'rope' && err <= 0) return

    const dvx = link.b.body.velocity.x - link.a.body.velocity.x
    const dvy = link.b.body.velocity.y - link.a.body.velocity.y
    const dvz = link.b.body.velocity.z - link.a.body.velocity.z
    const rel = _n.x * dvx + _n.y * dvy + _n.z * dvz

    // 期望相对速度：把长度误差在 ~0.2 s 内消掉
    const bias = withBias ? (clamp(err, -0.6, 0.6) * 0.5) / Math.max(h, 1 / 240) : 0
    let desired = -clamp(bias, -6, 6)
    let j = (desired - rel) / invSum

    if (link.type === 'rope' && j > 0) j = 0 // 绳只提供拉力，不能推
    if (j === 0) return

    if (invA > 0) {
      link.a.body.wakeUp()
      link.a.body.velocity.x -= _n.x * j * invA
      link.a.body.velocity.y -= _n.y * j * invA
      link.a.body.velocity.z -= _n.z * j * invA
    }
    if (invB > 0) {
      link.b.body.wakeUp()
      link.b.body.velocity.x += _n.x * j * invB
      link.b.body.velocity.y += _n.y * j * invB
      link.b.body.velocity.z += _n.z * j * invB
    }
  }

  /**
   * 绕滑轮绳：绳长 = (y轮 - yA) + (y轮 - yB) 必须为常量，
   * 对时间求导就是 vA_y = -vB_y —— 一端上升多少，另一端就下降多少。
   */
  function solvePulleyRope(link, h, withBias = true) {
    const anchor = link.pulleyAnchor
    anchorWorld(link.pulley.body, anchor, _tmp)
    const hy = _tmp.y
    anchorWorld(link.a.body, link.anchorA, _pa)
    anchorWorld(link.b.body, link.anchorB, _pb)

    const invA = invMassOf(link.a.body)
    const invB = invMassOf(link.b.body)
    const invSum = invA + invB
    if (invSum < 1e-9) return

    const err = 2 * hy - _pa.y - _pb.y - link.length
    if (err < -0.02) return // 绳松弛
    const rel = link.a.body.velocity.y + link.b.body.velocity.y
    // Cdot = -(vA_y + vB_y)，所以目标 rel = +β·C/Δt（与距离约束反号）
    const bias = withBias ? (clamp(err, -0.5, 0.5) * 0.5) / Math.max(h, 1 / 240) : 0
    const desired = clamp(bias, -6, 6)
    let j = (desired - rel) / invSum

    if (invA > 0) {
      link.a.body.wakeUp()
      link.a.body.velocity.y += j * invA
    }
    if (invB > 0) {
      link.b.body.wakeUp()
      link.b.body.velocity.y += j * invB
    }
  }

  function correctPosition(link) {
    if (link.type === 'hinge') return // 交给 cannon 的 PointToPointConstraint
    if (link.type === 'spring') return // 弹簧是力，不做位置约束
    if (link.type === 'pulleyRope') {
      const invA = invMassOf(link.a.body)
      const invB = invMassOf(link.b.body)
      const invSum = invA + invB
      if (invSum < 1e-9) return
      anchorWorld(link.pulley.body, link.pulleyAnchor, _tmp)
      anchorWorld(link.a.body, link.anchorA, _pa)
      anchorWorld(link.b.body, link.anchorB, _pb)
      const err = 2 * _tmp.y - _pa.y - _pb.y - link.length
      if (err <= 0) return
      // err > 0 说明绳比原长更长（两端太低），要把它们抬起来
      const corr = Math.min(err, 0.25) * 0.3
      if (invA > 0) link.a.body.position.y += (corr * invA) / invSum
      if (invB > 0) link.b.body.position.y += (corr * invB) / invSum
      return
    }

    anchorWorld(link.a.body, link.anchorA, _pa)
    anchorWorld(link.b.body, link.anchorB, _pb)
    _n.set(_pb.x - _pa.x, _pb.y - _pa.y, _pb.z - _pa.z)
    const dist = _n.length()
    if (dist < 1e-5) return
    _n.scale(1 / dist, _n)
    const err = dist - link.length
    if (link.type === 'rope' && err <= 0) return
    const invA = invMassOf(link.a.body)
    const invB = invMassOf(link.b.body)
    const invSum = invA + invB
    if (invSum < 1e-9) return
    // 太远就把两端拉近：a 沿 n 靠向 b，b 沿 -n 靠向 a
    const corr = clamp(err, -0.3, 0.3) * 0.22
    if (invA > 0) {
      link.a.body.position.x += (_n.x * corr * invA) / invSum
      link.a.body.position.y += (_n.y * corr * invA) / invSum
      link.a.body.position.z += (_n.z * corr * invA) / invSum
    }
    if (invB > 0) {
      link.b.body.position.x -= (_n.x * corr * invB) / invSum
      link.b.body.position.y -= (_n.y * corr * invB) / invSum
      link.b.body.position.z -= (_n.z * corr * invB) / invSum
    }
  }

  function syncPulleyRope(link) {
    anchorWorld(link.pulley.body, link.pulleyAnchor, _tmp)
    anchorWorld(link.a.body, link.anchorA, _pa)
    anchorWorld(link.b.body, link.anchorB, _pb)
    const segs = link.mesh?.children
    if (!segs || segs.length < 2) return
    const axle = new THREE.Vector3(_tmp.x, _tmp.y, _tmp.z)
    setSegment(segs[0], new THREE.Vector3(_pa.x, _pa.y, _pa.z), axle, link.radius)
    setSegment(segs[1], axle, new THREE.Vector3(_pb.x, _pb.y, _pb.z), link.radius)
  }

  function setSegment(mesh, from, to, radius) {
    const dir = new THREE.Vector3().subVectors(to, from)
    const len = Math.max(1e-3, dir.length())
    mesh.position.copy(from).addScaledVector(dir, 0.5)
    mesh.scale.set(radius, len, radius)
    mesh.quaternion.setFromUnitVectors(UP, dir.normalize())
  }

  /** 带身不能真的跑掉：每步把位姿钉回原位，只保留速度 */
  function holdBelts() {
    for (const belt of handles) {
      if (belt.partId !== 'conveyor' || !belt.body) continue
      belt.body.position.copy(belt.spawn.position)
      belt.body.quaternion.copy(belt.spawn.quaternion)
      belt.body.velocity.set(belt.beltSpeed ?? 2.2, 0, 0)
      belt.body.aabbNeedsUpdate = true
    }
  }

  return api
}
