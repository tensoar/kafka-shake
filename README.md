# kafka-shake

轻量级`Kafka`桌面客户端, 可在[release](https://github.com/tensoar/kafka-shake/releases)中下载编译好的客户端.

> `v1.0.3`开始`Github Actions`自动编译生成，除`win64`外均未测试。

## Project Setup

### 安装依赖

```bash
$ yarn
```

### 开发运行

```bash
$ yarn dev
```

### 编译客户端

```bash
# For windows
$ yarn build:win

# For macOS
$ yarn build:mac

# For Linux
$ yarn build:linux
```

## 主要功能说明

* **集群配置与管理**
  * 新增、编辑、删除 Kafka 集群，支持`plain` / `scram-sha-256` / `scram-sha-512` / `oauthbearer`认证，支持`SSL/TLS`。
* **集群元数据与主题管理**
  * 查看 Broker 节点、Controller、集群配置项、Topic/分区 Offset、ISR 与副本健康状态及 Consumer Group 信息。
  * 支持在主题元数据中**创建主题**、**扩容分区**和**删除主题**。
* **消息查询与实时监听**
  * 按条数（最新/最旧）、时间戳或内容（关键词/正则）查询。
  * **实时监听**最新消息。
  * 本地筛选栏支持实时过滤。
* **数据导出与曲线可视化**
  * 将查询/筛选结果导出为 **CSV**或 **XLSX**。
  * 响应式曲线图，支持添加多个纵坐标系列并通过自定义 `function transform(value, msg)` 函数提取数值，进行曲线展示。
* **消息发布与定时发送**
  * 支持**String/JSON**消息格式；JSON模式下支持**轮询发布**（按顺序循环发送 JSON 数组中的元素）。
  * 支持**按秒定时**或 **Cron 表达式**（5位/6位）自动发布。

## 截图

![clusterinfo](./img/clusterinfo.png)

![topics](./img/topics.png)

![listening](./img/listen.png)

![line](./img/line.png)
