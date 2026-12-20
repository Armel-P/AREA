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

type ActionTemplate = 'discord-trigger' | 'discord-reaction' | 'if-else';
type FlowPosition = { x: number; y: number };
type ConditionOperator = 'equals' | 'not_equals' | 'contains' | 'not_contains';

interface TriggerData extends Record<string, unknown> {
  kind: 'act';
  channelId: string;
}

interface ReactionData extends Record<string, unknown> {
  kind: 'react';
  inputMapping: string;
}

interface ConditionData extends Record<string, unknown> {
  kind: 'condition';
  field: string;
  operator: ConditionOperator;
  value: string;
}

type TriggerNode = Node<TriggerData, 'discordTrigger'>;
type ReactionNode = Node<ReactionData, 'discordReaction'>;
type ConditionNode = Node<ConditionData, 'ifElse'>;
type WorkflowNode = TriggerNode | ReactionNode | ConditionNode;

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
  type: 'act' | 'react' | 'condition';
  service: 'discord' | 'logic';
  function: 'receive_messages' | 'send_message' | 'if_else';
  config: Record<string, unknown>;
  position: FlowPosition;
}

interface ServerLink {
  from: { node: string; output: string };
  to: { node: string; input: string };
}

const ACTION_DRAG_TYPE = 'area/action-template';
const DEFAULT_REACTION_INPUT = JSON.stringify({
  content: 'New message from {{ trigger.author.username }}: {{ trigger.content }}',
}, null, 2);
const CONDITION_FIELDS = [
  { value: 'content', label: 'Message content' },
  { value: 'id', label: 'Message ID' },
  { value: 'author.username', label: 'Author username' },
  { value: 'author.id', label: 'Author ID' },
  { value: 'channel_id', label: 'Channel ID' },
  { value: 'timestamp', label: 'Message timestamp' },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
  if (template === 'if-else') {
    return {
      id: crypto.randomUUID(),
      type: 'ifElse',
      position,
      data: { kind: 'condition', field: 'content', operator: 'contains', value: '' },
    };
  }
  return {
    id: crypto.randomUUID(),
    type: 'discordReaction',
    position,
    data: { kind: 'react', inputMapping: DEFAULT_REACTION_INPUT },
  };
}

function deserializeConfig(value: unknown): WorkflowDraft {
  if (!isRecord(value) || !Array.isArray(value.nodes) || !Array.isArray(value.links)) {
    throw new Error('The saved workflow has an unsupported format.');
  }
  const nodes: WorkflowNode[] = value.nodes.map((candidate): WorkflowNode => {
    if (!isRecord(candidate)
      || typeof candidate.id !== 'string'
      || !isRecord(candidate.config)) {
      throw new Error('This workflow contains a block not supported by the Discord MVP.');
    }
    const config = candidate.config;
    const nodeKind = candidate.type ?? candidate.kind;
    if (nodeKind === 'condition'
      && candidate.service === 'logic'
      && candidate.function === 'if_else') {
      const position = isRecord(candidate.position) ? candidate.position : { x: 400, y: 100 };
      const field = typeof config.field === 'string'
        && CONDITION_FIELDS.some((option) => option.value === config.field)
        ? config.field
        : 'content';
      const operator = config.operator;
      return {
        id: candidate.id,
        type: 'ifElse',
        position: {
          x: typeof position.x === 'number' ? position.x : 400,
          y: typeof position.y === 'number' ? position.y : 100,
        },
        data: {
          kind: 'condition',
          field,
          operator: operator === 'equals'
            || operator === 'not_equals'
            || operator === 'not_contains'
            ? operator
            : 'contains',
          value: typeof config.value === 'string' ? config.value : '',
        },
      };
    }
    if (candidate.service !== 'discord') {
      throw new Error('This workflow contains a block not supported by the Discord MVP.');
    }
    if (nodeKind === 'act' && candidate.function === 'receive_messages') {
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
          channelId: typeof config.channel_id === 'string'
            ? config.channel_id
            : '',
        },
      };
    }
    if (nodeKind === 'react' && candidate.function === 'send_message') {
      const position = isRecord(candidate.position) ? candidate.position : { x: 400, y: 100 };
      return {
        id: candidate.id,
        type: 'discordReaction',
        position: {
          x: typeof position.x === 'number' ? position.x : 400,
          y: typeof position.y === 'number' ? position.y : 100,
        },
        data: {
          kind: 'react',
          inputMapping: typeof config.input_mapping === 'string'
            ? config.input_mapping
            : typeof config.input_template === 'string'
              ? config.input_template
              : JSON.stringify(
                config.input_mapping
                  ?? config.input_template
                  ?? { content: '{{ trigger.content }}' },
                null,
                2,
              ),
        },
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
      sourceHandle: typeof candidate.from.output === 'string' ? candidate.from.output : 'json',
      targetHandle: 'json',
      type: 'smoothstep',
    };
  });
  return { nodes, edges };
}

function serializeDraft(nodes: WorkflowNode[], edges: Edge[]) {
  return {
    nodes: nodes.map((node): ServerNode => {
      if (node.data.kind === 'condition') {
        return {
          id: node.id,
          type: 'condition',
          service: 'logic',
          function: 'if_else',
          config: {
            field: node.data.field,
            operator: node.data.operator,
            value: node.data.value,
          },
          position: node.position,
        };
      }
      return {
        id: node.id,
        type: node.data.kind,
        service: 'discord',
        function: node.data.kind === 'act' ? 'receive_messages' : 'send_message',
        config: node.data.kind === 'act'
          ? { channel_id: node.data.channelId }
          : { input_mapping: inputMappingForSave(node.data.inputMapping) },
        position: node.position,
      };
    }),
    links: edges.map((edge): ServerLink => ({
      from: { node: edge.source, output: edge.sourceHandle ?? 'json' },
      to: { node: edge.target, input: edge.targetHandle ?? 'json' },
    })),
  };
}

function parseInputMapping(mapping: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(mapping);
  if (!isRecord(parsed)) {
    throw new Error('Reaction input must be a JSON object.');
  }
  return parsed;
}

function inputMappingForSave(mapping: string): Record<string, unknown> | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(mapping);
  } catch {
    return mapping;
  }
  return isRecord(parsed) ? parsed : mapping;
}

function validateDraft(name: string, nodes: WorkflowNode[], edges: Edge[]): string | null {
  if (!name.trim()) return 'Give the workflow a name before saving.';
  const triggers = nodes.filter((node): node is TriggerNode => node.type === 'discordTrigger');
  const reactions = nodes.filter((node): node is ReactionNode => node.type === 'discordReaction');
  const conditions = nodes.filter((node): node is ConditionNode => node.type === 'ifElse');
  if (triggers.length === 0) return 'Add a Discord message trigger.';
  if (reactions.length === 0) return 'Add a Discord send-message reaction.';
  if (triggers.some((node) => !node.data.channelId.trim())) {
    return 'Enter the Discord channel ID in the trigger block.';
  }
  if (conditions.some((node) => !node.data.value.trim())) {
    return 'Enter a value for each If/else condition.';
  }
  if (edges.length === 0) return 'Connect the trigger to a reaction.';
  if (edges.some((edge) => {
    const source = nodes.find((node) => node.id === edge.source);
    const target = nodes.find((node) => node.id === edge.target);
    if (!source || !target) return true;
    if (source.type === 'discordTrigger') {
      return (target.type !== 'discordReaction' && target.type !== 'ifElse')
        || (edge.sourceHandle ?? 'json') !== 'json'
        || (edge.targetHandle ?? 'json') !== 'json';
    }
    if (source.type === 'ifElse') {
      return target.type !== 'discordReaction'
        || (edge.sourceHandle !== 'true' && edge.sourceHandle !== 'false')
        || (edge.targetHandle ?? 'json') !== 'json';
    }
    return true;
  })) {
    return 'Connect triggers to reactions or conditions, and condition branches to reactions.';
  }
  if (triggers.some((trigger) => !edges.some((edge) => edge.source === trigger.id))) {
    return 'Connect each Discord trigger to a reaction or condition.';
  }
  for (const condition of conditions) {
    if (!edges.some((edge) => edge.target === condition.id && edge.sourceHandle === 'json')) {
      return 'Connect each condition to a Discord trigger.';
    }
    if (!edges.some((edge) => edge.source === condition.id && edge.sourceHandle === 'true')
      || !edges.some((edge) => edge.source === condition.id && edge.sourceHandle === 'false')) {
      return 'Connect both the True and False condition branches to reactions.';
    }
  }
  for (const reaction of reactions) {
    try {
      parseInputMapping(reaction.data.inputMapping);
    } catch (mappingError) {
      return errorMessage(mappingError, 'Reaction input must be a valid JSON object.');
    }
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
      <div className="workflow-json-preview">
        <span>JSON output</span>
        <pre>{`{
  "id": "message id",
  "content": "message text",
  "author": { "id": "...", "username": "..." },
  "attachments": []
}`}</pre>
      </div>
      <Handle type="source" position={Position.Right} id="json" />
    </article>
  );
}

function DiscordReactionNode({ id, data, selected }: NodeProps<ReactionNode>) {
  const flow = useReactFlow<WorkflowNode, Edge>();
  return (
    <article className={`workflow-action-node${selected ? ' selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="json" />
      <header className="workflow-node-header">
        <span className="action-service-icon" aria-hidden="true">DC</span>
        <div><strong>Discord</strong><span>Reaction</span></div>
      </header>
      <div className="workflow-node-type">
        <span>Then</span>
        <strong>Send message</strong>
      </div>
      <p className="workflow-node-description">
        Receives a JSON object and sends its <code>content</code> string to the configured webhook.
      </p>
      <label className="workflow-node-field">
        <span>JSON input mapping</span>
        <textarea
          className="nodrag nowheel"
          value={data.inputMapping}
          onChange={(event) => flow.updateNodeData(id, { inputMapping: event.target.value })}
          aria-label="Reaction JSON input mapping"
          rows={5}
          spellCheck={false}
        />
      </label>
      <p className="workflow-node-description">
        Build the reaction JSON from declared fields, e.g.
        {' {{ trigger.author.username }}'} or {' {{ trigger.content }}'}.
        An exact field mapping preserves its JSON type.
      </p>
    </article>
  );
}

function IfElseNode({ id, data, selected }: NodeProps<ConditionNode>) {
  const flow = useReactFlow<WorkflowNode, Edge>();
  return (
    <article className={`workflow-action-node condition-node${selected ? ' selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="json" />
      <header className="workflow-node-header">
        <span className="action-service-icon condition-service-icon" aria-hidden="true">IF</span>
        <div><strong>Logic</strong><span>Condition · If/else</span></div>
      </header>
      <p className="workflow-node-description">
        Route each new message by case-sensitive comparison against a text field.
      </p>
      <label className="workflow-node-field">
        <span>Message field</span>
        <select
          className="nodrag"
          value={data.field}
          onChange={(event) => flow.updateNodeData(id, { field: event.target.value })}
          aria-label="Condition message field"
        >
          {CONDITION_FIELDS.map((field) => (
            <option key={field.value} value={field.value}>{field.label}</option>
          ))}
        </select>
      </label>
      <label className="workflow-node-field">
        <span>Operator</span>
        <select
          className="nodrag"
          value={data.operator}
          onChange={(event) => {
            const operator = event.target.value;
            if (operator === 'equals'
              || operator === 'not_equals'
              || operator === 'contains'
              || operator === 'not_contains') {
              flow.updateNodeData(id, { operator });
            }
          }}
          aria-label="Condition operator"
        >
          <option value="contains">Contains</option>
          <option value="not_contains">Does not contain</option>
          <option value="equals">Is exactly</option>
          <option value="not_equals">Is not</option>
        </select>
      </label>
      <label className="workflow-node-field">
        <span>Value</span>
        <input
          className="nodrag"
          value={data.value}
          onChange={(event) => flow.updateNodeData(id, { value: event.target.value })}
          placeholder="e.g. urgent"
          aria-label="Condition comparison value"
        />
      </label>
      <div className="workflow-node-outputs">
        <span className="workflow-output-label">Continue when</span>
        {(['true', 'false'] as const).map((branch) => (
          <div className="workflow-node-output" key={branch}>
            <span>{branch === 'true' ? 'True' : 'False'}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={branch}
              style={{ top: '50%' }}
            />
          </div>
        ))}
      </div>
    </article>
  );
}

const nodeTypes = {
  discordTrigger: DiscordTriggerNode,
  discordReaction: DiscordReactionNode,
  ifElse: IfElseNode,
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
      <div className={`action-service-icon${template === 'if-else' ? ' condition-service-icon' : ''}`} aria-hidden="true">
        {template === 'if-else' ? 'IF' : 'DC'}
      </div>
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
  const validConnection = useCallback((connection: Edge | Connection) => {
    const source = nodes.find((node) => node.id === connection.source);
    const target = nodes.find((node) => node.id === connection.target);
    if (!source || !target) return false;
    const sourceHandle = connection.sourceHandle ?? 'json';
    const targetHandle = connection.targetHandle ?? 'json';
    if (source.type === 'discordTrigger') {
      return (target.type === 'discordReaction' || target.type === 'ifElse')
        && sourceHandle === 'json'
        && targetHandle === 'json';
    }
    return source.type === 'ifElse'
      && target.type === 'discordReaction'
      && (sourceHandle === 'true' || sourceHandle === 'false')
      && targetHandle === 'json';
  }, [nodes]);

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
          <span>Add a trigger, optionally route it through If/else, then connect its branches to reactions.</span>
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

function ActionsPage() {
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
      if (!auth.token) {
        setError('Your session has expired. Sign in again to load workflows.');
        setLoadState('ready');
        return;
      }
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
  }, [auth.token, setEdges, setNodes]);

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
    const label = connection.sourceHandle === 'true'
      ? 'True'
      : connection.sourceHandle === 'false'
        ? 'False'
        : 'JSON';
    setEdges((current) => addEdge({
      ...connection,
      type: 'smoothstep',
      animated: true,
      label,
      labelStyle: { fill: 'var(--text)', fontSize: 11 },
      labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.9 },
    }, current));
  }, [setEdges]);

  const saveWorkflow = useCallback(async (activateAfterSave: boolean) => {
    const validationError = activateAfterSave ? validateDraft(workflowName, nodes, edges) : null;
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
        if (validationError) {
          setError(validationError);
          return;
        }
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
  }, [auth.token, edges, nodes, setupId, workflowName]);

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
        <p>Route Discord messages with conditions and forward them to a webhook.</p>
      </header>

      <section className="workflow-instructions" aria-label="Instructions">
        <div><span>1</span><p>Add a Discord message trigger and enter its channel ID.</p></div>
        <div><span>2</span><p>Optionally add an If/else block and connect both branches to reactions.</p></div>
        <div><span>3</span><p>Connect the reactions, then save and activate the workflow.</p></div>
      </section>

      {error && <p className="action-storage-error" role="alert">{error}</p>}
      {notice && <p className="workflow-notice" role="status">{notice}</p>}

      <DndProvider backend={HTML5Backend}>
        <ReactFlowProvider>
          <div className="workflow-editor-layout">
            <aside className="action-palette">
              <div className="action-panel-heading">
                <h2>Workflow blocks</h2>
                <span>3 blocks</span>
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
              <PaletteItem
                template="if-else"
                title="If/else"
                description="Logic · route by message field"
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

      <p className="action-draft-note">
        Discord workflows run on the server and are saved to your account.
      </p>
    </main>
  );
}

export { ActionsPage };
