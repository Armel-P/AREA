import { useEffect, useRef, useState } from 'react';
import { GridStack, type GridItemHTMLElement } from 'gridstack';
import { ApiError, apiRequest, errorMessage } from '../api';
import { useAuth } from '../auth/AuthContext';
import { useDashboardUi } from './DashboardUiContext';
import { AddWidgetDialog } from '../dialogs/AddWidgetDialog';
import { ModifyWidgetDialog } from '../dialogs/ModifyWidgetDialog';
import { WidgetPanel } from '../widgets/WidgetPanel';
import type { WidgetInstance } from '../types';

function DashboardCanvas({ freeMode }: { freeMode: boolean }) {
  const auth = useAuth();
  const ui = useDashboardUi();
  const gridElement = useRef<HTMLDivElement | null>(null);
  const grid = useRef<GridStack | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ready = useRef(freeMode);
  const [widgets, setWidgets] = useState<WidgetInstance[]>([]);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [editing, setEditing] = useState<WidgetInstance | null>(null);

  useEffect(() => {
    if (freeMode) {
      ready.current = true;
      return;
    }
    let active = true;
    apiRequest<{ widgets?: WidgetInstance[] }>('/api/user/get-map', {}, auth.token)
      .then((map) => {
        if (active) setWidgets(Array.isArray(map?.widgets) ? map.widgets : []);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (!(requestError instanceof ApiError && requestError.status === 404)) {
          setLoadError(errorMessage(requestError, 'Failed to load dashboard.'));
        }
      })
      .finally(() => {
        if (active) ready.current = true;
      });
    return () => {
      active = false;
    };
  }, [auth.token, freeMode]);

  useEffect(() => {
    if (!gridElement.current) return;
    const instance = GridStack.init({
      column: 12,
      cellHeight: 100,
      margin: 8,
      mode: 'float',
      draggable: { handle: '.widget-drag-handle' },
    }, gridElement.current);
    if (!instance) return;
    grid.current = instance;
    instance.on('change', (_event, nodes) => {
      if (!nodes) return;
      setWidgets((current) => current.map((widget) => {
        const node = nodes.find((changed) => String(changed.id ?? changed.el?.getAttribute('gs-id') ?? '') === widget.uid);
        return node
          ? {
            ...widget,
            x: node.x,
            y: node.y,
            w: node.w ?? widget.w,
            h: node.h ?? widget.h,
          }
          : widget;
      }));
    });
    return () => {
      instance.destroy(false);
      grid.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = grid.current;
    if (!instance) return;
    for (const widget of widgets) {
      const element = gridElement.current?.querySelector<GridItemHTMLElement>(
        `[gs-id="${CSS.escape(widget.uid)}"]`,
      );
      if (!element) continue;
      if (!element.gridstackNode) {
        instance.makeWidget(element, {
          id: widget.uid,
          x: widget.x,
          y: widget.y,
          w: widget.w,
          h: widget.h,
          minW: widget.minW,
          minH: widget.minH,
        });
      }
      instance.update(element, {
        locked: widget.locked,
        noMove: widget.locked,
        noResize: widget.locked,
      });
    }
  }, [widgets]);

  useEffect(() => {
    if (freeMode || !ready.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      apiRequest('/api/user/update-map', {
        method: 'PUT',
        body: JSON.stringify({ map: { widgets } }),
      }, auth.token)
        .then(() => setSaveError(''))
        .catch((requestError: unknown) => {
          setSaveError(errorMessage(requestError, 'Failed to save dashboard.'));
        });
    }, 750);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [auth.token, freeMode, widgets]);

  function addWidget(widget: WidgetInstance) {
    setWidgets((current) => [...current, widget]);
    ui.setAddOpen(false);
  }

  function removeWidget(uid: string) {
    const element = gridElement.current?.querySelector<GridItemHTMLElement>(
      `[gs-id="${CSS.escape(uid)}"]`,
    );
    if (element && grid.current) grid.current.removeWidget(element, false);
    setWidgets((current) => current.filter((widget) => widget.uid !== uid));
    setEditing(null);
  }

  function saveWidget(updated: WidgetInstance) {
    setWidgets((current) => current.map((widget) => (
      widget.uid === updated.uid ? updated : widget
    )));
    setEditing(null);
  }

  return (
    <>
      {loadError && <p className="page-error" role="alert">{loadError}</p>}
      {saveError && <p className="page-error save-error" role="alert">{saveError}</p>}
      <div className="grid-stack dashboard" ref={gridElement}>
        {widgets.map((widget) => (
          <div
            className="grid-stack-item"
            key={widget.uid}
            gs-id={widget.uid}
            gs-x={widget.x}
            gs-y={widget.y}
            gs-w={widget.w}
            gs-h={widget.h}
          >
            <div className="grid-stack-item-content">
              <WidgetPanel
                widget={widget}
                freeMode={freeMode}
                token={auth.token}
                onModify={() => setEditing({ ...widget, params: { ...widget.params } })}
              />
            </div>
          </div>
        ))}
      </div>
      {freeMode && widgets.length === 0 && (
        <section className="empty-state demo-empty-state">
          <h2>Add your first widget</h2>
          <p>
            Your dashboard is empty for now. Choose a service and add a widget
            to bring it to life.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => ui.setAddOpen(true)}>
            + Add your first widget
          </button>
        </section>
      )}
      {ui.addOpen && (
        <AddWidgetDialog
          freeMode={freeMode}
          token={auth.token}
          onAdd={addWidget}
          onClose={() => ui.setAddOpen(false)}
        />
      )}
      {editing && (
        <ModifyWidgetDialog
          widget={editing}
          freeMode={freeMode}
          token={auth.token}
          onSave={saveWidget}
          onDelete={removeWidget}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

export { DashboardCanvas };