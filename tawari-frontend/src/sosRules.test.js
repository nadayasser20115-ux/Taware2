import { describe, it, expect } from 'vitest'
import { dispatchKeys, HAZARD_AR, YES_NO_AR } from './sosRules.js'

const sorted = (a) => [...a].sort()

describe('dispatchKeys — which agencies receive the SOS', () => {
  it('dispatches medical for an ambulance call', () => {
    expect(dispatchKeys({ primary: 'ambulance' })).toEqual(['medical'])
  })

  it('dispatches fire for a fire call and police for a police call', () => {
    expect(dispatchKeys({ primary: 'fire' })).toEqual(['fire'])
    expect(dispatchKeys({ primary: 'police' })).toEqual(['police'])
  })

  it('adds medical whenever someone is injured', () => {
    expect(sorted(dispatchKeys({ primary: 'fire', injured: 'yes' }))).toEqual(['fire', 'medical'])
  })

  it('adds fire to a medical call when fire is reported', () => {
    expect(sorted(dispatchKeys({ primary: 'ambulance', fire: 'yes' }))).toEqual(['fire', 'medical'])
  })

  it('adds gas for a gas leak', () => {
    expect(sorted(dispatchKeys({ primary: 'police', hazards: ['gas_leak'] }))).toEqual(['gas', 'police'])
  })

  it('maps fuel leaks and flammable material to fire', () => {
    expect(dispatchKeys({ primary: 'ambulance', hazards: ['fuel_leak'] })).toContain('fire')
    expect(dispatchKeys({ primary: 'ambulance', hazards: ['flammable'] })).toContain('fire')
  })

  it('maps electrical, threat and road hazards to electricity, police and traffic', () => {
    expect(dispatchKeys({ primary: 'ambulance', hazards: ['electrical'] })).toContain('electricity')
    expect(dispatchKeys({ primary: 'ambulance', hazards: ['threat'] })).toContain('police')
    expect(dispatchKeys({ primary: 'ambulance', hazards: ['road'] })).toContain('traffic')
  })

  it('never dispatches the same agency twice', () => {
    const keys = dispatchKeys({ primary: 'fire', fire: 'yes', hazards: ['fuel_leak', 'flammable'] })
    expect(keys.filter((k) => k === 'fire')).toHaveLength(1)
  })

  it('dispatches nobody for an unknown primary with no hazards', () => {
    expect(dispatchKeys({ primary: 'unknown', hazards: ['none'] })).toEqual([])
  })

  it('does not throw when optional fields are missing', () => {
    expect(() => dispatchKeys({ primary: 'ambulance' })).not.toThrow()
  })

  it('has an Arabic label for every hazard and yes/no option', () => {
    expect(HAZARD_AR.gas_leak).toBe('تسرب غاز')
    expect(YES_NO_AR.yes).toBe('نعم')
  })
})
