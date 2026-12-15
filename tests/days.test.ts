import { describe, expect, it } from 'vitest'
import { addDays, dayOf, diffDays, isDay, maxDay } from '../src/lib/days'

describe('jours', () => {
  it('ajoute des jours en passant les mois et années', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2027-04-12', -112)).toBe('2026-12-21')
    // Passage à l'heure d'été (28 mars 2027) sans décalage.
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29')
  })

  it('compte les jours entre deux dates', () => {
    expect(diffDays('2026-12-14', '2027-04-12')).toBe(119)
    expect(diffDays('2026-12-15', '2026-12-14')).toBe(-1)
  })

  it('valide le format et les dates impossibles', () => {
    expect(isDay('2026-12-15')).toBe(true)
    expect(isDay('2027-02-30')).toBe(false)
    expect(isDay('15/12/2026')).toBe(false)
  })

  it('jour local d’un instant', () => {
    expect(dayOf(new Date(2026, 11, 15, 23, 59))).toBe('2026-12-15')
  })

  it('le plus tardif de deux jours', () => {
    expect(maxDay('2026-12-15', '2027-01-01')).toBe('2027-01-01')
  })
})
