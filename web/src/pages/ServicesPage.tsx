import { useEffect, useState } from 'react';
import { apiRequest, errorMessage } from '../api';
import { useAuth } from '../auth/AuthContext';

interface FunctionDefinition {
  id: string;
  name: string;
  description: string;
  params: Array<{
    name: string;
    type: string;
    optional: boolean;
  }>;
  outputs?: string[];
}

interface ServiceDefinition {
  name: string;
  label: string;
  auth_required: boolean;
  services: {
    acts: FunctionDefinition[];
    reacts: FunctionDefinition[];
  };
}

function ServicesPage() {
  const { token } = useAuth();
  const [services, setServices] = useState<ServiceDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<ServiceDefinition[]>('/api/services', {}, token)
      .then((catalog) => {
        if (active) setServices(catalog);
      })
      .catch((requestError: unknown) => {
        if (active) setError(errorMessage(requestError, 'Unable to load services.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  return (
    <main className="services-page">
      <header className="workflow-editor-heading">
        <p className="eyebrow">AREA CONNECTORS</p>
        <h1>Services</h1>
        <p>Browse the actions, reactions, and JSON outputs available to workflows.</p>
      </header>

      {loading && <p className="page-message" role="status">Loading services...</p>}
      {error && <p className="action-storage-error" role="alert">{error}</p>}
      {!loading && !error && services.length === 0 && (
        <p className="page-message">No services are currently available.</p>
      )}

      <div className="services-catalog">
        {services.map((service) => (
          <article className="service-catalog-card" key={service.name}>
            <header>
              <span className="action-service-icon" aria-hidden="true">
                {service.label.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <h2>{service.label}</h2>
                <span>{service.auth_required ? 'Account connection required' : 'Server-configured'}</span>
              </div>
            </header>
            <div className="service-catalog-functions">
              <section>
                <h3>Actions · triggers</h3>
                {service.services.acts.length === 0
                  ? <p className="service-catalog-empty">No trigger available.</p>
                  : service.services.acts.map((action) => (
                    <FunctionCard key={action.id} definition={action} />
                  ))}
              </section>
              <section>
                <h3>Reactions</h3>
                {service.services.reacts.length === 0
                  ? <p className="service-catalog-empty">No reaction available.</p>
                  : service.services.reacts.map((reaction) => (
                    <FunctionCard key={reaction.id} definition={reaction} />
                  ))}
              </section>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

function FunctionCard({ definition }: { definition: FunctionDefinition }) {
  return (
    <article className="service-function-card">
      <h4>{definition.name}</h4>
      <p>{definition.description}</p>
      {definition.params.length > 0 && (
        <div className="service-json-contract">
          <strong>Configuration</strong>
          <code>{definition.params.map((param) => (
            `${param.name}: ${param.type}${param.optional ? ' (optional)' : ''}`
          )).join(', ')}</code>
        </div>
      )}
      {definition.outputs && definition.outputs.length > 0 && (
        <div className="service-json-contract">
          <strong>JSON output</strong>
          <code>{definition.outputs.join(' · ')}</code>
        </div>
      )}
    </article>
  );
}

export { ServicesPage };
