import AbsAppSetting from '@shared/entity/AbsAppSetting'
import IBaseService from './IBaseService'

export default interface IAppSettingService extends IBaseService<AbsAppSetting, AbsAppSetting> {
    getSettings(): Promise<AbsAppSetting>
    saveSettings(data: Partial<AbsAppSetting>): Promise<AbsAppSetting>
}
