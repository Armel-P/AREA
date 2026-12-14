import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import { ALL_SERVICES, ALL_WIDGETS, FREE_SERVICES, FREE_WIDGETS } from '../widgetRegistry';
import type { ServiceDefinition, WidgetInstance } from '../types';
import { WidgetConfigForm, type WidgetConfig } from './WidgetConfigForm';

function AddWidgetDialog({
  freeMode,
  token,
  onAdd,
  onClose,
}: {
  freeMode: boolean;
  token: string | null;
  onAdd: (widget: WidgetInstance) => void;
  onClose: () => void;
}) {
  const services = freeMode ? FREE_SERVICES : ALL_SERVICES;
  const registry = freeMode ? FREE_WIDGETS : ALL_WIDGETS;
  const [catalog, setCatalog] = useState<ServiceDefinition[] | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [widgetId, setWidgetId] = useState('');
  const [config, setConfig] = useState<WidgetConfig | null>(null);

  useEffect(() => {
    let active = true;
    const endpoint = freeMode ? 'catalog-free' : 'catalog';
    Promise.allSettled(services.map((service) => apiRequest<ServiceDefinition>(
      `/api/widgets/${endpoint}/${encodeURIComponent(service)}`,
      {},
      token,
    )))
      .then((results) => {
        if (!active) return;
        const successful = results.flatMap((result) => (
          result.status === 'fulfilled' ? [result.value] : []
        ));
        setCatalog(successful);
        const failed = results.filter((result) => result.status === 'rejected').length;
        if (successful.length === 0 && failed > 0) {
          setCatalogError('Unable to load available services. Please try again later.');
        } else if (failed > 0) {
          setCatalogError('Some services could not be loaded.');
        }
      });
    return () => {
      active = false;
    };
  }, [freeMode, token]);

  const selectedService = catalog?.find((service) => service.name === serviceName) ?? null;
  const widgets = (selectedService?.widgets ?? []).filter((widget) => (
    registry.some((entry) => entry.service === serviceName && entry.id === widget.id)
  ));
  const selectedWidget = widgets.find((widget) => widget.id === widgetId) ?? null;

  function selectWidget(id: string) {
    setWidgetId(id);
    const definition = widgets.find((widget) => widget.id === id);
    const entry = registry.find((item) => item.service === serviceName && item.id === id);
    if (!definition || !entry) {
      setConfig(null);
      return;
    }
    const params: Record<string, string | number> = {};
    for (const param of definition.params) {
      if (param.default == null) continue;
      if (param.type === 'string') params[param.name] = String(param.default);
      else if (Number.isFinite(Number(param.default))) params[param.name] = Number(param.default);
    }
    setConfig({ params, refreshSecs: entry.defaultRefreshSecs });
  }

  function add() {
    if (!selectedWidget || !config) return;
    const entry = registry.find((item) => item.service === serviceName && item.id === selectedWidget.id);
    if (!entry) return;
    onAdd({
      uid: crypto.randomUUID(),
      service: serviceName,
      widgetId: selectedWidget.id,
      params: config.params,
      refreshSecs: config.refreshSecs,
      locked: false,
      w: entry.w,
      h: entry.h,
      minW: entry.minW,
      minH: entry.minH,
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="widget-dialog" role="dialog" aria-modal="true" aria-labelledby="add-widget-title">
        <div className="dialog-body">
          <h2 className="dialog-title" id="add-widget-title">Add widget</h2>
          {catalogError && <p className="error" role="alert">{catalogError}</p>}
          {!catalog ? <p className="hint">Loading services...</p> : (
            <>
              <label className="field">
                <span className="field-label">Service</span>
                <select
                  value={serviceName}
                  disabled={catalog.length === 0}
                  onChange={(event) => {
                    setServiceName(event.target.value);
                    setWidgetId('');
                    setConfig(null);
                  }}
                >
                  <option value="">Choose a service</option>
                  {catalog.map((service) => <option value={service.name} key={service.name}>{service.label}</option>)}
                </select>
                {catalog.length === 0 && <small className="error">No service available.</small>}
              </label>
              <label className="field">
                <span className="field-label">Widget</span>
                <select value={widgetId} disabled={!selectedService} onChange={(event) => selectWidget(event.target.value)}>
                  <option value="">Choose a widget</option>
                  {widgets.map((widget) => <option value={widget.id} key={widget.id}>{widget.name}</option>)}
                </select>
                {selectedWidget && <small>{selectedWidget.description}</small>}
              </label>
              {selectedWidget && config && (
                <WidgetConfigForm
                  widget={selectedWidget}
                  initialConfig={config}
                  onChange={setConfig}
                />
              )}
            </>
          )}
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={!selectedWidget || !config} onClick={add}>Add</button>
          </div>
        </div>
      </section>
    </div>
  );
}

export { AddWidgetDialog };