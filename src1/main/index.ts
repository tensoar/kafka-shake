import 'reflect-metadata'
import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import DataSourceManager from './db/DataSourceManager'
import KafkaClusterService from './db/service/KafkaClusterService'
import ServiceRegistry from './db/ServiceRegistry'
import { ServiceName } from '@shared/service/Constants'
import SASLConfService from './db/service/SASLService'
import AppSettingService from './db/service/AppSettingService'
import SSLConfService from './db/service/SSLConfService'
import { KafkaActionPayload } from '@shared/types'
import KafkaManager from './kafka/KafkaManager'

let kafkaManager: KafkaManager | null = null

function createWindow(): void {
    const mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 960,
        minHeight: 640,
        show: false,
        autoHideMenuBar: true,
        ...(process.platform === 'linux' ? { icon } : {}),
        webPreferences: {
            preload: join(__dirname, '../preload/index.js'),
            sandbox: false
        }
    })

    mainWindow.on('ready-to-show', () => {
        mainWindow.show()
    })

    mainWindow.webContents.setWindowOpenHandler((details) => {
        shell.openExternal(details.url)
        return { action: 'deny' }
    })

    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
        mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
        mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
    }
}

app.whenReady().then(async () => {
    electronApp.setAppUserModelId('ink.labrador.kafka-shake')

    app.on('browser-window-created', (_, window) => {
        optimizer.watchWindowShortcuts(window)
    })

    ipcMain.on('ping', () => console.log('pong'))
    ipcMain.handle('call-service', async (__, { serviceName, method, args }) => {
        const service = ServiceRegistry.getService(serviceName)
        if (typeof service[method] !== 'function') {
            throw new Error(`Method ${method} not found on service ${serviceName}`)
        }
        // eslint-disable-next-line prefer-spread
        return await service[method].apply(service, args)
    })

    if (!(await DataSourceManager.initialize())) {
        console.log('Initialize DB failed ...')
    } else {
        console.log('DB initlized ...')
    }

    ServiceRegistry.register(ServiceName.KAFKA_CLUSTER_SERVICE, KafkaClusterService.instance())
    ServiceRegistry.register(ServiceName.SASL_CONF_SERVICE, SASLConfService.instance())
    ServiceRegistry.register(ServiceName.APP_SETTING_SERVICE, AppSettingService.instance())
    ServiceRegistry.register(ServiceName.SSL_CONF_SERVICE, SSLConfService.instance())

    kafkaManager = new KafkaManager()

    ipcMain.handle('kafka-action', async (__, payload: KafkaActionPayload) => {
        console.log('kafka-action payload: ', payload)
        if (payload.action === 'fetch-message') {
            return kafkaManager!.fetchMessage(payload)
        } else if (payload.action === 'cancel-fetch') {
            return kafkaManager!.cancelFetch(payload)
        } else if (payload.action === 'publish-message') {
            return kafkaManager!.publishMessage(payload)
        } else if (payload.action === 'start-consumer') {
            return kafkaManager!.startConsumer(payload)
        } else if (payload.action === 'stop-consumer') {
            return kafkaManager!.stopConsumer(payload)
        } else if (payload.action === 'fetch-topics') {
            return kafkaManager!.fetchTopics(payload)
        } else if (payload.action === 'fetch-cluster-info') {
            return kafkaManager!.fetchClusterInfo(payload)
        } else if (payload.action === 'test-connection') {
            return kafkaManager!.testConnection(payload)
        } else if (payload.action === 'create-topic') {
            return kafkaManager!.createTopic(payload)
        } else if (payload.action === 'delete-topic') {
            return kafkaManager!.deleteTopic(payload)
        } else if (payload.action === 'create-partitions') {
            return kafkaManager!.createPartitions(payload)
        } else if (payload.action === 'clear-client') {
            return kafkaManager!.clearKafkaClient(payload.clusterId)
        }
        return
    })

    createWindow()

    app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
})

app.on('before-quit', () => {
    if (kafkaManager) {
        kafkaManager.cleanupAll().catch(() => {})
    }
})

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit()
    }
})
