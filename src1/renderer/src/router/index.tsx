import TopicMain from '@renderer/components/topic/TopicMain'
import Main from '../components/Main'
import { createHashRouter } from 'react-router'
import ClusterMain from '@renderer/components/cluster/ClusterMain'
import ClusterInfoMain from '@renderer/components/cluster/ClusterInfoMain'
import Welcome from '@renderer/components/Welcome'

const router = createHashRouter([
    {
        path: '/',
        element: <Main />,
        children: [
            {
                path: 'cluster/topic/:clusterId/:topicName',
                element: <TopicMain />
            },
            {
                path: 'cluster/info/:clusterId',
                element: <ClusterInfoMain />
            },
            {
                path: 'cluster/config/:clusterId',
                element: <ClusterMain />
            },
            {
                index: true,
                element: <Welcome />
            }
        ]
    }
])

export default router
