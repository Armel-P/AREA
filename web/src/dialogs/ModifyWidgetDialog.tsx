import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import { ALL_SERVICES, ALL_WIDGETS, FREE_SERVICES, FREE_WIDGETS } from '../widgetRegistry';
import type { ServiceDefinition, WidgetInstance } from '../types';
import { WidgetConfigForm, type WidgetConfig } from './WidgetConfigForm';

function ModifyWidgetDialog({
  widget,
  freeMode,
  token,
  onSave,
  onDelete,
  onClose,
}: {
  widget: WidgetInstance;
  freeMode: boolean;
  token: string | null;
  onSave: (widget: WidgetInstance) => void;
  onDelete: (uid: string) => void;
  onClose: () => void;
}) {
  const [catalog, setCatalog] = useState<ServiceDefinition[] | null>(null);
  const [config, setConfig] = useState<WidgetConfig>({
    params: { ...widget.params },
    refreshSecs: widget.refreshSecs,
  });
  const [locked, setLocked] = useState(widget.locked);
  const services = freeMode ? FREE_SERVICES : ALL_SERVICES;

  useEffect(() => {
    let active = true;
    const endpoint = freeMode ? 'catalog-free' : 'catalog';
    Promise.allSettled(services.map((service) => apiRequest<ServiceDefinition>(
      `/api/widgets/${endpoint}/${encodeURIComponent(service)}`,
      {},
      token,
    )))
      .then((results) => {
        if (active) {
          setCatalog(results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []));
        }
      });
    return () => {
      active = false;
    };
  }, [freeMode, token]);

  const registry = freeMode ? FREE_WIDGETS : ALL_WIDGETS;
  const isRegistered = registry.some((entry) => entry.service === widget.service && entry.id === widget.widgetId);
  const definition = isRegistered
    ? catalog?.find((service) => service.name === widget.service)?.widgets.find((item) => item.id === widget.widgetId)
    : null;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="widget-dialog" role="dialog" aria-modal="true" aria-labelledby="modify-widget-title">
        <div className="dialog-body">
          <div className="dialog-header">
            <button type="button" className="btn btn-secondary dialog-icon-btn" onClick={() => setLocked((value) => !value)}>
              {locked ? 'Unlock' : 'Lock'}
            </button>
            <h2 className="dialog-title" id="modify-widget-title">Modify widget</h2>
            <button type="button" className="btn btn-danger dialog-icon-btn" aria-label="Delete widget" onClick={() => onDelete(widget.uid)}>×</button>
          </div>
          {!catalog ? <p className="hint">Loading widget settings...</p> : definition ? (
            <WidgetConfigForm widget={definition} initialConfig={config} onChange={setConfig} />
          ) : (
            <p className="error">This widget configuration is no longer available.</p>
          )}
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!config || !definition}
              onClick={() => onSave({ ...widget, params: { ...config.params }, refreshSecs: config.refreshSecs, locked })}
            >
              Save
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export { ModifyWidgetDialog };