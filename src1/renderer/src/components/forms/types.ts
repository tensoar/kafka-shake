import { FormInstance } from 'antd'

export interface ClusterFormValues {
    clusterName: string
    brokers: string | string[]
    useSSL: boolean
    clientId: string
    saslMechanism: 'none' | 'plain' | 'scram-sha-256' | 'scram-sha-512' | 'oauthbearer'
    saslUsername?: string
    saslPassword?: string
    saslToken?: string
    sslRejectUnauthorized?: boolean
    sslCa?: string
    sslCert?: string
    sslKey?: string
    sslPassphrase?: string
}

export interface ClusterFormProps {
    form: FormInstance<ClusterFormValues>
    onfinish: (value: ClusterFormValues) => void
    type: 'add' | 'update'
    loading?: boolean
    /** Passed when editing an existing cluster so test connection can reuse saved password if blank */
    clusterId?: number
}
