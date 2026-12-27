export default class SSLConf {
    id?: number
    clusterId: number = 0
    rejectUnauthorized: boolean = true
    ca: string = ''
    cert: string = ''
    key: string = ''
    passphrase: string = ''

    static createDefault(): SSLConf {
        return {
            clusterId: 0,
            rejectUnauthorized: true,
            ca: '',
            cert: '',
            key: '',
            passphrase: ''
        }
    }
}
