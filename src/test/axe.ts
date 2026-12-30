import axe from 'axe-core'

// jsdom has no layout, so colour contrast is covered by token-contrast.test.ts.
export async function violations() {
  const result = await axe.run(document.body, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  })
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)
}
