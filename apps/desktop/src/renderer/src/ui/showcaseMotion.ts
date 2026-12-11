const presetsByTopic = [
  ['data visualization', 'scene.chart.line'],
  ['dashboard', 'scene.stats.kpiTrio'],
  ['comparison', 'scene.compare.two'],
  ['timeline', 'scene.timeline.story'],
  ['typography', 'type.slam.cinema'],
  ['logo reveal', 'layout.title.center'],
  ['product launch', 'scene.open.titleLead'],
  ['recipe', 'layout.list.left'],
  ['tutorial', 'scene.list.takeaways'],
  ['story', 'layout.chapter.left'],
  ['film', 'texture.halation.normal']
]
export function suggestedShowcaseMotion(category: string, tags: string[]) {
  const preset = presetsByTopic.find(([topic]) => tags.includes(topic))
  if (preset) return preset[1]
  if (category === 'explainer') return 'layout.list.left'
  if (category === '3d') return 'texture.halation.normal'
  if (category === 'interactive') return 'layout.compare.center'
  return 'layout.chapter.left'
}
