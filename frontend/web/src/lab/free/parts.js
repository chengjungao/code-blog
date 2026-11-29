/**
 * 力学实验室 · 自由搭建器材库
 *
 * 一件器材要同时给出三样东西，三者必须严格对齐，否则又会出现「画一套、算一套」：
 *   build()   —— three 几何，原点 = 刚体质心（cart 这类复合件用 offsetY 补偿）
 *   shapes()  —— cannon 碰撞形状，与几何同尺寸
 *   anchors() —— 连接点（局部坐标），绳/杆/弹簧都挂在锚点上
 *
 * 单位统一为米：1 three 单位 = 1 m，质量单位为 kg。
 */

import * as THREE from 'three'

const mat = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, ...extra })

const shade = mesh => {
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

const box = (w, h, d, color, extra) => shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, extra)))

/** 器材配色：和场景库其余部分同一套低饱和色板 */
export const PALETTE = {
  block: '#0f766e',
  ball: '#df8d57',
  cart: '#317b96',
  weight: '#8a6f5c',
  board: '#c8a778',
  incline: '#9db3aa',
  arc: '#94aaa1',
  stand: '#7f8f89',
  wall: '#b5c7bf',
  conveyor: '#6f8b94',
  pulley: '#d0954b'
}

/** 斜面板长/厚/宽（物理与几何共用，避免两边各写一套） */
const INCLINE = { length: 6.2, thick: 0.16, wide: 2.8 }
export const inclinePose = angleDeg => {
  const theta = (angleDeg * Math.PI) / 180
  const halfL = INCLINE.length / 2
  const halfT = INCLINE.thick / 2
  // 让斜面最低点正好落在 y = 0：绕 z 轴转 -θ 后最低角点高度
  const y = halfL * Math.sin(theta) + halfT * Math.cos(theta)
  return { theta, y }
}

const ARC = { radius: 1.7, thick: 0.12, wide: 1.1, segments: 26 }

/* ------------------------------------------------------------------ 器材定义 */

export const PARTS = {
  block: {
    id: 'block',
    label: '物块',
    group: 'solid',
    mass: 2,
    friction: 0.4,
    restitution: 0.15,
    half: [0.41, 0.31, 0.35],
    build: kit => kit.box(0.82, 0.62, 0.7, PALETTE.block, '物块'),
    shapes: () => [{ type: 'box', half: [0.41, 0.31, 0.35] }],
    anchors: () => [
      { id: 'top', pos: [0, 0.31, 0] },
      { id: 'bottom', pos: [0, -0.31, 0] },
      { id: 'left', pos: [-0.41, 0, 0] },
      { id: 'right', pos: [0.41, 0, 0] },
      { id: 'front', pos: [0, 0, 0.35] },
      { id: 'back', pos: [0, 0, -0.35] }
    ],
    editable: [{ key: 'mass', label: '质量', min: 0.2, max: 20, step: 0.2, unit: 'kg' }]
  },

  ball: {
    id: 'ball',
    label: '小球',
    group: 'solid',
    mass: 1,
    friction: 0.3,
    restitution: 0.55,
    radius: 0.34,
    build: kit => kit.ball(PALETTE.ball, '小球'),
    shapes: () => [{ type: 'sphere', radius: 0.34 }],
    anchors: () => [
      { id: 'center', pos: [0, 0, 0] },
      { id: 'top', pos: [0, 0.34, 0] },
      { id: 'bottom', pos: [0, -0.34, 0] }
    ],
    editable: [{ key: 'mass', label: '质量', min: 0.2, max: 20, step: 0.2, unit: 'kg' }]
  },

  cart: {
    id: 'cart',
    label: '小车',
    group: 'solid',
    mass: 4,
    friction: 0.2,
    restitution: 0.2,
    // 车身与车轮各一块碰撞体：床面 = 车身顶面，轮底 = 地面。
    // 以前用一块 0.8 m 高的盒子加 offsetY 补偿，结果小车悬空 12 cm、
    // 物块放上去也浮在床面上方 —— 视觉和物理必须是同一套尺寸。
    half: [0.575, 0.16, 0.375],
    build: kit => kit.cart(PALETTE.cart, '小车'),
    shapes: () => [
      { type: 'box', half: [0.575, 0.16, 0.375] },
      { type: 'box', half: [0.575, 0.17, 0.3], offset: [0, -0.23, 0] }
    ],
    anchors: () => [
      { id: 'top', pos: [0, 0.16, 0] },
      { id: 'hookFront', pos: [0.575, 0, 0] },
      { id: 'hookBack', pos: [-0.575, 0, 0] }
    ],
    editable: [{ key: 'mass', label: '质量', min: 0.5, max: 30, step: 0.5, unit: 'kg' }]
  },

  weight: {
    id: 'weight',
    label: '砝码',
    group: 'solid',
    mass: 0.5,
    friction: 0.35,
    restitution: 0.1,
    half: [0.22, 0.16, 0.22],
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '砝码'
      const body = box(0.44, 0.32, 0.44, PALETTE.weight)
      group.add(body)
      // 提环：既是视觉线索，也提示顶部可以挂绳
      const ring = shade(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 20), mat('#5c4b3d', { metalness: 0.5, roughness: 0.4 })))
      ring.position.y = 0.22
      ring.rotation.x = Math.PI / 2
      group.add(ring)
      return group
    },
    shapes: () => [{ type: 'box', half: [0.22, 0.16, 0.22] }],
    anchors: () => [
      { id: 'top', pos: [0, 0.22, 0] },
      { id: 'bottom', pos: [0, -0.16, 0] },
      { id: 'center', pos: [0, 0, 0] }
    ],
    editable: [{ key: 'mass', label: '质量', min: 0.1, max: 20, step: 0.1, unit: 'kg' }]
  },

  board: {
    id: 'board',
    label: '木板',
    group: 'solid',
    mass: 3,
    friction: 0.35,
    restitution: 0.1,
    half: [1.3, 0.06, 0.32],
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '木板'
      group.add(box(2.6, 0.12, 0.64, PALETTE.board))
      return group
    },
    shapes: () => [{ type: 'box', half: [1.3, 0.06, 0.32] }],
    anchors: () => [
      { id: 'left', pos: [-1.3, 0, 0] },
      { id: 'right', pos: [1.3, 0, 0] },
      { id: 'top', pos: [0, 0.06, 0] }
    ],
    editable: [{ key: 'mass', label: '质量', min: 0.5, max: 30, step: 0.5, unit: 'kg' }]
  },

  /* ---------------------------------------------------------- 静置装置 */

  incline: {
    id: 'incline',
    label: '斜面',
    group: 'static',
    static: true,
    friction: 0.35,
    restitution: 0.05,
    opts: { angle: 30 },
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '斜面'
      const boardMesh = box(INCLINE.length, INCLINE.thick, INCLINE.wide, PALETTE.incline)
      group.add(boardMesh)
      // 底部标尺条，方便判断物块沿斜面走了多远
      const rail = box(INCLINE.length, 0.02, 0.06, '#6f857d')
      rail.position.set(0, INCLINE.thick / 2 + 0.012, INCLINE.wide / 2 - 0.1)
      group.add(rail)
      return group
    },
    shapes: () => [{ type: 'box', half: [INCLINE.length / 2, INCLINE.thick / 2, INCLINE.wide / 2] }],
    anchors: () => [
      { id: 'center', pos: [0, 0.08, 0] },
      { id: 'low', pos: [-INCLINE.length / 2, 0.08, 0] },
      { id: 'high', pos: [INCLINE.length / 2, 0.08, 0] }
    ],
    editable: [{ key: 'angle', label: '倾角', min: 10, max: 75, step: 1, unit: '°' }],
    /** 摆放姿态：绕 z 轴转 -θ，最低点落地 */
    pose(opts) {
      const { theta, y } = inclinePose(opts?.angle ?? 30)
      return { position: { x: 0, y, z: 0 }, euler: { x: 0, y: 0, z: -theta } }
    }
  },

  arc: {
    id: 'arc',
    label: '圆弧轨道',
    group: 'static',
    static: true,
    friction: 0.3,
    restitution: 0.05,
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '圆弧轨道'
      // 用两片薄壁拼出槽（视觉上像轨道），物理用分段盒近似
      for (const z of [-ARC.wide / 2, ARC.wide / 2]) {
        const rail = new THREE.Mesh(
          new THREE.TorusGeometry(ARC.radius, ARC.thick / 2, 8, 40, Math.PI / 2),
          mat(PALETTE.arc)
        )
        rail.rotation.z = -Math.PI / 2
        rail.position.set(0, ARC.radius, z)
        shade(rail)
        group.add(rail)
      }
      return group
    },
    shapes: () => {
      const list = []
      for (const z of [-ARC.wide / 2 + ARC.thick, ARC.wide / 2 - ARC.thick]) {
        for (let i = 0; i < ARC.segments; i++) {
          const a0 = -Math.PI / 2 + (i / ARC.segments) * (Math.PI / 2)
          const a1 = -Math.PI / 2 + ((i + 1) / ARC.segments) * (Math.PI / 2)
          const mid = (a0 + a1) / 2
          const segLen = ARC.radius * (a1 - a0)
          list.push({
            type: 'box',
            half: [segLen / 2, ARC.thick / 2, ARC.wide / 2 - ARC.thick],
            offset: [ARC.radius * Math.cos(mid), ARC.radius + ARC.radius * Math.sin(mid), z],
            euler: { x: 0, y: 0, z: mid + Math.PI / 2 }
          })
        }
      }
      return list
    },
    anchors: () => [{ id: 'bottom', pos: [0, 0, 0] }, { id: 'top', pos: [ARC.radius, ARC.radius, 0] }],
    pose() {
      return { position: { x: 0, y: 0, z: 0 }, euler: { x: 0, y: 0, z: 0 } }
    }
  },

  stand: {
    id: 'stand',
    label: '支架',
    group: 'static',
    static: true,
    friction: 0.5,
    restitution: 0.05,
    /** 横臂末端挂点高度（与几何一致，单摆/悬挂都靠它） */
    arm: { height: 3.1, reach: 1.0 },
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '支架'
      const base = box(0.62, 0.08, 0.62, PALETTE.stand)
      base.position.y = 0.04
      group.add(base)
      const column = box(0.09, 3.1, 0.09, PALETTE.stand)
      column.position.y = 1.55
      group.add(column)
      const arm = box(1.05, 0.09, 0.09, PALETTE.stand)
      arm.position.set(0.5, 3.06, 0)
      group.add(arm)
      const tip = shade(new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), mat('#5c6f69', { metalness: 0.4 })))
      tip.position.set(1.0, 3.02, 0)
      group.add(tip)
      return group
    },
    shapes: () => [
      { type: 'box', half: [0.31, 0.04, 0.31], offset: [0, 0.04, 0] },
      { type: 'box', half: [0.045, 1.55, 0.045], offset: [0, 1.55, 0] },
      { type: 'box', half: [0.525, 0.045, 0.045], offset: [0.5, 3.06, 0] }
    ],
    anchors: () => [
      { id: 'hook', pos: [1.0, 3.02, 0] },
      { id: 'post', pos: [0, 3.1, 0] }
    ],
    pose: () => ({ position: { x: 0, y: 0, z: 0 }, euler: { x: 0, y: 0, z: 0 } })
  },

  table: {
    id: 'table',
    label: '桌面',
    group: 'static',
    static: true,
    friction: 0.35,
    restitution: 0.05,
    /** 台面高度：平抛、桌面滑块这类题都从桌面起算 */
    top: { height: 0.78, halfX: 0.86, halfZ: 0.5, thick: 0.05 },
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '桌面'
      const top = box(1.72, 0.1, 1.0, PALETTE.board)
      top.position.y = 0.78
      group.add(top)
      const apron = box(1.6, 0.07, 0.88, '#b99b70')
      apron.position.y = 0.7
      group.add(apron)
      for (const x of [-0.74, 0.74]) {
        for (const z of [-0.38, 0.38]) {
          const leg = box(0.09, 0.7, 0.09, '#a8895f')
          leg.position.set(x, 0.35, z)
          group.add(leg)
        }
      }
      return group
    },
    shapes: () => {
      const list = [{ type: 'box', half: [0.86, 0.05, 0.5], offset: [0, 0.78, 0] }]
      for (const x of [-0.74, 0.74]) {
        for (const z of [-0.38, 0.38]) {
          list.push({ type: 'box', half: [0.045, 0.35, 0.045], offset: [x, 0.35, z] })
        }
      }
      return list
    },
    anchors: () => [
      { id: 'surface', pos: [0, 0.83, 0] },
      { id: 'left', pos: [-0.86, 0.83, 0] },
      { id: 'right', pos: [0.86, 0.83, 0] },
      { id: 'front', pos: [0, 0.83, 0.5] },
      { id: 'back', pos: [0, 0.83, -0.5] }
    ],
    pose: () => ({ position: { x: 0, y: 0, z: 0 }, euler: { x: 0, y: 0, z: 0 } })
  },

  beam: {
    id: 'beam',
    label: '悬挂横梁',
    group: 'static',
    static: true,
    friction: 0.5,
    restitution: 0.05,
    /** 三个挂点高度（双绳悬挂、多绳共点力平衡就靠它） */
    hooks: { height: 2.86, xs: [-1.0, 0, 1.0] },
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '悬挂横梁'
      const bar = box(3.2, 0.1, 0.1, PALETTE.stand)
      bar.position.y = 2.92
      group.add(bar)
      for (const x of [-1.52, 1.52]) {
        const post = box(0.09, 2.92, 0.09, PALETTE.stand)
        post.position.set(x, 1.46, 0)
        group.add(post)
        const foot = box(0.44, 0.06, 0.44, PALETTE.stand)
        foot.position.set(x, 0.03, 0)
        group.add(foot)
      }
      for (const x of [-1.0, 0, 1.0]) {
        const ring = shade(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 8, 18), mat('#5c6f69', { metalness: 0.4 })))
        ring.position.set(x, 2.83, 0)
        group.add(ring)
      }
      return group
    },
    shapes: () => {
      const list = [{ type: 'box', half: [1.6, 0.05, 0.05], offset: [0, 2.92, 0] }]
      for (const x of [-1.52, 1.52]) {
        list.push({ type: 'box', half: [0.045, 1.46, 0.045], offset: [x, 1.46, 0] })
        list.push({ type: 'box', half: [0.22, 0.03, 0.22], offset: [x, 0.03, 0] })
      }
      return list
    },
    anchors: () => [
      { id: 'hookL', pos: [-1.0, 2.86, 0] },
      { id: 'hookC', pos: [0, 2.86, 0] },
      { id: 'hookR', pos: [1.0, 2.86, 0] },
      { id: 'barL', pos: [-1.52, 2.92, 0] },
      { id: 'barR', pos: [1.52, 2.92, 0] }
    ],
    pose: () => ({ position: { x: 0, y: 0, z: 0 }, euler: { x: 0, y: 0, z: 0 } })
  },

  wall: {
    id: 'wall',
    label: '挡板',
    group: 'static',
    static: true,
    friction: 0.4,
    restitution: 0.1,
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '挡板'
      const panel = box(0.14, 1.5, 2.6, PALETTE.wall)
      panel.position.y = 0.75
      group.add(panel)
      return group
    },
    shapes: () => [{ type: 'box', half: [0.07, 0.75, 1.3], offset: [0, 0.75, 0] }],
    anchors: () => [{ id: 'face', pos: [0.07, 0.9, 0] }],
    pose: () => ({ position: { x: 0, y: 0, z: 0 }, euler: { x: 0, y: 0, z: 0 } })
  },

  conveyor: {
    id: 'conveyor',
    label: '传送带',
    group: 'static',
    static: true,
    friction: 0.5,
    restitution: 0.05,
    /** 带面速度，物理层在接触时把物体切向速度拉向它 */
    beltSpeed: 2.2,
    /** 带长与倾角都会改几何，一改就得重建整台设备（见 world.rebuildPart） */
    opts: { length: 3.6, angle: 0 },
    build: (kit, opts = {}) => {
      const length = opts.length ?? 3.6
      const halfL = length / 2
      const group = new THREE.Group()
      group.userData.label = '传送带'
      const belt = box(length, 0.08, 0.9, '#3f5459')
      belt.position.y = 0.28
      group.add(belt)
      for (const x of [-halfL + 0.08, halfL - 0.08]) {
        const roller = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.94, 14), mat('#8fa3a8', { metalness: 0.35 })))
        roller.rotation.x = Math.PI / 2
        roller.position.set(x, 0.16, 0)
        group.add(roller)
      }
      // 支腿按长度均布：长带子中间不能空着，否则看着像悬在空中
      const legs = Math.max(2, Math.round(length / 1.5) + 1)
      for (let i = 0; i < legs; i++) {
        const x = -halfL + 0.28 + ((length - 0.56) * i) / (legs - 1)
        for (const z of [-0.3, 0.3]) {
          const leg = box(0.1, 0.28, 0.1, '#7f8f89')
          leg.position.set(x, 0.14, z)
          group.add(leg)
        }
      }
      return group
    },
    shapes: (opts = {}) => {
      const halfL = (opts.length ?? 3.6) / 2
      return [
        { type: 'box', half: [halfL, 0.12, 0.45], offset: [0, 0.2, 0] },
        { type: 'box', half: [halfL, 0.14, 0.06], offset: [0, 0.2, 0.45] },
        { type: 'box', half: [halfL, 0.14, 0.06], offset: [0, 0.2, -0.45] }
      ]
    },
    anchors: () => [{ id: 'surface', pos: [0, 0.36, 0] }],
    pose: () => ({ position: { x: 0, y: 0, z: 0 }, euler: { x: 0, y: 0, z: 0 } }),
    editable: [
      { key: 'length', label: '带长', min: 1.6, max: 8, step: 0.2, unit: 'm' },
      { key: 'angle', label: '倾角', min: 0, max: 40, step: 1, unit: '°' },
      // 负值 = 带子反向运行（向下送），倾斜传送带的「两段加速度」题要用到
      { key: 'beltSpeed', label: '带速', min: -6, max: 6, step: 0.1, unit: 'm/s' }
    ]
  },

  pulley: {
    id: 'pulley',
    label: '定滑轮',
    group: 'static',
    static: true,
    friction: 0.2,
    restitution: 0.1,
    radius: 0.42,
    build: () => {
      const group = new THREE.Group()
      group.userData.label = '定滑轮'
      const disk = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 32), mat(PALETTE.pulley, { metalness: 0.15 })))
      disk.rotation.x = Math.PI / 2
      group.add(disk)
      const groove = shade(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 8, 36), mat('#a9772f', { metalness: 0.3 })))
      group.add(groove)
      // 吊架：表示这枚滑轮是「定」的，轴心固定
      const yoke = box(0.1, 0.6, 0.06, '#7f8f89')
      yoke.position.set(0, 0.46, 0)
      group.add(yoke)
      return group
    },
    shapes: () => [{ type: 'cylinder', radius: 0.42, height: 0.09, euler: { x: Math.PI / 2, y: 0, z: 0 } }],
    anchors: () => [
      { id: 'axle', pos: [0, 0, 0] },
      { id: 'hang', pos: [0, 0.76, 0] }
    ],
    pose: () => ({ position: { x: 0, y: 0, z: 0 }, euler: { x: 0, y: 0, z: 0 } })
  }
}

/** 器材抽屉的分组顺序：先放能自己动的东西，再放支撑面，最后放装置 */
export const PART_GROUPS = [
  { key: 'solid', label: '运动物体', hint: '有质量，受重力、会碰撞', items: ['block', 'ball', 'cart', 'weight', 'board'] },
  { key: 'support', label: '支撑与挂点', hint: '固定不动，提供接触面与悬挂点', items: ['incline', 'arc', 'table', 'stand', 'beam', 'wall'] },
  { key: 'drive', label: '传动装置', hint: '给物体速度，或改变绳的方向', items: ['conveyor', 'pulley'] }
]

/** 连接工具：自由搭建里「器材之间怎么连」 */
export const LINK_TOOLS = [
  { id: 'place', label: '贴合', hint: '先点要放的东西，再点托住它的面：斜面、桌面、小车上都行', color: '#4f8f7a' },
  { id: 'weld', label: '固连', hint: '贴合同时固连成一个整体，一起运动（整体法）', color: '#7b6fa8' },
  { id: 'rope', label: '轻绳', hint: '只能拉不能推，长度固定', color: '#b4794a' },
  { id: 'rod', label: '轻杆', hint: '既能拉也能压，长度固定', color: '#7c8f99' },
  { id: 'spring', label: '弹簧', hint: '胡克定律 F = kx，可以伸长压缩', color: '#df8d57' },
  { id: 'hinge', label: '铰链', hint: '把器材铰接在支点或地面上，可以转动', color: '#e0a83c' },
  { id: 'pulleyRope', label: '绕滑轮绳', hint: '点滑轮 → 点两个物体，绳子跨过滑轮', color: '#3f7f8f' }
]

export const LINK_BY_ID = Object.fromEntries(LINK_TOOLS.map(item => [item.id, item]))
