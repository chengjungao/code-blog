/**
 * 参数滑块定义
 * 范围按「场地尺寸 + 模型有效性」确定：
 *   - height 上限 4.5 m，保证机械能场景斜面不会伸出场地
 *   - speed 上限 12 m/s，保证抛体射程留在可观察范围内
 *   - angle 从 0 起，0° 时 sinθ=0，物块不会下滑（正好演示临界）
 */

export const CONTROLS = {
  mass: { key: 'mass', label: '研究对象质量', min: 0.5, max: 10, step: 0.5, unit: ' kg' },
  friction: { key: 'friction', label: '动摩擦因数', min: 0, max: 0.8, step: 0.01, unit: '' },
  force: { key: 'force', label: '水平外力', min: 0, max: 40, step: 1, unit: ' N' },
  angle: { key: 'angle', label: '斜面倾角', min: 0, max: 55, step: 1, unit: '°' },
  height: { key: 'height', label: '初始高度', min: 1, max: 4.5, step: 0.5, unit: ' m' },
  speed: { key: 'speed', label: '初速度', min: 1, max: 12, step: 0.5, unit: ' m/s' },
  launchAngle: { key: 'launchAngle', label: '抛射角度', min: 0, max: 80, step: 1, unit: '°' },
  springK: { key: 'springK', label: '劲度系数 k', min: 5, max: 80, step: 1, unit: ' N/m' },
  amplitude: { key: 'amplitude', label: '初始振幅', min: 0.3, max: 2.2, step: 0.1, unit: ' m' },
  length: { key: 'length', label: '摆长 L', min: 0.8, max: 3.4, step: 0.1, unit: ' m' },
  theta: { key: 'theta', label: '初始摆角', min: 5, max: 30, step: 1, unit: '°' },
  m1: { key: 'm1', label: '左侧质量 m₁', min: 0.5, max: 8, step: 0.5, unit: ' kg' },
  m2: { key: 'm2', label: '右侧质量 m₂', min: 0.5, max: 8, step: 0.5, unit: ' kg' },
  radius: { key: 'radius', label: '圆周半径 r', min: 1, max: 3.4, step: 0.1, unit: ' m' },
  omega: { key: 'omega', label: '角速度 ω', min: 0.5, max: 4, step: 0.1, unit: ' rad/s' },
  beltSpeed: { key: 'beltSpeed', label: '皮带速度', min: 0.5, max: 8, step: 0.5, unit: ' m/s' },
  direction: { key: 'direction', label: '施力方向', min: 0, max: 359, step: 1, unit: '°' },
  f1: { key: 'f1', label: '分力 F₁', min: 0, max: 20, step: 0.5, unit: ' N' },
  f2: { key: 'f2', label: '分力 F₂', min: 0, max: 20, step: 0.5, unit: ' N' },
  between: { key: 'between', label: '两力夹角 θ', min: 0, max: 180, step: 1, unit: '°' },
  accel: { key: 'accel', label: '电梯加速度', min: 0, max: 9, step: 0.2, unit: ' m/s²' },
  vTop: { key: 'vTop', label: '最高点速度 v', min: 1, max: 12, step: 0.5, unit: ' m/s' },
  f1: { key: 'f1', label: '分力 F₁', min: 0, max: 20, step: 0.5, unit: ' N' },
  f2: { key: 'f2', label: '分力 F₂', min: 0, max: 20, step: 0.5, unit: ' N' },
  between: { key: 'between', label: '两力夹角 θ', min: 0, max: 180, step: 1, unit: '°' },
  accel: { key: 'accel', label: '电梯加速度', min: 0, max: 9, step: 0.2, unit: ' m/s²' },
  vTop: { key: 'vTop', label: '最高点速度 v', min: 1, max: 12, step: 0.5, unit: ' m/s' }
}

/** 需要两位小数的参数（其余按输入原样显示，避免 2 显示成 2.00） */
const DECIMAL_KEYS = new Set(['friction', 'amplitude', 'length', 'radius', 'omega'])

export function formatParamValue(control, value) {
  if (control.key === 'friction') return Number(value).toFixed(2)
  if (DECIMAL_KEYS.has(control.key)) return Number(value).toFixed(1)
  return value
}
