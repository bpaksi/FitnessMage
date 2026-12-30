'use client'

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react'
import { apiClient, isAuthLossError, type ApiClientError } from '@/lib/mobile/api-client'
import {
  createCalendarSelectionState,
  reconcileCalendarDateOnResume,
  selectCalendarDate,
  type CalendarDate,
} from '@/lib/utils/calendar-date'
import type { UserSettings } from '@/lib/types/settings'

interface MobileContextValue {
  today: CalendarDate
  selectedDate: CalendarDate
  setSelectedDate: (date: CalendarDate) => void
  userSettings: UserSettings | null
  settingsError: ApiClientError | null
  refreshSettings: () => Promise<void>
}

const MobileContext = createContext<MobileContextValue | null>(null)

export function MobileProvider({ children }: { children: ReactNode }) {
  const [calendarState, setCalendarState] = useState(() => createCalendarSelectionState())
  const [userSettings, setUserSettings] = useState<UserSettings | null>(null)
  const [settingsError, setSettingsError] = useState<ApiClientError | null>(null)

  const setSelectedDate = useCallback((date: CalendarDate) => {
    setCalendarState((prev) => selectCalendarDate(prev, date))
  }, [])

  const syncCalendarDate = useCallback(() => {
    setCalendarState((prev) => reconcileCalendarDateOnResume(prev))
  }, [])

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        syncCalendarDate()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', syncCalendarDate)
    window.addEventListener('pageshow', syncCalendarDate)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', syncCalendarDate)
      window.removeEventListener('pageshow', syncCalendarDate)
    }
  }, [syncCalendarDate])

  const refreshSettings = useCallback(async () => {
    try {
      const data = await apiClient<UserSettings>('/api/settings')
      setUserSettings(data)
      setSettingsError(null)
    } catch (err) {
      // Preserve existing userSettings on transient/server/network errors;
      // confirmed auth loss is handled once by apiClient.
      if (!isAuthLossError(err)) {
        setSettingsError(err as ApiClientError)
      }
    }
  }, [])

  useEffect(() => {
    async function loadSettings() {
      try {
        const data = await apiClient<UserSettings>('/api/settings')
        setUserSettings(data)
        setSettingsError(null)
      } catch (err) {
        if (!isAuthLossError(err)) {
          setSettingsError(err as ApiClientError)
        }
      }
    }
    loadSettings()
  }, [])

  return (
    <MobileContext.Provider
      value={{
        today: calendarState.today,
        selectedDate: calendarState.selectedDate,
        setSelectedDate,
        userSettings,
        settingsError,
        refreshSettings,
      }}
    >
      {children}
    </MobileContext.Provider>
  )
}

export function useMobileContext() {
  const ctx = useContext(MobileContext)
  if (!ctx) throw new Error('useMobileContext must be used within MobileProvider')
  return ctx
}
