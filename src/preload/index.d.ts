import { ElectronAPI } from '@electron-toolkit/preload'
import {
    IKafkaMessageDiaptchType,
    KafkaActionPayload,
    KafkaActionResult
} from '@shared/types'

declare global {
    interface Window {
        electron: ElectronAPI
        api: {
            callService: (serviceName: string, method: string, ...args: unknown[]) => unknown
            callKafkaAction: (payload: KafkaActionPayload) => Promise<KafkaActionResult>
            onLiveMessage: (callback: (data: IKafkaMessageDiaptchType) => void) => () => void
        }
    }
}
