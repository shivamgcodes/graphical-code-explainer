import { ReactFlowProvider } from '@xyflow/react'
import { TopBar } from './components/TopBar'
import { BottomBar } from './components/BottomBar'
import { GraphCanvas } from './components/GraphCanvas'
import { SidePanel } from './components/SidePanel'
import { OverviewSidebar } from './components/OverviewSidebar'
import { AssistantDock } from './components/assist/AssistantDock'

export default function App() {
  return (
    <ReactFlowProvider>
      <div className="flex h-screen w-screen flex-col bg-canvas">
        <TopBar />
        <div className="flex min-h-0 flex-1">
          <OverviewSidebar />
          <div className="relative min-w-0 flex-1">
            <GraphCanvas />
          </div>
          <AssistantDock />
          <SidePanel />
        </div>
        <BottomBar />
      </div>
    </ReactFlowProvider>
  )
}
