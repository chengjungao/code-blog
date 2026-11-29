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

/** 物理固定步长：摩擦系数的标定、子步数都依赖它，改这里就一起改 */
const FIXED_DT = 1 / 120
const MAX_SUB_STEPS = 4

/** 默认摩擦系数：地面与器材之间用同一档，UI 可以整体调（临界角 = arctan μ，μ=0 就是光滑） */
const DEFAULT_FRICTION = 0.4

/** 受力箭头的配色：与屏幕上读数列一一对应 */
export const FORCE_COLORS = {
  gravity: '#df654f',
  normal: '#4f8f7a',
  friction: '#e0a83c',
  tension: '#7b6fa8',
  force: '#df8d57',
  net: '#3f7f8f'
}

const _pa = new CANNON.Vec3()
const _pb = new CANNON.Vec3()
const _n = new CANNON.Vec3()
const _tmp = new CANNON.Vec3()

const _normalMat = new THREE.Matrix3()
const _pickRay = new THREE.Raycaster()
const _down = new THREE.Vector3(0, -1, 0)
const _tmpVec = new THREE.Vector3()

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

/**
 * 碰撞形状在自身坐标系里的最低点（y 分量）。
 * 把器材底面贴到某个面上时，抬高多少就由它决定 —— 用形状算，不用几何猜，
 * 这样物块、小球、小车、木板的落位都不会浮在半空或陷进表面。
 */
function lowestLocalY(part, opts) {
  let low = 0
  for (const item of part.shapes(opts || {})) {
    const base = item.offset ? item.offset[1] : 0
    if (item.type === 'box') low = Math.min(low, base - item.half[1])
    else if (item.type === 'sphere') low = Math.min(low, base - item.radius)
    else if (item.type === 'cylinder') {
      const tilt = item.euler ? Math.abs(Math.sin(item.euler.x || 0)) : 0
      const half = tilt > 0.7 ? item.radius : item.height / 2
      low = Math.min(low, base - half)
    }
  }
  return low
}

/** 射线命中面的法线（转到世界坐标）；命中背面时翻正，永远朝上 */
function hitNormal(hit, out = new THREE.Vector3()) {
  if (!hit?.face) return out.set(0, 1, 0)
  _normalMat.getNormalMatrix(hit.object.matrixWorld)
  out.copy(hit.face.normal).applyMatrix3(_normalMat).normalize()
  if (out.y < 0) out.negate()
  return out
}

/**
 * 传送带表面的速度矢量（沿带面方向）。
 * 带子倾斜时带速也必须斜着走，否则物体会被「水平」往前送，看着像在爬坡。
 * 只有 x/y 分量：带子的宽度方向不传送。
 */
function beltVelocity(handle) {
  const speed = handle.beltSpeed ?? 2.2
  const theta = ((handle.opts?.angle ?? 0) * Math.PI) / 180
  return { x: speed * Math.cos(theta), y: speed * Math.sin(theta) }
}

export function createFreeWorld({ kit, root, onEvent }) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) })
  world.allowSleep = true
  world.solver.iterations = 14
  world.broadphase = new CANNON.SAPBroadphase(world)

  // 摩擦系数属于「这一个场地」：以前放模块级变量，新建场地会继承上一场设的值，
  // 于是搭好斜面却发现「μ 明明显示 0.4，物块却在滑」
  let frictionMu = DEFAULT_FRICTION

  /**
   * 重力开关。搭建阶段重力是关着的：器材悬在原地不动，可以慢慢摆位、贴合、固连，
   * 摆稳了再「开始受力」。默认开着，Node 自检脚本照旧按真实重力跑。
   */
  let gravityOn = true

  const bodyMaterial = new CANNON.Material('body')
  const groundMaterial = new CANNON.Material('ground')
  /**
   * cannon 的 `maxForce` 被 GSSolver 当成「冲量上限」直接用，没有除以 dt
   * （见 GSSolver.solve 里的 `lambdaj + deltalambda > c.maxForce` 分支），
   * 而摩擦上限是 `friction * |g| * 约化质量`。所以填 0.35 得到的并不是 μ=0.35，
   * 而是 0.35 * m * g / dt 量级的力——2 kg 的物块等于 800 N，任何箱子都被焊死在斜面上。
   *
   * 两个换算：
   *   1. 除 dt：把「冲量上限」还原成「力的上限」
   *   2. 除 4：上限是按「每个接触点、每个切向」各算一份的，箱体贴面时正好 4 个接触点，
   *      于是总摩擦被再放大 4 倍
   * 标定完在 22° 附近出现滑动临界（arctan 0.4 = 21.8°），与课本的 tanθ = μ 一致。
   */
  const CONTACT_POINTS = 4
  const frictionFor = mu => (mu * FIXED_DT) / CONTACT_POINTS
  const groundContact = new CANNON.ContactMaterial(bodyMaterial, groundMaterial, {
    friction: frictionFor(frictionMu),
    restitution: 0.2
  })
  const bodyContact = new CANNON.ContactMaterial(bodyMaterial, bodyMaterial, {
    friction: frictionFor(frictionMu),
    restitution: 0.18
  })
  world.addContactMaterial(groundContact)
  world.addContactMaterial(bodyContact)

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
    // 睡着的刚体不进窄相，接触方程一个都不会生成 —— 支持力读数会变成 0。
    // 所以在看受力图时把这块器材按住唤醒（停止观察后自然重新入睡）。
    if (probe && probe.body) probe.body.wakeUp()
    for (const link of links) {
      if (link.type === 'spring') applySpring(link)
    }
    for (const belt of handles) {
      if (belt.partId !== 'conveyor' || !belt.body) continue
      const v = beltVelocity(belt)
      belt.body.velocity.set(v.x, v.y, 0)
    }
    // 外力同理：只在外部 step 之后施加一次，会被下一个子步前的清零吃掉一半
    const body = push.target?.body
    if (push.magnitude > 0 && body && body.type === CANNON.Body.DYNAMIC && body.mass > 0) {
      const theta = (push.direction * Math.PI) / 180
      _push.set(Math.sin(theta) * push.magnitude, 0, Math.cos(theta) * push.magnitude)
      body.wakeUp()
      body.applyForce(_push, _zero)
    }
  })

  /** 水平外力（由 UI 持续设置，物理世界每个子步自己施加） */
  const push = { target: null, direction: 0, magnitude: 0 }
  const _push = new CANNON.Vec3()
  const _zero = new CANNON.Vec3()

  let handles = []
  let links = []
  let selected = null
  let dragging = null
  let nextId = 1
  let highlight = null
  let hoverBox = null
  let hovered = null
  let guide = null
  let lastStep = FIXED_DT
  /** 正在观察受力的器材：见 preStep 里为什么必须把它叫醒 */
  let probe = null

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

  /** 器材落地时，质心该离地多高（= 最低点到质心的距离） */
  function sitHeight(part, opts) {
    return -lowestLocalY(part, opts)
  }

  /* ------------------------------------------------------- 放到另一个器材上 */

  /**
   * 从正上方朝下打一条射线，找这件器材「能放东西的那一面」。
   * 用射线而不是写死每个器材的台面高度：斜面是斜的、圆弧是弯的、小车床面在动，
   * 写死坐标必然和画面对不上，射线读的是真实的几何。
   */
  function castOnto(carrier, x, z) {
    if (!carrier?.mesh) return null
    // 刚放进来 / 刚改过姿态的器材，世界矩阵还没被渲染循环刷新，射线会打在旧位置上
    carrier.mesh.updateWorldMatrix(true, true)
    _pickRay.set(_tmpVec.set(x, 14, z), _down)
    const hits = _pickRay.intersectObject(carrier.mesh, true)
    for (const hit of hits) {
      const normal = hitNormal(hit)
      // 只有朝上的面能放东西；侧面/底面继续往下找
      if (normal.y < 0.3) continue
      return { point: hit.point.clone(), normal }
    }
    return null
  }

  /**
   * 把器材摆成「底面贴着这个面」的姿态。
   * 法线决定倾角 —— 放在斜面上，物块是斜着的，和课本受力图一致；
   * 小球不用对齐（球怎么转都一样）。
   */
  function poseOnSurface(handle, point, normal) {
    const low = lowestLocalY(handle.part, handle.opts)
    const quat = new THREE.Quaternion()
    if (handle.partId !== 'ball') quat.setFromUnitVectors(UP, normal)
    const pos = point.clone().addScaledVector(normal, -low + 0.004)
    handle.body.position.set(pos.x, pos.y, pos.z)
    handle.body.quaternion.set(quat.x, quat.y, quat.z, quat.w)
    handle.body.aabbNeedsUpdate = true
    // 放好的位置就是新的复位点：点「重置」回到放上去的样子，而不是最初的出生点
    handle.spawn.position.copy(handle.body.position)
    handle.spawn.quaternion.copy(handle.body.quaternion)
    // 已经锁旋转的器材（比如用绳拴着的物块）换了倾角，锁定的朝向也要跟着换
    if (handle.rotLock) handle.rotLock.copy(handle.body.quaternion)
    api.sync(handle)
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
        /** 拖拽会把 body 临时改成 KINEMATIC，松手要还原成它本来的类型 */
        baseType: body.type,
        /** 软锁旋转时钉住的朝向（见 syncRotationLock） */
        rotLock: null,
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
      if (selected === handle) {
        selected = null
        push.target = null
        push.magnitude = 0
        api.setForceProbe(null)
      }
      if (probe === handle) api.setForceProbe(null)
      if (hovered === handle) api.hover(null)
    },

    /* -------------------------------------------------------- 器材组合 */

    /**
     * 贴合：把 rider 放到 carrier 的表面上。
     * 先按 rider 当前水平位置垂直下打射线；打不到就钳进 carrier 的水平范围再打，
     * 这样物块摆在斜面旁边点「贴合」，也会落到斜面上，而不是报「放不上去」。
     */
    placeOn(rider, carrier) {
      if (!rider || !carrier) return { error: '需要两个器材' }
      if (rider === carrier) return { error: '不能放在自己身上' }
      if (rider.part.static) return { error: `${rider.label} 是静置装置，不用往上放` }
      if (!carrier.mesh) return { error: `${carrier.label} 没有可以放东西的面` }

      const p = rider.body.position
      const box = new THREE.Box3().setFromObject(carrier.mesh)
      const cx = clamp(p.x, box.min.x + 0.1, box.max.x - 0.1)
      const cz = clamp(p.z, box.min.z + 0.1, box.max.z - 0.1)
      let spot = castOnto(carrier, cx, cz)
      if (!spot) spot = castOnto(carrier, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2)
      if (!spot) return { error: `${carrier.label} 上没有能放东西的平面` }

      poseOnSurface(rider, spot.point, spot.normal)
      rider.body.velocity.setZero()
      rider.body.angularVelocity.setZero()
      rider.body.wakeUp()
      // 记住「站在谁身上」：斜面改倾角时要把它重新贴一次，不能悬在半空
      rider.support = carrier
      return { spot }
    },

    /**
     * 固连：贴合 + 固连成整体。
     * 质量并给「托住它的那件」，被固连的物体退化成静态挂件、每步跟着走 ——
     * 于是推小车时的加速度是 (m车 + m物) 的真实结果，正是整体法要算的那个数。
     */
    weld(rider, carrier) {
      if (!rider || !carrier) return { error: '需要两个器材' }
      if (rider === carrier) return { error: '不能和自己固连' }
      if (carrier.part.static) return { error: `${carrier.label} 本来就不动，用「贴合」放上去即可` }
      if (rider.part.static) return { error: `${rider.label} 是静置装置，不能固连` }
      if (links.some(item => item.type === 'weld' && (item.a === rider || item.b === rider))) {
        return { error: `${rider.label} 已经固连在别的器材上` }
      }

      const placed = api.placeOn(rider, carrier)
      if (placed.error) return placed

      const mass = rider.body.mass
      const offset = new CANNON.Vec3().copy(rider.body.position).vsub(carrier.body.position)

      rider.body.mass = 0
      rider.body.type = CANNON.Body.STATIC
      rider.body.collisionResponse = false
      // 光关 collisionResponse 不够：接触方程虽然被禁用，摩擦方程照样会生成，
      // 于是这块「静止的挂件」会像焊在地上一样把小车按住。必须整对过滤掉。
      rider.body.collisionFilterGroup = 0
      rider.body.collisionFilterMask = 0
      rider.body.velocity.setZero()
      rider.body.angularVelocity.setZero()
      rider.body.updateMassProperties()
      rider.body.aabbNeedsUpdate = true

      carrier.body.mass += mass
      carrier.body.updateMassProperties()
      carrier.body.wakeUp()

      const link = {
        id: nextId++,
        type: 'weld',
        a: carrier,
        b: rider,
        offset,
        addedMass: mass,
        mesh: null
      }
      links.push(link)
      syncRotationLock()
      return { link }
    },

    /** 拖拽途中落到了别的器材上：吸附到它那一面。返回是否已经贴住了 */
    dragOnto(hit) {
      if (!dragging || dragging.part.static) return false
      const normal = hitNormal(hit)
      // 竖着的侧面不放东西：保持当前位置，等指针挪到顶面再贴
      if (normal.y < 0.3) return true
      poseOnSurface(dragging, hit.point, normal)
      return true
    },

    /** 固连后 body.mass 已被合并/转走，质量读数与滑块都得走这里 */
    massOf(handle) {
      if (!handle) return 0
      const welded = links.find(item => item.type === 'weld' && item.b === handle)
      if (welded) return welded.addedMass
      const hosted = links.filter(item => item.type === 'weld' && item.a === handle)
      if (hosted.length) {
        const extra = hosted.reduce((sum, item) => sum + item.addedMass, 0)
        return Math.max(0.1, handle.body.mass - extra)
      }
      return handle.body.mass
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
      if (tool === 'place' || tool === 'weld') {
        return { error: '贴合与固连请用器材组合的入口' }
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
      // 固连要先把质量还回去，否则断开的物块会变成「无质量的幽灵」
      if (link.type === 'weld' && link.a && link.b) {
        link.a.body.mass = Math.max(0.1, link.a.body.mass - link.addedMass)
        link.a.body.updateMassProperties()
        link.b.body.mass = link.addedMass
        link.b.body.type = CANNON.Body.DYNAMIC
        link.b.body.collisionResponse = true
        link.b.body.collisionFilterGroup = 1
        link.b.body.collisionFilterMask = -1
        link.b.body.updateMassProperties()
        link.b.body.wakeUp()
        link.b.body.aabbNeedsUpdate = true
      }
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
      // 拖就走：固连的物体被拽开等于拆胶，直接把固连关系断掉
      const weld = links.find(item => item.type === 'weld' && item.b === handle)
      if (weld) api.removeLink(weld)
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
      // 静置装置拖完还是静置，传送带还是 KINEMATIC —— 都按出生时的类型还原
      dragging.body.type = dragging.baseType ?? (dragging.body.mass > 0 ? CANNON.Body.DYNAMIC : CANNON.Body.STATIC)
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
      // 换了对象就把外力清零，否则会继续推上一个选中件
      push.target = null
      push.magnitude = 0
      api.highlight(handle)
      // 选中即观察：选中件保持清醒，接触力才读得到真值
      api.setForceProbe(handle)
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
    sitHeight,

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
      // 固连件本身没有质量，推力要落到托着它的那件上，否则「选物块推不动」很费解
      const weld = selected && links.find(item => item.type === 'weld' && item.b === selected)
      const target = weld ? weld.a : selected
      if (!target || target.body.mass === 0) {
        push.target = null
        push.magnitude = 0
        return
      }
      // 只登记，真正的施加在 preStep 里做（见上面的注释）
      push.target = target
      push.direction = directionDeg
      push.magnitude = magnitude
    },

    /** 当前的静摩擦上限 μmg：低于它的外力推不动，UI 上要提示出来 */
    staticFrictionOf(handle) {
      const target = handle || selected
      if (!target) return 0
      const weld = links.find(item => item.type === 'weld' && item.b === target)
      const body = (weld ? weld.a : target).body
      // 摆放模式下没有正压力，静摩擦上限自然是 0
      return gravityOn ? frictionMu * G * body.mass : 0
    },

    /** 整体摩擦系数：地面与器材之间同时生效，临界角 = arctan μ；μ = 0 就是光滑水平面 */
    setFriction(mu) {
      frictionMu = clamp(mu, 0, 0.9)
      groundContact.friction = frictionFor(frictionMu)
      bodyContact.friction = frictionFor(frictionMu)
      for (const handle of handles) handle.body.wakeUp()
      return frictionMu
    },

    get friction() {
      return frictionMu
    },

    /* ------------------------------------------------------ 重力开关（摆放模式） */

    /**
     * 关掉重力 = 摆放模式：器材悬在原地，怎么摆都不会掉、不会滑。
     * 同时把残余速度抹掉 —— 正在落下的器材会当场停住，不会带着速度继续滑。
     * 打开重力就是「放手」，一切按真实受力来。
     */
    setGravity(on) {
      const next = !!on
      if (next === gravityOn) return gravityOn
      gravityOn = next
      world.gravity.set(0, next ? -G : 0, 0)
      for (const handle of handles) {
        const body = handle.body
        if (!body) continue
        if (!next) {
          body.velocity.setZero()
          body.angularVelocity.setZero()
          handle.lastVelocity.setZero()
          handle.accel.setZero()
        }
        // 零重力下睡着也行，但唤醒一下保证接触/读数立刻恢复
        body.wakeUp()
      }
      return gravityOn
    },

    get gravityOn() {
      return gravityOn
    },

    /* -------------------------------------------------------- 初速度 */

    /**
     * 给器材一个初速度（speed 沿水平 +x，仰角 angleDeg 朝上）。
     * 记在 handle.launch 上，重置时自动再给一次 —— 平抛、斜抛这类实验要能反复看。
     */
    setLaunch(handle, speed, angleDeg) {
      if (!handle) return
      handle.launch = { speed: Math.max(0, speed), angle: angleDeg }
      api.launch(handle)
    },

    launch(handle) {
      const item = handle || selected
      if (!item) return
      const launch = item.launch
      if (!launch) return
      const body = item.body
      if (body.type !== CANNON.Body.DYNAMIC) return
      const theta = (launch.angle * Math.PI) / 180
      body.velocity.set(launch.speed * Math.cos(theta), launch.speed * Math.sin(theta), 0)
      body.angularVelocity.setZero()
      body.wakeUp()
    },

    clearLaunch(handle) {
      if (handle) handle.launch = null
    },

    clearForce() {
      push.target = null
      push.magnitude = 0
    },

    setMass(handle, mass) {
      if (!handle) return
      const next = Math.max(0.1, mass)
      const welded = links.find(item => item.type === 'weld' && item.b === handle)
      if (welded) {
        // 固连件的质量寄存在 host 身上，改质量要连带调整那边的总量
        welded.a.body.mass += next - welded.addedMass
        welded.a.body.updateMassProperties()
        welded.addedMass = next
        return
      }
      if (handle.body.mass === 0) return
      // 承载件：滑块调的是它自己的质量，固连件的那份要保留
      const hosted = links.filter(item => item.type === 'weld' && item.a === handle)
      const extra = hosted.reduce((sum, item) => sum + item.addedMass, 0)
      handle.body.mass = next + extra
      handle.body.updateMassProperties()
      handle.body.wakeUp()
    },

    /** 斜面角度这类几何参数：形状与姿态一起改，body 引用不变，连接不会断 */
    setAngle(handle, angle) {
      if (!handle) return
      const kind = handle.partId
      if (kind !== 'incline' && kind !== 'conveyor') return
      handle.opts.angle = angle
      const theta = (angle * Math.PI) / 180
      // 传送带转 +θ（左低右高）：带速 +v 才是「往坡上送」，跟课本图一致；
      // 斜面沿用 -θ（左高右低），物块从右端滑下。
      const spin = kind === 'conveyor' ? theta : -theta
      handle.body.quaternion.setFromEuler(0, 0, spin)
      // 抬到「最低点刚好落地」：转 θ 后最远端会往下沉 halfL·sinθ
      handle.body.position.y =
        kind === 'conveyor'
          ? ((handle.opts.length ?? 3.6) / 2) * Math.sin(theta) + 0.01
          : 3.1 * Math.sin(theta) + 0.08 * Math.cos(theta)
      handle.body.aabbNeedsUpdate = true
      if (handle.mesh) handle.mesh.rotation.z = spin
      // 改完倾角就是「新的初始摆法」：重置要回到这个姿态，而不是加器材时的水平样子
      handle.spawn.position.copy(handle.body.position)
      handle.spawn.quaternion.copy(handle.body.quaternion)
      api.sync(handle)
      // 倾角变了，站在它上面的器材要重新贴一次面
      for (const rider of handles) {
        if (rider.support === handle) api.placeOn(rider, handle)
      }
    },

    /**
     * 按当前 opts 重建一件器材的几何与碰撞体。
     * 带长这种会改形状的参数必须走这里：只换 mesh 会变成「看着变长了、碰撞还是短的」。
     */
    rebuildPart(handle) {
      if (!handle) return
      const old = handle.mesh
      if (old) {
        old.parent?.remove(old)
        disposeTree(old)
      }
      const mesh = handle.part.build(kit, handle.opts)
      if (mesh && !mesh.parent) root.add(mesh)
      handle.mesh = mesh
      handle.body.shapes.length = 0
      handle.body.shapeOffsets.length = 0
      handle.body.shapeOrientations.length = 0
      buildShapes(handle.body, handle.part.shapes(handle.opts))
      handle.body.updateBoundingRadius()
      handle.body.updateMassProperties()
      // 选中框是按旧 mesh 建的，换完几何要重挂一次
      if (selected === handle) api.highlight(handle)
    },

    /** 改带长：几何、碰撞体一起换，带上的物块重新贴面 */
    setLength(handle, length) {
      if (!handle || handle.partId !== 'conveyor') return
      handle.opts.length = length
      api.rebuildPart(handle)
      const theta = ((handle.opts.angle ?? 0) * Math.PI) / 180
      handle.body.quaternion.setFromEuler(0, 0, theta)
      handle.body.position.y = (length / 2) * Math.sin(theta) + 0.01
      handle.body.aabbNeedsUpdate = true
      if (handle.mesh) handle.mesh.rotation.z = theta
      handle.spawn.position.copy(handle.body.position)
      handle.spawn.quaternion.copy(handle.body.quaternion)
      api.sync(handle)
      for (const rider of handles) {
        if (rider.support === handle) api.placeOn(rider, handle)
      }
    },

    setBeltSpeed(handle, speed) {
      if (handle) handle.beltSpeed = speed
    },

    /* -------------------------------------------------------- 方案存取 */

    /**
     * 把当前搭建存成纯数据（只含数组/数字/字符串，可以直接 JSON.stringify 进 localStorage）。
     * 存的是「位姿 + 参数 + 连接」，不是物理对象本身：读回来时按保存的顺序重搭一遍，
     * 所以固连的质量合并、绳长这些都是从几何重新推出来的，不会出现存了一半的中间态。
     */
    snapshot() {
      const idx = handle => (handle ? handles.indexOf(handle) : -1)
      const num = v => (Number.isFinite(v) ? Math.round(v * 1e5) / 1e5 : null)
      const arr = v => (v ? [num(v.x), num(v.y), num(v.z)] : null)
      return {
        version: 1,
        friction: num(frictionMu),
        parts: handles.map(handle => ({
          partId: handle.partId,
          label: handle.label,
          pos: arr(handle.body.position),
          quat: [num(handle.body.quaternion.x), num(handle.body.quaternion.y), num(handle.body.quaternion.z), num(handle.body.quaternion.w)],
          mass: num(api.massOf(handle)),
          angle: handle.opts?.angle ?? null,
          length: handle.opts?.length ?? null,
          beltSpeed: handle.beltSpeed ?? null,
          launch: handle.launch ? { speed: num(handle.launch.speed), angle: num(handle.launch.angle) } : null,
          support: idx(handle.support)
        })),
        links: links.map(link => ({
          type: link.type,
          a: idx(link.a),
          b: idx(link.b),
          pulley: idx(link.pulley),
          length: num(link.length),
          addedMass: num(link.addedMass)
        }))
      }
    },

    /** 读回 snapshot()：清空后重搭，最后把位姿按保存值钉一遍 */
    restore(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.parts)) return { error: '方案数据不完整' }
      api.clear()

      const made = []
      for (const item of snapshot.parts) {
        const pos = item.pos || []
        const handle = api.addPart(item.partId, { x: pos[0] ?? 0, y: pos[1] ?? 0, z: pos[2] ?? 0 })
        if (!handle) continue
        // 带长排在倾角前面：机身要抬多高是按带长算的，顺序反了会差半截
        if (item.length != null) api.setLength(handle, item.length)
        if (item.angle != null) api.setAngle(handle, item.angle)
        if (item.beltSpeed != null) api.setBeltSpeed(handle, item.beltSpeed)
        made.push(handle)
      }
      const at = index => (Number.isInteger(index) && index >= 0 ? made[index] || null : null)

      // 先把位姿摆成保存的样子，再重放连接：固连的偏移、绳长都是从这份几何推出来的
      for (let i = 0; i < made.length; i++) api.xform(made[i], snapshot.parts[i])

      for (const link of snapshot.links || []) {
        const a = at(link.a)
        const b = at(link.b)
        if (!a) continue
        if (link.type === 'hinge') api.pin(a)
        else if (link.type === 'weld') api.weld(b, a)
        else if (link.type === 'pulleyRope') {
          const pulley = at(link.pulley)
          if (b && pulley) api.createPulleyRope(pulley, a, b)
        } else if (b) api.connect(link.type, a, b)
      }

      // 重放过程里贴合/固连会把器材挪一点，最后一次全部按保存值对齐
      for (let i = 0; i < made.length; i++) api.xform(made[i], snapshot.parts[i])
      // 「站在谁身上」记回来，读回方案后改斜面倾角，上面的物块才会跟着重贴
      for (let i = 0; i < made.length; i++) made[i].support = at(snapshot.parts[i].support)
      // 质量放在最后设：固连已经把质量并进主机了，这里调的是「这件器材本身多少 kg」
      for (let i = 0; i < made.length; i++) {
        const mass = snapshot.parts[i].mass
        if (mass && made[i].body.type === CANNON.Body.DYNAMIC) api.setMass(made[i], mass)
      }
      if (snapshot.friction != null) api.setFriction(snapshot.friction)

      api.sync()
      return { count: made.length }
    },

    /**
     * 把一件器材钉到指定位姿：位置、朝向、初速度都用保存值。
     * spawn 一起改，这样「重置」回到的是这份方案本身，而不是加器材时的默认位置。
     */
    xform(handle, item) {
      if (!handle || !item) return
      const pos = item.pos || [0, handle.offsetY, 0]
      const quat = item.quat || [0, 0, 0, 1]
      handle.body.position.set(pos[0], pos[1], pos[2])
      handle.body.quaternion.set(quat[0], quat[1], quat[2], quat[3])
      handle.body.velocity.setZero()
      handle.body.angularVelocity.setZero()
      handle.body.aabbNeedsUpdate = true
      handle.body.wakeUp()
      handle.lastVelocity.setZero()
      handle.accel.setZero()
      handle.spawn.position.copy(handle.body.position)
      handle.spawn.quaternion.copy(handle.body.quaternion)
      if (handle.rotLock) handle.rotLock.copy(handle.body.quaternion)
      handle.support = null
      handle.launch = item.launch ? { speed: item.launch.speed, angle: item.launch.angle } : null
      api.sync(handle)
    },

    /* ---------------------------------------------------------- 约束求解 */

    step(dt) {
      const h = clamp(dt, 1 / 240, 0.05)
      lastStep = h

      // 张力每步重新累加：一次 step 要扫 3 轮，各轮冲量相加才等于整步的力
      for (const link of links) link.force = 0

      // 绳/杆/滑轮绳用冲量：先改速度再让 cannon 积分，不会与接触求解打架
      for (let pass = 0; pass < 3; pass++) {
        for (const link of links) {
          if (link.type === 'rope' || link.type === 'rod') solveDistance(link, h, true)
          else if (link.type === 'pulleyRope') solvePulleyRope(link, h, true)
        }
      }

      // 自己定步，不用 cannon 的 (dt, elapsed, maxSubSteps) 形式：
      // 那个循环里有「算超时就 break」的保护，慢机器上一帧只积 1 个子步、
      // 物理时间比画面少一半 —— 实测表现为绳张力读数只有 mg 的一半。
      const sub = Math.max(1, Math.min(Math.round(h / FIXED_DT), MAX_SUB_STEPS))
      for (let i = 0; i < sub; i++) world.step(FIXED_DT)
      holdBelts()
      applyWelds()
      applyRotationLock()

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
          const weld = links.find(item => item.type === 'weld' && item.b === handle)
          if (weld) {
            // 固连件跟着 host 走，加速度也用 host 的，否则读数会在动却显示 a = 0
            handle.accel.copy(weld.a.accel)
            handle.lastVelocity.copy(weld.a.body.velocity)
          } else {
            handle.lastVelocity.setZero()
            handle.accel.setZero()
          }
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

    /* ---------------------------------------------------------- 真实受力 */

    /**
     * 把这块器材「此刻真实受到的力」拆出来：重力、支持力、摩擦力、连接张力、外力。
     * 数据全部来自引擎当步的求解结果，不是按公式摆出来的示意图 ——
     * 所以它和读数、和物体的实际运动是同一套数。
     */
    forcesOf(handle) {
      const item = handle || selected
      if (!item) return []
      // 固连件已经没有独立质量，受力都记在主机身上；箭头也跟着画在主机上
      const target = api.forceAnchor(item)
      const body = target.body
      const list = []

      const mass = api.massOf(target)
      // 摆放模式（重力关）下受力就是 0，面板上不该还挂着一个 mg
      if (gravityOn && mass > 0) list.push({ id: 'gravity', name: '重力 mg', mag: mass * G, dir: [0, -1, 0], color: FORCE_COLORS.gravity })

      const contact = collectContact(body)
      const normal = vecOf(contact.normal)
      if (normal > 0.2) {
        list.push({ id: 'normal', name: '支持力 N', mag: normal, dir: unitOf(contact.normal), color: FORCE_COLORS.normal })
      }
      const friction = vecOf(contact.friction)
      if (friction > 0.2) {
        list.push({ id: 'friction', name: '摩擦力 f', mag: friction, dir: unitOf(contact.friction), color: FORCE_COLORS.friction })
      }

      for (const link of links) {
        const mag = Math.abs(link.force || 0)
        if (mag < 0.5) continue
        if (link.type === 'pulleyRope') {
          if (link.a !== target && link.b !== target) continue
          const up = (link.force || 0) >= 0 ? 1 : -1
          list.push({ id: 'tension', name: '绳拉力 T', mag, dir: [0, up, 0], color: FORCE_COLORS.tension })
          continue
        }
        if (link.type !== 'rope' && link.type !== 'rod' && link.type !== 'spring') continue
        if (link.a !== target && link.b !== target) continue
        anchorWorld(link.a.body, link.anchorA, _pa)
        anchorWorld(link.b.body, link.anchorB, _pb)
        _n.set(_pb.x - _pa.x, _pb.y - _pa.y, _pb.z - _pa.z)
        const len = _n.length() || 1
        // a 端受力指向 b，b 端受力指向 a；弹簧被压缩时方向反过来
        let sign = link.a === target ? 1 : -1
        if (link.type === 'spring' && (link.force || 0) < 0) sign = -sign
        list.push({
          id: 'tension',
          name: link.type === 'spring' ? '弹力 F' : link.type === 'rod' ? '杆力 T' : '绳拉力 T',
          mag,
          dir: [(_n.x / len) * sign, (_n.y / len) * sign, (_n.z / len) * sign],
          color: FORCE_COLORS.tension
        })
      }

      if (push.magnitude > 0 && push.target === target) {
        const theta = (push.direction * Math.PI) / 180
        list.push({ id: 'force', name: '外力 F', mag: push.magnitude, dir: [Math.sin(theta), 0, Math.cos(theta)], color: FORCE_COLORS.force })
      }
      // 合力：所有力矢量和，教学上用来对 F合 = ma
      const net = [0, 0, 0]
      for (const f of list) {
        net[0] += f.dir[0] * f.mag
        net[1] += f.dir[1] * f.mag
        net[2] += f.dir[2] * f.mag
      }
      list.net = net
      return list
    },

    /**
     * 画受力箭头用的数据：长度按「重力 = 1 m」等比缩放，
     * 于是箭头长短比就是力的大小比（二力平衡时两根箭头一样长，一眼看得出来）。
     */
    forceArrows(handle) {
      const list = api.forcesOf(handle)
      if (!list.length) return []
      const gravity = list.find(item => item.id === 'gravity')?.mag || 9.8
      const k = 1 / Math.max(gravity, 1)
      return list.map(item => ({
        id: item.id,
        name: item.name,
        dir: item.dir,
        length: Math.min(2.6, item.mag * k),
        color: item.color
      }))
    },

    /** 固连件返回托着它的那件：受力、箭头、整体法都对得上 */
    forceAnchor(handle) {
      if (!handle) return null
      const weld = links.find(item => item.type === 'weld' && item.b === handle)
      return weld ? weld.a : handle
    },

    /** 打开受力观察：对应器材要一直醒着（睡着的刚体不产生接触力） */
    setForceProbe(handle) {
      const target = handle ? api.forceAnchor(handle) : null
      probe = target && target.body.type === CANNON.Body.DYNAMIC ? target : null
      if (probe) probe.body.wakeUp()
    },

    /* -------------------------------------------------------------- 数据 */

    /** 选中器材的运动读数，自由搭建也能记数据 */
    readout(handle) {
      const item = handle || selected
      if (!item) return []
      const v = item.body.velocity
      const speed = Math.hypot(v.x, v.y, v.z)
      const accel = Math.hypot(item.accel.x, item.accel.y, item.accel.z)
      const mass = api.massOf(item)
      const rows = [
        { label: '速度 v', value: speed.toFixed(2), unit: 'm/s' },
        { label: '加速度 a', value: accel.toFixed(2), unit: 'm/s²' },
        { label: '高度 h', value: Math.max(0, item.body.position.y - item.offsetY).toFixed(2), unit: 'm' }
      ]
      if (mass > 0) {
        rows.push({ label: '动能 Ek', value: (0.5 * mass * speed * speed).toFixed(2), unit: 'J' })
        rows.push({ label: '质量 m', value: mass.toFixed(1), unit: 'kg' })
      }
      // 受力读数与箭头同一套数，学生可以对「N = mg」「f = μN」逐项核
      const forces = api.forcesOf(item)
      const pick = id => forces.find(f => f.id === id)
      const normal = pick('normal')
      if (normal) rows.push({ label: '支持力 N', value: normal.mag.toFixed(1), unit: 'N' })
      const friction = pick('friction')
      if (friction) rows.push({ label: '摩擦力 f', value: friction.mag.toFixed(1), unit: 'N' })
      const tension = pick('tension')
      if (tension) rows.push({ label: '绳/杆力 T', value: tension.mag.toFixed(1), unit: 'N' })
      if (item.partId === 'incline') rows.push({ label: '倾角 θ', value: String(item.opts.angle ?? 30), unit: '°' })
      if (item.partId === 'conveyor') {
        rows.push({ label: '带速', value: (item.beltSpeed ?? 2.2).toFixed(1), unit: 'm/s' })
        rows.push({ label: '带长', value: (item.opts.length ?? 3.6).toFixed(1), unit: 'm' })
        rows.push({ label: '倾角 θ', value: String(item.opts.angle ?? 0), unit: '°' })
      }
      return rows
    },

    reset() {
      for (const handle of handles) {
        handle.body.position.copy(handle.spawn.position)
        handle.body.quaternion.copy(handle.spawn.quaternion)
        if (handle.rotLock) handle.rotLock.copy(handle.spawn.quaternion)
        handle.body.velocity.setZero()
        handle.body.angularVelocity.setZero()
        handle.body.wakeUp()
        handle.lastVelocity.setZero()
        handle.accel.setZero()
      }
      // 有初速度的器材重置后自动再发一次：平抛/斜抛要能一遍遍看
      for (const handle of handles) {
        if (handle.launch && handle.body.type === CANNON.Body.DYNAMIC) api.launch(handle)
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
      probe = null
      push.target = null
      push.magnitude = 0
      api.highlight(null)
      api.hover(null)
      api.clearGuide()
      syncRotationLock()
    }
  }

  /* -------------------------------------------------------------- 内部实现 */

  const vecOf = v => Math.hypot(v[0], v[1], v[2])
  const unitOf = v => {
    const len = Math.hypot(v[0], v[1], v[2]) || 1
    return [v[0] / len, v[1] / len, v[2] / len]
  }

  /**
   * 汇总一块刚体这一子步受到的接触力。
   * cannon 的 `equation.multiplier` 是被求解器按「力」量纲留下的冲量乘子 ——
   * 2 kg 物块静止时 Σλ 正好 19.6 = mg，推 12 N 时 Σ|f| 饱和在 8.82 = μmg，
   * 都实测过（见 scripts/lab-force-check.mjs），所以这里直接拿来当牛顿用，不再除以 dt。
   *
   * 注意法线与切向的符号约定不同：接触法线 ni 是「从 bj 指向 bi」，而摩擦切向 t 正好相反。
   * 两边分开处理（都是拿平地推出、斜面静止两组理论值对出来的）。
   */
  function collectContact(body) {
    let nx = 0
    let ny = 0
    let nz = 0
    let fx = 0
    let fy = 0
    let fz = 0
    let count = 0
    for (const eq of world.contacts) {
      const sign = eq.bi === body ? 1 : eq.bj === body ? -1 : 0
      if (!sign) continue
      const lam = eq.multiplier || 0
      nx += sign * eq.ni.x * lam
      ny += sign * eq.ni.y * lam
      nz += sign * eq.ni.z * lam
      count++
    }
    for (const eq of world.frictionEquations) {
      const sign = eq.bi === body ? -1 : 1
      if (eq.bi !== body && eq.bj !== body) continue
      const lam = eq.multiplier || 0
      fx += sign * eq.t.x * lam
      fy += sign * eq.t.y * lam
      fz += sign * eq.t.z * lam
    }
    return { normal: [nx, ny, nz], friction: [fx, fy, fz], count }
  }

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
   * 高中受力图里物体本来就是质点，不转反而更接近课堂上的画法。
   *
   * 早先是用 Body.fixedRotation 实现的，但那会把惯性张量清零，接着地面摩擦
   * 就变成「无限大」—— 实测：被绳拴住的物块在地上推 200 N 一动不动，固连的小车
   * 也推不走。改成软锁：惯性照旧参与求解，每步再把角速度和朝向复位。
   */
  function syncRotationLock() {
    const locked = new Set()
    const attached = new Set()
    for (const link of links) {
      if (link.type === 'weld') continue // 固连件本身是静态挂件；主机要保持能被推动
      if (link.a) {
        locked.add(link.a)
        attached.add(link.a)
      }
      if (link.b) {
        locked.add(link.b)
        attached.add(link.b)
      }
    }
    for (const handle of handles) {
      if (handle.partId === 'conveyor') continue
      if (handle.body.type !== CANNON.Body.DYNAMIC) continue
      /**
       * 被绳/杆/弹簧托住的器材不能睡。
       * 这些约束是我们自己按锚点解的，cannon 并不知道有人在托它；一旦睡眠，
       * 重力就停止作用、速度归零，张力读数会凭空变成 0（实测绳吊 0.5 kg 砝码，
       * T 只剩 mg 的一半，因为物体在「睡」与「醒」之间来回跳）。
       */
      handle.body.allowSleep = !attached.has(handle)
      if (attached.has(handle)) handle.body.wakeUp()
      const want = locked.has(handle)
      if (want && !handle.rotLock) {
        handle.rotLock = new CANNON.Quaternion().copy(handle.body.quaternion)
        handle.body.angularVelocity.setZero()
      } else if (!want) {
        handle.rotLock = null
      }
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
    link.force = mag // 正 = 拉伸，负 = 压缩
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
    if (link.type === 'rope' && err <= 0) {
      link.force = 0
      return
    }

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
    // 记下这次施加的冲量对应的力（换回牛顿）。帧首那几轮抵的是位置误差，
    // 帧末那几轮抵的是整帧重力积起来的速度 —— 两边都是真实张力的一份，要相加。
    link.force = (link.force || 0) + j / h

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
    if (err < -0.02) {
      link.force = 0 // 绳松弛
      return
    }
    const rel = link.a.body.velocity.y + link.b.body.velocity.y
    // Cdot = -(vA_y + vB_y)，所以目标 rel = +β·C/Δt（与距离约束反号）
    const bias = withBias ? (clamp(err, -0.5, 0.5) * 0.5) / Math.max(h, 1 / 240) : 0
    const desired = clamp(bias, -6, 6)
    let j = (desired - rel) / invSum
    link.force = (link.force || 0) + j / h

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
    if (link.type === 'weld') return // 固连是刚性跟随，applyWelds 里直接抄位姿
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

  /** 软锁旋转：每步把朝向和角速度复位，锚点就不会绕着质心公转 */
  function applyRotationLock() {
    for (const handle of handles) {
      if (!handle.rotLock) continue
      handle.body.angularVelocity.setZero()
      handle.body.quaternion.copy(handle.rotLock)
      handle.body.updateInertiaWorld?.()
      handle.body.aabbNeedsUpdate = true
    }
  }

  /** 固连件每步跟着「托住它的那件」走：位移与姿态都直接抄，不留任何漂移 */
  function applyWelds() {
    for (const link of links) {
      if (link.type !== 'weld' || !link.a || !link.b) continue
      const host = link.a.body
      const rider = link.b.body
      rider.position.set(
        host.position.x + link.offset.x,
        host.position.y + link.offset.y,
        host.position.z + link.offset.z
      )
      rider.quaternion.copy(host.quaternion)
      // 速度也抄过去：固连件在画面上是跟着动的，读数不能是 0
      rider.velocity.copy(host.velocity)
      rider.aabbNeedsUpdate = true
    }
  }

  /** 带身不能真的跑掉：每步把位姿钉回原位，只保留速度 */
  function holdBelts() {
    for (const belt of handles) {
      if (belt.partId !== 'conveyor' || !belt.body) continue
      belt.body.position.copy(belt.spawn.position)
      belt.body.quaternion.copy(belt.spawn.quaternion)
      const v = beltVelocity(belt)
      belt.body.velocity.set(v.x, v.y, 0)
      belt.body.aabbNeedsUpdate = true
    }
  }

  return api
}
