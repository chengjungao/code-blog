/**
 * 力学实验室 · 物理模型层
 *
 * 设计原则：这里是唯一的「算」的地方，纯函数、不碰 three.js、不碰 DOM。
 * 每个模型提供三样东西：
 *   compute(p)      —— 与时间无关的静态结论：公式、结论、受力清单、结论卡
 *   state(p, tau)   —— 某个时刻的物理量（位移/速度/加速度…），视觉层只负责把它摆到 3D 里
 *   readouts(p, st) —— 实时读数（右侧面板逐帧显示的数值）
 *
 * 为什么要拆出来：旧实现的公式和动画是两套算法，改参数后动画和数字经常对不上，
 * 且碰撞时刻、共速时刻这类「关键时刻」被硬编码成常数。这里全部由物理量推出。
 */

export const G = 9.8

const rad = deg => (deg * Math.PI) / 180

/** 数值格式化：小于 10 保留两位，其余保留一位；非有限值显示占位符 */
export const fmt = value => {
  if (!Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  return value.toFixed(abs < 10 ? 2 : 1)
}

/** 统一构造结论卡，避免每个模型重复写对象字面量 */
const card = (label, value, unit) => ({ label, value: fmt(value), unit })

/** 由位移求时间上限，供 duration 使用；solved 为 true 表示「真的会停」 */
const timeToTravel = (distance, accel) => {
  if (!(accel > 0)) return Infinity
  return Math.sqrt((2 * distance) / accel)
}

export const MODELS = {
  /* ------------------------------------------------------------------ 小车 */
  cart: {
    // 轨道有效行程 6.4 m（-3.2 → 3.2）
    duration(p) {
      const net = Math.max(0, p.force - p.friction * p.mass * G)
      const t = timeToTravel(6.4, net / p.mass)
      return Number.isFinite(t) ? t : 5
    },
    compute(p) {
      const N = p.mass * G
      const fMax = p.friction * N
      const moving = p.force > fMax
      const f = Math.min(fMax, p.force)
      const net = moving ? p.force - f : 0
      const a = net / p.mass
      return {
        summary: moving ? '小车在水平轨道上受外力与摩擦力共同作用。' : '外力未超过最大静摩擦，小车保持静止。',
        motion: moving ? `合力 ${fmt(net)} N，加速度 ${fmt(a)} m/s²，速度随时间线性增加。` : `需要大于 ${fmt(fMax)} N 的外力才能推动小车。`,
        equationTitle: '水平方向牛顿第二定律',
        equations: ['N = mg', 'f = μN', 'F合 = F外 − f = ma'],
        conclusion: `a = ${fmt(a)} m/s²`,
        cards: [card('水平合力', net, 'N'), card('加速度', a, 'm/s²'), card('支持力', N, 'N'), card('摩擦力', f, 'N')],
        forces: [
          { name: '外力 F', color: '#df8d57', dir: [1, 0, 0], length: 1, note: '沿运动方向' },
          { name: '摩擦力 f', color: '#39a27d', dir: [-1, 0, 0], length: f / 6, note: '阻碍相对运动' },
          { name: '支持力 N', color: '#4387c8', dir: [0, 1, 0], length: 0.7, note: '竖直向上' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '竖直向下' }
        ],
        assumption: '水平面模型：物体不离开支持面，忽略空气阻力，静摩擦按最大静摩擦近似。'
      }
    },
    state(p, t) {
      const N = p.mass * G
      const fMax = p.friction * N
      const moving = p.force > fMax
      const f = Math.min(fMax, p.force)
      const net = moving ? p.force - f : 0
      const a = net / p.mass
      const s = Math.min(6.4, 0.5 * a * t * t)
      const v = Math.min(Math.sqrt(2 * a * 6.4), a * t)
      return { s, v, a, f, net, N, moving, done: s >= 6.4 }
    },
    readouts(p, st) {
      return [
        { label: '速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '位移 s', value: fmt(st.s), unit: 'm' },
        { label: '加速度 a', value: fmt(st.a), unit: 'm/s²' },
        { label: '摩擦力 f', value: fmt(st.f), unit: 'N' }
      ]
    }
  },

  /* ------------------------------------------------------------------ 斜面 */
  incline: {
    // 物块沿斜面从 u=2.4 滑到 u=-2.9，行程 5.3 m
    duration(p) {
      const a = slideAccel(p)
      const t = timeToTravel(5.3, a)
      return Number.isFinite(t) ? t : 5
    },
    compute(p) {
      const theta = rad(p.angle)
      const N = p.mass * G * Math.cos(theta)
      const along = p.mass * G * Math.sin(theta)
      const a = slideAccel(p)
      const f = a > 0 ? p.friction * N : Math.min(p.friction * N, along)
      const net = a * p.mass
      const stuck = a <= 0
      return {
        summary: '物块放在斜面高处，沿斜面向下滑动（斜面右端抬高）。',
        motion: stuck ? `tanθ ≤ μ，静摩擦足以平衡重力分力，物块保持静止。` : `沿斜面方向的合力 ${fmt(net)} N，物块加速下滑，加速度 ${fmt(a)} m/s²。`,
        equationTitle: '沿斜面方向分解重力',
        equations: ['N = mg cosθ', 'f = μN', 'ma = mg sinθ − μmg cosθ'],
        conclusion: stuck ? `a = 0（需要 tanθ > μ = ${fmt(p.friction)}）` : `a = g(sinθ − μcosθ) = ${fmt(a)} m/s²`,
        cards: [card('沿斜面合力', net, 'N'), card('加速度', a, 'm/s²'), card('支持力', N, 'N'), card('摩擦力', f, 'N')],
        forces: [
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.9, note: '竖直向下' },
          { name: '支持力 N', color: '#4387c8', dir: [-Math.sin(theta), Math.cos(theta), 0], length: 0.78, note: '垂直斜面向外' },
          { name: '摩擦力 f', color: '#39a27d', dir: [Math.cos(theta), Math.sin(theta), 0], length: stuck ? 0.55 : 0.5, note: '沿斜面向上' }
        ],
        assumption: '斜面固定、物块不离开斜面、忽略空气阻力；μ 按动摩擦因数处理，静止时取最大静摩擦近似。'
      }
    },
    state(p, t) {
      const theta = rad(p.angle)
      const a = slideAccel(p)
      const s = Math.min(5.3, 0.5 * a * t * t)
      const v = Math.min(Math.sqrt(2 * a * 5.3), a * t)
      const N = p.mass * G * Math.cos(theta)
      const f = a > 0 ? p.friction * N : Math.min(p.friction * N, p.mass * G * Math.sin(theta))
      return { s, v, a, N, f, theta, stuck: a <= 0, done: s >= 5.3 }
    },
    readouts(p, st) {
      return [
        { label: '沿斜面位移', value: fmt(st.s), unit: 'm' },
        { label: '速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '加速度 a', value: fmt(st.a), unit: 'm/s²' },
        { label: '摩擦力 f', value: fmt(st.f), unit: 'N' }
      ]
    }
  },

  /* -------------------------------------------------------------- 机械能 */
  energy: {
    // 固定 38° 光滑斜面；高 h 由参数给（1–4.5 m）
    duration(p) {
      const theta = rad(ENERGY_ANGLE)
      const length = p.height / Math.sin(theta)
      return Math.sqrt((2 * length) / (G * Math.sin(theta)))
    },
    compute(p) {
      const theta = rad(ENERGY_ANGLE)
      const length = p.height / Math.sin(theta)
      const v = Math.sqrt(2 * G * p.height)
      const energy = p.mass * G * p.height
      return {
        summary: '小球从光滑斜面顶端由静止下滑，只有重力做功。',
        motion: `下滑 ${fmt(length)} m 后到达底端，速度 ${fmt(v)} m/s；重力势能全部转为动能。`,
        equationTitle: '机械能守恒',
        equations: ['Eₚ = mgh', 'Eₖ = ½mv²', 'mgh = ½mv² → v = √(2gh)'],
        conclusion: `v底 = √(2gh) = ${fmt(v)} m/s（与质量无关）`,
        cards: [card('初始势能', energy, 'J'), card('底端动能', energy, 'J'), card('底端速度', v, 'm/s'), card('斜面长度', length, 'm')],
        forces: [
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.9, note: '竖直向下，做正功' },
          { name: '支持力 N', color: '#4387c8', dir: [-Math.sin(theta), Math.cos(theta), 0], length: 0.75, note: '垂直斜面，不做功' }
        ],
        assumption: '斜面光滑（无摩擦），忽略空气阻力；小球视为质点，支持力始终与位移垂直。'
      }
    },
    state(p, t) {
      const theta = rad(ENERGY_ANGLE)
      const a = G * Math.sin(theta)
      const length = p.height / Math.sin(theta)
      const s = Math.min(length, 0.5 * a * t * t)
      const v = Math.min(Math.sqrt(2 * G * p.height), a * t)
      const remainH = (length - s) * Math.sin(theta)
      return {
        s, v, a, theta, length,
        height: remainH,
        Ep: p.mass * G * remainH,
        Ek: 0.5 * p.mass * v * v,
        E: p.mass * G * p.height,
        done: s >= length
      }
    },
    readouts(p, st) {
      return [
        { label: '已下滑', value: fmt(st.s), unit: 'm' },
        { label: '速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '重力势能', value: fmt(st.Ep), unit: 'J' },
        { label: '动能 Eₖ', value: fmt(st.Ek), unit: 'J' }
      ]
    }
  },

  /* ------------------------------------------------------------ 自由落体 */
  fall: {
    duration(p) {
      return Math.sqrt((2 * Math.max(0, p.height - BALL_R)) / G)
    },
    compute(p) {
      const h = Math.max(0, p.height - BALL_R)
      const v = Math.sqrt(2 * G * h)
      const t = Math.sqrt((2 * h) / G)
      return {
        summary: '小球由静止释放，只受重力作用。',
        motion: `下落 ${fmt(h)} m 用时 ${fmt(t)} s，落地速度 ${fmt(v)} m/s，与质量无关。`,
        equationTitle: '自由落体',
        equations: ['v = gt', 'h = ½gt²', 'v² = 2gh'],
        conclusion: `t = √(2h/g) = ${fmt(t)} s`,
        cards: [card('重力', p.mass * G, 'N'), card('加速度', G, 'm/s²'), card('落地时间', t, 's'), card('落地速度', v, 'm/s')],
        forces: [{ name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.9, note: '竖直向下' }],
        assumption: '忽略空气阻力，重力加速度取 9.8 m/s²；小球从静止释放（初速度为零）。'
      }
    },
    state(p, t) {
      const h = Math.max(0, p.height - BALL_R)
      const tLand = Math.sqrt((2 * h) / G)
      const landed = t >= tLand
      const drop = Math.min(h, 0.5 * G * t * t)
      const v = landed ? 0 : G * t
      return { drop, v, y: p.height - drop, landed, tLand, height: p.height }
    },
    readouts(p, st) {
      return [
        { label: '离地高度', value: fmt(st.y), unit: 'm' },
        { label: '已下落', value: fmt(st.drop), unit: 'm' },
        { label: '速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '状态', value: st.landed ? '已落地' : '下落中', unit: '' }
      ]
    }
  },

  /* ------------------------------------------------------------ 平抛/斜抛 */
  projectile: {
    duration(p) {
      return flightTime(p)
    },
    compute(p) {
      const theta = rad(p.launchAngle)
      const vx = p.speed * Math.cos(theta)
      const vy = p.speed * Math.sin(theta)
      const t = flightTime(p)
      const range = vx * t
      return {
        summary: '抛体运动 = 水平匀速 + 竖直匀变速的合成。',
        motion: `飞行 ${fmt(t)} s 后落地，水平射程 ${fmt(range)} m，落地竖直速度 ${fmt(Math.abs(vy - G * t))} m/s。`,
        equationTitle: '运动的合成与分解',
        equations: ['x = v₀cosθ · t', 'y = h + v₀sinθ · t − ½gt²', 'aₓ = 0，aᵧ = −g'],
        conclusion: `射程 x = ${fmt(range)} m`,
        cards: [card('水平速度', vx, 'm/s'), card('竖直初速度', vy, 'm/s'), card('飞行时间', t, 's'), card('水平射程', range, 'm')],
        forces: [{ name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.9, note: '发射后只受重力' }],
        assumption: '忽略空气阻力；抛出点高度 h 为发射口离地高度，球心半径已计入落地点判定。'
      }
    },
    state(p, t) {
      const theta = rad(p.launchAngle)
      const vx = p.speed * Math.cos(theta)
      const vy = p.speed * Math.sin(theta)
      const tLand = flightTime(p)
      const landed = t >= tLand
      const tt = Math.min(t, tLand)
      const y = Math.max(BALL_R, p.height + vy * tt - 0.5 * G * tt * tt)
      return {
        x: vx * tt,
        y,
        vx,
        vyNow: landed ? 0 : vy - G * tt,
        t: tt,
        tLand,
        landed,
        range: vx * tLand
      }
    },
    readouts(p, st) {
      return [
        { label: '水平位移', value: fmt(st.x), unit: 'm' },
        { label: '高度 y', value: fmt(st.y), unit: 'm' },
        { label: '竖直速度', value: fmt(st.vyNow), unit: 'm/s' },
        { label: '状态', value: st.landed ? '已落地' : '飞行中', unit: '' }
      ]
    }
  },

  /* ------------------------------------------------------------ 弹簧振子 */
  spring: {
    duration(p) {
      return (2 * Math.PI) / Math.sqrt(p.springK / p.mass)
    },
    compute(p) {
      const w = Math.sqrt(p.springK / p.mass)
      const T = (2 * Math.PI) / w
      return {
        summary: '物块连在水平弹簧上，在光滑轨道上往复运动。',
        motion: `做简谐振动，周期 ${fmt(T)} s，最大回复力 ${fmt(p.springK * p.amplitude)} N（在最大位移处）。`,
        equationTitle: '简谐振动',
        equations: ['F = −kx', 'a = −(k/m)x', 'T = 2π√(m/k)'],
        conclusion: `T = ${fmt(T)} s（与振幅无关）`,
        cards: [card('角频率 ω', w, 'rad/s'), card('周期 T', T, 's'), card('最大回复力', p.springK * p.amplitude, 'N'), card('最大速度', w * p.amplitude, 'm/s')],
        forces: [
          { name: '弹力 F', color: '#df8d57', dir: [0, 0, 0], length: 0.6, note: '指向平衡位置，随位置变向' },
          { name: '支持力 N', color: '#4387c8', dir: [0, 1, 0], length: 0.65, note: '竖直向上' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '竖直向下' }
        ],
        assumption: '轨道光滑、弹簧质量忽略、遵循胡克定律；振幅变化时相位从最大位移处重新开始。'
      }
    },
    state(p, t) {
      const w = Math.sqrt(p.springK / p.mass)
      const x = p.amplitude * Math.cos(w * t)
      const v = -p.amplitude * w * Math.sin(w * t)
      return { x, v, a: -w * w * x, w, T: (2 * Math.PI) / w, F: -p.springK * x }
    },
    readouts(p, st) {
      return [
        { label: '位移 x', value: fmt(st.x), unit: 'm' },
        { label: '速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '加速度 a', value: fmt(st.a), unit: 'm/s²' },
        { label: '弹力 F', value: fmt(st.F), unit: 'N' }
      ]
    }
  },

  /* ------------------------------------------------------------------ 单摆 */
  pendulum: {
    duration(p) {
      return (2 * Math.PI) / Math.sqrt(G / p.length)
    },
    compute(p) {
      const T = 2 * Math.PI * Math.sqrt(p.length / G)
      const vMax = p.theta * (Math.PI / 180) * Math.sqrt(G * p.length)
      return {
        summary: '摆球在重力与绳张力作用下摆动，小角度近似为简谐振动。',
        motion: `周期 ${fmt(T)} s，只与摆长有关；最低点速度约 ${fmt(vMax)} m/s。`,
        equationTitle: '单摆（小角度）',
        equations: ['T = 2π√(L/g)', 'F切 = −mg sinθ', 'θ(t) ≈ θ₀cos(√(g/L)·t)'],
        conclusion: `T = ${fmt(T)} s（摆球质量不影响周期）`,
        cards: [card('摆长 L', p.length, 'm'), card('周期 T', T, 's'), card('初始摆角', p.theta, '°'), card('最低点速度', vMax, 'm/s')],
        forces: [
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.9, note: '竖直向下' },
          { name: '绳张力 T', color: '#4387c8', dir: [0, 1, 0], length: 0.7, note: '沿绳指向悬点' }
        ],
        assumption: '小角度近似（θ₀ ≤ 30°）；摆球视为质点、绳不可伸长且质量忽略，忽略空气阻力。'
      }
    },
    state(p, t) {
      const w = Math.sqrt(G / p.length)
      const theta0 = rad(p.theta)
      const theta = theta0 * Math.cos(w * t)
      const omega = -theta0 * w * Math.sin(w * t)
      return { theta, omega, v: omega * p.length, w, T: (2 * Math.PI) / w }
    },
    readouts(p, st) {
      return [
        { label: '摆角 θ', value: fmt((st.theta * 180) / Math.PI), unit: '°' },
        { label: '线速度 v', value: fmt(Math.abs(st.v)), unit: 'm/s' },
        { label: '角频率 ω', value: fmt(st.w), unit: 'rad/s' },
        { label: '周期 T', value: fmt(st.T), unit: 's' }
      ]
    }
  },

  /* ------------------------------------------------------------ 滑轮连接体 */
  pulley: {
    duration(p) {
      const a = Math.abs(p.m2 - p.m1) > 1e-6 ? (G * Math.abs(p.m2 - p.m1)) / (p.m1 + p.m2) : 0
      const t = timeToTravel(PULLEY_TRAVEL, a)
      return Number.isFinite(t) ? t : 5
    },
    compute(p) {
      const a = (G * Math.abs(p.m2 - p.m1)) / (p.m1 + p.m2)
      const T = (2 * p.m1 * p.m2 * G) / (p.m1 + p.m2)
      const dir = p.m2 >= p.m1 ? '右侧下降、左侧上升' : '左侧下降、右侧上升'
      return {
        summary: `两根绳段张力相同，整体加速度相同：${p.m2 === p.m1 ? '两侧等重，系统保持静止' : dir}。`,
        motion: p.m2 === p.m1 ? '两侧重力相等，合力为零，系统不动。' : `系统加速度 ${fmt(a)} m/s²，绳张力 ${fmt(T)} N（两侧相同）。`,
        equationTitle: '连接体（整体法 + 隔离法）',
        equations: ['(m₂ − m₁)g = (m₁ + m₂)a', 'a = (m₂ − m₁)g / (m₁ + m₂)', 'T = 2m₁m₂g / (m₁ + m₂)'],
        conclusion: `a = ${fmt(a)} m/s²，T = ${fmt(T)} N`,
        cards: [card('系统加速度', a, 'm/s²'), card('绳子张力', T, 'N'), card('左侧重力', p.m1 * G, 'N'), card('右侧重力', p.m2 * G, 'N')],
        forces: [
          { name: '重力 m₁g', color: '#df654f', dir: [0, -1, 0], length: p.m1 * 0.12 + 0.3, note: '左侧竖直向下' },
          { name: '重力 m₂g', color: '#df654f', dir: [0, -1, 0], length: p.m2 * 0.12 + 0.3, note: '右侧竖直向下' },
          { name: '绳张力 T', color: '#4387c8', dir: [0, 1, 0], length: 0.6, note: '两侧绳张力大小相等' }
        ],
        assumption: '轻绳不可伸长、滑轮光滑且质量忽略；两侧加速度大小相等，绳张力处处相等。'
      }
    },
    state(p, t) {
      const a = (G * Math.abs(p.m2 - p.m1)) / (p.m1 + p.m2)
      const dirSign = p.m2 >= p.m1 ? 1 : -1
      // 左侧块：m2 重时被拉起（+），m1 重时被放下（-）
      const d = Math.min(PULLEY_TRAVEL, 0.5 * a * t * t)
      const v = Math.min(Math.sqrt(2 * a * PULLEY_TRAVEL), a * t)
      return { d: d * dirSign, v, a, T: (2 * p.m1 * p.m2 * G) / (p.m1 + p.m2), done: d >= PULLEY_TRAVEL, equal: p.m1 === p.m2 }
    },
    readouts(p, st) {
      return [
        { label: '位移 d', value: fmt(st.d), unit: 'm' },
        { label: '速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '加速度 a', value: fmt(st.a), unit: 'm/s²' },
        { label: '绳张力 T', value: fmt(st.T), unit: 'N' }
      ]
    }
  },

  /* ------------------------------------------------------------ 小车碰撞 */
  collision: {
    // 相遇时刻 + 固定观察窗口；碰后状态由 state() 按向量推到端点截止
    duration(p) {
      return hitTime(p) + 3.2
    },
    compute(p) {
      const v1 = ((p.m1 - p.m2) / (p.m1 + p.m2)) * p.speed
      const v2 = ((2 * p.m1) / (p.m1 + p.m2)) * p.speed
      const mom = p.m1 * p.speed
      return {
        summary: '小车 1 追击静止的小车 2，发生一维完全弹性碰撞。',
        motion: `碰撞后车1 速度 ${fmt(v1)} m/s，车2 速度 ${fmt(v2)} m/s；总动量 ${fmt(mom)} kg·m/s 保持不变。`,
        equationTitle: '动量守恒 + 弹性碰撞',
        equations: ['m₁u₁ = m₁v₁ + m₂v₂', 'u₁ = v₁ − v₂… （弹性：u₁ − u₂ = −(v₁ − v₂)）', 'v₁ = (m₁−m₂)u₁/(m₁+m₂)'],
        conclusion: `v₁ = ${fmt(v1)} m/s，v₂ = ${fmt(v2)} m/s`,
        cards: [card('碰前总动量', mom, 'kg·m/s'), card('车1 碰后速度', v1, 'm/s'), card('车2 碰后速度', v2, 'm/s'), card('碰前动能', 0.5 * p.m1 * p.speed * p.speed, 'J')],
        forces: [
          { name: '相互作用力', color: '#df8d57', dir: [1, 0, 0], length: 0.7, note: '等大反向，作用时间极短' },
          { name: '支持力 N', color: '#4387c8', dir: [0, 1, 0], length: 0.6, note: '竖直向上' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '竖直向下' }
        ],
        assumption: '水平轨道光滑，采用完全弹性碰撞；碰撞时间极短，外力冲量忽略。'
      }
    },
    state(p, t) {
      const tHit = hitTime(p)
      const v1 = ((p.m1 - p.m2) / (p.m1 + p.m2)) * p.speed
      const v2 = ((2 * p.m1) / (p.m1 + p.m2)) * p.speed
      const xHit1 = CART_1_X + p.speed * tHit
      let x1, x2, sp1, sp2
      if (t < tHit) {
        x1 = CART_1_X + p.speed * t
        x2 = CART_2_X
        sp1 = p.speed
        sp2 = 0
      } else {
        const dt = t - tHit
        const clamp = x => Math.max(-TRACK_EDGE, Math.min(TRACK_EDGE, x))
        x1 = clamp(xHit1 + v1 * dt)
        x2 = clamp(CART_2_X + v2 * dt)
        sp1 = v1
        sp2 = v2
      }
      return { x1, x2, v1: sp1, v2: sp2, tHit, collided: t >= tHit, pBefore: p.m1 * p.speed, pAfter: p.m1 * sp1 + p.m2 * sp2 }
    },
    readouts(p, st) {
      return [
        { label: '车1 速度', value: fmt(st.v1), unit: 'm/s' },
        { label: '车2 速度', value: fmt(st.v2), unit: 'm/s' },
        { label: '总动量', value: fmt(st.collided ? st.pAfter : st.pBefore), unit: 'kg·m/s' },
        { label: '状态', value: st.collided ? '已碰撞' : '接近中', unit: '' }
      ]
    }
  },

  /* ------------------------------------------------------------ 圆周运动 */
  circular: {
    duration(p) {
      return (2 * Math.PI) / p.omega
    },
    compute(p) {
      const v = p.omega * p.radius
      const an = p.omega * p.omega * p.radius
      const fc = p.mass * an
      return {
        summary: '小球在水平面内做匀速圆周运动，由绳（或轨道）提供向心力。',
        motion: `线速度 ${fmt(v)} m/s，向心加速度 ${fmt(an)} m/s²；向心力始终指向圆心，只改变速度方向。`,
        equationTitle: '匀速圆周运动',
        equations: ['v = ωr', 'aₙ = ω²r = v²/r', 'Fₙ = mω²r'],
        conclusion: `Fₙ = ${fmt(fc)} N`,
        cards: [card('线速度 v', v, 'm/s'), card('向心加速度', an, 'm/s²'), card('向心力', fc, 'N'), card('周期 T', (2 * Math.PI) / p.omega, 's')],
        forces: [
          { name: '向心力 Fₙ', color: '#4387c8', dir: [-1, 0, 0], length: 0.75, note: '始终指向圆心' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.9, note: '竖直向下' },
          { name: '支持力 N', color: '#39a27d', dir: [0, 1, 0], length: 0.7, note: '竖直向上' }
        ],
        assumption: '速率恒定，绳（轨道）在水平面内提供向心力；忽略重力对水平面内运动的影响。'
      }
    },
    state(p, t) {
      const angle = p.omega * t
      return { angle, x: p.radius * Math.cos(angle), z: p.radius * Math.sin(angle), v: p.omega * p.radius, an: p.omega * p.omega * p.radius, F: p.mass * p.omega * p.omega * p.radius }
    },
    readouts(p, st) {
      return [
        { label: '线速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '向心加速度', value: fmt(st.an), unit: 'm/s²' },
        { label: '向心力', value: fmt(st.F), unit: 'N' },
        { label: '转过角度', value: fmt((st.angle * 180) / Math.PI), unit: '°' }
      ]
    }
  },

  /* -------------------------------------------------------------- 传送带 */
  /* ------------------------------------------------- 力的合成与分解 */
  forces: {
    duration() {
      return 2.6
    },
    compute(p) {
      const theta = rad(p.between)
      const F = Math.sqrt(p.f1 * p.f1 + p.f2 * p.f2 + 2 * p.f1 * p.f2 * Math.cos(theta))
      // 合力相对 F1 的偏角
      const phi = Math.atan2(p.f2 * Math.sin(theta), p.f1 + p.f2 * Math.cos(theta))
      const sameDir = p.f1 + p.f2
      const opposite = Math.abs(p.f1 - p.f2)
      return {
        summary: '两个共点力合成一个合力，遵循平行四边形定则。',
        motion: `两分力夹角 ${p.between}°，合力大小 ${fmt(F)} N，与 F₁ 的夹角 ${fmt((phi * 180) / Math.PI)}°。`,
        equationTitle: '平行四边形定则',
        equations: ['F = √(F₁² + F₂² + 2F₁F₂cosθ)', `θ = 0° 时 F = ${fmt(sameDir)} N（同向最大）`, `θ = 180° 时 F = ${fmt(opposite)} N（反向最小）`],
        conclusion: `F合 = ${fmt(F)} N`,
        cards: [card('合力 F', F, 'N'), card('偏角 φ', (phi * 180) / Math.PI, '°'), card('F₁', p.f1, 'N'), card('F₂', p.f2, 'N')],
        forces: [
          { name: '分力 F₁', color: '#317b96', dir: [1, 0, 0], length: 1, note: '沿水平方向' },
          { name: '分力 F₂', color: '#df8d57', dir: [Math.cos(theta), 0, -Math.sin(theta)], length: 1, note: `与 F₁ 夹角 ${p.between}°` },
          { name: '合力 F', color: '#df654f', dir: [Math.cos(phi), 0, -Math.sin(phi)], length: 1, note: '平行四边形的对角线' }
        ],
        assumption: '两力作用在同一点（共点力），只改变大小与夹角，不涉及具体物体运动。'
      }
    },
    state(p) {
      const theta = rad(p.between)
      const F = Math.sqrt(p.f1 * p.f1 + p.f2 * p.f2 + 2 * p.f1 * p.f2 * Math.cos(theta))
      const phi = Math.atan2(p.f2 * Math.sin(theta), p.f1 + p.f2 * Math.cos(theta))
      return { F, phi, theta, done: false }
    },
    readouts(p, st) {
      return [
        { label: '分力 F₁', value: fmt(p.f1), unit: 'N' },
        { label: '分力 F₂', value: fmt(p.f2), unit: 'N' },
        { label: '夹角 θ', value: fmt(p.between), unit: '°' },
        { label: '合力 F', value: fmt(st.F), unit: 'N' }
      ]
    }
  },

  /* ------------------------------------------------------ 摩擦力临界 */
  friction: {
    duration(p) {
      const tRamp = 2
      const fMax = p.friction * p.mass * G
      if (p.force <= fMax) return tRamp
      const a = (p.force - fMax) / p.mass
      const travel = timeToTravel(4.2, a)
      return tRamp + (Number.isFinite(travel) ? Math.min(travel, 2) : 0)
    },
    compute(p) {
      const N = p.mass * G
      const fMax = p.friction * N
      const slides = p.force > fMax
      const a = slides ? (p.force - fMax) / p.mass : 0
      return {
        summary: slides ? '外力超过最大静摩擦，物块开始滑动，摩擦力变成滑动摩擦。' : '外力还没超过最大静摩擦，物块静止不动，此时的摩擦力是静摩擦。',
        motion: slides
          ? `拉力 ${fmt(p.force)} N > 最大静摩擦 ${fmt(fMax)} N，合力 ${fmt(p.force - fMax)} N，加速度 ${fmt(a)} m/s²。`
          : `拉力 ${fmt(p.force)} N ≤ 最大静摩擦 ${fmt(fMax)} N，静摩擦等于拉力，合力为零。`,
        equationTitle: '静摩擦与滑动摩擦',
        equations: ['f静 = F外（静止时，随外力增大）', 'f max = μN = μmg', 'f滑 = μN（滑动后基本不变）'],
        conclusion: slides ? `已滑动，f = ${fmt(fMax)} N` : `保持静止，f = ${fmt(Math.min(p.force, fMax))} N`,
        cards: [card('最大静摩擦', fMax, 'N'), card('当前摩擦力', slides ? fMax : p.force, 'N'), card('支持力 N', N, 'N'), card('加速度', a, 'm/s²')],
        forces: [
          { name: '拉力 F', color: '#df8d57', dir: [1, 0, 0], length: 1, note: '水平向右' },
          { name: '摩擦力 f', color: '#39a27d', dir: [-1, 0, 0], length: 1, note: '与相对运动趋势相反' },
          { name: '支持力 N', color: '#4387c8', dir: [0, 1, 0], length: 0.7, note: '竖直向上' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '竖直向下' }
        ],
        assumption: '把最大静摩擦力近似取为 μN（教材常用简化）。拉升过程中外力随时间线性增大。'
      }
    },
    state(p, t) {
      const N = p.mass * G
      const fMax = p.friction * N
      const tRamp = 2
      const F = p.force * Math.min(1, t / tRamp)
      const slides = F > fMax
      const f = slides ? fMax : F
      // 超过临界后从那一刻开始匀加速
      const tc = slides ? (fMax / p.force) * tRamp : Infinity
      const dt = slides ? Math.max(0, t - tc) : 0
      const a = slides ? (p.force - fMax) / p.mass : 0
      const s = Math.min(4.2, 0.5 * a * dt * dt)
      const v = Math.min(Math.sqrt(2 * a * 4.2), a * dt)
      return { F, f, N, a, s, v, slides, fMax, tc, done: s >= 4.2 }
    },
    readouts(p, st) {
      return [
        { label: '拉力 F', value: fmt(st.F), unit: 'N' },
        { label: '摩擦力 f', value: fmt(st.f), unit: 'N' },
        { label: '位移 s', value: fmt(st.s), unit: 'm' },
        { label: '状态', value: st.slides ? '滑动' : '静止', unit: '' }
      ]
    }
  },

  /* ------------------------------------------------------ 超重与失重 */
  elevator: {
    duration() {
      return 3.4
    },
    compute(p) {
      const aMag = Math.min(p.accel, G)
      const over = p.mass * (G + aMag)
      const under = Math.max(0, p.mass * (G - aMag))
      return {
        summary: '电梯先加速上升、再匀速、最后减速上升，体重计读数随之变化。',
        motion: `加速阶段读数 ${fmt(over)} N（超重），匀速阶段 ${fmt(p.mass * G)} N（正常），减速阶段 ${fmt(under)} N（失重）。`,
        equationTitle: '支持力与加速度的关系',
        equations: ['N = m(g + a)（a 向上为正）', 'a > 0 → N > mg，超重', 'a < 0 → N < mg，失重', 'a = −g → N = 0，完全失重'],
        conclusion: `加速时 N = ${fmt(over)} N，减速时 N = ${fmt(under)} N`,
        cards: [card('重力 mg', p.mass * G, 'N'), card('超重读数', over, 'N'), card('失重读数', under, 'N'), card('加速度', aMag, 'm/s²')],
        forces: [
          { name: '支持力 N', color: '#4387c8', dir: [0, 1, 0], length: 1, note: '体重计/地板给人的力' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '始终不变' }
        ],
        assumption: '只讨论竖直方向的视重变化；加速度大小在加速与减速阶段相同。'
      }
    },
    state(p, t) {
      const aMag = Math.min(p.accel, G)
      const t1 = 1.2
      const t2 = t1 + 1
      let y, v, a, phase
      if (t < t1) {
        a = aMag
        v = aMag * t
        y = 0.5 * aMag * t * t
        phase = 'accelerating'
      } else if (t < t2) {
        a = 0
        v = aMag * t1
        y = 0.5 * aMag * t1 * t1 + v * (t - t1)
        phase = 'uniform'
      } else {
        const dt = Math.min(t - t2, t1)
        a = -aMag
        v = aMag * t1 - aMag * dt
        y = 0.5 * aMag * t1 * t1 + aMag * t1 * (t2 - t1) + aMag * t1 * dt - 0.5 * aMag * dt * dt
        phase = 'decelerating'
      }
      const N = Math.max(0, p.mass * (G + a))
      return { y, v, a, N, phase, done: t >= t1 * 2 + 1 }
    },
    readouts(p, st) {
      const label = st.phase === 'accelerating' ? '超重' : st.phase === 'decelerating' ? '失重' : '正常'
      return [
        { label: '电梯加速度', value: fmt(st.a), unit: 'm/s²' },
        { label: '支持力 N', value: fmt(st.N), unit: 'N' },
        { label: '重力 mg', value: fmt(p.mass * G), unit: 'N' },
        { label: '状态', value: label, unit: '' }
      ]
    }
  },

  /* ------------------------------------------------ 竖直面内圆周运动 */
  loop: {
    duration(p) {
      const vc = Math.sqrt(G * p.radius)
      if (p.vTop >= vc) {
        const circumference = 2 * Math.PI * p.radius
        return circumference / Math.max(p.vTop, 1) * 1.35
      }
      // 在最高点脱离，之后做平抛
      return Math.sqrt((2 * (2 * p.radius)) / G) + 0.6
    },
    compute(p) {
      const vc = Math.sqrt(G * p.radius)
      const passes = p.vTop >= vc
      return {
        summary: '小球在竖直平面内的圆轨道内侧运动，最高点是最容易脱离的位置。',
        motion: passes
          ? `最高点速度 ${fmt(p.vTop)} m/s ≥ 临界速度 ${fmt(vc)} m/s，小球能通过最高点。`
          : `最高点速度 ${fmt(p.vTop)} m/s < 临界速度 ${fmt(vc)} m/s，向心力不足，小球在最高点脱离轨道。`,
        equationTitle: '最高点临界条件',
        equations: ['mg + N = mv²/r（最高点）', 'N = 0 时临界：v = √(gr)', '轻杆可支撑：v ≥ 0 即可通过'],
        conclusion: passes ? `能通过，临界速度 √(gr) = ${fmt(vc)} m/s` : `不能通过，需 v ≥ ${fmt(vc)} m/s`,
        cards: [card('临界速度', vc, 'm/s'), card('最高点速度', p.vTop, 'm/s'), card('最高点向心力', (p.mass * p.vTop * p.vTop) / p.radius, 'N'), card('重力 mg', p.mass * G, 'N')],
        forces: [
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '始终竖直向下' },
          { name: '轨道弹力 N', color: '#4387c8', dir: [0, -1, 0], length: 0.7, note: '指向圆心' }
        ],
        assumption: '圆轨道内侧（相当于轻绳模型）；忽略摩擦，临界速度由 N=0 推出。'
      }
    },
    state(p, t) {
      const vc = Math.sqrt(G * p.radius)
      const passes = p.vTop >= vc
      const r = p.radius
      if (passes) {
        // 位置按匀速近似（教学动画），速度按能量守恒修正
        const omega = p.vTop / r
        const ang = omega * t // 从最高点起算
        const y = r + r * Math.cos(ang) // 圆心在 y=r
        const x = r * Math.sin(ang)
        const v = Math.sqrt(p.vTop * p.vTop + 2 * G * r * (1 - Math.cos(ang)))
        return { x, y, ang, v, a: (v * v) / r, passes, done: false }
      }
      // 最高点脱离：做平抛
      const y0 = 2 * r
      const x = p.vTop * t
      const y = Math.max(0, y0 - 0.5 * G * t * t)
      const vy = -G * t
      return { x, y, ang: 0, v: Math.hypot(p.vTop, vy), a: G, passes, done: y <= 0 }
    },
    readouts(p, st) {
      return [
        { label: '速度 v', value: fmt(st.v), unit: 'm/s' },
        { label: '向心加速度', value: fmt(st.a), unit: 'm/s²' },
        { label: '临界速度', value: fmt(Math.sqrt(G * p.radius)), unit: 'm/s' },
        { label: '状态', value: st.passes ? '通过最高点' : '已脱离轨道', unit: '' }
      ]
    }
  },

  conveyor: {
    duration(p) {
      const tSync = p.beltSpeed / (p.friction * G)
      const sSync = 0.5 * p.friction * G * tSync * tSync
      if (sSync >= 6.4) return Math.sqrt((2 * 6.4) / (p.friction * G))
      return tSync + (6.4 - sSync) / p.beltSpeed
    },
    compute(p) {
      const a = p.friction * G
      const tSync = p.beltSpeed / a
      const sSync = 0.5 * a * tSync * tSync
      const synced = sSync <= 6.4
      return {
        summary: '传送带以恒定速度运行，小车由静止被摩擦力带动。',
        motion: synced
          ? `小车以 ${fmt(a)} m/s² 加速 ${fmt(tSync)} s、走过 ${fmt(sSync)} m 后与皮带共速，之后随皮带匀速。`
          : `行程内达不到皮带速度，全程以 ${fmt(a)} m/s² 加速。`,
        equationTitle: '摩擦力驱动 + 共速判定',
        equations: ['f = μmg', 'a = μg（加速阶段）', 'v = v带 后 a = 0（共速）'],
        conclusion: synced ? `共速时刻 t = ${fmt(tSync)} s，共速距离 ${fmt(sSync)} m` : '全程加速，未达到共速',
        cards: [card('摩擦力', p.friction * p.mass * G, 'N'), card('加速度', a, 'm/s²'), card('皮带速度', p.beltSpeed, 'm/s'), card('共速距离', sSync, 'm')],
        forces: [
          { name: '摩擦力 f', color: '#39a27d', dir: [1, 0, 0], length: 0.75, note: '加速阶段与皮带同向' },
          { name: '支持力 N', color: '#4387c8', dir: [0, 1, 0], length: 0.7, note: '竖直向上' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '竖直向下' }
        ],
        assumption: '皮带速度恒定、小车与皮带间为滑动摩擦；共速后摩擦力消失（忽略静摩擦与空气阻力）。'
      }
    },
    state(p, t) {
      const a = p.friction * G
      const tSync = p.beltSpeed / a
      const sSync = 0.5 * a * tSync * tSync
      const synced = sSync <= 6.4
      let s, v, acc
      if (!synced || t < tSync) {
        s = Math.min(6.4, 0.5 * a * t * t)
        v = Math.min(p.beltSpeed, a * t)
        acc = a
      } else {
        s = Math.min(6.4, sSync + p.beltSpeed * (t - tSync))
        v = p.beltSpeed
        acc = 0
      }
      const isSynced = synced && t >= tSync
      return { s, v, a: acc, synced: isSynced, tSync, sSync, done: s >= 6.4 }
    },
    readouts(p, st) {
      return [
        { label: '位移 s', value: fmt(st.s), unit: 'm' },
        { label: '车速 v', value: fmt(st.v), unit: 'm/s' },
        { label: '加速度 a', value: fmt(st.a), unit: 'm/s²' },
        { label: '状态', value: st.synced ? '已共速' : '加速中', unit: '' }
      ]
    }
  },

  /* ----------------------------------------------------------- 滑块—木板 */
  board: {
    duration(p) {
      const { a1, a2 } = boardAccel(p)
      const rel = a1 - a2
      const t = timeToTravel(3.4, rel)
      return Number.isFinite(t) ? t : 5
    },
    compute(p) {
      const N = p.mass * G
      const fMax = p.friction * N
      const { a1, a2, moving } = boardAccel(p)
      const f = moving ? fMax : Math.min(fMax, p.force)
      return {
        summary: '滑块放在木板上，木板放在光滑地面上；滑块受水平外力。',
        motion: moving ? `滑块加速度 ${fmt(a1)} m/s²，木板被摩擦力带动、加速度 ${fmt(a2)} m/s²，两者发生相对滑动。` : '外力不足以克服滑块与木板间的最大静摩擦，两者一起保持静止。',
        equationTitle: '隔离法（滑块与木板分别受力）',
        equations: ['滑块：F − μmg = ma₁', '木板：μmg = Ma₂（地面光滑）', '相对加速度 a相 = a₁ − a₂'],
        conclusion: moving ? `a₁ = ${fmt(a1)} m/s²，a₂ = ${fmt(a2)} m/s²` : `需要 F > μmg = ${fmt(fMax)} N`,
        cards: [card('滑块加速度', a1, 'm/s²'), card('木板加速度', a2, 'm/s²'), card('相对加速度', a1 - a2, 'm/s²'), card('摩擦力', f, 'N')],
        forces: [
          { name: '外力 F', color: '#df8d57', dir: [1, 0, 0], length: 1, note: '作用在滑块上' },
          { name: '摩擦力 f', color: '#39a27d', dir: [-1, 0, 0], length: 0.7, note: '滑块受向左、木板受向右' },
          { name: '支持力 N', color: '#4387c8', dir: [0, 1, 0], length: 0.7, note: '滑块受板支持' },
          { name: '重力 mg', color: '#df654f', dir: [0, -1, 0], length: 0.85, note: '竖直向下' }
        ],
        assumption: '木板与地面之间光滑（无摩擦）；滑块与木板间的摩擦力取滑动摩擦 μmg；木板质量固定为 3 kg。'
      }
    },
    state(p, t) {
      const { a1, a2, moving } = boardAccel(p)
      const s1 = Math.min(3.4, 0.5 * a1 * t * t)
      const s2 = Math.min(3.4, 0.5 * a2 * t * t)
      return {
        s1, s2,
        v1: Math.min(a1 * t, Math.sqrt(2 * a1 * 3.4)),
        v2: Math.min(a2 * t, Math.sqrt(2 * a2 * 3.4)),
        a1, a2, moving,
        rel: s1 - s2,
        done: s1 >= 3.4
      }
    },
    readouts(p, st) {
      return [
        { label: '滑块位移', value: fmt(st.s1), unit: 'm' },
        { label: '木板位移', value: fmt(st.s2), unit: 'm' },
        { label: '相对位移', value: fmt(st.rel), unit: 'm' },
        { label: '滑块速度', value: fmt(st.v1), unit: 'm/s' }
      ]
    }
  }
}

/* ------------------------------------------------------------------ 内部工具 */

/** 斜面：只有 tanθ > μ 才会下滑，否则静摩擦平衡（避免出现负加速度） */
function slideAccel(p) {
  const theta = rad(p.angle)
  const a = G * (Math.sin(theta) - p.friction * Math.cos(theta))
  return a > 0 ? a : 0
}

/**
 * 碰撞相遇时刻：由「车头间距 / 相对速度」算出，而不是写死常数。
 * 车长 1.15 m，车1 在 -3.0，车2 在 1.2 → 需要前进 (1.2 - 1.15) - (-3.0) = 3.05 m
 */
function hitTime(p) {
  // 车1 中心在 -3.0、车2 中心在 1.2，车长 1.15；车头相碰时中心距 = 车长
  const gap = CART_2_X - CART_LENGTH - CART_1_X
  return gap / Math.max(p.speed, 1e-6)
}

/** 抛体飞行时间：由 h + vy t − ½g t² = 球心落地高度的正根 */
function flightTime(p) {
  const theta = rad(p.launchAngle)
  const vy = p.speed * Math.sin(theta)
  const drop = p.height - BALL_R
  const t = (vy + Math.sqrt(vy * vy + 2 * G * drop)) / G
  return Math.max(0.05, t)
}

/** 滑块—木板：分别隔离求加速度，地面光滑所以木板只受滑块的摩擦力 */
function boardAccel(p) {
  const fMax = p.friction * p.mass * G
  const moving = p.force > fMax
  if (!moving) return { a1: 0, a2: 0, moving: false }
  return {
    a1: (p.force - fMax) / p.mass,
    a2: fMax / BOARD_MASS,
    moving: true
  }
}

export const BALL_R = 0.34
export const BOARD_MASS = 3
export const ENERGY_ANGLE = 38

/* 场景共用的坐标常量：物理层和场景层引用同一份，避免两边各写一套魔法数字 */
export const CART_1_X = -3.0
export const CART_2_X = 1.2
export const CART_LENGTH = 1.15
export const TRACK_EDGE = 3.4
export const PULLEY_TRAVEL = 1.2
