import BaseService from './BaseService'
import SSLConfEntity from '@main/entity/SSLConf'
import SSLConf from '@shared/entity/SSLConf'
import ISSLConfService from '@shared/service/ISSLConfService'

export default class SSLConfService
    extends BaseService<SSLConf, SSLConfEntity>
    implements ISSLConfService
{
    private static _instance: SSLConfService | null = null

    constructor() {
        super(SSLConfEntity)
    }

    static instance(): SSLConfService {
        if (SSLConfService._instance == null) {
            SSLConfService._instance = new SSLConfService()
        }
        return SSLConfService._instance as SSLConfService
    }
}
