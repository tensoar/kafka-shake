# kafka-shake

轻量级`Kafka`桌面客户端, 可在[release](https://github.com/tensoar/kafka-shake/releases)中下载编译好的客户端.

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

## 其他说明

在麒麟`V10`信创环境下，受GPU驱动影响，直接运行可能会报错，可下载`Unpacked`版本，禁用`GPU`加速并使用`X11`环境启动：

```bash
# 解压相应版本
mkdir kafka-shake && tar zxvf kafka-shake-linux-arm64-unpacked.tar.gz -C kafka-shake --strip-components=1
# 进入解压后目录
cd kafka-shake
# 禁用`GPU`加速并使用`X11`环境启动
./kafka-shake --no-sandbox --disable-gpu --disable-gpu-sandbox --disable-gpu-compositing --ozone-platform=x11
```

## 截图

![clusterinfo](./img/clusterinfo.png)

![topics](./img/topics.png)

![listening](./img/listen.png)

![line](./img/line.png)
