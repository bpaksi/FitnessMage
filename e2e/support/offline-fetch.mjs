/**
 * Preloaded into the app server (`node --import`). USDA, Open Food Facts and
 * NIH DSLD are called server-side, so browser-level routing cannot stub them.
 * Any other non-loopback request fails, which keeps the suite offline-safe.
 */
const realFetch = globalThis.fetch

/** Must match SCAN_BARCODE in fixtures.ts. */
const SCAN_BARCODE = '0000000000017'

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const nutrient = (nutrientId, value) => ({ nutrientId, value })

/** Echoes the query as the food name, so each test names its own food. */
function usdaSearch(url) {
  const query = url.searchParams.get('query') ?? ''
  if (!query.toLowerCase().startsWith('e2e ')) return json({ foods: [], totalHits: 0 })
  return json({
    totalHits: 1,
    foods: [
      {
        fdcId: 1,
        description: query,
        dataType: 'Branded',
        servingSize: 40,
        servingSizeUnit: 'g',
        householdServingFullText: '40 g',
        foodNutrients: [nutrient(1008, 150), nutrient(1003, 5), nutrient(1005, 27), nutrient(1004, 3)],
      },
    ],
  })
}

function openFoodFacts(url) {
  if (!url.pathname.endsWith(`/${SCAN_BARCODE}.json`)) return json({ status: 0 })
  return json({
    status: 1,
    product: {
      product_name: 'E2e Scanned Bar',
      serving_size: '1 bar',
      serving_quantity: 50,
      nutriments: {
        'energy-kcal_serving': 200,
        proteins_serving: 10,
        carbohydrates_serving: 20,
        fat_serving: 8,
      },
    },
  })
}

const STUBS = {
  'api.nal.usda.gov': usdaSearch,
  'world.openfoodfacts.org': openFoodFacts,
  'api.ods.od.nih.gov': (url) =>
    url.pathname.includes('/label/') ? json({}, 404) : json({ hits: [] }),
}

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return realFetch(input, init)

  const stub = STUBS[url.hostname]
  if (stub) return stub(url)

  throw new Error(`e2e: blocked external request to ${url.hostname}`)
}
