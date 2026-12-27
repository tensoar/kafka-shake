import SSLConf from '@shared/entity/SSLConf'
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm'

@Entity({ name: 'ssl_conf' })
export default class SSLConfEntity implements SSLConf {
    @PrimaryGeneratedColumn({ name: 'id', type: 'integer' })
    id?: number

    @Column({ name: 'cluster_id', type: 'integer' })
    clusterId: number = 0

    @Column({ name: 'reject_unauthorized', type: 'integer', default: 1 })
    rejectUnauthorized: boolean = true

    @Column({ name: 'ca', type: 'text', default: '' })
    ca: string = ''

    @Column({ name: 'cert', type: 'text', default: '' })
    cert: string = ''

    @Column({ name: 'key', type: 'text', default: '' })
    key: string = ''

    @Column({ name: 'passphrase', type: 'text', default: '' })
    passphrase: string = ''
}
