/**
 * 力学实验室 · 场景层
 *
 * 每个场景只描述三件事：
 *   mount(kit, p)            —— 一次性搭好静态几何
 *   refresh(handles, p)      —— 参数变化时更新静态几何（角度/长度/半径），不重建整场
 *   update(handles, p, t, s) —— 每帧把物理量 s 映射到 3D 位置
 *
 * 几何约定（与物理层一致）：1 个 three 单位 = 1 米。
 * 所有「贴面」位置都由法向偏移算出，不再手写魔法数字，这是旧版物块悬空的根因。
 */

import * as THREE from 'three'
import { MODELS, G, BALL_R, ENERGY_ANGLE } from '../physics/models.js'

/* ------------------------------------------------------------------ 几何常量 */

const SLOPE_THICK = 0.16
const SLOPE_HALF_T = SLOPE_THICK / 2
const BLOCK_HALF = 0.31
const TRACK_TOP = 0.29
const CART_LIFT = 0.40 // 车身 group 原点到车轮底面
const CART_Y = TRACK_TOP + CART_LIFT
const BELT_TOP = 0.37
const BOARD_TOP = 0.46

const deg = d => (d * Math.PI) / 180


/* ------------------------------------------------------------ 矢量箭头 */

/** 用「圆柱杆 + 圆锥头」拼一支箭头：既能改长度也能改朝向，不用每帧新建对象 */
function makeArrow(color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
  const group = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1, 8), material)
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 12), material)
  group.add(shaft, head)
  group.userData = { shaft, head }
  return group
}

const HEAD_LEN = 0.3

function aimArrow(group, origin, dir, length) {
  const len = Math.max(0.3, length)
  const shaftLen = Math.max(0.04, len - HEAD_LEN)
  const { shaft, head } = group.userData
  shaft.scale.y = shaftLen
  shaft.position.y = shaftLen / 2
  head.position.y = shaftLen + HEAD_LEN / 2
  group.position.copy(origin)
  const d = new THREE.Vector3(dir[0], dir[1], dir[2])
  if (d.lengthSq() < 1e-8) return
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
}

/** 两点的线段：几何预分配，只改 positions */
function makeSegment(color) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }))
  line.frustumCulled = false
  return line
}

function setSegment(line, from, to) {
  const array = line.geometry.attributes.position.array
  array[0] = from.x
  array[1] = from.y
  array[2] = from.z
  array[3] = to.x
  array[4] = to.y
  array[5] = to.z
  line.geometry.attributes.position.needsUpdate = true
}

/* ------------------------------------------------------------------ 场景定义 */

export const SCENES = [
  {
    id: 'free',
    icon: '🧰',
    title: '自由搭建',
    topic: '器材组合 · 真实物理',
    description: '把物块、小球、小车、弹簧和滑轮放进场地，它们受重力、会落地、会互相碰撞；拖动摆位，松手后继续按物理演化。',
    params: ['mass', 'friction', 'force', 'direction'],
    model: null,
    mount(kit) {
      kit.ground()
      return {}
    },
    update() {}
  },

  {
    id: 'cart',
    icon: '🛒',
    title: '小车与水平面',
    topic: '牛顿第二定律',
    description: '小车在水平轨道上受外力和摩擦力作用，观察合力、加速度与质量的关系。',
    params: ['mass', 'friction', 'force'],
    model: MODELS.cart,
    mount(kit) {
      kit.ground()
      kit.track()
      return { cart: kit.cart('#317b96', '小车') }
    },
    update(h, p, t, s) {
      h.cart.position.set(-3.2 + s.s, CART_Y, 0)
    }
  },

  {
    id: 'incline',
    icon: '◢',
    title: '斜面滑块',
    topic: '受力分解',
    description: '斜面右端抬高，物块沿斜面下滑；可分别观察重力、支持力、摩擦力与沿斜面方向的合力。',
    params: ['mass', 'friction', 'angle'],
    model: MODELS.incline,
    mount(kit) {
      kit.ground()
      const slope = kit.box(1, SLOPE_THICK, 2, '#b9cbc3', '斜面')
      const marker = kit.box(0.03, 0.03, 2.02, '#8fa8a0', '角度标记')
      const block = kit.block('#0f766e', '斜面物块')
      return { slope, block, marker }
    },
    refresh(h, p) {
      const theta = deg(p.angle)
      const length = SLOPE_LEN
      const yc = SLOPE_HALF_T + (length / 2) * Math.sin(theta)
      h.slope.scale.x = length
      h.slope.rotation.z = theta
      h.slope.position.set(0, yc, 0)
      h.marker.scale.x = length
      h.marker.rotation.z = theta
      h.marker.position.set(0, yc - SLOPE_HALF_T - 0.005, 0)
    },
    update(h, p, t, s) {
      const theta = s.theta
      const length = SLOPE_LEN
      const yc = SLOPE_HALF_T + (length / 2) * Math.sin(theta)
      const u = INCLINE_START - s.s // 沿斜面坐标，右正
      const px = u * Math.cos(theta)
      const py = yc + u * Math.sin(theta)
      const nx = -Math.sin(theta)
      const ny = Math.cos(theta)
      const lift = SLOPE_HALF_T + BLOCK_HALF
      h.block.position.set(px + nx * lift, py + ny * lift, 0)
      h.block.rotation.z = theta
    }
  },

  {
    id: 'energy',
    icon: '↗',
    title: '机械能守恒',
    topic: '功与能',
    description: '小球沿光滑斜面由高处静止下滑，重力势能转化为动能，任一时刻的总机械能保持不变。',
    params: ['mass', 'height'],
    model: MODELS.energy,
    mount(kit) {
      kit.ground()
      const slope = kit.box(1, SLOPE_THICK, 1.6, '#b9cbc3', '光滑轨道')
      const ball = kit.ball('#df8d57', '轨道小球')
      return { slope, ball }
    },
    refresh(h, p) {
      const theta = deg(ENERGY_ANGLE)
      const length = p.height / Math.sin(theta)
      const yc = SLOPE_HALF_T + p.height / 2
      h.slope.scale.x = length
      h.slope.rotation.z = theta
      h.slope.position.set(0, yc, 0)
    },
    update(h, p, t, s) {
      const theta = s.theta
      const length = s.length
      const yc = SLOPE_HALF_T + p.height / 2
      const u = length / 2 - s.s // 从顶端往下滑
      const px = u * Math.cos(theta)
      const py = yc + u * Math.sin(theta)
      const nx = -Math.sin(theta)
      const ny = Math.cos(theta)
      h.ball.position.set(px + nx * (SLOPE_HALF_T + BALL_R), py + ny * (SLOPE_HALF_T + BALL_R), 0)
    }
  },

  {
    id: 'fall',
    icon: '↓',
    title: '自由落体',
    topic: '匀变速直线运动',
    description: '忽略空气阻力，小球从静止释放；落地时间与落地速度只与高度有关，与质量无关。',
    params: ['height', 'mass'],
    model: MODELS.fall,
    mount(kit) {
      kit.ground()
      const post = kit.box(0.1, 5.2, 0.1, '#94aaa1', '刻度杆')
      post.position.set(-1.4, 2.6, 0)
      const ball = kit.ball('#df654f', '落体')
      return { ball, post }
    },
    update(h, p, t, s) {
      h.ball.position.set(0, Math.max(BALL_R, s.y), 0)
    }
  },

  {
    id: 'projectile',
    icon: '⌒',
    title: '平抛与斜抛',
    topic: '运动合成',
    description: '初速度分解为水平和竖直分量：水平匀速、竖直匀加速，合成出抛物线轨迹。',
    params: ['speed', 'launchAngle', 'height'],
    model: MODELS.projectile,
    mount(kit) {
      kit.ground()
      const launcher = kit.cylinder(0.16, 1.2, '#476b64', '发射器')
      const base = kit.box(0.5, 0.5, 0.5, '#8fa8a0', '发射台')
      const ball = kit.ball('#df8d57', '抛体')
      return { launcher, base, ball }
    },
    refresh(h, p) {
      const theta = deg(p.launchAngle)
      h.launcher.rotation.z = theta - Math.PI / 2
      h.launcher.position.set(PROJECTILE_X - Math.cos(theta) * 0.45, p.height - Math.sin(theta) * 0.45, 0)
      h.base.position.set(PROJECTILE_X - 0.3, Math.max(0.25, p.height - 0.75), 0)
    },
    update(h, p, t, s) {
      h.ball.position.set(PROJECTILE_X + s.x, s.y, 0)
    }
  },

  {
    id: 'spring',
    icon: '〰',
    title: '弹簧振子',
    topic: '胡克定律',
    description: '物块连在水平弹簧上往复运动，周期只与质量和劲度系数有关，与振幅无关。',
    params: ['mass', 'springK', 'amplitude'],
    model: MODELS.spring,
    mount(kit) {
      kit.ground()
      kit.track(TRACK_TOP - 0.07, 7)
      const wall = kit.box(0.18, 2.2, 1.2, '#91aaa0', '固定墙')
      wall.position.set(-3.15, 1.1, 0)
      const block = kit.block('#0f766e', '弹簧物块')
      const spring = kit.line([], '#df8d57')
      return { block, spring }
    },
    update(h, p, t, s) {
      const y = TRACK_TOP + BLOCK_HALF
      h.block.position.set(s.x, y, 0)
      h.spring.geometry.dispose()
      h.spring.geometry = new THREE.BufferGeometry().setFromPoints(springPoints(-3.06, s.x - 0.41, y))
    }
  },

  {
    id: 'pendulum',
    icon: '◔',
    title: '单摆',
    topic: '简谐振动',
    description: '小角度摆动时，摆长决定周期，摆球质量不影响周期。',
    params: ['length', 'theta', 'mass'],
    model: MODELS.pendulum,
    mount(kit) {
      kit.ground()
      const stand = kit.box(0.16, 4.4, 0.16, '#91aaa0', '摆架')
      stand.position.set(-0.9, 2.2, 0)
      const beam = kit.box(1.9, 0.14, 0.16, '#91aaa0', '横梁')
      beam.position.set(0, 4.28, 0)
      const ball = kit.ball('#df8d57', '摆球')
      const rope = kit.line([], '#39665e')
      return { ball, rope }
    },
    update(h, p, t, s) {
      const x = p.length * Math.sin(s.theta)
      const y = PIVOT_Y - p.length * Math.cos(s.theta)
      h.ball.position.set(x, y, 0)
      h.rope.geometry.dispose()
      h.rope.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, PIVOT_Y, 0), new THREE.Vector3(x, y, 0)])
    }
  },

  {
    id: 'pulley',
    icon: '◯',
    title: '滑轮连接体',
    topic: '轻绳与张力',
    description: '两物体通过轻绳跨过理想滑轮连接，较重一侧下降，绳上张力处处相等。',
    params: ['m1', 'm2'],
    model: MODELS.pulley,
    mount(kit) {
      kit.ground()
      const support = kit.box(0.16, 5.2, 0.18, '#91aaa0', '滑轮支架')
      support.position.set(0, 2.6, 0)
      const pulley = kit.torus(0.45, 0.07, '#d0954b', '理想滑轮')
      pulley.position.set(0, PULLEY_Y, 0)
      const left = kit.block('#317b96', '左侧物块')
      const right = kit.block('#df8d57', '右侧物块')
      const rope = kit.line([], '#465a55')
      return { left, right, rope, pulley }
    },
    update(h, p, t, s) {
      const leftY = PULLEY_LEFT_Y + s.d
      const rightY = PULLEY_RIGHT_Y - s.d
      h.left.position.set(-0.72, leftY, 0)
      h.right.position.set(0.72, rightY, 0)
      h.rope.geometry.dispose()
      h.rope.geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.72, leftY + BLOCK_HALF, 0),
        new THREE.Vector3(-0.45, PULLEY_Y, 0),
        new THREE.Vector3(0.45, PULLEY_Y, 0),
        new THREE.Vector3(0.72, rightY + BLOCK_HALF, 0)
      ])
    }
  },

  {
    id: 'collision',
    icon: '●●',
    title: '小车碰撞',
    topic: '动量守恒',
    description: '一维完全弹性碰撞：碰后总动量守恒、动能守恒，两车速度由质量比决定。',
    params: ['m1', 'm2', 'speed'],
    model: MODELS.collision,
    mount(kit) {
      kit.ground()
      kit.track()
      kit.box(0.12, 0.9, 1.3, '#bccdc6', '挡板').position.set(-3.5, 0.45, 0)
      kit.box(0.12, 0.9, 1.3, '#bccdc6', '挡板').position.set(3.5, 0.45, 0)
      return { first: kit.cart('#317b96', '小车 1'), second: kit.cart('#df8d57', '小车 2') }
    },
    update(h, p, t, s) {
      h.first.position.set(s.x1, CART_Y, 0)
      h.second.position.set(s.x2, CART_Y, 0)
    }
  },

  {
    id: 'circular',
    icon: '↻',
    title: '圆周运动',
    topic: '向心力',
    description: '小球在水平面内匀速圆周运动，向心力始终指向圆心，只改变速度方向。',
    params: ['mass', 'radius', 'omega'],
    model: MODELS.circular,
    mount(kit) {
      kit.ground()
      const ring = kit.torus(1, 0.05, '#b7c8c1', '圆形轨道')
      ring.rotation.x = Math.PI / 2
      ring.position.y = 0.06
      const hub = kit.cylinder(0.09, 0.5, '#8fa8a0', '圆心立柱')
      hub.position.y = 0.25
      const ball = kit.ball('#df8d57', '圆周小球')
      const rod = kit.line([], '#8fa8a0')
      return { ring, hub, ball, rod }
    },
    refresh(h, p) {
      h.ring.scale.set(p.radius, p.radius, 1)
    },
    update(h, p, t, s) {
      const y = 0.45
      h.ball.position.set(s.x, y, s.z)
      h.rod.geometry.dispose()
      h.rod.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, y, 0), new THREE.Vector3(s.x, y, s.z)])
    }
  },

  {
    id: 'conveyor',
    icon: '⇢',
    title: '传送带',
    topic: '摩擦与相对运动',
    description: '传送带以恒定速度运行，摩擦力带动小车加速，达到共速后摩擦力消失、随带匀速。',
    params: ['mass', 'friction', 'beltSpeed'],
    model: MODELS.conveyor,
    mount(kit) {
      kit.ground()
      const belt = kit.box(7, 0.18, 1.4, '#526963', '传送带')
      belt.position.y = BELT_TOP - 0.09
      const rollers = [-3.1, 3.1].map(x => {
        const roller = kit.cylinder(0.23, 1.5, '#344842', '滚轮')
        roller.rotation.x = Math.PI / 2
        roller.position.set(x, BELT_TOP - 0.18, 0)
        return roller
      })
      const cart = kit.cart('#df8d57', '传送带小车')
      return { belt, rollers, cart }
    },
    update(h, p, t, s) {
      h.cart.position.set(-3.2 + s.s, BELT_TOP + CART_LIFT, 0)
    }
  },

  {
    id: 'board',
    icon: '▰',
    title: '滑块—木板',
    topic: '相对滑动',
    description: '滑块与木板间的摩擦力成对出现：滑块受向左摩擦，木板受向右摩擦，二者加速度与位移都不同。',
    params: ['mass', 'friction', 'force'],
    model: MODELS.board,
    mount(kit) {
      kit.ground()
      const board = kit.box(5.6, 0.22, 1.2, '#a9bab2', '木板')
      board.position.y = BOARD_TOP - 0.11
      const block = kit.block('#0f766e', '滑块')
      return { board, block }
    },
    update(h, p, t, s) {
      h.board.position.set(s.s2, BOARD_TOP - 0.11, 0)
      h.block.position.set(BOARD_START + s.s1, BOARD_TOP + BLOCK_HALF, 0)
    }
  },

  {
    id: 'forces',
    icon: '⇗',
    title: '力的合成',
    topic: '平行四边形定则',
    description: '两个共点力按平行四边形定则合成：改变大小与夹角，看合力怎么变——同向最大、反向最小。',
    params: ['f1', 'f2', 'between'],
    defaultView: 'front',
    model: MODELS.forces,
    mount(kit) {
      kit.ground()
      const origin = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: '#2d433c' }))
      origin.position.set(0, 1.9, 0)
      const a1 = makeArrow('#317b96')
      const a2 = makeArrow('#df8d57')
      const af = makeArrow('#df654f')
      const g1 = makeSegment('#b7c8c1')
      const g2 = makeSegment('#b7c8c1')
      kit.root.add(origin, a1, a2, af, g1, g2)
      return { origin, a1, a2, af, g1, g2 }
    },
    update(h, p, t, s) {
      const scale = 0.2
      const o = h.origin.position
      const v1 = new THREE.Vector3(p.f1 * scale, 0, 0)
      const v2 = new THREE.Vector3(p.f2 * scale * Math.cos(s.theta), p.f2 * scale * Math.sin(s.theta), 0)
      const vf = v1.clone().add(v2)
      aimArrow(h.a1, o, [1, 0, 0], v1.length())
      aimArrow(h.a2, o, [Math.cos(s.theta), Math.sin(s.theta), 0], v2.length())
      aimArrow(h.af, o, [vf.x, vf.y, 0], vf.length())
      // 平行四边形的另外两条边
      setSegment(h.g1, o.clone().add(v1), o.clone().add(vf))
      setSegment(h.g2, o.clone().add(v2), o.clone().add(vf))
    }
  },

  {
    id: 'friction',
    icon: '▤',
    title: '摩擦力',
    topic: '静摩擦与滑动摩擦',
    description: '拉力从零慢慢增大：静摩擦跟着变大，直到超过最大静摩擦物块才动，摩擦力随即变成滑动摩擦。',
    params: ['mass', 'friction', 'force'],
    model: MODELS.friction,
    mount(kit) {
      kit.ground()
      const track = kit.box(7.4, 0.14, 1.2, '#b5c7bf', '轨道')
      track.position.y = 0.07
      const block = kit.block('#0f766e', '物块')
      const rope = makeSegment('#8a9a94')
      const pin = kit.cylinder(0.09, 0.5, '#7f8f89', '固定点')
      pin.position.set(3.4, 0.25, 0)
      kit.root.add(rope)
      return { track, block, rope, pin }
    },
    update(h, p, t, s) {
      const y = 0.14 + BLOCK_HALF
      const x = -2.6 + s.s
      h.block.position.set(x, y, 0)
      setSegment(h.rope, new THREE.Vector3(x + 0.41, y, 0), new THREE.Vector3(3.4, 0.5, 0))
    }
  },

  {
    id: 'elevator',
    icon: '⇕',
    title: '超重与失重',
    topic: '牛顿运动定律的应用',
    description: '电梯加速上升时体重计读数变大（超重），减速上升时读数变小（失重）；重力本身始终没变。',
    params: ['mass', 'accel'],
    model: MODELS.elevator,
    mount(kit) {
      kit.ground()
      const shaftL = kit.box(0.1, 7, 0.1, '#c3d3cb', '井道')
      shaftL.position.set(-1.35, 3.5, 0)
      const shaftR = kit.box(0.1, 7, 0.1, '#c3d3cb', '井道')
      shaftR.position.set(1.35, 3.5, 0)
      const top = kit.box(2.8, 0.1, 0.1, '#c3d3cb', '井道')
      top.position.set(0, 7, 0)
      const car = new THREE.Group()
      car.userData.label = '电梯轿厢'
      const floor = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.9), new THREE.MeshStandardMaterial({ color: '#8fa8a0' }))
      floor.position.y = 0.05
      floor.castShadow = true
      floor.receiveShadow = true
      const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 0.9), new THREE.MeshStandardMaterial({ color: '#b9cbc3' }))
      wallL.position.set(-1.06, 0.75, 0)
      const wallR = wallL.clone()
      wallR.position.x = 1.06
      car.add(floor, wallL, wallR)
      car.position.y = 0.1
      kit.root.add(car)
      const block = kit.block('#0f766e', '乘客')
      return { car, block }
    },
    update(h, p, t, s) {
      h.car.position.y = 0.1 + s.y
      // 人站在轿厢地板上
      h.block.position.set(0, 0.1 + s.y + 0.1 + BLOCK_HALF, 0)
    }
  },

  {
    id: 'loop',
    icon: '◍',
    title: '竖直圆周',
    topic: '向心力与临界速度',
    description: '小球沿竖直圆轨道内侧运动：最高点速度够大才能通过，不够就在最高点脱离轨道。',
    params: ['mass', 'radius', 'vTop'],
    defaultView: 'front',
    model: MODELS.loop,
    mount(kit) {
      kit.ground()
      const ring = kit.torus(1, 0.07, '#94aaa1', '圆轨道')
      ring.position.set(0, 2, 0)
      const ball = kit.ball('#df8d57', '小球')
      return { ring, ball }
    },
    refresh(h, p) {
      h.ring.position.y = p.radius
      h.ring.scale.set(p.radius, p.radius, 1)
    },
    update(h, p, t, s) {
      h.ring.position.y = p.radius
      h.ball.position.set(s.x, s.y, 0)
    }
  }
]

/* ------------------------------------------------------------------ 内部常量 */

export const SLOPE_LEN = 6
const INCLINE_START = 2.4
const PROJECTILE_X = -3.6
const PIVOT_Y = 4.0
const PULLEY_Y = 4.6
const PULLEY_LEFT_Y = 2.6
const PULLEY_RIGHT_Y = 1.9
const BOARD_START = -1.7

/** 生成弹簧折线：从 x0 到 x1，纵向做 11 个周期的锯齿 */
function springPoints(x0, x1, y) {
  const points = []
  const span = x1 - x0
  const turns = 11
  for (let i = 0; i <= 28; i++) {
    const q = i / 28
    const zigzag = i === 0 || i === 28 ? 0 : Math.sin(q * Math.PI * turns) * 0.13
    points.push(new THREE.Vector3(x0 + span * q, y + zigzag, 0))
  }
  return points
}

export const SCENE_BY_ID = Object.fromEntries(SCENES.map(s => [s.id, s]))

/** 场景默认参数（自由搭建的 direction 单独给初值） */
export const DEFAULT_PARAMS = {
  mass: 2, friction: 0.2, force: 12, angle: 30, height: 4, speed: 8,
  launchAngle: 38, springK: 24, amplitude: 1.2, length: 2, theta: 20,
  m1: 2, m2: 4, radius: 2, omega: 1.5, beltSpeed: 4, direction: 0,
  f1: 8, f2: 6, between: 60, accel: 3, vTop: 6
}

export { G, BALL_R, ENERGY_ANGLE }
