<template>
  <div class="portfolio-page">
    <header class="page-header">
      <span class="page-kicker">Portfolio</span>
      <h1 class="page-title">作品集</h1>
      <p class="page-lead">
        分两条赛道看：<strong>工程作品</strong>是在公司里负责过的系统，要求能扛住线上流量；
        <strong>个人创作</strong>是一个人从零做完的东西，从绘本到动画片到一张照片变一套表情包。
        每一条都写了「卡在哪 → 怎么处理」，不放形容词，放数字和取舍。
      </p>
    </header>

    <section class="stat-strip">
      <div class="stat-item" v-for="stat in stats" :key="stat.label">
        <strong>{{ stat.value }}</strong>
        <span>{{ stat.label }}</span>
      </div>
    </section>

    <nav class="filter-bar" aria-label="作品筛选">
      <button
        v-for="filter in filters"
        :key="filter.id"
        type="button"
        class="filter-chip"
        :class="{ active: activeTrack === filter.id }"
        :aria-pressed="activeTrack === filter.id"
        @click="activeTrack = filter.id"
      >
        {{ filter.label }}<span class="chip-count">{{ filter.count }}</span>
      </button>
    </nav>

    <section
      v-for="track in visibleTracks"
      :key="track.id"
      class="track-section"
      :class="'track-' + track.id"
    >
      <div class="section-head">
        <div>
          <span class="page-kicker">{{ track.kicker }}</span>
          <h2>{{ track.title }}</h2>
        </div>
        <p>{{ track.lead }}</p>
      </div>

      <div class="work-grid">
        <article class="work-card" v-for="work in track.works" :key="work.id">
          <div v-if="work.cover" class="work-media">
            <img :src="work.cover" :alt="work.coverAlt" loading="lazy" />
          </div>
          <div v-else class="work-plate" aria-hidden="true">
            <span class="plate-type">{{ work.period }}</span>
            <span class="plate-mark">{{ work.title.slice(0, 1) }}</span>
          </div>

          <div class="work-body">
            <header class="work-head">
              <span class="work-type">{{ work.type }}</span>
              <span class="work-status">{{ work.status }}</span>
            </header>

            <h3>{{ work.title }}</h3>
            <p class="work-summary">{{ work.summary }}</p>

            <ul v-if="work.metrics" class="work-metrics">
              <li v-for="metric in work.metrics" :key="metric.label">
                <strong>{{ metric.value }}</strong>
                <span>{{ metric.label }}</span>
              </li>
            </ul>

            <ul class="pill-list work-tags">
              <li v-for="tag in work.tags" :key="tag">{{ tag }}</li>
            </ul>

            <details class="work-points">
              <summary>卡在哪 → 怎么处理</summary>
              <ul>
                <li v-for="point in work.points" :key="point.stuck">
                  <span class="point-stuck">{{ point.stuck }}</span>
                  <span class="point-how">{{ point.how }}</span>
                </li>
              </ul>
            </details>

            <div class="work-links">
              <router-link v-if="work.route" :to="work.route">在线体验 →</router-link>
              <a
                v-for="link in work.links"
                :key="link.href"
                :href="link.href"
                target="_blank"
                rel="noopener"
              >{{ link.label }} →</a>
            </div>
          </div>
        </article>
      </div>
    </section>

    <section class="closing section">
      <p>
        还有几件在路上的：桌宠、软著已下的独立小游戏、UE5 的迷宫恐怖原型。
        没做完的东西不放进这里，等能跑起来再说。
      </p>
      <router-link class="btn primary" to="/notes">看技术笔记 →</router-link>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { tracks, allWorks } from '../content/works'
import { setPageMeta } from '../utils/seo'

const activeTrack = ref('all')

const filters = computed(() => [
  { id: 'all', label: '全部', count: allWorks.length },
  ...tracks.map(track => ({ id: track.id, label: track.title, count: track.works.length }))
])

const visibleTracks = computed(() =>
  activeTrack.value === 'all' ? tracks : tracks.filter(track => track.id === activeTrack.value)
)

const stats = computed(() => [
  { value: `${allWorks.length}`, label: '件作品' },
  { value: `${tracks[0].works.length}`, label: '公司项目' },
  { value: `${tracks[1].works.length}`, label: '个人创作' },
  { value: `${allWorks.filter(work => work.links?.length).length}`, label: '开源仓库' }
])

onMounted(() => {
  setPageMeta({
    title: '作品集',
    description:
      '程军高的作品集：工程侧有 AI 搜索 Agent、MCP 平台、电商搜索与广告系统；个人创作侧有交互式力学实验室、本地 AI 绘本、绘本动画、表情包流水线与国行 Switch 联网修复。',
    url: window.location.origin + '/portfolio'
  })
})
</script>

<style scoped>
.page-lead strong {
  color: var(--color-text);
  font-weight: 800;
}

/* ---------- 数字条 ---------- */

.stat-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  margin-top: 34px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-border);
  overflow: hidden;
}

.stat-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 20px 22px;
  background: var(--color-surface);
}

.stat-item strong {
  color: var(--color-text);
  font-size: 30px;
  line-height: 1.1;
  letter-spacing: -0.5px;
}

.stat-item span {
  color: var(--color-muted);
  font-size: 13px;
  font-weight: 700;
}

/* ---------- 筛选 ---------- */

.filter-bar {
  position: sticky;
  top: 68px;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 30px;
  padding: 10px 0;
  background: rgba(252, 253, 250, 0.94);
  backdrop-filter: blur(12px);
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-subtle);
  font-size: 14px;
  font-weight: 750;
  cursor: pointer;
  transition: color 0.2s, border-color 0.2s, background 0.2s;
}

.filter-chip:hover {
  border-color: var(--color-accent);
  color: var(--color-text);
}

.filter-chip.active {
  border-color: var(--color-text);
  background: var(--color-text);
  color: #fff;
}

.chip-count {
  color: var(--color-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.filter-chip.active .chip-count {
  color: rgba(255, 255, 255, 0.7);
}

/* ---------- 赛道标题 ---------- */

.track-section {
  margin-top: 46px;
}

.track-engineering .page-kicker {
  color: var(--color-accent);
}

.track-creative .page-kicker {
  color: var(--color-warm);
}

/* ---------- 卡片 ---------- */

.work-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
  align-items: stretch;
}

.work-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-surface);
  overflow: hidden;
  transition: transform 0.22s, box-shadow 0.22s, border-color 0.22s;
}

.work-card:hover {
  transform: translateY(-3px);
  border-color: #c8d5cd;
  box-shadow: var(--shadow-md);
}

.work-media {
  aspect-ratio: 16 / 9;
  background: var(--color-surface-strong);
  overflow: hidden;
}

.work-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.4s ease;
}

.work-card:hover .work-media img {
  transform: scale(1.03);
}

/* 没有封面的条目：和封面同一个 16:9 版位，只把画面换成斜纹底 + 首字水印。
   版位等高是为了让同一行卡片的标题落在同一条水平线上，否则网格会显得七高八低。 */
.work-plate {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  aspect-ratio: 16 / 9;
  padding: 16px 18px;
  background:
    repeating-linear-gradient(135deg, transparent, transparent 9px, rgba(22, 35, 31, 0.035) 10px),
    var(--color-surface-strong);
  overflow: hidden;
}

.plate-type {
  color: var(--color-muted);
  font-size: 11px;
  font-weight: 850;
  letter-spacing: 0.6px;
  font-variant-numeric: tabular-nums;
}

.plate-mark {
  position: absolute;
  right: 14px;
  bottom: -30px;
  color: rgba(22, 35, 31, 0.07);
  font-size: 104px;
  font-weight: 850;
  line-height: 1;
}

.work-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  padding: 18px 20px 20px;
}

.work-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.work-type {
  color: var(--color-muted);
  font-size: 12px;
  font-weight: 800;
}

.work-status {
  flex-shrink: 0;
  color: var(--color-warm);
  font-size: 12px;
  font-weight: 800;
}

.track-engineering .work-status {
  color: var(--color-accent);
}

.work-card h3 {
  margin-top: 8px;
  color: var(--color-text);
  font-size: 21px;
  line-height: 1.3;
}

.work-summary {
  margin-top: 10px;
  color: var(--color-subtle);
  font-size: 14px;
  line-height: 1.7;
}

/* ---------- 指标 ---------- */

.work-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  margin-top: 16px;
  padding: 14px 0;
  border-top: 1px solid var(--color-border);
  border-bottom: 1px solid var(--color-border);
  list-style: none;
}

.work-metrics li {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.work-metrics strong {
  color: var(--color-text);
  font-size: 17px;
  font-weight: 850;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.3px;
}

.work-metrics span {
  color: var(--color-muted);
  font-size: 11px;
  font-weight: 700;
}

/* ---------- 标签 ---------- */

.work-tags {
  margin-top: 14px;
  gap: 6px;
}

.work-tags li {
  min-height: 24px;
  padding: 0 9px;
  font-size: 11px;
}

/* ---------- 卡在哪 → 怎么处理 ---------- */

.work-points {
  margin-top: 16px;
  border-radius: 8px;
  background: var(--color-surface-strong);
}

.work-points summary {
  padding: 10px 14px;
  color: var(--color-text);
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
  list-style: none;
}

.work-points summary::-webkit-details-marker {
  display: none;
}

.work-points summary::before {
  content: '＋ ';
  color: var(--color-muted);
  font-weight: 800;
}

.work-points[open] summary::before {
  content: '− ';
}

.work-points summary:hover {
  color: var(--color-accent);
}

.work-points ul {
  padding: 0 14px 12px;
  list-style: none;
}

.work-points li {
  padding: 10px 0;
  border-top: 1px dashed #cfdcd5;
}

.work-points li:first-child {
  border-top: none;
  padding-top: 2px;
}

.point-stuck {
  display: block;
  color: var(--color-subtle);
  font-size: 12.5px;
  line-height: 1.6;
}

.point-stuck::before {
  content: '✕ ';
  color: var(--color-warm);
  font-weight: 800;
}

.point-how {
  display: block;
  margin-top: 3px;
  color: var(--color-text);
  font-size: 12.5px;
  font-weight: 650;
  line-height: 1.6;
}

.point-how::before {
  content: '→ ';
  color: var(--color-accent);
  font-weight: 800;
}

/* ---------- 底部链接 ---------- */

.work-links {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: auto;
  padding-top: 16px;
}

.work-links a {
  color: var(--color-accent);
  font-size: 13px;
  font-weight: 800;
}

.work-links a:hover {
  opacity: 0.75;
}

/* ---------- 收尾 ---------- */

.closing {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 26px 28px;
  border: 1px dashed var(--color-border);
  border-radius: 10px;
  background: var(--color-surface);
}

.closing p {
  max-width: 640px;
  color: var(--color-subtle);
  font-size: 14px;
}

/* ---------- 响应式 ---------- */

@media (max-width: 1200px) {
  .work-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .stat-strip {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 900px) {
  /* 头部在窄屏会折行，吸顶的筛选条会压住内容，直接回到文档流 */
  .filter-bar {
    position: static;
    padding: 6px 0;
  }
}

@media (max-width: 760px) {
  .work-grid {
    grid-template-columns: 1fr;
  }

  .closing {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
