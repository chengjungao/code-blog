/**
 * 自由搭建的示范组合
 *
 * 空场地对谁都不友好——先给一批「一按就能跑」的成品，用户照着拆装，比看文字说明快。
 * 每个 demo 只用公开接口（addPart / connect / createPulleyRope / placeOn / weld / setLaunch），
 * 和手动搭建走同一条路：示范里能做出来的，用户自己也能搭出来。
 *
 * group 决定在面板里的分组（见文件末尾 DEMO_GROUPS），覆盖高中力学的主干模型。
 */

export const DEMOS = [
  /* ------------------------------------------------ 一、平衡与振动 */
  {
    id: 'pendulum',
    group: 'balance',
    label: '单摆',
    hint: '绳连支架与小球：只受重力与绳的拉力，摆长决定周期 T = 2π√(L/g)',
    build(world) {
      const stand = world.addPart('stand', { x: -1.4, y: 0, z: 0 })
      const ball = world.addPart('ball', { x: -2.5, y: 1.4, z: 0 })
      world.connect('rope', stand, ball)
      return { focus: ball }
    }
  },
  {
    id: 'rodPendulum',
    group: 'balance',
    label: '轻杆摆',
    hint: '同样摆角换成轻杆：杆能拉也能压，和单摆对比着看「绳 / 杆」模型的差别',
    build(world) {
      const stand = world.addPart('stand', { x: -1.6, y: 0, z: 0 })
      const ball = world.addPart('ball', { x: -2.5, y: 1.5, z: 0 })
      world.connect('rod', stand, ball)
      return { focus: ball }
    }
  },
  {
    id: 'hanging',
    group: 'balance',
    label: '双绳悬挂',
    hint: '两根绳吊同一物块：绳的拉力随张角重新分配，共点力平衡的典型题',
    build(world) {
      const left = world.addPart('stand', { x: -3.0, y: 0, z: 0 })
      const right = world.addPart('stand', { x: 1.0, y: 0, z: 0 })
      const block = world.addPart('block', { x: -0.5, y: 1.8, z: 0 })
      world.connect('rope', left, block)
      world.connect('rope', right, block)
      return { focus: block }
    }
  },
  {
    id: 'springOsc',
    group: 'balance',
    label: '弹簧振子',
    hint: '竖直弹簧下端挂物块：平衡位置处 kx₀ = mg，偏离后做简谐运动',
    build(world) {
      const stand = world.addPart('stand', { x: 0, y: 0, z: 0 })
      const block = world.addPart('block', { x: 1.0, y: 1.4, z: 0 })
      const result = world.connect('spring', stand, block)
      if (result.link) result.link.stiffness = 55
      return { focus: block }
    }
  },
  {
    id: 'springPair',
    group: 'balance',
    label: '双物块弹簧',
    hint: '两块物块中间一根轻弹簧，给左块初速度：质心匀速、两球相对振动（动量守恒 + 简谐）',
    build(world) {
      // 这个模型要「光滑水平面」：示范把 μ 调成 0，左侧滑块随时能调回去
      world.setFriction(0)
      const a = world.addPart('block', { x: -1.7, y: 0.31, z: 0 })
      const b = world.addPart('block', { x: -0.2, y: 0.31, z: 0 })
      world.setMass(a, 2)
      world.setMass(b, 2)
      world.connect('spring', a, b)
      world.setLaunch(a, 2, 0)
      return { focus: a }
    }
  },

  /* ------------------------------------------------ 二、斜面与传送带 */
  {
    id: 'inclineStatic',
    group: 'slope',
    label: '斜面·临界角',
    hint: '15° 小于摩擦角 arctan μ ≈ 22°，物块静止；把倾角拉到 30° 或把 μ 调到 0.1，立刻下滑',
    build(world) {
      const incline = world.addPart('incline', { x: -1.2, z: 0 })
      world.setAngle(incline, 15)
      const block = world.addPart('block', { x: 0.3, y: 1.9, z: 0 })
      world.placeOn(block, incline)
      return { focus: block }
    }
  },
  {
    id: 'inclinePull',
    group: 'slope',
    label: '斜面 + 小车',
    hint: '斜面上放小车：28° 已超过摩擦角（arctan 0.4 ≈ 22°），小车加速下滑',
    build(world) {
      const incline = world.addPart('incline', { x: -1.2, z: 0 })
      world.setAngle(incline, 28)
      const cart = world.addPart('cart', { x: 0.4, y: 1.9, z: 0 })
      world.placeOn(cart, incline)
      return { focus: cart }
    }
  },
  {
    id: 'inclineBlock',
    group: 'slope',
    label: '小球滚斜面',
    hint: '小球放到斜面上：球心自动贴住斜面，重力沿斜面的分量让它滚下去',
    build(world) {
      const incline = world.addPart('incline', { x: -1.2, z: 0 })
      world.setAngle(incline, 30)
      const ball = world.addPart('ball', { x: 0.6, y: 1.2, z: 0 })
      world.placeOn(ball, incline)
      return { focus: ball }
    }
  },
  {
    id: 'conveyorBlock',
    group: 'slope',
    label: '传送带带物块',
    hint: '物块轻放到带上（带速 2.2 m/s）：滑动摩擦先加速，共速后摩擦力消失',
    build(world) {
      const conveyor = world.addPart('conveyor', { x: 0.4, y: 0, z: 0 })
      const block = world.addPart('block', { x: -1.0, y: 0.7, z: 0 })
      world.placeOn(block, conveyor)
      return { focus: block }
    }
  },
  {
    id: 'conveyorExam',
    group: 'slope',
    label: '传送带·轻放（真题）',
    hint: '带长 2.6 m、带速 2 m/s、μ=0.2：轻放后 a = μg = 2 m/s² 匀加速 1 s 走 1 m，共速后再匀速 0.8 s，全程 1.8 s',
    build(world) {
      // 真题数据：L=2.6 m、v=2 m/s、μ=0.2、轻放（v₀=0）
      world.setFriction(0.2)
      const conveyor = world.addPart('conveyor', { x: 0, y: 0, z: 0 })
      world.setBeltSpeed(conveyor, 2)
      const block = world.addPart('block', { x: -1.3, y: 0.7, z: 0 })
      world.placeOn(block, conveyor)
      return { focus: block }
    }
  },
  {
    id: 'inclineBeltUp',
    group: 'slope',
    label: '倾斜传送带·上行',
    hint: 'θ=37°、带速 2.2 m/s 向上、μ=0.9（大于 tan37°≈0.75）：物块轻放低端，先加速到带速，之后随带一起匀速上行',
    build(world) {
      world.setFriction(0.9)
      const belt = world.addPart('conveyor', { x: 0, y: 0, z: 0 })
      world.setLength(belt, 6.4)
      world.setAngle(belt, 37)
      world.setBeltSpeed(belt, 2.2)
      const block = world.addPart('block', { x: -2.2, y: 1.2, z: 0 })
      world.placeOn(block, belt)
      return { focus: block }
    }
  },
  {
    id: 'inclineBeltDown',
    group: 'slope',
    label: '倾斜传送带·下行',
    hint: 'θ=37°、带速 −3 m/s（向下）、μ=0.5（小于 tan37°）：物块放高端，先按 g(sinθ+μcosθ) 加速超过带速，之后摩擦反向、改按 g(sinθ−μcosθ) 加速',
    build(world) {
      world.setFriction(0.5)
      const belt = world.addPart('conveyor', { x: 0, y: 0, z: 0 })
      world.setLength(belt, 6.4)
      world.setAngle(belt, 37)
      world.setBeltSpeed(belt, -3)
      const block = world.addPart('block', { x: 2.2, y: 1.6, z: 0 })
      world.placeOn(block, belt)
      return { focus: block }
    }
  },
  {
    id: 'inclineUpReturn',
    group: 'slope',
    label: '斜面·上滑返回（真题）',
    hint: '37° 斜面、μ=0.5，物块以 4 m/s 沿斜面向上射出：上滑 0.8 m 后返回；上滑 a = g(sinθ+μcosθ) = 10，下滑 a = g(sinθ−μcosθ) = 2',
    build(world) {
      // 真题数据：θ=37°、μ=0.5、v₀=4 m/s 沿斜面向上
      world.setFriction(0.5)
      const incline = world.addPart('incline', { x: 0, z: 0 })
      world.setAngle(incline, 37)
      const block = world.addPart('block', { x: 2.2, y: 2.2, z: 0 })
      world.placeOn(block, incline)
      // 143° 就是「沿斜面向上的方向」：cos143° = -0.8、sin143° = 0.6
      world.setLaunch(block, 4, 143)
      return { focus: block }
    }
  },

  /* ------------------------------------------------ 三、连接体 */
  {
    id: 'atwood',
    group: 'system',
    label: '阿特伍德机',
    hint: '一根绳跨过定滑轮，两端质量差就是加速度来源：a = (m₁-m₂)g/(m₁+m₂)',
    build(world) {
      // 滑轮吊架的挂点在支架横臂末端（x=0, y≈3.02），滑轮体心再低 0.76
      const stand = world.addPart('stand', { x: -1.0, y: 0, z: 0 })
      const pulley = world.addPart('pulley', { x: 0, y: 2.26, z: 0 })
      // 两端等高起步，质量差 0.5 kg → a ≈ 1.96 m/s²，能看清一升一降
      const heavy = world.addPart('weight', { x: -0.55, y: 1.2, z: 0 })
      const light = world.addPart('weight', { x: 0.55, y: 1.2, z: 0 })
      world.setMass(heavy, 1.5)
      world.setMass(light, 1.0)
      world.createPulleyRope(pulley, heavy, light)
      return { focus: heavy }
    }
  },
  {
    id: 'blockOnCart',
    group: 'system',
    label: '物块 + 小车',
    hint: '物块固连在小车上：推车时按 (m物 + m车) 算加速度，整体法的典型题',
    build(world) {
      const cart = world.addPart('cart', { x: -1.0, y: 0.42, z: 0 })
      const block = world.addPart('block', { x: -1.0, y: 1.0, z: 0 })
      world.weld(block, cart)
      return { focus: cart }
    }
  },

  /* ------------------------------------------------ 四、曲线运动与碰撞 */
  {
    id: 'arcEnergy',
    group: 'curve',
    label: '圆弧轨道下滑',
    hint: '小球从四分之一圆弧顶端滑下：只有重力做功，机械能守恒 mgh = ½mv²',
    build(world) {
      const arc = world.addPart('arc', { x: -0.8, y: 0, z: 0 })
      const ball = world.addPart('ball', { x: 0.7, y: 2.1, z: 0 })
      world.placeOn(ball, arc)
      return { focus: ball }
    }
  },
  {
    id: 'projectile',
    group: 'curve',
    label: '桌面平抛',
    hint: '小球在桌面上以 v₀ = 3 m/s 射出，离开桌边后做平抛：x = v₀·√(2h/g)',
    build(world) {
      const table = world.addPart('table', { x: 0, y: 0, z: 0 })
      const ball = world.addPart('ball', { x: -0.4, y: 1.2, z: 0 })
      world.placeOn(ball, table)
      world.setLaunch(ball, 3, 0)
      return { focus: ball }
    }
  },
  {
    id: 'conePendulum',
    group: 'curve',
    label: '圆锥摆',
    hint: '绳系小球做水平圆周运动：绳的拉力与重力的合力提供向心力，T = 2π√(Lcosθ/g)',
    build(world) {
      // 挂点在支架横臂末端 (x+1.0, 3.02)：绳长 0.78、偏角约 40°，对应线速度 2.0 m/s
      const stand = world.addPart('stand', { x: -1.2, y: 0, z: 0 })
      const ball = world.addPart('ball', { x: -0.2, y: 2.24, z: 0.65 })
      world.connect('rope', stand, ball)
      world.setLaunch(ball, 2.0, 0)
      return { focus: ball }
    }
  },
  {
    id: 'collision',
    group: 'curve',
    label: '两球碰撞',
    hint: '2 kg 小球以 3 m/s 撞向 1 kg 静止小球：碰后总动量不变，动能按恢复系数损失',
    build(world) {
      // 碰撞要「光滑水平面」：示范把 μ 调成 0，左侧滑块随时能调回去
      world.setFriction(0)
      const heavy = world.addPart('ball', { x: -1.6, y: 0.3, z: 0 })
      const light = world.addPart('ball', { x: 0.3, y: 0.3, z: 0 })
      world.setMass(heavy, 2)
      world.setMass(light, 1)
      world.setLaunch(heavy, 3, 0)
      return { focus: heavy }
    }
  }
]

export const DEMO_BY_ID = Object.fromEntries(DEMOS.map(item => [item.id, item]))

/** 面板里的分组顺序（先静力与振动，再到斜面、连接体，最后曲线与碰撞） */
export const DEMO_GROUPS = [
  { key: 'balance', label: '平衡与振动' },
  { key: 'slope', label: '斜面与传送带' },
  { key: 'system', label: '连接体' },
  { key: 'curve', label: '曲线与碰撞' }
].map(group => ({ ...group, items: DEMOS.filter(demo => demo.group === group.key) }))
