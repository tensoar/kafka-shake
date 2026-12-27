import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm'
import AbsAppSetting, { PublishDockDirection } from '@shared/entity/AbsAppSetting'

@Entity({ name: 'app_setting' })
export default class AppSetting implements AbsAppSetting {
    @PrimaryGeneratedColumn({ type: 'integer' })
    id?: number

    @Column({ type: 'integer', name: 'max_query_count', default: 50000 })
    maxQueryCount: number = 50000

    @Column({ type: 'integer', name: 'query_timeout_seconds', default: 50 })
    queryTimeoutSeconds: number = 50

    @Column({ type: 'integer', name: 'max_live_messages', default: 10000 })
    maxLiveMessages: number = 10000

    @Column({ type: 'text', name: 'primary_color', default: '' })
    primaryColor: string = ''

    @Column({ type: 'text', name: 'publish_dock', default: 'right' })
    publishDock: PublishDockDirection = 'right'
}
