/**
 * 自由搭建的示范组合
 *
 * 空场地对谁都不友好——先给几个「一按就能跑」的成品，用户照着拆装，比看文字说明快。
 * 每个 demo 只用公开接口（addPart / connect / createPulleyRope），和手动搭建走同一条路。
 */

export const DEMOS = [
  {
    id: 'pendulum',
    label: '单摆',
    hint: '绳连支架与小球：只受重力与绳的拉力，摆长决定周期',
    build(world) {
      const stand = world.addPart('stand', { x: -1.4, y: 0, z: 0 })
      const ball = world.addPart('ball', { x: -2.5, y: 1.4, z: 0 })
      world.connect('rope', stand, ball)
      return { focus: ball }
    }
  },
  {
    id: 'atwood',
    label: '阿特伍德机',
    hint: '一根绳跨过定滑轮，两端质量差就是加速度的来源',
    build(world) {
      // 滑轮吊架的挂点在支架横臂末端（x=0, y≈3.02），滑轮体心再低 0.76
      const stand = world.addPart('stand', { x: -1.0, y: 0, z: 0 })
      const pulley = world.addPart('pulley', { x: 0, y: 2.26, z: 0 })
      // 两端等高起步，质量差 0.5 kg → a ≈ 1.96 m/s²，能看清楚一升一降的过程
      const heavy = world.addPart('weight', { x: -0.55, y: 1.2, z: 0 })
      const light = world.addPart('weight', { x: 0.55, y: 1.2, z: 0 })
      world.setMass(heavy, 1.5)
      world.setMass(light, 1.0)
      world.createPulleyRope(pulley, heavy, light)
      return { focus: heavy }
    }
  },
  {
    id: 'springOsc',
    label: '弹簧振子',
    hint: '弹簧上端固定，下端挂物块；松手后在平衡位置上下振',
    build(world) {
      const stand = world.addPart('stand', { x: 0, y: 0, z: 0 })
      const block = world.addPart('block', { x: 1.0, y: 1.4, z: 0 })
      const result = world.connect('spring', stand, block)
      if (result.link) result.link.stiffness = 55
      return { focus: block }
    }
  },
  {
    id: 'hanging',
    label: '双绳悬挂',
    hint: '两根绳吊同一物块：绳的拉力随角度重新分配，可讲共点力平衡',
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
    id: 'inclinePull',
    label: '斜面 + 小车',
    hint: '斜面上放小车：28° 已超过摩擦角（arctan 0.4 ≈ 22°），小车会加速下滑',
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
    label: '小球滚斜面',
    hint: '把小球放到斜面上：球心自动贴住斜面，重力沿斜面的分量让它滚下去',
    build(world) {
      const incline = world.addPart('incline', { x: -1.2, z: 0 })
      world.setAngle(incline, 30)
      const ball = world.addPart('ball', { x: 0.6, y: 1.2, z: 0 })
      world.placeOn(ball, incline)
      return { focus: ball }
    }
  },
  {
    id: 'blockOnCart',
    label: '物块 + 小车',
    hint: '物块固连在小车上：推车时按 m物+m车 算加速度，整体法的典型题',
    build(world) {
      const cart = world.addPart('cart', { x: -1.0, y: 0.42, z: 0 })
      const block = world.addPart('block', { x: -1.0, y: 1.0, z: 0 })
      world.weld(block, cart)
      return { focus: cart }
    }
  }
]

export const DEMO_BY_ID = Object.fromEntries(DEMOS.map(item => [item.id, item]))
