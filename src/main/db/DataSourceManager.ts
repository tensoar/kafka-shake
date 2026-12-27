import 'reflect-metadata'
import path from 'path'
import os from 'os'
import { DataSource, EntityTarget, ObjectLiteral } from 'typeorm'
import KafkaCluster from '@main/entity/KafkaCluster'
import SASALConf from '@main/entity/SASALConf'
import AppSetting from '@main/entity/AppSetting'
import SSLConfEntity from '@main/entity/SSLConf'

const cwdDir = path.join(
    process.env.HOME || process.env.USERPROFILE || os.homedir(),
    '.kafka-shake'
)

export default class DataSourceManager {
    private static readonly ds = new DataSource({
        type: 'better-sqlite3',
        database: path.join(cwdDir, 'ks.db'),
        entities: [KafkaCluster, SASALConf, AppSetting, SSLConfEntity],
        synchronize: false,
        logging: true
    })

    static async initialize(): Promise<boolean> {
        try {
            await this.ds.initialize()
            await this.ds.query(`
                CREATE TABLE IF NOT EXISTS kafka_cluster (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cluster_name TEXT NOT NULL DEFAULT '',
                    brokers TEXT NOT NULL DEFAULT '',
                    client_id TEXT NOT NULL DEFAULT '',
                    sasl TEXT NOT NULL DEFAULT 'none',
                    use_ssl INTEGER NOT NULL DEFAULT 0
                );
            `)
            await this.ds.query(`
                CREATE TABLE IF NOT EXISTS sasl_conf (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cluster_id INTEGER NOT NULL DEFAULT 0,
                    username TEXT NOT NULL DEFAULT '',
                    password TEXT NOT NULL DEFAULT '',
                    token TEXT NOT NULL DEFAULT '',
                    FOREIGN KEY (cluster_id) REFERENCES kafka_cluster(id) ON DELETE CASCADE ON UPDATE CASCADE
                );
            `)
            await this.ds.query(`
                CREATE TABLE IF NOT EXISTS app_setting (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    max_query_count INTEGER NOT NULL DEFAULT 50000,
                    query_timeout_seconds INTEGER NOT NULL DEFAULT 50,
                    max_live_messages INTEGER NOT NULL DEFAULT 10000,
                    primary_color TEXT NOT NULL DEFAULT '',
                    publish_dock TEXT NOT NULL DEFAULT 'right'
                );
            `)
            await this.ds.query(`
                CREATE TABLE IF NOT EXISTS ssl_conf (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cluster_id INTEGER NOT NULL DEFAULT 0,
                    reject_unauthorized INTEGER NOT NULL DEFAULT 1,
                    ca TEXT NOT NULL DEFAULT '',
                    cert TEXT NOT NULL DEFAULT '',
                    key TEXT NOT NULL DEFAULT '',
                    passphrase TEXT NOT NULL DEFAULT '',
                    FOREIGN KEY (cluster_id) REFERENCES kafka_cluster(id) ON DELETE CASCADE ON UPDATE CASCADE
                );
            `)
            return true
        } catch (e) {
            console.log(e)
            return false
        }
    }

    static getRep<T extends ObjectLiteral>(target: EntityTarget<T>) {
        return this.ds.getRepository(target)
    }
}

