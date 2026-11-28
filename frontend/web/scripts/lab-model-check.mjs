/**
 * 场景模型的数值自检
 *
 * 每个场景都对「手算值」校验一遍，避免出现「公式写一套、动画演一套」。
 * 运行：node scripts/lab-model-check.mjs
 */

import { MODELS, G } from '../src/lab/physics/models.js'
import { SCENES, DEFAULT_PARAMS } from '../src/lab/scenes/index.js'

const rows = []
const check = (name, ok, detail) => rows.push({ name, ok, detail })
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol

const p = { ...DEFAULT_PARAMS }

/* ---------------------------------------------------------- 力的合成 */

{
  const F = MODELS.forces.compute({ ...p, f1: 8, f2: 6, between: 60 })
  const expect = Math.sqrt(8 * 8 + 6 * 6 + 2 * 8 * 6 * Math.cos(Math.PI / 3))
  // 读数对 10 以上保留一位小数，所以按 0.05 的显示精度比对
  check('力的合成：8N 与 6N 夹角 60°', Math.abs(Number(F.cards[0].value) - expect) < 0.05, `手算 ${expect.toFixed(2)} N，模型 ${F.cards[0].value} N`)

  const same = MODELS.forces.compute({ ...p, f1: 8, f2: 6, between: 0 })
  check('力的合成：同向取最大值 14 N', Math.abs(Number(same.cards[0].value) - 14) < 0.05, `模型 ${same.cards[0].value} N`)

  const opp = MODELS.forces.compute({ ...p, f1: 8, f2: 6, between: 180 })
  check('力的合成：反向取最小值 2 N', opp.cards[0].value === '2.00', `模型 ${opp.cards[0].value} N`)
}

/* ------------------------------------------------------------ 摩擦力 */

{
  const fMax = 0.2 * 2 * G
  const st = MODELS.friction.state({ ...p, mass: 2, friction: 0.2, force: 12 }, 10)
  check('摩擦力：12N 拉力 > 最大静摩擦 3.92N', st.slides && near(st.f, fMax, 1e-6), `f = ${st.f.toFixed(2)} N`)
  check('摩擦力：滑动后 a = (F − μmg)/m', near(st.a, (12 - fMax) / 2, 1e-6), `a = ${st.a.toFixed(2)} m/s²`)

  // 拉力小于最大静摩擦：物块不动，静摩擦等于拉力
  const still = MODELS.friction.state({ ...p, mass: 2, friction: 0.2, force: 3 }, 10)
  check('摩擦力：3N 拉力时保持静止', !still.slides && near(still.F, 3, 0.2) && still.s === 0, `f = ${still.f.toFixed(2)} N，位移 ${still.s}`)
}

/* -------------------------------------------------------- 超重与失重 */

{
  const p2 = { ...p, mass: 2, accel: 3 }
  const acc = MODELS.elevator.state(p2, 0.5)
  check('超重：a=3 向上，N = m(g+a) = 25.6 N', near(acc.N, 2 * (G + 3), 1e-6), `N = ${acc.N.toFixed(2)} N`)

  const uni = MODELS.elevator.state(p2, 1.5)
  check('匀速：N = mg = 19.6 N', near(uni.N, 2 * G, 1e-6), `N = ${uni.N.toFixed(2)} N`)

  const dec = MODELS.elevator.state(p2, 2.8)
  check('失重：a=3 向下，N = m(g−a) = 13.6 N', near(dec.N, 2 * (G - 3), 1e-6), `N = ${dec.N.toFixed(2)} N`)

  const free = MODELS.elevator.state({ ...p, mass: 2, accel: 9.8 }, 2.8)
  check('完全失重：a=g 时 N = 0', free.N < 0.01, `N = ${free.N.toFixed(3)} N`)
}

/* -------------------------------------------------------- 竖直圆周 */

{
  const vc = Math.sqrt(G * 2)
  const pass = MODELS.loop.compute({ ...p, radius: 2, vTop: 6 })
  check('竖直圆周：临界速度 √(gr) = 4.43 m/s', pass.cards[0].value === vc.toFixed(2), `模型 ${pass.cards[0].value} m/s`)
  check('竖直圆周：v=6 > 临界，能通过最高点', pass.conclusion.includes('能通过'), pass.conclusion)

  const fail = MODELS.loop.compute({ ...p, radius: 2, vTop: 3 })
  check('竖直圆周：v=3 < 临界，最高点脱离', fail.conclusion.includes('不能通过'), fail.conclusion)

  // 最高点速度按能量守恒增加：最低点 v² = v_top² + 4gr
  const bottom = MODELS.loop.state({ ...p, radius: 2, vTop: 6 }, Math.PI / (6 / 2))
  check('竖直圆周：最低点速度符合能量守恒', near(bottom.v, Math.sqrt(36 + 4 * G * 2), 0.05), `v底 = ${bottom.v.toFixed(2)} m/s`)
}

/* ------------------------------------------------ 所有场景的模型都能跑通 */

{
  let broken = []
  for (const scene of SCENES) {
    if (!scene.model) continue
    try {
      const params = { ...DEFAULT_PARAMS }
      const out = scene.model.compute(params)
      const st = scene.model.state(params, 0.5)
      const readouts = scene.model.readouts(params, st)
      if (!out?.conclusion || !Array.isArray(readouts) || !readouts.length) broken.push(scene.id)
    } catch (error) {
      broken.push(`${scene.id}(${error.message})`)
    }
  }
  check(`${SCENES.length} 个场景的模型全部可计算`, broken.length === 0, broken.length ? broken.join(', ') : 'ok')
}

const failed = rows.filter(r => !r.ok)
for (const row of rows) console.log(`${row.ok ? '  ok  ' : ' FAIL '} ${row.name} —— ${row.detail}`)
console.log(`\n${rows.length - failed.length}/${rows.length} 通过`)
if (failed.length) process.exit(1)
