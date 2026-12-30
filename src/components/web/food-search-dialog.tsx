'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useWebFoodSearch } from '@/hooks/use-web-food-search'
import { PARTIAL_RESULTS_MESSAGE } from '@/lib/foods/provider-status'
import type { Food } from '@/lib/types/food'

interface FoodSearchDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (food: Food) => void
}

export function FoodSearchDialog({ open, onOpenChange, onSelect }: FoodSearchDialogProps) {
  const [query, setQuery] = useState('')
  const { results, searching, searchError, partial, searched } = useWebFoodSearch(query)

  // Start empty the next time the dialog opens
  function handleOpenChange(next: boolean) {
    if (!next) setQuery('')
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="border-border bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground">Search Foods</DialogTitle>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name or brand..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="bg-background pl-9 text-foreground"
            autoFocus
          />
        </div>

        <div className="max-h-64 space-y-2 overflow-y-auto">
          {searching && (
            <p className="py-4 text-center text-sm text-muted-foreground">Searching...</p>
          )}
          {!searching && searchError && (
            <p role="alert" className="py-4 text-center text-sm text-warning">{searchError}</p>
          )}
          {searched && !searchError && results.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">No foods found</p>
          )}
          {partial && (
          <p role="status" className="text-center text-xs text-warning">{PARTIAL_RESULTS_MESSAGE}</p>
        )}
        {results.map((food) => (
            <button
              key={food.id}
              onClick={() => {
                onSelect(food)
                handleOpenChange(false)
              }}
              className="w-full rounded-md border border-border p-3 text-left transition-colors hover:bg-background"
            >
              <p className="text-sm font-medium text-foreground">
                {food.name} ({food.serving_size})
              </p>
              {food.brand && (
                <p className="text-xs text-muted-foreground">{food.brand}</p>
              )}
              <div className="mt-1 flex gap-3 text-xs text-muted-foreground">
                <span>{food.calories} cal</span>
                <span>{food.protein}g P</span>
                <span>{food.carbs}g C</span>
                <span>{food.fat}g F</span>
              </div>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
