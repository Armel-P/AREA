import { useCallback, useEffect, useState } from 'react';
import { DndProvider, useDrag, useDrop } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ApiError, apiRequest, errorMessage } from '../api';
import { useAuth } from '../auth/AuthContext';

type ActionTemplate = 'discord-trigger' | 'discord-reaction';
type FlowPosition = { x: number; y: number };

interface TriggerData extends Record<string, unknown> {
  kind: 'act';
  channelId: string;
}

interface ReactionData extends Record<string, unknown> {
  kind: 'react';
}

type TriggerNode = Node<TriggerData, 'discordTrigger'>;
type ReactionNode = Node<ReactionData, 'discordReaction'>;
type WorkflowNode = TriggerNode | ReactionNode;

interface WorkflowDraft {
  nodes: WorkflowNode[];
  edges: Edge[];
}

interface SavedSetupSummary {
  id: string;
  name: string;
}

interface SavedSetup extends SavedSetupSummary {
  config: unknown;
}

interface ServerNode {
  id: string;
  kind: 'act' | 'react';
  service: 'discord';
  function: 'receive_messages' | 'send_message';
  config: Record<string, unknown>;
  position: FlowPosition;
}

interface ServerLink {
  from: { node: string };
  to: { node: string };
}

const ACTION_DRAG_TYPE = 'area/action-template';
const DEMO_STORAGE_KEY = 'area.workflow.discord.demo.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function createNode(template: ActionTemplate, position: FlowPosition): WorkflowNode {
  if (template === 'discord-trigger') {
    return {
      id: crypto.randomUUID(),
      type: 'discordTrigger',
      position,
      data: { kind: 'act', channelId: '' },
    };
  }
  return {
    id: crypto.randomUUID(),
    type: 'discordReaction',
    position,
    data: { kind: 'react' },
  };
}

function deserializeConfig(value: unknown): WorkflowDraft {
  if (!isRecord(value) || !Array.isArray(value.nodes) || !Array.isArray(value.links)) {
    throw new Error('The saved workflow has an unsupported format.');
  }
  const nodes: WorkflowNode[] = value.nodes.map((candidate): WorkflowNode => {
    if (!isRecord(candidate)
      || typeof candidate.id !== 'string'
      || !isRecord(candidate.config)
      || candidate.service !== 'discord') {
      throw new Error('This workflow contains a block not supported by the Discord MVP.');
    }
    if (candidate.kind === 'act' && candidate.function === 'receive_messages') {
      const position = isRecord(candidate.position) ? candidate.position : { x: 100, y: 100 };
      return {
        id: candidate.id,
        type: 'discordTrigger',
        position: {
          x: typeof position.x === 'number' ? position.x : 100,
          y: typeof position.y === 'number' ? position.y : 100,
        },
        data: {
          kind: 'act',
          channelId: typeof candidate.config.channel_id === 'string'
            ? candidate.config.channel_id
            : '',
        },
      };
    }
    if (candidate.kind === 'react' && candidate.function === 'send_message') {
      const position = isRecord(candidate.position) ? candidate.position : { x: 400, y: 100 };
      return {
        id: candidate.id,
        type: 'discordReaction',
        position: {
          x: typeof position.x === 'number' ? position.x : 400,
          y: typeof position.y === 'number' ? position.y : 100,
        },
        data: { kind: 'react' },
      };
    }
    throw new Error('This workflow contains a block not supported by the Discord MVP.');
  });
  const edges: Edge[] = value.links.map((candidate, index) => {
    if (!isRecord(candidate)
      || !isRecord(candidate.from)
      || !isRecord(candidate.to)
      || typeof candidate.from.node !== 'string'
      || typeof candidate.to.node !== 'string') {
      throw new Error('The saved workflow has an invalid connection.');
    }
    return {
      id: `saved-link-${index}`,
      source: candidate.from.node,
      target: candidate.to.node,
      sourceHandle: 'out',
      targetHandle: 'in',
      type: 'smoothstep',
    };
  });
  return { nodes, edges };
}

function serializeDraft(nodes: WorkflowNode[], edges: Edge[]) {
  return {
    nodes: nodes.map((node): ServerNode => ({
      id: node.id,
      kind: node.data.kind,
      service: 'discord',
      function: node.data.kind === 'act' ? 'receive_messages' : 'send_message',
      config: node.data.kind === 'act' ? { channel_id: node.data.channelId } : {},
      position: node.position,
    })),
    links: edges.map((edge): ServerLink => ({
      from: { node: edge.source },
      to: { node: edge.target },
    })),
  };
}

function validateDraft(name: string, nodes: WorkflowNode[], edges: Edge[]): string | null {
  if (!name.trim()) return 'Give the workflow a name before saving.';
  const triggers = nodes.filter((node): node is TriggerNode => node.type === 'discordTrigger');
  const reactions = nodes.filter((node): node is ReactionNode => node.type === 'discordReaction');
  if (triggers.length === 0) return 'Add a Discord message trigger.';
  if (reactions.length === 0) return 'Add a Discord send-message reaction.';
  if (triggers.some((node) => !node.data.channelId.trim())) {
    return 'Enter the Discord channel ID in the trigger block.';
  }
  if (edges.length === 0) return 'Connect the trigger to a reaction.';
  if (edges.some((edge) => (
    !triggers.some((node) => node.id === edge.source)
    || !reactions.some((node) => node.id === edge.target)
  ))) {
    return 'Connections must go from a Discord trigger to a Discord reaction.';
  }
  return null;
}

function DiscordTriggerNode({ id, data, selected }: NodeProps<TriggerNode>) {
  const flow = useReactFlow<WorkflowNode, Edge>();
  return (
    <article className={`workflow-action-node${selected ? ' selected' : ''}`}>
      <header className="workflow-node-header">
        <span className="action-service-icon" aria-hidden="true">DC</span>
        <div><strong>Discord</strong><span>Action · Trigger</span></div>
      </header>
      <div className="workflow-node-type">
        <span>When</span>
        <strong>New message in channel</strong>
      </div>
      <label className="workflow-node-field">
        <span>Channel ID</span>
        <input
          className="nodrag"
          value={data.channelId}
          onChange={(event) => flow.updateNodeData(id, { channelId: event.target.value })}
          placeholder="e.g. 123456789012345678"
          aria-label="Discord channel ID"
        />
      </label>
      <Handle type="source" position={Position.Right} id="out" />
    </article>
  );
}

function DiscordReactionNode({ selected }: NodeProps<ReactionNode>) {
  return (
    <article className={`workflow-action-node${selected ? ' selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" />
      <header className="workflow-node-header">
        <span className="action-service-icon" aria-hidden="true">DC</span>
        <div><strong>Discord</strong><span>Reaction</span></div>
      </header>
      <div className="workflow-node-type">
        <span>Then</span>
        <strong>Send message</strong>
      </div>
      <p className="workflow-node-description">
        Forward the incoming message to the server-configured Discord webhook.
      </p>
    </article>
  );
}

const nodeTypes = {
  discordTrigger: DiscordTriggerNode,
  discordReaction: DiscordReactionNode,
};

function PaletteItem({
  template,
  title,
  description,
  onAdd,
}: {
  template: ActionTemplate;
  title: string;
  description: string;
  onAdd: (template: ActionTemplate, position: FlowPosition) => void;
}) {
  const flow = useReactFlow<WorkflowNode, Edge>();
  const [{ isDragging }, drag] = useDrag(() => ({
    type: ACTION_DRAG_TYPE,
    item: { template },
    collect: (monitor) => ({ isDragging: monitor.isDragging() }),
  }), [template]);
  const connectDrag = useCallback((element: HTMLElement | null) => {
    drag(element);
  }, [drag]);

  return (
    <article className={`action-palette-item${isDragging ? ' is-dragging' : ''}`} ref={connectDrag}>
      <div className="action-service-icon" aria-hidden="true">DC</div>
      <div className="action-palette-copy">
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      <button
        className="btn action-add-button"
        type="button"
        onClick={() => onAdd(template, flow.screenToFlowPosition({
          x: window.innerWidth * 0.62,
          y: window.innerHeight * 0.5 + Math.random() * 40,
        }))}
      >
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
  nodes: WorkflowNode[];
  edges: Edge[];
  onAdd: (template: ActionTemplate, position: FlowPosition) => void;
  onNodesChange: OnNodesChange<WorkflowNode>;
  onEdgesChange: OnEdgesChange<Edge>;
  onConnect: (connection: Connection) => void;
}) {
  const flow = useReactFlow<WorkflowNode, Edge>();
  const [{ isOver }, drop] = useDrop<
    { template: ActionTemplate },
    void,
    { isOver: boolean }
  >(() => ({
    accept: ACTION_DRAG_TYPE,
    drop: (item, monitor) => {
      const pointer = monitor.getClientOffset();
      if (pointer) onAdd(item.template, flow.screenToFlowPosition(pointer));
    },
    collect: (monitor) => ({ isOver: monitor.isOver() }),
  }), [flow, onAdd]);
  const connectDrop = useCallback((element: HTMLElement | null) => {
    drop(element);
  }, [drop]);
  const validConnection = useCallback((connection: Edge | Connection) => (
    nodes.some((node) => node.id === connection.source && node.data.kind === 'act')
    && nodes.some((node) => node.id === connection.target && node.data.kind === 'react')
  ), [nodes]);

  return (
    <section
      className={`workflow-canvas${isOver ? ' is-drop-target' : ''}`}
      ref={connectDrop}
      aria-label="Workflow canvas"
    >
      {nodes.length === 0 && (
        <div className="workflow-empty-hint">
          <span className="drop-icon" aria-hidden="true">+</span>
          <strong>Start your Discord workflow</strong>
          <span>Add a message trigger, a send-message reaction, then connect them.</span>
        </div>
      )}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={validConnection}
        defaultEdgeOptions={{
          type: 'smoothstep',
          animated: true,
          style: { stroke: 'var(--accent)', strokeWidth: 2 },
        }}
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
  const [nodes, setNodes, applyNodeChanges] = useNodesState<WorkflowNode>([]);
  const [edges, setEdges, applyEdgeChanges] = useEdgesState<Edge>([]);
  const [workflowName, setWorkflowName] = useState('Discord message workflow');
  const [setupId, setSetupId] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoadState('loading');
      setError('');
      if (demoMode) {
        try {
          const saved = localStorage.getItem(DEMO_STORAGE_KEY);
          if (saved) {
            const parsed: unknown = JSON.parse(saved);
            if (isRecord(parsed) && typeof parsed.name === 'string') {
              const draft = deserializeConfig(parsed.config);
              if (!cancelled) {
                setWorkflowName(parsed.name);
                setNodes(draft.nodes);
                setEdges(draft.edges);
              }
            }
          }
        } catch (loadError) {
          if (!cancelled) setError(errorMessage(loadError, 'Unable to load the demo workflow.'));
        } finally {
          if (!cancelled) setLoadState('ready');
        }
        return;
      }

      if (!auth.token) return;
      try {
        const setups = await apiRequest<SavedSetupSummary[]>('/api/user/page-setup', {}, auth.token);
        if (setups.length > 0) {
          const saved = await apiRequest<SavedSetup>(
            `/api/user/page-setup/${encodeURIComponent(setups[0].id)}`,
            {},
            auth.token,
          );
          const draft = deserializeConfig(saved.config);
          if (!cancelled) {
            setSetupId(saved.id);
            setWorkflowName(saved.name);
            setNodes(draft.nodes);
            setEdges(draft.edges);
          }
        } else if (!cancelled) {
          setSetupId(null);
          setNodes([]);
          setEdges([]);
        }
      } catch (loadError) {
        if (!cancelled) setError(errorMessage(loadError, 'Unable to load workflows.'));
      } finally {
        if (!cancelled) setLoadState('ready');
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [auth.token, demoMode, setEdges, setNodes]);

  useEffect(() => {
    if (!demoMode || loadState !== 'ready') return;
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify({
        name: workflowName,
        config: serializeDraft(nodes, edges),
      }));
    } catch (saveError) {
      setError(errorMessage(saveError, 'Unable to save the demo workflow in this browser.'));
    }
  }, [demoMode, edges, loadState, nodes, workflowName]);

  const addNode = useCallback((template: ActionTemplate, position: FlowPosition) => {
    setNodes((current) => [...current, createNode(template, position)]);
    setError('');
    setNotice('');
  }, [setNodes]);

  const handleNodesChange = useCallback<OnNodesChange<WorkflowNode>>((changes) => {
    applyNodeChanges(changes);
  }, [applyNodeChanges]);

  const handleEdgesChange = useCallback<OnEdgesChange<Edge>>((changes) => {
    applyEdgeChanges(changes);
  }, [applyEdgeChanges]);

  const handleConnect = useCallback((connection: Connection) => {
    setEdges((current) => addEdge({
      ...connection,
      type: 'smoothstep',
      animated: true,
      label: 'Discord message',
      labelStyle: { fill: 'var(--text)', fontSize: 11 },
      labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.9 },
    }, current));
  }, [setEdges]);

  const saveWorkflow = useCallback(async (activateAfterSave: boolean) => {
    const validationError = validateDraft(workflowName, nodes, edges);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (demoMode) {
      setNotice('Demo only: sign in to save and activate this workflow on the server.');
      return;
    }
    if (!auth.token) {
      setError('Your session has expired. Sign in again to save this workflow.');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await apiRequest<{ id: string }>('/api/user/page-setup/save', {
        method: 'POST',
        body: JSON.stringify({
          id: setupId,
          name: workflowName.trim(),
          config: serializeDraft(nodes, edges),
        }),
      }, auth.token);
      setSetupId(saved.id);
      try {
        await apiRequest(
          `/api/user/page-setup/${encodeURIComponent(saved.id)}/deactivate`,
          { method: 'POST' },
          auth.token,
        );
      } catch (deactivateError) {
        if (!(deactivateError instanceof ApiError && deactivateError.status === 409)) {
          throw deactivateError;
        }
      }
      if (activateAfterSave) {
        await apiRequest(
          `/api/user/page-setup/${encodeURIComponent(saved.id)}/activate`,
          { method: 'POST' },
          auth.token,
        );
        setNotice('Workflow saved and activated. New Discord messages will trigger it.');
      } else {
        setNotice('Workflow saved.');
      }
    } catch (saveError) {
      setError(errorMessage(saveError, 'Unable to save or activate this workflow.'));
    } finally {
      setBusy(false);
    }
  }, [auth.token, demoMode, edges, nodes, setupId, workflowName]);

  const deactivateWorkflow = useCallback(async () => {
    if (!setupId || !auth.token) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(
        `/api/user/page-setup/${encodeURIComponent(setupId)}/deactivate`,
        { method: 'POST' },
        auth.token,
      );
      setNotice('Workflow deactivated.');
    } catch (deactivateError) {
      if (deactivateError instanceof ApiError
        && deactivateError.status === 409
        && deactivateError.message.toLowerCase().includes('not active')) {
        setNotice('Workflow is not currently active.');
        return;
      }
      setError(errorMessage(deactivateError, 'Unable to deactivate this workflow.'));
    } finally {
      setBusy(false);
    }
  }, [auth.token, setupId]);

  return (
    <main className="workflow-editor-page">
      <header className="workflow-editor-heading">
        <p className="eyebrow">AREA WORKFLOWS</p>
        <h1>Workflow editor</h1>
        <p>Receive messages from a Discord channel and forward them to a webhook.</p>
      </header>

      <section className="workflow-instructions" aria-label="Instructions">
        <div><span>1</span><p>Add a Discord message trigger and enter its channel ID.</p></div>
        <div><span>2</span><p>Add a send-message reaction and connect the two blocks.</p></div>
        <div><span>3</span><p>Save and activate the workflow to start polling for new messages.</p></div>
      </section>

      {error && <p className="action-storage-error" role="alert">{error}</p>}
      {notice && <p className="workflow-notice" role="status">{notice}</p>}

      <DndProvider backend={HTML5Backend}>
        <ReactFlowProvider>
          <div className="workflow-editor-layout">
            <aside className="action-palette">
              <div className="action-panel-heading">
                <h2>Discord</h2>
                <span>2 blocks</span>
              </div>
              <PaletteItem
                template="discord-trigger"
                title="New message"
                description="Trigger · channel messages"
                onAdd={addNode}
              />
              <PaletteItem
                template="discord-reaction"
                title="Send message"
                description="Reaction · webhook"
                onAdd={addNode}
              />
              <p className="action-connect-note">
                Configure the bot token and webhook URL in the server environment. The trigger
                polls once per minute and ignores messages already present when activated.
              </p>
            </aside>

            <WorkflowCanvas
              nodes={nodes}
              edges={edges}
              onAdd={addNode}
              onNodesChange={handleNodesChange}
              onEdgesChange={handleEdgesChange}
              onConnect={handleConnect}
            />
          </div>
        </ReactFlowProvider>
      </DndProvider>

      {!demoMode && (
        <section className="workflow-save-panel" aria-label="Save workflow">
          <label>
            <span>Workflow name</span>
            <input
              value={workflowName}
              onChange={(event) => setWorkflowName(event.target.value)}
              aria-label="Workflow name"
            />
          </label>
          <div className="workflow-save-actions">
            <button
              className="btn"
              type="button"
              disabled={busy || loadState !== 'ready'}
              onClick={() => void saveWorkflow(false)}
            >
              Save
            </button>
            <button
              className="btn workflow-primary-button"
              type="button"
              disabled={busy || loadState !== 'ready'}
              onClick={() => void saveWorkflow(true)}
            >
              {busy ? 'Working...' : 'Save & activate'}
            </button>
            {setupId && (
              <button
                className="btn"
                type="button"
                disabled={busy}
                onClick={() => void deactivateWorkflow()}
              >
                Deactivate
              </button>
            )}
          </div>
        </section>
      )}

      <p className="action-draft-note">
        {demoMode
          ? 'Demo workflow is saved in this browser; server execution is disabled.'
          : 'Discord workflows run on the server and are saved to your account.'}
      </p>
    </main>
  );
}

export { ActionsPage };
