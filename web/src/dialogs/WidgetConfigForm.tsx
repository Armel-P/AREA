import { useEffect, useState } from 'react';
import type { ParamDefinition, WidgetDefinition } from '../types';

export interface WidgetConfig {
  params: Record<string, string | number>;
  refreshSecs: number;
}

function WidgetConfigForm({
  widget,
  initialConfig,
  onChange,
}: {
  widget: WidgetDefinition;
  initialConfig: WidgetConfig;
  onChange: (config: WidgetConfig) => void;
}) {
  const [values, setValues] = useState<Record<string, string | number>>(initialConfig.params);
  const initialUnit = initialConfig.refreshSecs % 86400 === 0
    ? 'days'
    : initialConfig.refreshSecs % 3600 === 0
      ? 'hours'
      : initialConfig.refreshSecs % 60 === 0
        ? 'minutes'
        : 'seconds';
  const [unit, setUnit] = useState(initialUnit);
  const multiplier = unit === 'days' ? 86400 : unit === 'hours' ? 3600 : unit === 'minutes' ? 60 : 1;
  const [refreshValue, setRefreshValue] = useState(initialConfig.refreshSecs / multiplier);

  useEffect(() => {
    setValues(initialConfig.params);
  }, [initialConfig.params]);

  function updateParam(param: ParamDefinition, raw: string) {
    const next = { ...values };
    if (raw === '') {
      delete next[param.name];
    } else if (param.type === 'string') {
      next[param.name] = raw;
    } else {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) next[param.name] = parsed;
      else delete next[param.name];
    }
    setValues(next);
    onChange({ params: next, refreshSecs: Math.max(5, refreshValue * multiplier) });
  }

  function updateRefresh(raw: string, nextUnit = unit) {
    const value = Number(raw);
    const safeValue = Number.isFinite(value) && value > 0 ? value : 1;
    setRefreshValue(safeValue);
    const nextMultiplier = nextUnit === 'days' ? 86400 : nextUnit === 'hours' ? 3600 : nextUnit === 'minutes' ? 60 : 1;
    onChange({ params: values, refreshSecs: Math.max(5, safeValue * nextMultiplier) });
  }

  function changeUnit(nextUnit: string) {
    if (!['seconds', 'minutes', 'hours', 'days'].includes(nextUnit)) return;
    const seconds = refreshValue * multiplier;
    setUnit(nextUnit);
    const nextMultiplier = nextUnit === 'days' ? 86400 : nextUnit === 'hours' ? 3600 : nextUnit === 'minutes' ? 60 : 1;
    const converted = seconds / nextMultiplier;
    setRefreshValue(Number.isInteger(converted) ? converted : Number(converted.toFixed(2)));
    onChange({ params: values, refreshSecs: Math.max(5, seconds) });
  }

  return (
    <div className="params-grid">
      {widget.params.map((param) => (
        <label className="field" key={param.name}>
          <span className="field-label">
            {param.name}
            {param.optional && <span className="optional">(optional)</span>}
          </span>
          {param.enum?.length ? (
            <select
              required={!param.optional}
              value={values[param.name] ?? ''}
              onChange={(event) => updateParam(param, event.target.value)}
            >
              {param.optional && <option value="">(default)</option>}
              {param.enum.map((option) => (
                <option key={`${option.value}`} value={option.value}>{option.label}</option>
              ))}
            </select>
          ) : (
            <input
              type={param.type === 'string' ? 'text' : 'number'}
              required={!param.optional}
              min={param.type !== 'string' ? param.minimum : undefined}
              max={param.type !== 'string' ? param.maximum : undefined}
              step={param.type === 'integer' ? 1 : param.type === 'string' ? undefined : 'any'}
              placeholder={param.default == null ? '' : String(param.default)}
              value={values[param.name] ?? ''}
              onChange={(event) => updateParam(param, event.target.value)}
            />
          )}
        </label>
      ))}
      <div className="field refresh">
        <span className="field-label">Refresh every</span>
        <div className="refresh-input">
          <input
            type="number"
            aria-label="Refresh interval"
            min="1"
            value={refreshValue}
            onChange={(event) => updateRefresh(event.target.value)}
          />
          <select aria-label="Refresh interval unit" value={unit} onChange={(event) => changeUnit(event.target.value)}>
            <option value="seconds">Seconds</option>
            <option value="minutes">Minutes</option>
            <option value="hours">Hours</option>
            <option value="days">Days</option>
          </select>
        </div>
      </div>
    </div>
  );
}

export { WidgetConfigForm };