import BaseService from './BaseService'
import AppSetting from '@main/entity/AppSetting'
import AbsAppSetting from '@shared/entity/AbsAppSetting'
import IAppSettingService from '@shared/service/IAppSettingService'

const DEFAULT_APP_SETTING: Omit<AbsAppSetting, 'id'> = {
    maxQueryCount: 50000,
    queryTimeoutSeconds: 50,
    maxLiveMessages: 10000,
    primaryColor: '',
    publishDock: 'right'
}

export default class AppSettingService
    extends BaseService<AbsAppSetting, AppSetting>
    implements IAppSettingService
{
    private static _instance: AppSettingService | null = null

    constructor() {
        super(AppSetting)
    }

    static instance(): AppSettingService {
        if (AppSettingService._instance == null) {
            AppSettingService._instance = new AppSettingService()
        }
        return AppSettingService._instance as AppSettingService
    }

    private normalize(input: Partial<AbsAppSetting>, fallback: Omit<AbsAppSetting, 'id'>): Omit<AbsAppSetting, 'id'> {
        return {
            maxQueryCount:
                typeof input.maxQueryCount === 'number' && input.maxQueryCount >= 1
                    ? Math.round(input.maxQueryCount)
                    : fallback.maxQueryCount,
            queryTimeoutSeconds:
                typeof input.queryTimeoutSeconds === 'number' && input.queryTimeoutSeconds >= 5
                    ? Math.round(input.queryTimeoutSeconds)
                    : fallback.queryTimeoutSeconds,
            maxLiveMessages:
                typeof input.maxLiveMessages === 'number' && input.maxLiveMessages >= 10
                    ? Math.round(input.maxLiveMessages)
                    : fallback.maxLiveMessages,
            primaryColor:
                typeof input.primaryColor === 'string' ? input.primaryColor : fallback.primaryColor,
            publishDock:
                input.publishDock === 'bottom' || input.publishDock === 'right'
                    ? input.publishDock
                    : fallback.publishDock
        }
    }

    async getSettings(): Promise<AbsAppSetting> {
        const list = await this.findAll()
        if (list.length > 0) {
            return list[0]
        }
        return await this.saveOne({ ...DEFAULT_APP_SETTING })
    }

    async saveSettings(data: Partial<AbsAppSetting>): Promise<AbsAppSetting> {
        const existing = await this.getSettings()
        const normalized = this.normalize(data, existing)
        if (existing.id != null) {
            const updated = await this.update(existing.id, normalized)
            if (updated) return updated
        }
        return await this.saveOne({ ...normalized })
    }
}
