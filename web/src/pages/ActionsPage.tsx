import { useCallback, useEffect, useState } from 'react';
import { DndProvider, useDrag, useDrop } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { Link } from 'react-router-dom';
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useAuth } from '../auth/AuthContext';

type SoundCloudOutput = 'playlist' | 'tracks';
type FlowPosition = { x: number; y: number };

interface ActionNodeData extends Record<string, unknown> {
  actionType: 'read_playlist';
  service: 'soundcloud';
  operation: 'playlist';
  outputs: SoundCloudOutput[];
}

type ActionNode = Node<ActionNodeData, 'soundcloudAction'>;

interface DraggedAction {
  templateId: 'soundcloud-playlist';
}

interface WorkflowDraft {
  nodes: ActionNode[];
  edges: Edge[];
  error: string;
}

const ACTION_DRAG_TYPE = 'area/action-template';
const WORKFLOW_STORAGE_KEY = 'area.workflow.v1';
const SOUND_CLOUD_OUTPUTS: readonly SoundCloudOutput[] = ['playlist', 'tracks'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isActionNode(value: unknown): value is ActionNode {
  if (!isRecord(value) || !isRecord(value.position) || !isRecord(value.data)) return false;
  const { position, data } = value;
  return typeof value.id === 'string'
    && value.type === 'soundcloudAction'
    && typeof position.x === 'number'
    && typeof position.y === 'number'
    && data.actionType === 'read_playlist'
    && data.service === 'soundcloud'
    && data.operation === 'playlist'
    && Array.isArray(data.outputs)
    && data.outputs.length === SOUND_CLOUD_OUTPUTS.length
    && data.outputs.every((output: unknown) => (
      typeof output === 'string' && SOUND_CLOUD_OUTPUTS.some((known) => known === output)
    ));
}

function isWorkflowEdge(value: unknown): value is Edge {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.source === 'string'
    && typeof value.target === 'string';
}

function readWorkflowDraft(storageKey: string): WorkflowDraft {
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return { nodes: [], edges: [], error: '' };

    const parsed: unknown = JSON.parse(saved);
    if (!isRecord(parsed)
      || !Array.isArray(parsed.nodes)
      || !Array.isArray(parsed.edges)
      || !parsed.nodes.every(isActionNode)
      || !parsed.edges.every(isWorkflowEdge)) {
      return {
        nodes: [],
        edges: [],
        error: 'The saved workflow has an unsupported format.',
      };
    }

    const nodeIds = new Set(parsed.nodes.map((node) => node.id));
    if (parsed.edges.some((edge) => !nodeIds.has(edge.source) || !nodeIds.has(edge.target))) {
      return {
        nodes: [],
        edges: [],
        error: 'The saved workflow contains a connection to a missing block.',
      };
    }

    return { nodes: parsed.nodes, edges: parsed.edges, error: '' };
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : '';
    return {
      nodes: [],
      edges: [],
      error: `Unable to read the saved workflow.${detail}`,
    };
  }
}

function createActionNode(position: FlowPosition): ActionNode {
  return {
    id: crypto.randomUUID(),
    type: 'soundcloudAction',
    position,
    data: {
      actionType: 'read_playlist',
      service: 'soundcloud',
      operation: 'playlist',
      outputs: [...SOUND_CLOUD_OUTPUTS],
    },
  };
}

function SoundCloudActionNode({ data, selected }: NodeProps<ActionNode>) {
  return (
    <article className={`workflow-action-node${selected ? ' selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="input" />
      <header className="workflow-node-header">
        <span className="action-service-icon" aria-hidden="true">SC</span>
        <div>
          <strong>SoundCloud</strong>
          <span>Action</span>
        </div>
      </header>
      <div className="workflow-node-type">
        <span>Type</span>
        <strong>Read playlist</strong>
      </div>
      <div className="workflow-node-outputs">
        <span className="workflow-output-label">Outputs</span>
        {data.outputs.map((output) => (
          <div className="workflow-node-output" key={output}>
            <span>{output}</span>
            <Handle type="source" position={Position.Right} id={output} />
          </div>
        ))}
      </div>
    </article>
  );
}

const nodeTypes = { soundcloudAction: SoundCloudActionNode };

function ActionPaletteItem({ onAdd }: { onAdd: (position: FlowPosition) => void }) {
  const flow = useReactFlow<ActionNode, Edge>();
  const [{ isDragging }, drag] = useDrag(() => ({
    type: ACTION_DRAG_TYPE,
    item: { templateId: 'soundcloud-playlist' },
    collect: (monitor) => ({ isDragging: monitor.isDragging() }),
  }), []);
  const connectDrag = useCallback((node: HTMLElement | null) => {
    drag(node);
  }, [drag]);
  const addAtCanvasCenter = useCallback(() => {
    onAdd(flow.screenToFlowPosition({
      x: window.innerWidth * 0.62,
      y: window.innerHeight * 0.55,
    }));
  }, [flow, onAdd]);

  return (
    <article
      className={`action-palette-item${isDragging ? ' is-dragging' : ''}`}
      ref={connectDrag}
    >
      <div className="action-service-icon" aria-hidden="true">SC</div>
      <div className="action-palette-copy">
        <strong>SoundCloud</strong>
        <span>Read a playlist</span>
      </div>
      <button className="btn action-add-button" type="button" onClick={addAtCanvasCenter}>
        Add
      </button>
    </article>
  );
}

function WorkflowCanvas({
  nodes,
  edges,
  onAdd,
  onNodesChange,
  onEdgesChange,
  onConnect,
}: {
  nodes: ActionNode[];
  edges: Edge[];
  onAdd: (position: FlowPosition) => void;
  onNodesChange: OnNodesChange<ActionNode>;
  onEdgesChange: OnEdgesChange<Edge>;
  onConnect: (connection: Connection) => void;
}) {
  const flow = useReactFlow<ActionNode, Edge>();
  const [{ isOver }, drop] = useDrop<
    DraggedAction,
    void,
    { isOver: boolean }
  >(() => ({
    accept: ACTION_DRAG_TYPE,
    drop: (_item, monitor) => {
      const pointer = monitor.getClientOffset();
      if (pointer) onAdd(flow.screenToFlowPosition(pointer));
    },
    collect: (monitor) => ({ isOver: monitor.isOver() }),
  }), [flow, onAdd]);
  const connectDrop = useCallback((node: HTMLElement | null) => {
    drop(node);
  }, [drop]);

  return (
    <section
      className={`workflow-canvas${isOver ? ' is-drop-target' : ''}`}
      ref={connectDrop}
      aria-label="Workflow canvas"
    >
      {nodes.length === 0 && (
        <div className="workflow-empty-hint">
          <span className="drop-icon" aria-hidden="true">+</span>
          <strong>Start your workflow</strong>
          <span>Drop a service block here, then connect its output to another block.</span>
        </div>
      )}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        defaultEdgeOptions={{
          type: 'smoothstep',
          animated: true,
          style: { stroke: 'var(--accent)', strokeWidth: 2 },
        }}
        isValidConnection={(connection) => connection.source !== connection.target}
        deleteKeyCode={['Backspace', 'Delete']}
        fitView
        fitViewOptions={{ padding: 0.25 }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
        <Controls />
      </ReactFlow>
    </section>
  );
}

function ActionsPage({ demoMode = false }: { demoMode?: boolean }) {
  const auth = useAuth();
  const storageOwner = demoMode ? 'demo' : auth.user?.id ?? 'unknown';
  const storageKey = `${WORKFLOW_STORAGE_KEY}.${storageOwner}`;
  const [initialDraft] = useState(() => readWorkflowDraft(storageKey));
  const [nodes, setNodes, applyFlowNodeChanges] = useNodesState<ActionNode>(initialDraft.nodes);
  const [edges, setEdges, applyFlowEdgeChanges] = useEdgesState<Edge>(initialDraft.edges);
  const [draftError, setDraftError] = useState(initialDraft.error);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (draftError) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ nodes, edges }));
      setSaveError('');
    } catch (error) {
      const detail = error instanceof Error ? ` ${error.message}` : '';
      setSaveError(`Unable to save the workflow.${detail}`);
    }
  }, [draftError, edges, nodes, storageKey]);

  const addAction = useCallback((position: FlowPosition) => {
    setNodes((current) => [...current, createActionNode(position)]);
    setDraftError('');
  }, []);

  const handleNodesChange = useCallback<OnNodesChange<ActionNode>>((changes) => {
    applyFlowNodeChanges(changes);
    setDraftError('');
  }, [applyFlowNodeChanges]);

  const handleEdgesChange = useCallback<OnEdgesChange<Edge>>((changes) => {
    applyFlowEdgeChanges(changes);
    setDraftError('');
  }, [applyFlowEdgeChanges]);

  const handleConnect = useCallback((connection: Connection) => {
    setEdges((current) => addEdge({
      ...connection,
      type: 'smoothstep',
      animated: true,
      label: connection.sourceHandle ?? undefined,
      labelStyle: { fill: 'var(--text)', fontSize: 11 },
      labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.9 },
    }, current));
    setDraftError('');
  }, []);

  return (
    <main className="workflow-editor-page">
      <header className="workflow-editor-heading">
        <p className="eyebrow">AREA WORKFLOWS</p>
        <h1>Workflow editor</h1>
        <p>Build a flow by connecting service blocks on the canvas.</p>
      </header>

      <section className="workflow-instructions" aria-label="Instructions">
        <div><span>1</span><p>Drag a service block onto the canvas.</p></div>
        <div><span>2</span><p>Connect an output on the right to an input on the left.</p></div>
        <div><span>3</span><p>Select a block or connection and press Delete to remove it.</p></div>
      </section>

      {(draftError || saveError) && (
        <p className="action-storage-error" role="alert">{draftError || saveError}</p>
      )}

      <DndProvider backend={HTML5Backend}>
        <ReactFlowProvider>
          <div className="workflow-editor-layout">
            <aside className="action-palette">
              <div className="action-panel-heading">
                <h2>Services</h2>
                <span>1 available</span>
              </div>
              <ActionPaletteItem onAdd={addAction} />
              <p className="action-connect-note">
                This SoundCloud block exposes playlist data. Workflow execution is not enabled yet.
                {!demoMode && (
                  <> Connect an account from your <Link to="/profile">profile</Link> when service
                    integration is available.</>
                )}
              </p>
            </aside>

            <WorkflowCanvas
              nodes={nodes}
              edges={edges}
              onAdd={addAction}
              onNodesChange={handleNodesChange}
              onEdgesChange={handleEdgesChange}
              onConnect={handleConnect}
            />
          </div>
        </ReactFlowProvider>
      </DndProvider>

      <p className="action-draft-note">
        Drafts are saved in this browser. {demoMode ? 'Demo workflow.' : 'Execution is not enabled yet.'}
      </p>
    </main>
  );
}

export { ActionsPage };
