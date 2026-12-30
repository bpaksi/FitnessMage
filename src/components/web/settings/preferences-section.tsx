'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { MealTimeBoundaries, WeekStartDay, Units } from '@/lib/types/settings'

interface PreferencesSectionProps {
  weekStart: WeekStartDay
  units: Units
  mealTimes: MealTimeBoundaries
  onWeekStartChange: (val: WeekStartDay) => void
  onUnitsChange: (val: Units) => void
  onMealTimesChange: (mealTimes: MealTimeBoundaries) => void
  onSaveMealTimes: () => void
}

const DAYS: WeekStartDay[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]

export function PreferencesSection({
  weekStart,
  units,
  mealTimes,
  onWeekStartChange,
  onUnitsChange,
  onMealTimesChange,
  onSaveMealTimes,
}: PreferencesSectionProps) {
  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-base text-foreground">Preferences</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Week Start & Units */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-muted-foreground">Week Starts On</Label>
            <Select
              value={weekStart}
              onValueChange={(val) => onWeekStartChange(val as WeekStartDay)}
            >
              <SelectTrigger aria-label="Week starts on" className="bg-background text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-border bg-card">
                {DAYS.map((day) => (
                  <SelectItem key={day} value={day} className="capitalize text-foreground">
                    {day.charAt(0).toUpperCase() + day.slice(1)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-muted-foreground">Units</Label>
            <Select value={units} onValueChange={(val) => onUnitsChange(val as Units)}>
              <SelectTrigger aria-label="Units" className="bg-background text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-border bg-card">
                <SelectItem value="metric" className="text-foreground">
                  Metric
                </SelectItem>
                <SelectItem value="imperial" className="text-foreground">
                  Imperial
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Separator className="bg-secondary" />

        {/* Meal Time Boundaries */}
        <div className="space-y-4">
          <p className="text-sm font-medium text-foreground">Meal Time Boundaries</p>
          {(['breakfast', 'lunch', 'dinner'] as const).map((meal) => (
            <div key={meal} className="space-y-2">
              <Label className="capitalize text-muted-foreground">{meal}</Label>
              <div className="flex items-center gap-3">
                <Input
                  type="time"
                  value={mealTimes[meal].start}
                  aria-label={`${meal} start`}
                  onChange={(e) =>
                    onMealTimesChange({
                      ...mealTimes,
                      [meal]: { ...mealTimes[meal], start: e.target.value },
                    })
                  }
                  className="bg-background text-foreground"
                />
                <span className="text-muted-foreground">to</span>
                <Input
                  type="time"
                  value={mealTimes[meal].end}
                  aria-label={`${meal} end`}
                  onChange={(e) =>
                    onMealTimesChange({
                      ...mealTimes,
                      [meal]: { ...mealTimes[meal], end: e.target.value },
                    })
                  }
                  className="bg-background text-foreground"
                />
              </div>
            </div>
          ))}
          <Button
            onClick={onSaveMealTimes}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Save Meal Times
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
