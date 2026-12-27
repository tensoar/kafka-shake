import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import { IKafkaMessageDiaptchType, KafkaActionPayload } from '@shared/types'

// Custom APIs for renderer
const api = {
    callService: (serviceName: string, method: string, ...args: unknown[]) => {
        return ipcRenderer.invoke('call-service', { serviceName, method, args })
    },
    callKafkaAction: (payload: KafkaActionPayload) => {
        return ipcRenderer.invoke('kafka-action', payload)
    },
    onLiveMessage: (callback: (data: IKafkaMessageDiaptchType) => void) => {
        const listener = (_event: IpcRendererEvent, data: IKafkaMessageDiaptchType) => {
            callback(data)
        }
        ipcRenderer.on('kafka-live-message', listener)
        return () => {
            ipcRenderer.removeListener('kafka-live-message', listener)
        }
    }
}

if (process.contextIsolated) {
    try {
        contextBridge.exposeInMainWorld('electron', electronAPI)
        contextBridge.exposeInMainWorld('api', api)
    } catch (error) {
        console.error(error)
    }
} else {
    // @ts-ignore (define in dts)
    window.electron = electronAPI
    // @ts-ignore (define in dts)
    window.api = api
}
