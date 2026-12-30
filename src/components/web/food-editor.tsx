'use client'

import { scrollBehavior } from '@/lib/utils/motion'
import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Pill, Search, ScanBarcode } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import type { Food } from '@/lib/types/food'

interface FoodEditorProps {
  food?: Food | null
  onSaved: () => void
  onBack: () => void
}

// --- Search Tab ---

function SearchSection({ onFoodSelected }: {
  onFoodSelected: (food: Food) => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Food[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    if (query.length < 2) {
      setResults([])
      return
    }
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await fetch(`/api/foods/search?q=${encodeURIComponent(query)}`)
        if (res.ok) setResults(await res.json())
      } finally {
        setSearching(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search foods and brands..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="border-border bg-background pl-9 text-foreground"
          autoFocus
        />
      </div>
      {query.length < 2 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Search the USDA database to quickly add foods
        </p>
      ) : searching ? (
        <div className="flex items-center justify-center py-8">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : results.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No foods found</p>
      ) : (
        <div className="space-y-2">
          {results.map((food) => (
            <button
              key={food.id}
              onClick={() => onFoodSelected(food)}
              className="w-full rounded-md border border-border p-3 text-left transition-colors hover:bg-background"
            >
              <p className="text-sm font-medium text-foreground">
                {food.name} ({food.serving_size})
              </p>
              {food.brand && <p className="text-xs text-muted-foreground">{food.brand}</p>}
              <div className="mt-1 flex gap-3 text-xs">
                <span className="text-calories">{food.calories} cal</span>
                <span className="text-protein">{food.protein}g P</span>
                <span className="text-carbs">{food.carbs}g C</span>
                <span className="text-fat">{food.fat}g F</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// --- Barcode Tab ---

interface DSLDCandidate {
  id: string
  score: number
  fullName: string
  brandName: string
}

function BarcodeSection({ onFoodSelected }: {
  onFoodSelected: (food: Food) => void
}) {
  const [barcode, setBarcode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [candidates, setCandidates] = useState<DSLDCandidate[] | null>(null)
  const [candidateMeta, setCandidateMeta] = useState<{ barcode: string; off_name: string | null; off_brand: string | null } | null>(null)
  const [selectingId, setSelectingId] = useState<string | null>(null)

  async function lookupBarcode() {
    if (!barcode.trim()) return
    setLoading(true)
    setError('')
    setCandidates(null)
    setCandidateMeta(null)

    try {
      const res = await fetch(`/api/foods/barcode?code=${encodeURIComponent(barcode.trim())}`)
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'Product not found')
        return
      }

      if (data.needs_dsld_selection) {
        setCandidates(data.dsld_candidates)
        setCandidateMeta({ barcode: data.barcode, off_name: data.off_name, off_brand: data.off_brand })
      } else {
        onFoodSelected(data as Food)
      }
    } catch {
      setError('Request failed')
    } finally {
      setLoading(false)
    }
  }

  async function selectCandidate(dsldId: string) {
    if (!candidateMeta) return
    setSelectingId(dsldId)

    try {
      const res = await fetch(
        `/api/foods/barcode?code=${encodeURIComponent(candidateMeta.barcode)}&dsld_id=${encodeURIComponent(dsldId)}`,
      )
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'Failed to load supplement data')
        return
      }

      onFoodSelected(data as Food)
    } catch {
      setError('Request failed')
    } finally {
      setSelectingId(null)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Enter barcode (e.g. 016500579786)"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && lookupBarcode()}
            className="border-border bg-background pl-9 text-foreground placeholder:text-muted-foreground"
            autoFocus
          />
        </div>
        <Button
          onClick={lookupBarcode}
          disabled={!barcode.trim() || loading}
          className="bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {loading ? (
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
          ) : (
            'Look Up'
          )}
        </Button>
      </div>

      {!candidates && !error && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Look up a product by its barcode number
        </p>
      )}

      {error && (
        <div className="py-8 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <p className="mt-1 text-xs text-muted-foreground">Try a different barcode or enter the food manually</p>
        </div>
      )}

      {candidates && candidateMeta && (
        <div className="space-y-2">
          <p className="text-sm text-foreground">
            Multiple supplement matches for <span className="font-medium">{candidateMeta.off_name}</span>
          </p>
          <p className="text-xs text-muted-foreground">Select the correct product, or cancel to enter manually</p>

          <div className="space-y-1.5">
            {candidates.map((c) => (
              <button
                key={c.id}
                onClick={() => selectCandidate(c.id)}
                disabled={selectingId !== null}
                className="w-full rounded-md border border-border p-3 text-left transition-colors hover:bg-background disabled:opacity-50"
              >
                <p className="text-sm font-medium text-foreground">{c.fullName}</p>
                <p className="text-xs text-muted-foreground">{c.brandName}</p>
                {selectingId === c.id && (
                  <div className="mt-1 flex items-center gap-1.5">
                    <div className="h-3 w-3 animate-spin rounded-full border border-primary border-t-transparent" />
                    <span className="text-xs text-muted-foreground">Loading...</span>
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// --- Manual Form ---

function ManualForm({ food, prefill, onSaved }: {
  food?: Food | null
  prefill?: Food | null
  onSaved: () => void
}) {
  const isEdit = !!food
  const src = food || prefill

  const [category, setCategory] = useState<'food' | 'supplement'>(src?.category || 'food')
  const [name, setName] = useState(src?.name || '')
  const [brand, setBrand] = useState(src?.brand || '')
  const [servingSize, setServingSize] = useState(src?.serving_size || '')
  const [barcode, setBarcode] = useState(src?.barcode || '')
  const [calories, setCalories] = useState(src?.calories ?? '')
  const [protein, setProtein] = useState(src?.protein ?? '')
  const [carbs, setCarbs] = useState(src?.carbs ?? '')
  const [fat, setFat] = useState(src?.fat ?? '')

  const [fiber, setFiber] = useState<number | string>(src?.fiber ?? '')
  const [sugar, setSugar] = useState<number | string>(src?.sugar ?? '')
  const [sodium, setSodium] = useState<number | string>(src?.sodium ?? '')
  const [saturatedFat, setSaturatedFat] = useState<number | string>(src?.saturated_fat ?? '')
  const [transFat, setTransFat] = useState<number | string>(src?.trans_fat ?? '')
  const [cholesterol, setCholesterol] = useState<number | string>(src?.cholesterol ?? '')
  const [potassium, setPotassium] = useState<number | string>(src?.potassium ?? '')
  const [vitaminD, setVitaminD] = useState<number | string>(src?.vitamin_d ?? '')
  const [calcium, setCalcium] = useState<number | string>(src?.calcium ?? '')
  const [iron, setIron] = useState<number | string>(src?.iron ?? '')

  // Expanded nutrient state
  const [vitaminA, setVitaminA] = useState<number | string>(src?.vitamin_a ?? '')
  const [vitaminC, setVitaminC] = useState<number | string>(src?.vitamin_c ?? '')
  const [vitaminE, setVitaminE] = useState<number | string>(src?.vitamin_e ?? '')
  const [vitaminK, setVitaminK] = useState<number | string>(src?.vitamin_k ?? '')
  const [thiamin, setThiamin] = useState<number | string>(src?.thiamin ?? '')
  const [riboflavin, setRiboflavin] = useState<number | string>(src?.riboflavin ?? '')
  const [niacin, setNiacin] = useState<number | string>(src?.niacin ?? '')
  const [vitaminB6, setVitaminB6] = useState<number | string>(src?.vitamin_b6 ?? '')
  const [folate, setFolate] = useState<number | string>(src?.folate ?? '')
  const [vitaminB12, setVitaminB12] = useState<number | string>(src?.vitamin_b12 ?? '')
  const [choline, setCholine] = useState<number | string>(src?.choline ?? '')
  const [magnesium, setMagnesium] = useState<number | string>(src?.magnesium ?? '')
  const [phosphorus, setPhosphorus] = useState<number | string>(src?.phosphorus ?? '')
  const [zinc, setZinc] = useState<number | string>(src?.zinc ?? '')
  const [copper, setCopper] = useState<number | string>(src?.copper ?? '')
  const [selenium, setSelenium] = useState<number | string>(src?.selenium ?? '')
  const [manganese, setManganese] = useState<number | string>(src?.manganese ?? '')
  const [monoFat, setMonoFat] = useState<number | string>(src?.monounsaturated_fat ?? '')
  const [polyFat, setPolyFat] = useState<number | string>(src?.polyunsaturated_fat ?? '')
  const [caffeine, setCaffeine] = useState<number | string>(src?.caffeine ?? '')

  const [moreOpen, setMoreOpen] = useState(false)
  const [extendedOpen, setExtendedOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const extendedRef = useRef<HTMLDivElement>(null)

  // Auto-open collapsibles when editing a food/supplement with existing data
  useState(() => {
    if (!src) return
    const cat = src.category || 'food'
    if (cat === 'supplement') {
      // Auto-open "More Vitamins" if any secondary vitamin/mineral has data
      const hasMoreVitMins = src.vitamin_a != null || src.vitamin_e != null || src.vitamin_k != null ||
        src.thiamin != null || src.riboflavin != null || src.niacin != null ||
        src.vitamin_b6 != null || src.choline != null || src.potassium != null ||
        src.selenium != null || src.copper != null || src.phosphorus != null ||
        src.manganese != null || src.sodium != null
      if (hasMoreVitMins) setMoreOpen(true)
      // Auto-open "Macros & Other" if any macro/other has data
      const hasMacros = src.calories != null || src.protein != null || src.carbs != null || src.fat != null ||
        src.fiber != null || src.sugar != null || src.cholesterol != null ||
        src.saturated_fat != null || src.trans_fat != null || src.caffeine != null ||
        src.monounsaturated_fat != null || src.polyunsaturated_fat != null
      if (hasMacros) setExtendedOpen(true)
    } else {
      // Auto-open "Basic Nutrition" if any basic nutrient has data
      const hasBasic = src.fiber != null || src.sugar != null || src.sodium != null ||
        src.saturated_fat != null || src.trans_fat != null || src.cholesterol != null ||
        src.potassium != null || src.vitamin_d != null || src.calcium != null || src.iron != null
      if (hasBasic) setMoreOpen(true)
      // Auto-open "Extended" if any extended nutrient has data
      const hasExtended = src.vitamin_a != null || src.vitamin_c != null || src.vitamin_e != null ||
        src.vitamin_k != null || src.thiamin != null || src.riboflavin != null ||
        src.niacin != null || src.vitamin_b6 != null || src.folate != null ||
        src.vitamin_b12 != null || src.choline != null ||
        src.magnesium != null || src.phosphorus != null || src.zinc != null ||
        src.copper != null || src.selenium != null || src.manganese != null ||
        src.monounsaturated_fat != null || src.polyunsaturated_fat != null ||
        src.caffeine != null
      if (hasExtended) setExtendedOpen(true)
    }
  })

  function numOrUndefined(v: number | string): number | undefined {
    if (v === '' || v === undefined || v === null) return undefined
    const n = Number(v)
    return isNaN(n) ? undefined : n
  }

  async function handleSave() {
    if (!name.trim() || !servingSize.trim()) {
      toast.error('Name and serving size are required')
      return
    }

    setSaving(true)
    try {
      const body = {
        name: name.trim(),
        brand: brand.trim() || undefined,
        serving_size: servingSize.trim(),
        barcode: barcode.trim() || undefined,
        calories: Number(calories) || 0,
        protein: Number(protein) || 0,
        carbs: Number(carbs) || 0,
        fat: Number(fat) || 0,
        category,
        fiber: numOrUndefined(fiber),
        sugar: numOrUndefined(sugar),
        sodium: numOrUndefined(sodium),
        saturated_fat: numOrUndefined(saturatedFat),
        trans_fat: numOrUndefined(transFat),
        cholesterol: numOrUndefined(cholesterol),
        potassium: numOrUndefined(potassium),
        vitamin_d: numOrUndefined(vitaminD),
        calcium: numOrUndefined(calcium),
        iron: numOrUndefined(iron),
        vitamin_a: numOrUndefined(vitaminA),
        vitamin_c: numOrUndefined(vitaminC),
        vitamin_e: numOrUndefined(vitaminE),
        vitamin_k: numOrUndefined(vitaminK),
        thiamin: numOrUndefined(thiamin),
        riboflavin: numOrUndefined(riboflavin),
        niacin: numOrUndefined(niacin),
        vitamin_b6: numOrUndefined(vitaminB6),
        folate: numOrUndefined(folate),
        vitamin_b12: numOrUndefined(vitaminB12),
        choline: numOrUndefined(choline),
        magnesium: numOrUndefined(magnesium),
        phosphorus: numOrUndefined(phosphorus),
        zinc: numOrUndefined(zinc),
        copper: numOrUndefined(copper),
        selenium: numOrUndefined(selenium),
        manganese: numOrUndefined(manganese),
        monounsaturated_fat: numOrUndefined(monoFat),
        polyunsaturated_fat: numOrUndefined(polyFat),
        caffeine: numOrUndefined(caffeine),
      }

      const res = isEdit
        ? await fetch(`/api/foods/${food.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        : await fetch('/api/foods', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

      if (res.ok) {
        toast.success(isEdit ? 'Food updated' : 'Food created')
        onSaved()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to save')
      }
    } finally {
      setSaving(false)
    }
  }

  const inputClass = 'border-border bg-background text-foreground'
  const isSupplement = category === 'supplement'

  return (
    <div className="space-y-4">
      {/* Category toggle */}
      <div className="flex gap-1 rounded-lg bg-card p-1">
        <button
          type="button"
          onClick={() => setCategory('food')}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            category === 'food'
              ? 'bg-secondary text-foreground'
              : 'text-muted-foreground hover:text-muted-foreground'
          }`}
        >
          Food
        </button>
        <button
          type="button"
          onClick={() => {
            setCategory('supplement')
            if (!servingSize) setServingSize('1 capsule')
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            category === 'supplement'
              ? 'bg-secondary text-foreground'
              : 'text-muted-foreground hover:text-muted-foreground'
          }`}
        >
          <Pill size={14} className="mr-1 inline" />
          Supplement
        </button>
      </div>

      <div className="space-y-1.5">
        <Label className="text-muted-foreground">Name</Label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={isSupplement ? 'e.g. Daily Multivitamin' : 'e.g. Chicken Breast'}
          className={inputClass}
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-muted-foreground">Brand (optional)</Label>
        <Input
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          placeholder={isSupplement ? 'e.g. Nature Made' : 'e.g. Tyson'}
          className={inputClass}
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-muted-foreground">Serving Size</Label>
        <Input
          value={servingSize}
          onChange={(e) => setServingSize(e.target.value)}
          placeholder={isSupplement ? 'e.g. 1 capsule' : 'e.g. 100g'}
          className={inputClass}
        />
      </div>

      {/* Category-specific primary fields and collapsible sections */}
      {isSupplement ? (
        <>
          {/* Supplement: primary vitamins & minerals */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Vitamin D (mcg)</Label>
              <Input type="number" step="0.1" value={vitaminD} onChange={(e) => setVitaminD(e.target.value)} placeholder="0" className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Vitamin C (mg)</Label>
              <Input type="number" step="0.1" value={vitaminC} onChange={(e) => setVitaminC(e.target.value)} placeholder="0" className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Vitamin B12 (mcg)</Label>
              <Input type="number" step="0.01" value={vitaminB12} onChange={(e) => setVitaminB12(e.target.value)} placeholder="0" className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Calcium (mg)</Label>
              <Input type="number" step="1" value={calcium} onChange={(e) => setCalcium(e.target.value)} placeholder="0" className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Iron (mg)</Label>
              <Input type="number" step="0.1" value={iron} onChange={(e) => setIron(e.target.value)} placeholder="0" className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Magnesium (mg)</Label>
              <Input type="number" step="1" value={magnesium} onChange={(e) => setMagnesium(e.target.value)} placeholder="0" className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Zinc (mg)</Label>
              <Input type="number" step="0.1" value={zinc} onChange={(e) => setZinc(e.target.value)} placeholder="0" className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Folate (mcg)</Label>
              <Input type="number" step="1" value={folate} onChange={(e) => setFolate(e.target.value)} placeholder="0" className={inputClass} />
            </div>
          </div>

          {/* More Vitamins & Minerals */}
          <Collapsible open={moreOpen} onOpenChange={(open) => {
            setMoreOpen(open)
            if (open) {
              setTimeout(() => moreRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              More Vitamins & Minerals
            </CollapsibleTrigger>
            <CollapsibleContent ref={moreRef} className="space-y-4 pt-2">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin A (mcg)</Label>
                  <Input type="number" step="0.1" value={vitaminA} onChange={(e) => setVitaminA(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin E (mg)</Label>
                  <Input type="number" step="0.1" value={vitaminE} onChange={(e) => setVitaminE(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin K (mcg)</Label>
                  <Input type="number" step="0.1" value={vitaminK} onChange={(e) => setVitaminK(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Thiamin (mg)</Label>
                  <Input type="number" step="0.01" value={thiamin} onChange={(e) => setThiamin(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Riboflavin (mg)</Label>
                  <Input type="number" step="0.01" value={riboflavin} onChange={(e) => setRiboflavin(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Niacin (mg)</Label>
                  <Input type="number" step="0.1" value={niacin} onChange={(e) => setNiacin(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">B6 (mg)</Label>
                  <Input type="number" step="0.01" value={vitaminB6} onChange={(e) => setVitaminB6(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Choline (mg)</Label>
                  <Input type="number" step="1" value={choline} onChange={(e) => setCholine(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Potassium (mg)</Label>
                  <Input type="number" step="1" value={potassium} onChange={(e) => setPotassium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Selenium (mcg)</Label>
                  <Input type="number" step="0.1" value={selenium} onChange={(e) => setSelenium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Copper (mg)</Label>
                  <Input type="number" step="0.01" value={copper} onChange={(e) => setCopper(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Phosphorus (mg)</Label>
                  <Input type="number" step="1" value={phosphorus} onChange={(e) => setPhosphorus(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Manganese (mg)</Label>
                  <Input type="number" step="0.01" value={manganese} onChange={(e) => setManganese(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Sodium (mg)</Label>
                  <Input type="number" step="1" value={sodium} onChange={(e) => setSodium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div />
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Macros & Other */}
          <Collapsible open={extendedOpen} onOpenChange={(open) => {
            setExtendedOpen(open)
            if (open) {
              setTimeout(() => extendedRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${extendedOpen ? 'rotate-180' : ''}`} />
              Macros & Other
            </CollapsibleTrigger>
            <CollapsibleContent ref={extendedRef} className="space-y-3 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Calories</Label>
                  <Input type="number" value={calories} onChange={(e) => setCalories(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Protein (g)</Label>
                  <Input type="number" step="0.1" value={protein} onChange={(e) => setProtein(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Carbs (g)</Label>
                  <Input type="number" step="0.1" value={carbs} onChange={(e) => setCarbs(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Fat (g)</Label>
                  <Input type="number" step="0.1" value={fat} onChange={(e) => setFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Fiber (g)</Label>
                  <Input type="number" step="0.1" value={fiber} onChange={(e) => setFiber(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Sugar (g)</Label>
                  <Input type="number" step="0.1" value={sugar} onChange={(e) => setSugar(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Cholesterol (mg)</Label>
                  <Input type="number" step="1" value={cholesterol} onChange={(e) => setCholesterol(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Sat. Fat (g)</Label>
                  <Input type="number" step="0.1" value={saturatedFat} onChange={(e) => setSaturatedFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Trans Fat (g)</Label>
                  <Input type="number" step="0.1" value={transFat} onChange={(e) => setTransFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Caffeine (mg)</Label>
                  <Input type="number" step="1" value={caffeine} onChange={(e) => setCaffeine(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Mono. Fat (g)</Label>
                  <Input type="number" step="0.1" value={monoFat} onChange={(e) => setMonoFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Poly. Fat (g)</Label>
                  <Input type="number" step="0.1" value={polyFat} onChange={(e) => setPolyFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div />
              </div>
            </CollapsibleContent>
          </Collapsible>
        </>
      ) : (
        <>
          {/* Food: primary macros */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-muted-foreground">Calories</Label>
              <Input
                type="number"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                placeholder="0"
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground">Protein (g)</Label>
              <Input
                type="number"
                step="0.1"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                placeholder="0"
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground">Carbs (g)</Label>
              <Input
                type="number"
                step="0.1"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                placeholder="0"
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-muted-foreground">Fat (g)</Label>
              <Input
                type="number"
                step="0.1"
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                placeholder="0"
                className={inputClass}
              />
            </div>
          </div>

          {/* Basic Nutrition */}
          <Collapsible open={moreOpen} onOpenChange={(open) => {
            setMoreOpen(open)
            if (open) {
              setTimeout(() => moreRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              Basic Nutrition
            </CollapsibleTrigger>
            <CollapsibleContent ref={moreRef} className="space-y-3 pt-2">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Fiber (g)</Label>
                  <Input type="number" step="0.1" value={fiber} onChange={(e) => setFiber(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Sugar (g)</Label>
                  <Input type="number" step="0.1" value={sugar} onChange={(e) => setSugar(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Sodium (mg)</Label>
                  <Input type="number" step="1" value={sodium} onChange={(e) => setSodium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Sat. Fat (g)</Label>
                  <Input type="number" step="0.1" value={saturatedFat} onChange={(e) => setSaturatedFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Trans Fat (g)</Label>
                  <Input type="number" step="0.1" value={transFat} onChange={(e) => setTransFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Cholesterol (mg)</Label>
                  <Input type="number" step="1" value={cholesterol} onChange={(e) => setCholesterol(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Potassium (mg)</Label>
                  <Input type="number" step="1" value={potassium} onChange={(e) => setPotassium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin D (mcg)</Label>
                  <Input type="number" step="0.1" value={vitaminD} onChange={(e) => setVitaminD(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Calcium (mg)</Label>
                  <Input type="number" step="1" value={calcium} onChange={(e) => setCalcium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Iron (mg)</Label>
                  <Input type="number" step="0.1" value={iron} onChange={(e) => setIron(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div />
                <div />
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Extended Nutrition */}
          <Collapsible open={extendedOpen} onOpenChange={(open) => {
            setExtendedOpen(open)
            if (open) {
              setTimeout(() => extendedRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${extendedOpen ? 'rotate-180' : ''}`} />
              Extended Nutrition
            </CollapsibleTrigger>
            <CollapsibleContent ref={extendedRef} className="space-y-4 pt-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Vitamins</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin A (mcg)</Label>
                  <Input type="number" step="0.1" value={vitaminA} onChange={(e) => setVitaminA(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin C (mg)</Label>
                  <Input type="number" step="0.1" value={vitaminC} onChange={(e) => setVitaminC(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin E (mg)</Label>
                  <Input type="number" step="0.1" value={vitaminE} onChange={(e) => setVitaminE(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Vitamin K (mcg)</Label>
                  <Input type="number" step="0.1" value={vitaminK} onChange={(e) => setVitaminK(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Thiamin (mg)</Label>
                  <Input type="number" step="0.01" value={thiamin} onChange={(e) => setThiamin(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Riboflavin (mg)</Label>
                  <Input type="number" step="0.01" value={riboflavin} onChange={(e) => setRiboflavin(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Niacin (mg)</Label>
                  <Input type="number" step="0.1" value={niacin} onChange={(e) => setNiacin(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">B6 (mg)</Label>
                  <Input type="number" step="0.01" value={vitaminB6} onChange={(e) => setVitaminB6(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Folate (mcg)</Label>
                  <Input type="number" step="1" value={folate} onChange={(e) => setFolate(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">B12 (mcg)</Label>
                  <Input type="number" step="0.01" value={vitaminB12} onChange={(e) => setVitaminB12(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Choline (mg)</Label>
                  <Input type="number" step="1" value={choline} onChange={(e) => setCholine(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div />
              </div>

              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Minerals</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Magnesium (mg)</Label>
                  <Input type="number" step="1" value={magnesium} onChange={(e) => setMagnesium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Zinc (mg)</Label>
                  <Input type="number" step="0.1" value={zinc} onChange={(e) => setZinc(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Selenium (mcg)</Label>
                  <Input type="number" step="0.1" value={selenium} onChange={(e) => setSelenium(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Copper (mg)</Label>
                  <Input type="number" step="0.01" value={copper} onChange={(e) => setCopper(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Phosphorus (mg)</Label>
                  <Input type="number" step="1" value={phosphorus} onChange={(e) => setPhosphorus(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Manganese (mg)</Label>
                  <Input type="number" step="0.01" value={manganese} onChange={(e) => setManganese(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>

              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Other</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Caffeine (mg)</Label>
                  <Input type="number" step="1" value={caffeine} onChange={(e) => setCaffeine(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Mono. Fat (g)</Label>
                  <Input type="number" step="0.1" value={monoFat} onChange={(e) => setMonoFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground text-xs">Poly. Fat (g)</Label>
                  <Input type="number" step="0.1" value={polyFat} onChange={(e) => setPolyFat(e.target.value)} placeholder="0" className={inputClass} />
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </>
      )}

      {barcode && (
        <div className="space-y-1.5">
          <Label className="text-muted-foreground">Barcode</Label>
          <Input
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            className={inputClass}
          />
        </div>
      )}

      <Button
        onClick={handleSave}
        disabled={saving}
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
      >
        {saving ? 'Saving...' : isEdit ? 'Update Food' : 'Create Food'}
      </Button>
    </div>
  )
}

// --- Main FoodEditor ---

export function FoodEditor({ food, onSaved }: FoodEditorProps) {
  const isEdit = !!food
  const [activeTab, setActiveTab] = useState('search')
  const [prefillFood, setPrefillFood] = useState<Food | null>(null)

  function handleFoodSelected(selected: Food) {
    setPrefillFood(selected)
    setActiveTab('manual')
  }

  if (isEdit) {
    return (
      <div className="max-w-lg">
        <ManualForm food={food} onSaved={onSaved} />
      </div>
    )
  }

  return (
    <div className="max-w-lg">
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-3 bg-card">
          <TabsTrigger value="search" className="data-[state=active]:bg-secondary data-[state=active]:text-foreground">
            Search
          </TabsTrigger>
          <TabsTrigger value="barcode" className="data-[state=active]:bg-secondary data-[state=active]:text-foreground">
            Barcode
          </TabsTrigger>
          <TabsTrigger value="manual" className="data-[state=active]:bg-secondary data-[state=active]:text-foreground">
            Manual
          </TabsTrigger>
        </TabsList>
        <TabsContent value="search" className="mt-4">
          <SearchSection onFoodSelected={handleFoodSelected} />
        </TabsContent>
        <TabsContent value="barcode" className="mt-4">
          <BarcodeSection onFoodSelected={handleFoodSelected} />
        </TabsContent>
        <TabsContent value="manual" className="mt-4">
          <ManualForm key={prefillFood?.id || 'new'} prefill={prefillFood} onSaved={onSaved} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
