import { inject, provide, ref } from 'vue'
import { wecomQuery } from '@/request/setting.js'

const wecomSettingsKey = Symbol('wecomSettings')

export function provideWecomSettings() {
  const config = ref(null)
  let pending

  function load() {
    if (config.value) return Promise.resolve(config.value)
    pending ??= wecomQuery().then(settings => {
      config.value = settings
      return settings
    }).finally(() => {
      pending = undefined
    })
    return pending
  }

  provide(wecomSettingsKey, { config, load })
}

export function useWecomSettings() {
  return inject(wecomSettingsKey)
}
