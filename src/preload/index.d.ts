import type { NNWApi } from './index'

declare global {
  interface Window {
    nnw: NNWApi
  }
}

export {}
