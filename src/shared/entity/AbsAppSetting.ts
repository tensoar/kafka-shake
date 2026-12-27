import Identifiable from './Identifiable'

export type PublishDockDirection = 'right' | 'bottom'

export default interface AbsAppSetting extends Identifiable {
    maxQueryCount: number
    queryTimeoutSeconds: number
    maxLiveMessages: number
    /** Empty string means default adaptive emerald theme */
    primaryColor: string
    publishDock: PublishDockDirection
}
